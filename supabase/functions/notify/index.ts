// Threshold · funzione "notify" (Supabase Edge Function, "Verify JWT" disattivato)
// Promemoria push: al mattino le sedute del giorno e la readiness, la sera ciò che non è ancora registrato.
// Nessun segreto da configurare: la coppia di chiavi VAPID viene creata al primo uso e salvata in app_secrets.
// Avvisa anche l'allenatore quando un atleta segna una seduta come fatta (azione done, chiamata dall'app dell'atleta).
// Azioni (POST, corpo JSON): vapid · test, done, week e comment (con il token dell'utente) · cron (chiamata ogni 15 minuti da pg_cron; il lunedì manda anche il riepilogo settimanale agli allenatori)
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const fail = (code: string, status = 400, message = '') => json({ error: { code, message } }, status);

type Deps = { fetch: typeof fetch; db: any; now: () => number; env: (k: string) => string | undefined };
const SUB = 'https://brunoend111.github.io/threshold/';

function serviceKey(env: Deps['env']) {
  const k = env('SUPABASE_SERVICE_ROLE_KEY');
  if (k) return k;
  try { const s = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}'); return s.default || Object.values(s)[0]; } catch { return undefined; }
}

/* ---------- base64url e utilità ---------- */
const enc = new TextEncoder();
export const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const cat = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hmac(key: Uint8Array, data: Uint8Array) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

