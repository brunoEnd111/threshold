// Performance Hub · funzione "strava" (Supabase Edge Function)
// Custodisce il Client Secret di Strava e i token degli utenti; l'app non li vede mai.
// Segreti richiesti (Edge Functions → Secrets): STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET
// Azioni (POST, corpo JSON): status · exchange {code, scope} · activities {after, before} · gear · disconnect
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

function serviceKey(env: Deps['env']) {
  const k = env('SUPABASE_SERVICE_ROLE_KEY');
  if (k) return k;
  try { const s = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}'); return s.default || Object.values(s)[0]; } catch { return undefined; }
}

async function stravaToken(d: Deps, body: Record<string, string>) {
  const r = await d.fetch('https://www.strava.com/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ client_id: d.env('STRAVA_CLIENT_ID'), client_secret: d.env('STRAVA_CLIENT_SECRET'), ...body }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw Object.assign(new Error(j.message || 'token'), { code: r.status === 400 || r.status === 401 ? 'strava_auth' : 'strava_error' });
  return j;
}

async function validToken(d: Deps, uid: string) {
  const { data: t, error } = await d.db.from('strava_tokens').select('*').eq('user_id', uid).maybeSingle();
  if (error) throw Object.assign(new Error(error.message), { code: 'db_error' });
  if (!t) throw Object.assign(new Error('not connected'), { code: 'strava_not_connected' });
  if (+t.expires_at > d.now() / 1000 + 120) return t.access_token as string;
  try {
    const n = await stravaToken(d, { grant_type: 'refresh_token', refresh_token: t.refresh_token });
    await d.db.from('strava_tokens').update({ access_token: n.access_token, refresh_token: n.refresh_token, expires_at: n.expires_at, updated_at: new Date(d.now()).toISOString() }).eq('user_id', uid);
    return n.access_token as string;
  } catch (e: any) {
    if (e.code === 'strava_auth') { await d.db.from('strava_tokens').delete().eq('user_id', uid); throw Object.assign(new Error('reauth'), { code: 'strava_needs_reauth' }); }
    throw e;
  }
}

async function stravaGet(d: Deps, token: string, path: string) {
  const r = await d.fetch('https://www.strava.com/api/v3' + path, { headers: { Authorization: 'Bearer ' + token } });
  if (r.status === 401) throw Object.assign(new Error('unauthorized'), { code: 'strava_needs_reauth' });
  if (r.status === 429) throw Object.assign(new Error('rate limit'), { code: 'strava_rate_limit' });
  if (!r.ok) throw Object.assign(new Error('strava ' + r.status), { code: 'strava_error' });
  return r.json();
}

export async function handle(req: Request, d: Deps, uid: string | null): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return fail('method', 405);
  if (!uid) return fail('unauthorized', 401);
  if (!d.env('STRAVA_CLIENT_ID') || !d.env('STRAVA_CLIENT_SECRET')) return fail('strava_not_configured', 500, 'Mancano STRAVA_CLIENT_ID / STRAVA_CLIENT_SECRET');
  const b = await req.json().catch(() => ({}));
  try {
    switch (b.action) {
      case 'status': {
        const { data } = await d.db.from('strava_tokens').select('athlete_name,scope').eq('user_id', uid).maybeSingle();
        return json({ connected: !!data, name: data?.athlete_name || null, scope: data?.scope || null, client_id: d.env('STRAVA_CLIENT_ID') });
      }
      case 'exchange': {
        if (typeof b.code !== 'string' || !b.code) return fail('bad_request');
        const t = await stravaToken(d, { grant_type: 'authorization_code', code: b.code });
        const name = [t.athlete?.firstname, t.athlete?.lastname].filter(Boolean).join(' ') || null;
        const { error } = await d.db.from('strava_tokens').upsert({
          user_id: uid, athlete_id: t.athlete?.id ?? null, athlete_name: name, access_token: t.access_token,
          refresh_token: t.refresh_token, expires_at: t.expires_at, scope: typeof b.scope === 'string' ? b.scope.slice(0, 200) : null,
          updated_at: new Date(d.now()).toISOString(),
        });
        if (error) throw Object.assign(new Error(error.message), { code: 'db_error' });
        return json({ connected: true, name });
      }
      case 'activities': {
        const after = Math.floor(+b.after), before = Math.floor(+b.before);
        if (!(after > 0 && before > after && before - after <= 40 * 86400)) return fail('bad_request');
        const tk = await validToken(d, uid);
        const list = await stravaGet(d, tk, `/athlete/activities?after=${after}&before=${before}&per_page=50`);
        return json({ activities: Array.isArray(list) ? list : [] });
      }
      case 'gear': {
        const tk = await validToken(d, uid);
        const a = await stravaGet(d, tk, '/athlete');
        const gear = (Array.isArray(a?.shoes) ? a.shoes : []).map((s: any) => ({ id: s.id, name: s.name || s.nickname, distance: s.distance, retired: !!s.retired, primary: !!s.primary }));
        return json({ gear });
      }
      case 'disconnect': {
        const { data: t } = await d.db.from('strava_tokens').select('access_token').eq('user_id', uid).maybeSingle();
        if (t?.access_token) await d.fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', headers: { Authorization: 'Bearer ' + t.access_token } }).catch(() => {});
        await d.db.from('strava_tokens').delete().eq('user_id', uid);
        return json({ connected: false });
      }
      default: return fail('bad_request');
    }
  } catch (e: any) {
    const code = e?.code || 'strava_error';
    return fail(code, code === 'strava_not_connected' || code === 'strava_needs_reauth' ? 409 : code === 'strava_rate_limit' ? 429 : 502, String(e?.message || ''));
  }
}

if (typeof Deno !== 'undefined' && (Deno as any).serve && !(globalThis as any).__OE_TEST__) {
  Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    const env = (k: string) => Deno.env.get(k);
    const db = createClient(env('SUPABASE_URL')!, serviceKey(env)!, { auth: { persistSession: false } });
    const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    let uid: string | null = null;
    if (jwt) { const { data } = await db.auth.getUser(jwt); uid = data?.user?.id ?? null; }
    return handle(req, { fetch, db, now: Date.now, env }, uid);
  });
}