/* ---------- chiavi VAPID ---------- */
type Vapid = { pub: string; jwk: JsonWebKey };
export async function newVapid(): Promise<Vapid> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  return { pub: b64u(pub), jwk: await crypto.subtle.exportKey('jwk', kp.privateKey) };
}
async function vapidKeys(d: Deps): Promise<Vapid> {
  const { data } = await d.db.from('app_secrets').select('v').eq('k', 'vapid').maybeSingle();
  if (data?.v?.pub) return data.v;
  const v = await newVapid();
  await d.db.from('app_secrets').upsert({ k: 'vapid', v }, { onConflict: 'k', ignoreDuplicates: true });
  const { data: again } = await d.db.from('app_secrets').select('v').eq('k', 'vapid').maybeSingle();
  return again?.v?.pub ? again.v : v;
}
export async function vapidAuth(v: Vapid, endpoint: string, now: number) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SUB })));
  const key = await crypto.subtle.importKey('jwk', { ...v.jwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body)));
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${v.pub}`;
}

/* ---------- cifratura del messaggio (RFC 8291, aes128gcm) ---------- */
export async function encrypt(payload: Uint8Array, p256dh: string, auth: string, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const ua = unb64u(p256dh), sec = unb64u(auth);
  const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const as = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, kp.privateKey, 256));
  const prkKey = await hmac(sec, shared);
  const ikm = await hmac(prkKey, cat(enc.encode('WebPush: info\0'), ua, as, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const k = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, cat(payload, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return cat(salt, rs, new Uint8Array([as.length]), as, ct);
}

export async function sendPush(d: Deps, v: Vapid, s: { endpoint: string; p256dh: string; auth: string }, msg: unknown) {
  const body = await encrypt(enc.encode(JSON.stringify(msg)), s.p256dh, s.auth);
  const r = await d.fetch(s.endpoint, {
    method: 'POST', body,
    headers: { Authorization: await vapidAuth(v, s.endpoint, d.now()), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '14400', Urgency: 'normal' },
  });
  return r.status;
}

/* ---------- cosa c'è oggi ---------- */
const EVN: Record<string, string> = { tr: 'Allenamento di squadra', match: 'Partita', race: 'Gara' };
type Item = { t: string; done: boolean; st?: string };
const wdi = (date: string) => (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7;

// Il documento "sport" salva solo l'id (es. { id: 'palestra' }): il gruppo si ricava da lì.
const TEAM_IDS = ['calcio', 'basket', 'volley', 'ultimate', 'rugby', 'pallamano', 'squadra'];
export function sportGroup(sp: any): string {
  if (sp?.g) return sp.g;
  const id = sp?.id || '';
  if (id === 'tri' || id === 'palestra') return id;
  if (id === 'run' || id === 'trail') return 'corsa';
  return TEAM_IDS.includes(id) ? 'squadra' : '';
}

export function itemsFor(date: string, docs: Record<string, any>): Item[] {
  const sp = docs.sport || {}, grp = sportGroup(sp), tm = docs.plan?.tm, g = docs['g-' + date] || {}, day = docs[date];
  const gDone = (id: string) => !!(g.s?.[id]?.st || Object.keys(g.ex || {}).some(k => k.startsWith(id + ':')));
  const gSt = (id: string) => g.s?.[id]?.st || (g.st && !g.s ? g.st : '') || (Object.keys(g.ex || {}).some(k => k.startsWith(id + ':')) ? 'ok' : '');
  const teamMode = grp === 'squadra' || grp === 'tri' || grp === 'palestra' || sp.id === 'run';
  if (teamMode && tm && Array.isArray(tm.lib) && tm.lib.length) {
    const out: Item[] = [];
    let ev = tm.ev?.[date];
    if (!ev && grp === 'squadra') { const w = wdi(date); if (tm.wk?.md === w) ev = { k: 'match' }; else if (tm.wk?.tr?.includes(w)) ev = { k: 'tr' }; }
    if (ev && EVN[ev.k]) out.push({ t: EVN[ev.k] + (ev.t ? ' ' + ev.t : ''), done: !!day, st: day?.st || '' });
    for (const id of tm.days?.[date] || []) { const w = tm.lib.find((x: any) => x.id === id); if (w) out.push({ t: w.name || 'Seduta', done: gDone(id), st: gSt(id) }); }
    return out;
  }
  const a = docs.agenda?.d?.[date];
  if (!Array.isArray(a)) return [];
  return a.filter((x: any) => x && typeof x.t === 'string').map((x: any) => ({ t: x.t.slice(0, 80), done: x.k === 'g' ? gDone(String(x.id)) : !!day, st: x.k === 'g' ? (g.s?.[String(x.id)]?.st || g.st || '') : (day?.st || '') }));
}

export function localNow(now: number, tz: string) {
  let f: Intl.DateTimeFormat;
  try { f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  catch { f = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }); }
  const p = Object.fromEntries(f.formatToParts(new Date(now)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
const hm = (s: string) => { const m = /^(\d\d?):(\d\d)$/.exec(s || ''); return m ? +m[1] * 60 + +m[2] : -1; };
const due = (min: number, at: string, last: string | null, date: string) => { const a = hm(at); return a >= 0 && last !== date && min >= a && min < a + 120; };
const list = (a: Item[]) => a.map(x => x.t).join(' · ');

export function compose(kind: 'am' | 'pm', date: string, docs: Record<string, any>) {
  const it = itemsFor(date, docs), url = './';
  if (kind === 'am') {
    const rd = !docs['r-' + date];
    if (!it.length && !rd) return null;
    const body = it.length ? 'Oggi: ' + list(it) + (rd ? '\nCompila la readiness prima di allenarti.' : '') : 'Compila la readiness di oggi: bastano 20 secondi.';
    return { title: it.length ? 'Allenamento di oggi' : 'Buongiorno', body, url, tag: 'th-am' };
  }
  const left = it.filter(x => !x.done);
  if (!left.length) return null;
  return { title: 'Com\'è andata oggi?', body: 'Da registrare: ' + list(left) + '. Segna durata e fatica (RPE).', url, tag: 'th-pm' };
}

/* ---------- avviso all'allenatore: seduta registrata ---------- */
type DoneItem = { k: 'day' | 'g'; id?: string };
const fmtMin = (m: number) => m >= 60 ? `${Math.floor(m / 60)}h${String(Math.round(m % 60)).padStart(2, '0')}` : `${Math.round(m)}′`;
const num = (x: any) => typeof x === 'number' && isFinite(x) && x > 0 ? x : 0;
const nfIt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const dayIt = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

export function doneLines(date: string, items: DoneItem[], docs: Record<string, any>) {
  const out: { key: string; t: string }[] = [], ag = docs.agenda?.d?.[date] || [], g = docs['g-' + date] || {}, l = docs[date];
  const libName = (id: string) => docs.plan?.tm?.lib?.find?.((x: any) => x.id === id)?.name || docs.plan?.str?.lib?.find?.((x: any) => x.id === id)?.name
    || ag.find((x: any) => x?.k === 'g' && String(x.id) === id)?.t;
  const seen = new Set<string>();
  for (const it of (Array.isArray(items) ? items : []).slice(0, 10)) {
    const id = typeof it?.id === 'string' ? it.id.slice(0, 40) : '', key = `${date}|${it?.k}|${id}`;
    if (seen.has(key)) continue; seen.add(key);
    if (it?.k === 'day') {
      if (!l || l.st !== 'ok') continue;
      const p: string[] = [];
      let name: string;
      if (EVN[l.k]) { name = EVN[l.k]; if (num(l.min)) p.push(fmtMin(l.min)); }
      else {
        name = String(ag.find((x: any) => x?.k === 'day')?.t || 'Uscita').replace(/ · [\d.,]+ km$/, '');
        if (num(l.km)) p.push(nfIt(l.km) + ' km'); if (num(l.dp)) p.push(Math.round(l.dp) + ' m D+'); if (num(l.tm)) p.push(fmtMin(l.tm));
      }
      if (num(l.rpe)) p.push('RPE ' + l.rpe);
      out.push({ key, t: [name, ...p].join(' · ') });
    } else if (it?.k === 'g' && id) {
      const x = g.s?.[id];
      if (!x || x.st !== 'ok') continue;
      const p: string[] = [];
      if (num(x.dist)) p.push(x.dist >= 100 ? Math.round(x.dist) + ' m' : nfIt(x.dist) + ' km');
      if (num(x.min)) p.push(fmtMin(x.min)); if (num(x.rpe)) p.push('RPE ' + x.rpe);
      out.push({ key, t: [String(libName(id) || 'Seduta').slice(0, 60), ...p].join(' · ') });
    } else if (it?.k === 'g') {
      if (g.st !== 'ok') continue;
      const n = ag.filter((x: any) => x?.k === 'g').map((x: any) => x.t).join(' + ') || 'Palestra';
      out.push({ key, t: [n.slice(0, 80), ...(num(g.rpe) ? ['RPE ' + g.rpe] : [])].join(' · ') });
    }
  }
  return out;
}

async function done(d: Deps, uid: string, b: any) {
  const date = typeof b.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(b.date) ? b.date : '';
  if (!date) throw Object.assign(new Error('data'), { code: 'bad_request' });
  const { data: me, error: pe } = await d.db.from('profiles').select('name,coach_id').eq('id', uid).maybeSingle();
  if (pe) { console.log('done: profilo non leggibile', pe.message); return { sent: 0, reason: 'profile_error', detail: String(pe.message || '').slice(0, 160) }; }
  if (!me) { console.log('done: profilo assente', uid.slice(0, 8)); return { sent: 0, reason: 'no_profile', detail: uid.slice(0, 8) }; }
  if (!me.coach_id) { console.log('done: senza allenatore', uid.slice(0, 8)); return { sent: 0, reason: 'no_coach', detail: uid.slice(0, 8) }; }
  const { data: rows } = await d.db.from('docs').select('id,data').eq('owner', uid).in('id', ['plan', 'agenda', date, 'g-' + date]);
  const docs = Object.fromEntries((rows || []).map((x: any) => [x.id, x.data]));
  const fresh: string[] = [];
  for (const ln of doneLines(date, b.items, docs)) {
    const { error } = await d.db.from('push_sent').insert({ k: uid + '|' + ln.key });
    if (error && error.code === '23505') continue; // già avvisato
    fresh.push(ln.t);
  }
  if (!fresh.length) return { sent: 0, reason: 'nothing_new' };
  const { data: subs } = await d.db.from('push_subs').select('*').eq('user_id', me.coach_id);
  const on = (subs || []).filter((s: any) => s.done_on !== false);
  if (!on.length) return { sent: 0, reason: 'coach_off' };
  const today = localNow(d.now(), on[0].tz || 'Europe/Rome').date;
  const who = String(me.name || 'Un atleta').slice(0, 40);
  const msg = {
    title: `${who} ha ${fresh.length > 1 ? 'completato ' + fresh.length + ' sedute' : 'completato la seduta'}`,
    body: fresh.join('\n') + (date === today ? '' : `\n(${dayIt(date)})`),
    url: './?a=' + encodeURIComponent(uid), tag: 'th-done-' + uid + '-' + date,
  };
  const v = await vapidKeys(d);
  let sent = 0;
  for (const s of on) {
    const st = await sendPush(d, v, s, msg).catch(() => 0);
    if (st === 404 || st === 410) await d.db.from('push_subs').delete().eq('endpoint', s.endpoint);
    else if (st >= 200 && st < 300) sent++;
  }
  return { sent };
}

/* ---------- riepilogo settimanale all'allenatore (lunedì mattina) ---------- */
const addDay = (date: string, n: number) => new Date(Date.parse(date + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const shortD = (date: string) => new Date(date + 'T12:00:00Z').toLocaleDateString('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export function weekIds(mon: string) { const ds = [...Array(7)].map((_, i) => addDay(mon, i)); return { ds, ids: ['sport', 'plan', 'agenda', ...ds, ...ds.map(x => 'g-' + x), ...ds.map(x => 'r-' + x)] }; }
export function athleteWeek(ds: string[], docs: Record<string, any>) {
  let plan = 0, done = 0, skip = 0, red = 0, ill = false, act = 0, hard = 0;
  for (const d of ds) {
    for (const it of itemsFor(d, docs)) { plan++; if (it.st === 'ok' || it.st === 'part') done++; else if (it.st === 'skip') skip++; }
    const l = docs[d]; if (l && l.st && l.st !== 'skip') { act++; if (+l.rpe >= 9) hard++; }
    for (const x of Object.values(docs['g-' + d]?.s || {}) as any[]) if (x?.st === 'ok') { act++; if (+x.rpe >= 9) hard++; }
    if (docs['g-' + d]?.st === 'ok') act++;
    const r = docs['r-' + d]; if (r?.lv === 'rosso') red++; if ((r?.ctx || []).includes('ill')) ill = true;
  }
  return { plan, done, skip, red, ill, act, hard };
}
export function weekMsg(mon: string, rows: { name: string; w: ReturnType<typeof athleteWeek> }[]) {
  if (!rows.length) return null;
  const ok: string[] = [], warn: string[] = [];
  for (const { name, w } of rows) {
    const p: string[] = [];
    if (w.plan) { if (w.done / w.plan < 0.7) p.push(`${w.done}/${w.plan} sedute`); }
    else if (!w.act) p.push('nessuna attività');
    if (w.ill) p.push('malattia'); if (w.red) p.push(`readiness rossa ${w.red === 1 ? '1 giorno' : w.red + ' giorni'}`);
    if (w.hard >= 2) p.push(`${w.hard} sedute a RPE ≥ 9`);
    if (p.length) warn.push(`${name}: ${p.join(' · ')}`); else ok.push(name);
  }
  const sun = addDay(mon, 6);
  const body = [ok.length ? `In linea (${ok.length}): ${ok.slice(0, 6).join(', ')}${ok.length > 6 ? '…' : ''}` : '', ...(warn.length ? ['Da seguire:', ...warn.slice(0, 6).map(x => '• ' + x), ...(warn.length > 6 ? [`…e altri ${warn.length - 6}`] : [])] : ['Nessuno da seguire: tutti in linea.'])].filter(Boolean).join('\n');
  return { title: `Settimana ${shortD(mon)} – ${shortD(sun)} · ${rows.length} ${rows.length === 1 ? 'atleta' : 'atleti'}`, body, url: './', tag: 'th-week-' + mon };
}
async function weekFor(d: Deps, coach: string, today: string) {
  const mon = addDay(today, -((wdi(today)) + 7)), { ds, ids } = weekIds(mon);
  const { data: ath } = await d.db.from('profiles').select('id,name').eq('coach_id', coach);
  if (!ath?.length) return null;
  const { data: rows } = await d.db.from('docs').select('owner,id,data').in('owner', ath.map((a: any) => a.id)).in('id', ids);
  const by = new Map<string, Record<string, any>>();
  for (const r of rows || []) { if (!by.has(r.owner)) by.set(r.owner, {}); by.get(r.owner)![r.id] = r.data; }
  return weekMsg(mon, ath.map((a: any) => ({ name: String(a.name || 'Atleta').split(' ')[0].slice(0, 30), w: athleteWeek(ds, by.get(a.id) || {}) })).sort((x: any, y: any) => x.name.localeCompare(y.name)));
}
async function weekPrefOff(d: Deps, uid: string) { const { data } = await d.db.from('docs').select('data').eq('owner', uid).eq('id', 'ntpref').maybeSingle(); return data?.data?.week === false; }
/* ---------- commento sulla giornata: avviso all'altra parte ---------- */
async function comment(d: Deps, uid: string, b: any) {
  const date = typeof b.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(b.date) ? b.date : '';
  const owner = typeof b.owner === 'string' ? b.owner : '';
  const t = String(b.t || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!date || !owner || !t) throw Object.assign(new Error('dati'), { code: 'bad_request' });
  const { data: ath } = await d.db.from('profiles').select('id,name,coach_id').eq('id', owner).maybeSingle();
  if (!ath) throw Object.assign(new Error('atleta'), { code: 'bad_request' });
  let to: string, title: string, url: string;
  if (uid === owner) {
    if (!ath.coach_id) return { sent: 0, reason: 'no_coach' };
    to = ath.coach_id; title = `${String(ath.name || 'Un atleta').slice(0, 40)} ha scritto un commento`; url = './?a=' + encodeURIComponent(owner) + '&d=' + date;
  } else if (ath.coach_id === uid) {
    to = owner; title = 'Commento del tuo allenatore'; url = './?d=' + date;
  } else return fail('forbidden', 403) as any;
  // il commento deve esistere davvero nel documento della giornata
  const { data: doc } = await d.db.from('docs').select('data').eq('owner', owner).eq('id', 'c-' + date).maybeSingle();
  const m = Array.isArray(doc?.data?.m) ? doc.data.m : [];
  const last = m.slice(-3).find((x: any) => typeof x?.t === 'string' && x.t.replace(/\s+/g, ' ').trim().slice(0, 160) === t && x.w === (uid === owner ? 'a' : 'c'));
  if (!last) return { sent: 0, reason: 'not_found' };
  const { data: subs } = await d.db.from('push_subs').select('*').eq('user_id', to);
  if (!subs?.length) return { sent: 0, reason: 'no_subscription' };
  const today = localNow(d.now(), subs[0].tz || 'Europe/Rome').date;
  const msg = { title, body: (date === today ? 'Oggi' : dayIt(date).replace(/^./, c => c.toUpperCase())) + ': ' + t, url, tag: 'th-cm-' + owner + '-' + date };
  const v = await vapidKeys(d); let sent = 0;
  for (const s of subs) {
    const st = await sendPush(d, v, s, msg).catch(() => 0);
    if (st === 404 || st === 410) await d.db.from('push_subs').delete().eq('endpoint', s.endpoint);
    else if (st >= 200 && st < 300) sent++;
  }
  return { sent };
}
async function cron(d: Deps) {
  const { data: subs, error } = await d.db.from('push_subs').select('*');
  if (error) throw Object.assign(new Error(error.message), { code: 'db_error' });
  const v = await vapidKeys(d), now = d.now(), cache = new Map<string, Record<string, any>>();
  let sent = 0, gone = 0;
  const uids = [...new Set((subs || []).map((s: any) => s.user_id))];
  const { data: cs } = uids.length ? await d.db.from('profiles').select('id').eq('role', 'coach').in('id', uids) : { data: [] };
  const coaches = new Set((cs || []).map((x: any) => x.id)), weekDone = new Set<string>(), weekMsgs = new Map<string, any>(), weekSentTo = new Set<string>();
  for (const s of subs || []) {
    const L = localNow(now, s.tz || 'Europe/Rome');
    if (wdi(L.date) === 0 && coaches.has(s.user_id) && L.min >= Math.max(0, hm(s.am)) && L.min < Math.max(0, hm(s.am)) + 180) {
      const wk = 'week|' + s.user_id + '|' + L.date;
      if (!weekDone.has(wk) && !(await weekPrefOff(d, s.user_id))) {
        const { error: e2 } = await d.db.from('push_sent').insert({ k: wk });
        weekDone.add(wk);
        if (!e2) { weekMsgs.set(s.user_id, weekMsgs.get(s.user_id) ?? await weekFor(d, s.user_id, L.date)); }
      }
      const wm = weekMsgs.get(s.user_id);
      if (wm && weekSentTo.has(s.user_id + '|' + s.endpoint) === false) {
        weekSentTo.add(s.user_id + '|' + s.endpoint);
        const st = await sendPush(d, v, s, wm).catch(() => 0);
        if (st === 404 || st === 410) { await d.db.from('push_subs').delete().eq('endpoint', s.endpoint); gone++; continue; }
        if (st >= 200 && st < 300) sent++;
      }
    }
    const kinds: ('am' | 'pm')[] = [];
    if (s.am_on !== false && due(L.min, s.am, s.last_am, L.date)) kinds.push('am');
    if (s.pm_on !== false && due(L.min, s.pm, s.last_pm, L.date)) kinds.push('pm');
    if (!kinds.length) continue;
    const ck = s.user_id + '|' + L.date;
    if (!cache.has(ck)) {
      const ids = ['sport', 'plan', 'agenda', L.date, 'g-' + L.date, 'r-' + L.date];
      const { data } = await d.db.from('docs').select('id,data').eq('owner', s.user_id).in('id', ids);
      cache.set(ck, Object.fromEntries((data || []).map((x: any) => [x.id, x.data])));
    }
    const docs = cache.get(ck)!, upd: Record<string, string> = {};
    for (const k of kinds) {
      upd['last_' + k] = L.date;
      const m = compose(k, L.date, docs);
      if (!m) continue;
      const st = await sendPush(d, v, s, m).catch(() => 0);
      if (st === 404 || st === 410) { await d.db.from('push_subs').delete().eq('endpoint', s.endpoint); gone++; break; }
      if (st >= 200 && st < 300) sent++;
    }
    await d.db.from('push_subs').update(upd).eq('endpoint', s.endpoint);
  }
  await d.db.from('push_sent').delete().lt('at', new Date(now - 30 * 864e5).toISOString()).then(() => 0, () => 0);
  return { checked: (subs || []).length, sent, gone };
}

export async function handle(req: Request, d: Deps, uid: string | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const b = await req.json().catch(() => ({}));
  try {
    switch (b.action) {
      case 'vapid': return json({ key: (await vapidKeys(d)).pub });
      case 'test': {
        if (!uid) return fail('unauthorized', 401);
        const { data: subs } = await d.db.from('push_subs').select('*').eq('user_id', uid);
        if (!subs?.length) return fail('no_subscription', 404);
        const v = await vapidKeys(d);
        let ok = 0;
        for (const s of subs) {
          const st = await sendPush(d, v, s, { title: 'Threshold', body: 'Promemoria attivi: riceverai qui le sedute del giorno.', url: './', tag: 'th-test' }).catch(() => 0);
          if (st === 404 || st === 410) await d.db.from('push_subs').delete().eq('endpoint', s.endpoint);
          else if (st >= 200 && st < 300) ok++;
        }
        return ok ? json({ sent: ok }) : fail('push_failed', 502);
      }
      case 'done': if (!uid) return fail('unauthorized', 401); return json(await done(d, uid, b));
      case 'cron': return json(await cron(d));
      case 'comment': { if (!uid) return fail('unauthorized', 401); const r: any = await comment(d, uid, b); return r instanceof Response ? r : json(r); }
      case 'week': {
        if (!uid) return fail('unauthorized', 401);
        const { data: subs } = await d.db.from('push_subs').select('*').eq('user_id', uid);
        if (!subs?.length) return fail('no_subscription', 404);
        const m = await weekFor(d, uid, localNow(d.now(), subs[0].tz || 'Europe/Rome').date);
        if (!m) return json({ sent: 0, reason: 'no_athletes' });
        const v = await vapidKeys(d); let sent = 0;
        for (const s of subs) { const st = await sendPush(d, v, s, m).catch(() => 0); if (st >= 200 && st < 300) sent++; }
        return json({ sent, msg: m });
      }
      default: return fail('bad_request');
    }
  } catch (e: any) {
    return fail(e?.code || 'notify_error', 500, String(e?.message || ''));
  }
}

if (typeof Deno !== 'undefined' && (Deno as any).serve && !(globalThis as any).__OE_TEST__) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    const env = (k: string) => Deno.env.get(k);
    const db = createClient(env('SUPABASE_URL')!, serviceKey(env)!, { auth: { persistSession: false } });
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    let uid: string | null = null;
    if (jwt && jwt.split('.').length === 3) { const { data } = await db.auth.getUser(jwt).catch(() => ({ data: null as any })); uid = data?.user?.id ?? null; }
    return handle(req, { fetch, db, now: Date.now, env }, uid);
  });
}
