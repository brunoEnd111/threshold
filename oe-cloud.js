/* Threshold · versione web
   Accesso con email (Supabase), ruoli allenatore/atleta, pannello allenatore,
   archivio sincronizzato. Espone all'app la stessa interfaccia dell'archivio di Claude
   (claude.use('db') → collection → onSnapshot / doc().set / doc().delete). */
(function(){
'use strict';
const CFG=window.OE_CONFIG||{};
if(!CFG.url||!CFG.key||!window.supabase){console.warn('Threshold: configurazione Supabase mancante, uso solo il browser');return}
const sb=window.supabase.createClient(CFG.url,CFG.key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
window.OE_SB=sb;
const OE=window.OE={locked:false,viewing:null,role:null,me:null,profile:null};
const qs=new URLSearchParams(location.search);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const pd=s=>{const[a,b,c]=s.split('-').map(Number);return new Date(a,b-1,c)};
const shD=(d,n)=>{const x=pd(d);x.setDate(x.getDate()+n);return ymd(x)};
const dBetween=(a,b)=>Math.round((pd(b)-pd(a))/864e5);
const today=()=>ymd(new Date());
const nf=(v,d=1)=>(+v||0).toLocaleString('it-IT',{maximumFractionDigits:d});
const fdate=(d,o)=>pd(d).toLocaleDateString('it-IT',o||{day:'numeric',month:'short'});
const appURL=()=>location.origin+location.pathname;
const go=q=>{location.href=appURL()+(q?'?'+q:'')};

/* invito nel link: lo ricordo fino all'accesso */
const inv=qs.get('invito');if(inv){try{localStorage.setItem('oe-invito',inv.toUpperCase())}catch(e){}history.replaceState(null,'',appURL()+(qs.get('a')?'?a='+qs.get('a'):''))}
const pendingInvite=()=>{try{return localStorage.getItem('oe-invito')}catch(e){return null}};

/* ---------- stile ---------- */
const css=document.createElement('style');
css.textContent=`
.oe-scr{position:fixed;inset:0;z-index:40;overflow:auto;background:var(--bg)}
.oe-hero{background:linear-gradient(180deg,#141516b0,#141516e0),url("bg-home.jpg") center 42%/cover,#2e3034;color:#fff;padding:clamp(28px,6vw,64px) max(5vw,16px)}
.oe-hero h1{font-size:clamp(36px,7vw,60px);margin:0}.oe-hero p{color:#e4e4e1;margin:8px 0 0;max-width:60ch}
.oe-box{max-width:460px;margin:0 auto;padding:24px max(5vw,16px) 48px;display:grid;gap:14px}
.oe-box form{display:grid;gap:12px}.oe-box label{display:grid;gap:4px}
.oe-tabs{display:flex;gap:6px}.oe-tabs button[aria-pressed=true]{background:var(--cyp);border-color:var(--cyp);color:var(--on)}
.oe-msg{min-height:1.4em}.oe-msg.err{color:var(--miss);font-weight:600}
.oe-link{background:none;border:none;padding:0;min-height:0;text-decoration:underline;color:inherit;cursor:pointer;justify-self:start}
.oe-fab{position:fixed;right:calc(10px + env(safe-area-inset-right));top:calc(7px + env(safe-area-inset-top));z-index:38;display:flex;gap:8px;align-items:center}
.oe-coach>.oe-fab{position:absolute}
.oe-fab>button{all:unset;box-sizing:border-box;cursor:pointer;height:36px;padding:0 13px;border-radius:999px;font:600 14px/36px system-ui,sans-serif;white-space:nowrap;background:#2c2d31;color:#fff;box-shadow:0 0 0 1px #ffffff22}
.oe-fab>button:focus-visible{outline:2px solid var(--cyp);outline-offset:2px}
.oe-fab>button:hover{background:#3a3b40}.oe-fab>.who,.oe-fab>.who:hover{background:var(--cyp);color:var(--on);width:36px;padding:0;text-align:center;font-weight:700;font-size:15px;box-shadow:none}
.oe-panel{position:fixed;right:calc(10px + env(safe-area-inset-right));top:calc(52px + env(safe-area-inset-top));z-index:39;width:min(360px,calc(100vw - 20px));background:var(--bg);border:1px solid var(--line);border-radius:16px;padding:16px;display:grid;gap:12px;box-shadow:0 10px 40px #0006;max-height:calc(100vh - 140px);max-height:calc(100dvh - 140px - env(safe-area-inset-top) - env(safe-area-inset-bottom));overflow:auto;overscroll-behavior:contain}
html.oe-fab-on .top .wrap{padding-right:46px}html.oe-back-on .top .wrap{padding-right:150px}
html.oe-fab-on .oe-ch{padding-right:calc(max(5vw,16px) + 48px)}
@media(max-width:760px){html.oe-back-on .top .wrap{padding-right:142px}}
.oe-panel h3{margin:0}.oe-panel .row2{display:flex;gap:8px;flex-wrap:wrap}
.oe-coach{position:fixed;inset:0;z-index:35;overflow:auto;background:var(--bg)}
.oe-ch{background:#1b1c1f;color:#fff;padding:18px max(5vw,16px);display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.oe-ch h1{font-size:28px;margin:0}.oe-ch .hint{color:#c9c9c4}
.oe-cw[hidden]{display:none}.oe-cw{max-width:1200px;margin:0 auto;padding:20px max(5vw,16px) 90px;display:grid;gap:18px}
.oe-inv{border:1px solid var(--line);border-radius:14px;padding:16px;display:grid;gap:10px}
.oe-code{font:700 30px/1 ui-monospace,monospace;letter-spacing:.14em;color:var(--cyp)}
.oe-sum{display:flex;gap:10px;flex-wrap:wrap}.oe-sum span{border:1px solid var(--line);border-radius:999px;padding:4px 12px;font-size:14px}
.oe-tools{display:flex;gap:10px;flex-wrap:wrap;align-items:end}.oe-tools label{display:grid;gap:4px;font-size:13px;color:var(--mut)}
.oe-list{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(min(100%,340px),1fr))}
.oe-ath{border:1px solid var(--line);border-radius:14px;padding:14px;display:grid;gap:8px;align-content:start}
.oe-ath.warn{border-color:var(--line);box-shadow:inset 4px 0 0 var(--miss,#e5244a)}
.oe-ath h3{margin:0;font-size:20px}.oe-ath .top2{display:flex;justify-content:space-between;gap:8px;align-items:start}
.oe-bar{height:8px;border-radius:99px;background:var(--card);overflow:hidden}.oe-bar i{display:block;height:100%;background:var(--cyp)}
.oe-flags{display:flex;gap:6px;flex-wrap:wrap}.oe-flags span{font-size:12.5px;font-weight:700;border-radius:999px;padding:3px 9px;background:var(--card)}
.oe-st{font-size:14.5px;font-weight:650;line-height:1.35;display:flex;gap:8px;align-items:baseline}.oe-st::before{content:'';flex:none;width:9px;height:9px;border-radius:50%;background:var(--mut,#999);transform:translateY(-1px)}.oe-st.g::before{background:#1aa36a}.oe-st.y::before{background:#e0a100}.oe-st.r::before{background:#e0244f}.oe-st.b::before{background:#3d7bf0}.oe-st.r{color:light-dark(#b3123a,#ff8aa3)}.oe-st.n{color:var(--mut);font-weight:600}
.oe-flags .r{background:light-dark(#fde3e8,#3a1219);color:light-dark(#b3123a,#ff8aa3)}.oe-flags .y{background:light-dark(#fdf1d6,#33270b);color:light-dark(#8a5d00,#f3c656)}.oe-flags .g{background:light-dark(#dcf5e8,#0f3324);color:light-dark(#0b7a46,#5fe0a3)}
.oe-grp{border:1px dashed var(--g3,#c6c7c9);border-radius:14px;padding:12px 14px;display:grid;gap:14px;margin-bottom:16px}.oe-grp[open]{border:2px solid var(--cyp,#c9901c);padding:16px}
.oe-grp>summary{list-style:none;cursor:pointer;display:flex;align-items:center;gap:12px}.oe-grp>summary::-webkit-details-marker{display:none}.oe-grp>summary>span:nth-child(2){display:grid;gap:1px;flex:1}
.oe-grp>summary::after{content:"›";font-size:22px;color:var(--mut);transform:rotate(90deg);width:22px;height:22px;display:grid;place-items:center;flex:none}.oe-grp[open]>summary::after{transform:rotate(-90deg)}.oe-gi{font-size:20px}
.oe-moh{display:flex;align-items:center;gap:8px;margin:4px 0 8px}.oe-moh b{font-size:18px;text-transform:capitalize;min-width:9em;text-align:center}.oe-moh button{min-height:36px;padding:4px 12px}
.oe-mol{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:13px;color:var(--mut,#666);margin-bottom:10px}.oe-mol span{display:inline-flex;align-items:center;gap:6px}.oe-mol .mc{width:14px;height:14px;cursor:default}
.oe-mos{overflow-x:auto;border:1px solid var(--line,#ddd);border-radius:12px;background:var(--card,#fff)}
.oe-mot{border-collapse:separate;border-spacing:0;font-size:12px;width:max-content}.oe-mot th,.oe-mot td{padding:3px 2px;text-align:center;border:0}
.oe-mot thead th{font-weight:600;color:var(--mut,#666);line-height:1.1;padding-top:8px}.oe-mot thead th span{display:block;font-size:10px;font-weight:500}
.oe-mot th[scope=row],.oe-mot thead th:first-child{position:sticky;left:0;z-index:1;background:var(--card,#fff);text-align:left;padding-left:10px;box-shadow:1px 0 0 var(--line,#ddd)}
.oe-mot .oe-mon{all:unset;cursor:pointer;font-weight:650;font-size:13.5px;max-width:9.5em;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.oe-mot .oe-mon:hover{text-decoration:underline}
.oe-mot .we{background:light-dark(#f4f3f0,#1c1d20)}.oe-mot thead .td{color:var(--ink,#111)}.oe-mot td.td .mc{outline:2px solid var(--ink,#111);outline-offset:1px}
.oe-mot td.pc{padding:0 10px;white-space:nowrap;text-align:right}.oe-mot td.pc b{display:block;font-size:13px}.oe-mot td.pc .hint{font-size:11px}
.mc{all:unset;box-sizing:border-box;display:block;width:20px;height:20px;border-radius:5px;background:light-dark(#ecebe8,#2a2b2f);cursor:pointer;position:relative}
.mc.ok{background:#1aa36a}.mc.pt{background:repeating-linear-gradient(45deg,#1aa36a 0 3px,light-dark(#bfe8d3,#24573f) 3px 6px)}.mc.sk{background:#e0a11b}
.mc.ms{background:light-dark(#fff,#141516);box-shadow:inset 0 0 0 2px #e5484d}.mc.pl{background:light-dark(#fff,#141516);box-shadow:inset 0 0 0 1.5px var(--mut,#999)}
.mc.red::after{content:'';position:absolute;right:-3px;top:-3px;width:8px;height:8px;border-radius:50%;background:#e5484d;box-shadow:0 0 0 2px var(--card,#fff)}
.oe-mol .mc.red{background:light-dark(#ecebe8,#2a2b2f)}
.mc:focus-visible{outline:2px solid var(--ink,#111);outline-offset:2px}
.oe-srch{display:flex;gap:8px}.oe-srch input{flex:1;min-width:0}.oe-srch button{flex:none}.oe-srch button.on{background:var(--g9,#232427);color:#fff;border-color:var(--g9,#232427)}
.oe-tools[hidden]{display:none}#oe-ntb{min-width:44px;padding-left:10px;padding-right:10px}.oe-gh{display:flex;justify-content:space-between;gap:12px;align-items:start;flex-wrap:wrap}
#oe-gb{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))}.oe-gf{border:1px solid var(--line,#ddd);border-radius:12px;padding:14px;display:grid;gap:10px;align-content:start}.oe-gf h3{margin:0}
.oe-ck{display:flex;gap:6px;align-items:center;font-size:14px;font-weight:500;white-space:nowrap}.oe-ck input{width:18px;height:18px;min-height:0}
.oe-sp{margin-top:6px}.oe-sp select{min-height:34px;padding:4px 8px;font-size:14px}.oe-sp select.need{border-color:#ffd23f;box-shadow:0 0 0 1px #ffd23f}
.oe-acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.oe-acts select{flex:1;min-width:150px;width:auto}
.oe-empty{border:2px dashed var(--line);border-radius:14px;padding:24px;text-align:center}
@media print{.oe-fab,.oe-panel{display:none}}
`;
document.head.appendChild(css);

/* ---------- schermata di accesso ---------- */
let gateOk,gate=new Promise(r=>gateOk=r);
function authScreen(){
  const el=document.createElement('section');el.className='oe-scr';el.id='oe-auth';
  const invTxt=pendingInvite()?`<p class="hint">Hai un invito del tuo allenatore (codice <b>${esc(pendingInvite())}</b>): crea l'account o accedi, il collegamento è automatico.</p>`:'';
  el.innerHTML=`<div class="oe-hero"><h1>Threshold</h1><p>Il diario di preparazione per corsa e ultra trail: piano, uscite, readiness, zone, alimentazione e scarpe. Per atleti e allenatori.</p></div>
  <div class="oe-box">${invTxt}
    <div class="oe-tabs" role="group" aria-label="Accesso"><button type="button" data-m="in" aria-pressed="true">Accedi</button><button type="button" data-m="up" aria-pressed="false">Crea account</button></div>
    <form id="oe-f" autocomplete="on">
      <label id="oe-nl" hidden>Nome e cognome<input id="oe-n" autocomplete="name" maxlength="60"></label>
      <fieldset id="oe-rl" hidden style="border:none;padding:0;margin:0;display:flex;gap:18px;flex-wrap:wrap"><legend class="hint" style="padding:0;margin-bottom:6px">Sono</legend>
        <label style="display:flex;gap:8px;align-items:center"><input type="radio" name="oe-r" value="athlete" checked style="width:20px;height:20px;min-height:0;accent-color:var(--cyp)">Atleta</label>
        <label style="display:flex;gap:8px;align-items:center"><input type="radio" name="oe-r" value="coach" style="width:20px;height:20px;min-height:0;accent-color:var(--cyp)">Allenatore</label></fieldset>
      <label>Email<input id="oe-e" type="email" autocomplete="email" required></label>
      <label id="oe-pl">Password<input id="oe-p" type="password" autocomplete="current-password" minlength="6" required></label>
      <button class="pri" id="oe-go">Accedi</button>
      <p class="oe-msg" id="oe-m" role="status"></p>
      <button type="button" class="oe-link" id="oe-fg">Password dimenticata?</button>
    </form>
  </div>`;
  document.body.appendChild(el);
  let m='in';const $=s=>el.querySelector(s),msg=(t,e)=>{const x=$('#oe-m');x.textContent=t;x.classList.toggle('err',!!e)};
  const setM=v=>{m=v;el.querySelectorAll('[data-m]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===v));$('#oe-nl').hidden=v!=='up';$('#oe-rl').hidden=v!=='up'||!!pendingInvite();$('#oe-n').required=v==='up';$('#oe-pl').hidden=v==='fg';$('#oe-p').required=v!=='fg';$('#oe-p').autocomplete=v==='up'?'new-password':'current-password';$('#oe-go').textContent=v==='up'?'Crea account':v==='fg'?'Invia link per reimpostare':'Accedi';$('#oe-fg').hidden=v!=='in';msg('')};
  el.querySelectorAll('[data-m]').forEach(b=>b.onclick=()=>setM(b.dataset.m));
  $('#oe-fg').onclick=()=>setM('fg');
  $('#oe-f').onsubmit=async e=>{e.preventDefault();const em=$('#oe-e').value.trim(),pw=$('#oe-p').value;$('#oe-go').disabled=true;
    try{
      if(m==='in'){const{error}=await sb.auth.signInWithPassword({email:em,password:pw});if(error)throw error}
      else if(m==='up'){try{localStorage.setItem('oe-role',el.querySelector('input[name=oe-r]:checked').value)}catch(_){}const{data,error}=await sb.auth.signUp({email:em,password:pw,options:{data:{name:$('#oe-n').value.trim()},emailRedirectTo:appURL()}});if(error)throw error;
        if(!data.session){msg('Ti ho inviato un\'email: apri il link per confermare l\'account, poi accedi.');setTimeout(()=>{setM('in');msg('Conferma l\'email, poi accedi qui.')},50)}}
      else{const{error}=await sb.auth.resetPasswordForEmail(em,{redirectTo:appURL()+'?reset=1'});if(error)throw error;msg('Se l\'indirizzo è registrato, ti arriva un\'email con il link.')}
    }catch(x){msg(errIt(x),true)}finally{$('#oe-go').disabled=false}};
  return el}
function errIt(x){const t=String(x?.message||x||'');
  if(/Invalid login/i.test(t))return'Email o password non corretti.';
  if(/Email not confirmed/i.test(t))return'Devi prima confermare l\'email: controlla la posta (anche lo spam).';
  if(/already registered|already been registered/i.test(t))return'Questa email ha già un account: usa Accedi.';
  if(/Password should be/i.test(t))return'La password deve avere almeno 6 caratteri.';
  if(/rate limit/i.test(t))return'Troppi tentativi: riprova tra qualche minuto.';
  if(/fetch|network/i.test(t))return'Connessione assente: riprova quando sei online.';
  return'Non riuscito: '+t}

/* nuova password dopo il link di reset */
async function maybeReset(){
  if(!qs.get('reset')&&!/type=recovery/.test(location.hash))return;
  const p=prompt('Scegli la nuova password (almeno 6 caratteri):');if(!p)return;
  const{error}=await sb.auth.updateUser({password:p});alert(error?errIt(error):'Password aggiornata.');history.replaceState(null,'',appURL())}

/* ---------- archivio: stessa interfaccia dell'archivio di Claude ---------- */
function makeCol(owner){
  const map=new Map(),subs=[],ck='oe-cache-'+owner;let ready=false;
  const snap=fc=>({metadata:{fromCache:fc},docs:[...map].map(([id,v])=>({id,data:()=>JSON.parse(JSON.stringify(v))}))});
  const emit=fc=>subs.forEach(([f])=>{try{f(snap(fc))}catch(e){console.error(e)}});
  const saveCache=()=>{try{localStorage.setItem(ck,JSON.stringify([...map]))}catch(e){try{localStorage.setItem(ck,JSON.stringify([...map].filter(([id])=>!/photo/.test(id))))}catch(_){}}};
  let tmr;const later=()=>{clearTimeout(tmr);tmr=setTimeout(saveCache,800)};
  async function load(){
    const all=[];for(let from=0;;from+=1000){const{data,error}=await sb.from('docs').select('id,data').eq('owner',owner).range(from,from+999);if(error)throw error;all.push(...data);if(data.length<1000)break}
    map.clear();for(const r of all)map.set(r.id,r.data);ready=true;later();emit(false)}
  const toErr=e=>{const x=new Error(e?.message||'errore');x.code=/row-level|permission|42501/.test(e?.message+e?.code)?'permission_denied':'unavailable';return x};
  return{
    onSnapshot(cb,onErr){subs.push([cb,onErr]);
      try{const c=JSON.parse(localStorage.getItem(ck)||'null');if(Array.isArray(c)&&!ready){for(const[id,v]of c)map.set(id,v);setTimeout(()=>cb(snap(true)),0)}}catch(e){}
      load().catch(e=>onErr&&onErr({code:e?.code||'unavailable'}));
      sb.channel('docs-'+owner).on('postgres_changes',{event:'*',schema:'public',table:'docs',filter:'owner=eq.'+owner},p=>{
        if(p.eventType==='DELETE'){const id=p.old?.id;if(id&&map.has(id)){map.delete(id);later();emit(false)}else if(!id)load().catch(()=>{})}
        else if(p.new?.id){map.set(p.new.id,p.new.data);later();emit(false)}}).subscribe();
      addEventListener('online',()=>load().catch(()=>{}));
      document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')load().catch(()=>{})});
      return()=>{}},
    doc(id){return{
      async set(v){const prev=map.get(id);map.set(id,v);emit(false);
        const{error}=await sb.from('docs').upsert({owner,id,data:v,updated_at:new Date().toISOString()});
        if(error){if(prev===undefined)map.delete(id);else map.set(id,prev);emit(false);throw toErr(error)}later()},
      async delete(){const prev=map.get(id);map.delete(id);emit(false);
        const{error}=await sb.from('docs').delete().eq('owner',owner).eq('id',id);
        if(error){if(prev!==undefined)map.set(id,prev);emit(false);throw toErr(error)}later()}}}}}

/* l'app chiede l'archivio: lo do dopo l'accesso */
let target=null,col=null;
window.claude={use:async k=>{
  if(k==='db'){await gate;col=col||makeCol(target);return{collection:()=>col}}
  if(k==='user'){await gate;return{id:async()=>target}}
  if(k==='mcp'){await gate;if(OE.viewing)return null;const st=await stravaStatus();return st?.connected?stravaMcp():null}
  return null}};

/* ---------- Strava (tramite la funzione "strava" su Supabase) ---------- */
let svSt;
async function svInvoke(body){
  const{data,error}=await sb.functions.invoke('strava',{body});
  if(error){let j=null;try{j=await error.context?.json()}catch(e){}const c=j?.error?.code||'';
    const code=/not_connected|needs_reauth|strava_auth/.test(c)?'oe_strava_reauth':c==='strava_rate_limit'?'oe_strava_rate':c==='strava_not_configured'||error.name==='FunctionsRelayError'||error.name==='FunctionsFetchError'&&/404/.test(String(error.message))?'oe_strava_off':'oe_strava_err';
    let st=error.context?.status;throw Object.assign(new Error(j?.error?.message||j?.message||j?.msg||error.message||'strava'),{code,raw:c||(st?'HTTP '+st:error.name)})}
  return data}
async function stravaStatus(fresh){if(svSt&&!fresh)return svSt;try{svSt=await svInvoke({action:'status'})}catch(e){svSt={connected:false,unavailable:true,code:e.code,raw:e.raw,detail:e.message}}return svSt}
function stravaMcp(){
  return{
    describeTool:async()=>({name:'list_activities',inputSchema:{type:'object',properties:{range_start:{type:'string'},range_end:{type:'string'},first:{type:'integer'}}}}),
    callTool:async(server,tool,args)=>{
      if(tool==='list_activities'){const d=String(args?.range_start||'').slice(0,10);if(!/^\d{4}-\d\d-\d\d$/.test(d))throw Object.assign(new Error('data'),{code:'tool_error'});
        const t0=Math.floor(pd(d).getTime()/1000);const r=await svInvoke({action:'activities',after:t0-14*3600,before:t0+38*3600});return{payload:{activities:r.activities||[]}}}
      if(tool==='get_gear'){const r=await svInvoke({action:'gear'});return{payload:{gear:r.gear||[]}}}
      throw Object.assign(new Error('tool'),{code:'tool_error'})}}}
function stravaConnect(){
  const cid=svSt?.client_id;if(!cid){alert('Il collegamento a Strava non è ancora configurato sul server.');return}
  const state=Math.random().toString(36).slice(2)+Date.now().toString(36);try{localStorage.setItem('oe-sv-state',state)}catch(e){}
  const u=new URL('https://www.strava.com/oauth/authorize');
  u.search=new URLSearchParams({client_id:cid,response_type:'code',redirect_uri:appURL()+'?strava=1',approval_prompt:'auto',scope:'read,activity:read_all,profile:read_all',state}).toString();
  location.href=u.toString()}
async function stravaReturn(){
  if(!qs.get('strava'))return;const code=qs.get('code'),err=qs.get('error'),scope=qs.get('scope')||'',state=qs.get('state');
  history.replaceState(null,'',appURL());
  let exp=null;try{exp=localStorage.getItem('oe-sv-state');localStorage.removeItem('oe-sv-state')}catch(e){}
  if(err||!code){setTimeout(()=>window.toastOE?.('Collegamento a Strava annullato'),1200);return}
  if(!exp||state!==exp){alert('Collegamento a Strava non valido: riprova dal pulsante con il tuo nome.');return}
  if(!/activity:read/.test(scope)){alert('Per compilare le uscite serve il permesso di leggere le attività: ricollega Strava lasciando attive tutte le autorizzazioni.')}
  try{const r=await svInvoke({action:'exchange',code,scope});svSt=null;await stravaStatus(true);setTimeout(()=>window.toastOE?.(`Strava collegato${r?.name?': '+r.name:''}`),1200)}
  catch(e){alert('Non riesco a collegare Strava: '+(e.message||'riprova'))}}

/* ---------- profilo ---------- */
async function getProfile(uid){
  for(let i=0;i<4;i++){const{data}=await sb.from('profiles').select('*').eq('id',uid).maybeSingle();if(data)return data;await new Promise(r=>setTimeout(r,500))}
  return{id:uid,name:'',role:'athlete',coach_id:null}}
async function coachName(id){if(!id)return'';const{data}=await sb.from('profiles').select('name').eq('id',id).maybeSingle();return data?.name||'il tuo allenatore'}

/* ---------- promemoria push (funzione "notify") ---------- */
const pushOk=()=>'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window&&window.isSecureContext;
const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
const standalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
async function swReg(){if(!pushOk())return null;return Promise.race([navigator.serviceWorker.ready,new Promise(ok=>setTimeout(()=>ok(null),5000))])}
async function pushSub(){const r=await swReg();return r?r.pushManager.getSubscription():null}
async function pushForget(){try{if(!pushOk())return;const r=await Promise.race([navigator.serviceWorker.getRegistration(),new Promise(ok=>setTimeout(ok,800))]);const s=r?.pushManager&&await r.pushManager.getSubscription();if(s)await sb.from('push_subs').delete().eq('endpoint',s.endpoint)}catch(e){}}
/* avviso all'allenatore: l'atleta ha segnato una seduta come fatta */
OE.commentPing=(date,t)=>{if(!OE.viewing&&!OE.profile?.coach_id)return;ntInvoke({action:'comment',owner:OE.viewing?.id||OE.me,date,t:String(t||'').slice(0,300)}).catch(()=>{})};
OE.donePing=(date,items)=>{if(OE.role==='coach'||OE.viewing||!OE.profile?.coach_id||!items?.length)return;ntInvoke({action:'done',date,items}).then(r=>{const R={no_coach:'nessun allenatore collegato al tuo account',nothing_new:'questa seduta era già stata segnalata',coach_off:'il tuo allenatore non ha attivato questi avvisi sul telefono'};
    const m=r?.sent>0?'Il tuo allenatore è stato avvisato':'Avviso all\'allenatore non inviato: '+(R[r?.reason]||(r?.reason?'codice '+r.reason:'il suo telefono non ha accettato la notifica'))+(r?.detail&&!R[r?.reason]?' ['+r.detail+']':'');setTimeout(()=>window.toastOE?.(m),1800)})
    .catch(e=>setTimeout(()=>window.toastOE?.('Avviso all\'allenatore non inviato ('+(e?.code||e?.message||'errore')+')'),1800))};
async function ntInvoke(body){const{data,error}=await sb.functions.invoke('notify',{body});if(error){let c='';try{c=(await error.context?.json())?.error?.code||''}catch(e){}throw Object.assign(new Error(c||error.message),{code:c||error.name})}return data}
const ub64=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((s.length+3)%4)),c=>c.charCodeAt(0));
async function remindBox(box){
  const H='<b>Promemoria</b>',msg=(t,e)=>{const x=box.querySelector('.oe-ntm');if(x){x.textContent=t;x.classList.toggle('err',!!e)}};
  if(!pushOk()){box.innerHTML=H+(isIOS()&&!standalone()?`<span class="hint">Su iPhone e iPad le notifiche arrivano solo dall'app installata: tocca <b>Condividi</b> → <b>Aggiungi alla schermata Home</b>, apri Threshold dall'icona e torna qui.</span>`:`<span class="hint">Questo browser non supporta le notifiche. Prova con Chrome, Edge, Firefox o Safari aggiornati.</span>`);return}
  if(Notification.permission==='denied'){box.innerHTML=H+`<span class="hint">Le notifiche sono bloccate per questo sito: riattivale dalle impostazioni del browser (o del telefono, alla voce Threshold) e riapri questo pannello.</span>`;return}
  let sub=null,row=null;try{sub=await pushSub();if(sub){const{data}=await sb.from('push_subs').select('*').eq('endpoint',sub.endpoint).maybeSingle();row=data}}catch(e){}
  if(!row){box.innerHTML=H+`<span class="hint">Ricevi al mattino le sedute del giorno e l'invito a compilare la readiness, e la sera un promemoria se non hai ancora registrato l'allenamento.</span><div class="row2"><button type="button" class="oe-nton">Attiva promemoria</button></div><p class="oe-msg oe-ntm" role="status"></p>`;
    box.querySelector('.oe-nton').onclick=async ev=>{const bt=ev.target;bt.disabled=true;msg('Attivo…');
      try{if(await Notification.requestPermission()!=='granted'){msg('Permesso negato: senza il permesso non posso mandarti notifiche.',true);bt.disabled=false;return}
        const reg=await swReg();if(!reg)throw new Error('sw');const{key}=await ntInvoke({action:'vapid'});
        let s=await reg.pushManager.getSubscription();
        if(s){const k=s.options?.applicationServerKey;if(k&&btoa(String.fromCharCode(...new Uint8Array(k))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')!==key){await s.unsubscribe();s=null}}
        if(!s){const sub=()=>reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:ub64(key)});try{s=await sub()}catch(e1){await new Promise(r=>setTimeout(r,1500));const o=await reg.pushManager.getSubscription();if(o)await o.unsubscribe().catch(()=>{});s=await sub()}}
        const j=s.toJSON(),tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'Europe/Rome';
        await sb.from('push_subs').delete().eq('endpoint',j.endpoint);
        const{error}=await sb.from('push_subs').insert({endpoint:j.endpoint,user_id:OE.me,p256dh:j.keys.p256dh,auth:j.keys.auth,tz});
        if(error)throw error;remindBox(box)}
      catch(e){bt.disabled=false;msg(/relation|push_subs|schema cache/i.test(e.message||'')?'Manca la tabella dei promemoria su Supabase: esegui il file notify.sql.':e.code==='FunctionsHttpError'||e.code==='FunctionsFetchError'||e.code==='FunctionsRelayError'||/404|not found/i.test(e.message||'')?'La funzione "notify" non risponde: controlla che sia pubblicata con "Verify JWT" disattivato.':/push service|AbortError/i.test((e.name||'')+' '+(e.message||''))?'Il telefono non riesce a registrarsi al servizio delle notifiche (errore del browser, non dell\'app). Prova: 1) apri l\'app con Chrome, non con un altro browser; 2) togli il risparmio energetico e il risparmio dati; 3) controlla che Google Play Services sia aggiornato; 4) riavvia il telefono e riprova.':'Attivazione non riuscita: '+(e.message||e),true)}};return}
  box.innerHTML=H+`<span class="hint">Attivi su questo dispositivo.</span>
    <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" class="oe-ama" ${row.am_on!==false?'checked':''} style="width:auto"> Mattino, sedute e readiness <input type="time" class="oe-am" value="${esc(row.am)}" step="900" style="width:auto;margin-left:auto"></label>
    <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" class="oe-pma" ${row.pm_on!==false?'checked':''} style="width:auto"> Sera, se non hai registrato <input type="time" class="oe-pm" value="${esc(row.pm)}" step="900" style="width:auto;margin-left:auto"></label>
    ${OE.role==='coach'?`<label style="display:flex;align-items:center;gap:8px"><input type="checkbox" class="oe-dna" ${row.done_on!==false?'checked':''} style="width:auto"> Quando un atleta segna una seduta come fatta</label><label style="display:flex;align-items:center;gap:8px"><input type="checkbox" class="oe-wka" checked style="width:auto"> Lunedì mattina, riepilogo della settimana degli atleti</label>`:''}
    <div class="row2"><button type="button" class="oe-nts">Salva</button><button type="button" class="oe-ntt">Invia una prova</button>${OE.role==='coach'?'<button type="button" class="oe-ntw">Prova il riepilogo</button>':''}<button type="button" class="oe-ntoff">Disattiva</button></div><p class="oe-msg oe-ntm" role="status"></p>`;
  const q=c=>box.querySelector(c);
  if(q('.oe-wka'))sb.from('docs').select('data').eq('owner',OE.me).eq('id','ntpref').maybeSingle().then(({data})=>{if(data?.data?.week===false&&q('.oe-wka'))q('.oe-wka').checked=false},()=>{});
  if(q('.oe-ntw'))q('.oe-ntw').onclick=async()=>{msg('Preparo il riepilogo…');try{const r=await ntInvoke({action:'week'});msg(r?.reason==='no_athletes'?'Non hai ancora atleti collegati.':'Inviato: è il riepilogo della settimana scorsa.')}catch(e){msg(e.code==='no_subscription'?'Iscrizione non trovata: disattiva e riattiva.':e.code==='bad_request'||/unknown|azione/i.test(e.message||'')?'Aggiorna la funzione "notify" su Supabase per usare il riepilogo.':'Invio non riuscito. Riprova tra poco.',true)}};
  q('.oe-nts').onclick=async()=>{const am=q('.oe-am').value||'07:30',pm=q('.oe-pm').value||'20:30';
    const up={am,pm,am_on:q('.oe-ama').checked,pm_on:q('.oe-pma').checked,tz:Intl.DateTimeFormat().resolvedOptions().timeZone||row.tz};if(q('.oe-dna'))up.done_on=q('.oe-dna').checked;
    if(q('.oe-wka'))sb.from('docs').upsert({owner:OE.me,id:'ntpref',data:{week:q('.oe-wka').checked},updated_at:new Date().toISOString()}).then(()=>{},()=>{});
    const{error}=await sb.from('push_subs').update(up).eq('endpoint',row.endpoint);msg(error?(/done_on/.test(error.message||'')?'Manca un aggiornamento su Supabase: esegui il file notify-allenatore.sql.':'Salvataggio non riuscito.'):'Impostazioni salvate.',!!error)};
  q('.oe-ntt').onclick=async()=>{msg('Invio…');try{await ntInvoke({action:'test'});msg('Inviata: dovrebbe arrivare tra pochi secondi.')}catch(e){msg(e.code==='no_subscription'?'Iscrizione non trovata: disattiva e riattiva.':'Invio non riuscito. Riprova o disattiva e riattiva i promemoria.',true)}};
  q('.oe-ntoff').onclick=async()=>{try{await sb.from('push_subs').delete().eq('endpoint',row.endpoint);const s=await pushSub();if(s)await s.unsubscribe()}catch(e){}remindBox(box)};
}

/* ---------- pulsante account e pannello ---------- */
function fab(){
  document.documentElement.classList.add('oe-fab-on');
  const f=document.createElement('div');f.className='oe-fab';
  const P=OE.profile,nm=(P.name||OE.email||'Account').split(' ')[0];
  const back=OE.role==='coach'&&qs.get('a');document.documentElement.classList.toggle('oe-back-on',!!back);
  f.innerHTML=(back?`<button type="button" id="oe-back">‹ Atleti</button>`:'')+`<button type="button" class="who" id="oe-acc" aria-expanded="false" aria-label="Il tuo account: ${esc(nm)}" title="${esc(nm)}">${esc((nm[0]||'A').toUpperCase())}</button>`;
  {const br=document.querySelector('nav.top b');if(br&&OE.viewing)br.textContent=OE.viewing.name||'Atleta';else if(br&&OE.teamLib)br.textContent='Libreria del gruppo'}
  (document.getElementById('oe-coach')||document.body).appendChild(f);
  if(f.querySelector('#oe-back'))f.querySelector('#oe-back').onclick=()=>go('');
  const pn=document.createElement('div');pn.className='oe-panel';pn.hidden=true;pn.id='oe-pn';document.body.appendChild(pn);
  f.querySelector('#oe-acc').onclick=()=>{pn.hidden=!pn.hidden;f.querySelector('#oe-acc').setAttribute('aria-expanded',!pn.hidden);if(!pn.hidden)panel(pn)};
  document.addEventListener('keydown',e=>{if(e.key==='Escape')pn.hidden=true});
}
async function panel(pn){
  const P=OE.profile;const cn=P.coach_id?await coachName(P.coach_id):'';
  pn.innerHTML=`<h3>Il tuo account</h3><div class="hint">${esc(OE.email||'')}</div>
   <label>Nome visibile all'allenatore<input id="oe-nm" value="${esc(P.name||'')}" maxlength="60"></label>
   <div class="row2"><button type="button" id="oe-nms">Salva nome</button></div>
   ${OE.role==='coach'?`<p class="hint">Sei <b>allenatore</b>. Codice invito: <b>${esc(P.invite)}</b></p>`:
     P.coach_id?`<p class="hint">Allenatore: <b>${esc(cn)}</b>. Sport, piano e obiettivo li imposta lui; tu registri uscite, readiness e scarpe.</p><div class="row2"><button type="button" id="oe-lv">Scollega allenatore</button></div>`:
     `<label>Hai un codice dal tuo allenatore?<input id="oe-cd" maxlength="8" autocapitalize="characters" placeholder="es. K7Q2MX"></label><div class="row2"><button type="button" id="oe-jn">Collegati</button></div>
      <details><summary>Sei un allenatore?</summary><p class="hint">Diventando allenatore ottieni il pannello atleti e un codice invito da dare ai tuoi atleti. Il tuo allenamento personale resta disponibile.</p><button type="button" id="oe-bc">Diventa allenatore</button></details>`}
   <div id="oe-sv" style="display:grid;gap:8px;border-top:1px solid var(--line);padding-top:10px"><b>Strava</b><span class="hint">Controllo…</span></div>
   <div id="oe-nt" style="display:grid;gap:8px;border-top:1px solid var(--line);padding-top:10px"><b>Promemoria</b><span class="hint">Controllo…</span></div>
   <details><summary>Backup dei tuoi dati</summary><div style="display:grid;gap:8px;margin-top:8px">
     <p class="hint">Esporta tutti i tuoi dati (piano, uscite, readiness, profilo, scarpe, foto) in un file, oppure importali da un backup, anche dalla versione precedente su Claude.</p>
     <div class="row2"><button type="button" id="oe-ex">Esporta backup</button><input type="file" id="oe-imf" accept=".json,application/json" hidden><button type="button" id="oe-im">Importa backup</button></div></div></details>
   <p class="oe-msg" id="oe-pm" role="status"></p>
   <div class="row2"><button type="button" id="oe-out">Esci</button></div>`;
  const $=s=>pn.querySelector(s),msg=(t,e)=>{const x=$('#oe-pm');x.textContent=t;x.classList.toggle('err',!!e)};
  $('#oe-nms').onclick=async()=>{const n=$('#oe-nm').value.trim();const{error}=await sb.from('profiles').update({name:n}).eq('id',OE.me);if(error)msg(errIt(error),true);else{P.name=n;msg('Nome salvato')}};
  $('#oe-out').onclick=async()=>{await pushForget();await sb.auth.signOut();try{for(const k of Object.keys(localStorage))if(/^oe-cache-/.test(k))localStorage.removeItem(k)}catch(e){}go('')};
  remindBox($('#oe-nt'));
  (async()=>{const box=$('#oe-sv'),st=await stravaStatus(true);
    if(st.unavailable||!st.client_id&&!st.connected){
      const r=String(st.raw||''),why=r==='strava_not_configured'?'Mancano i segreti STRAVA_CLIENT_ID e STRAVA_CLIENT_SECRET nella funzione (Edge Functions → Secrets).':r==='HTTP 404'||/NOT_FOUND|not found/i.test(st.detail||'')?'La funzione "strava" non è stata trovata: controlla che esista con questo nome esatto.':r==='HTTP 401'||r==='unauthorized'?'La funzione rifiuta l\'accesso: disattiva "Verify JWT" nelle sue impostazioni.':r==='FunctionsFetchError'||r==='FunctionsRelayError'?'La funzione non risponde: controlla che sia stata pubblicata (Deploy).':'Errore della funzione: '+esc(r+' '+(st.detail||''));
      box.innerHTML=`<b>Strava</b><span class="hint">Il collegamento a Strava non è ancora attivo su questa app.</span><span class="hint" style="color:var(--miss)">${why}</span><div class="row2"><button type="button" id="oe-svr">Riprova</button></div>`;box.querySelector('#oe-svr').onclick=()=>panel(pn);return}
    if(st.connected){box.innerHTML=`<b>Strava</b><span class="hint">Collegato${st.name?' come <b>'+esc(st.name)+'</b>':''}. Usa "Compila da Strava" quando registri un'uscita e "Collega Strava" nella sezione scarpe del profilo.</span><div class="row2"><button type="button" id="oe-svd">Scollega Strava</button></div>`;
      box.querySelector('#oe-svd').onclick=async()=>{if(!confirm('Scollegare Strava? I dati già registrati restano.'))return;try{await svInvoke({action:'disconnect'});go(OE.role==='coach'?'a=me':'')}catch(e){msg('Non riuscito, riprova.',true)}}}
    else{box.innerHTML=`<b>Strava</b><span class="hint">Collega il tuo account per compilare le uscite e aggiornare i km delle scarpe in automatico.</span><div class="row2"><button type="button" id="oe-svc" style="background:#fc4c02;border-color:#fc4c02;color:#fff">Collega Strava</button></div>`;box.querySelector('#oe-svc').onclick=stravaConnect}})();
  $('#oe-ex').onclick=async()=>{msg('Preparo il backup…');try{const docs={};for(let from=0;;from+=1000){const{data,error}=await sb.from('docs').select('id,data').eq('owner',OE.me).range(from,from+999);if(error)throw error;for(const r of data)docs[r.id]=r.data;if(data.length<1000)break}
    const b=new Blob([JSON.stringify({app:'threshold',v:1,docs})],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=`threshold-backup-${today()}.json`;document.body.appendChild(a);a.click();a.remove();msg(`Backup pronto: ${Object.keys(docs).length} elementi`)}catch(e){msg(errIt(e),true)}};
  $('#oe-im').onclick=()=>$('#oe-imf').click();
  $('#oe-imf').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
    try{const j=JSON.parse(await f.text()),D=j?.docs;if(!['threshold','performance-hub','one-endurance'].includes(j?.app)||!D||typeof D!=='object')throw new Error('formato');
      const okId=/^(\d{4}-\d\d-\d\d|[rg]-\d{4}-\d\d-\d\d|pdef|plan|goal|sport|profile|photo|gphoto|shoes)$/,img=/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/;
      let rows=Object.entries(D).filter(([id,v])=>okId.test(id)&&v&&typeof v==='object'&&(!/photo$/.test(id)||img.test(v.src||''))).map(([id,data])=>({owner:OE.me,id,data,updated_at:new Date().toISOString()}));
      const LK=['pdef','plan','goal','sport'],skip=OE.locked?rows.filter(r=>LK.includes(r.id)).length:0;if(OE.locked)rows=rows.filter(r=>!LK.includes(r.id));
      if(!rows.length)throw new Error('vuoto');
      const n=rows.filter(r=>/^\d{4}-/.test(r.id)).length;
      if(!confirm(`Importare ${rows.length} elementi (${n} uscite registrate)? Dove c'è già un dato con la stessa data o lo stesso nome, viene sostituito da quello del backup.${skip?' Piano e obiettivo non vengono importati: li gestisce il tuo allenatore.':''}`))return;
      msg('Importo…');for(let i=0;i<rows.length;i+=50){const{error}=await sb.from('docs').upsert(rows.slice(i,i+50));if(error)throw error}
      try{localStorage.removeItem('oe-cache-'+OE.me)}catch(_){}msg('Importazione completata: ricarico…');setTimeout(()=>go(OE.role==='coach'?'a=me':''),900)}
    catch(x){msg(x?.message==='formato'?'Questo file non è un backup di Threshold.':x?.message==='vuoto'?'Nel file non ci sono dati da importare.':errIt(x),true)}};
  if($('#oe-lv'))$('#oe-lv').onclick=async()=>{if(!confirm('Scollegarti dal tuo allenatore? Non vedrà più i tuoi dati e potrai modificare il piano da solo.'))return;const{error}=await sb.rpc('leave_coach');if(error)msg(errIt(error),true);else go('')};
  if($('#oe-jn'))$('#oe-jn').onclick=async()=>{const c=$('#oe-cd').value.trim();if(!c)return;const r=await join(c);if(r.ok)go('');else msg(r.msg,true)};
  if($('#oe-bc'))$('#oe-bc').onclick=async()=>{if(!confirm('Diventare allenatore? Potrai seguire i tuoi atleti dal pannello.'))return;const{error}=await sb.rpc('become_coach');if(error)msg(errIt(error),true);else go('')};
}
async function join(code){const{data,error}=await sb.rpc('join_coach',{code});
  if(error)return{ok:false,msg:/codice_non_valido/.test(error.message)?'Codice non valido: controllalo con il tuo allenatore.':/codice_proprio/.test(error.message)?'Questo è il tuo codice.':errIt(error)};
  return{ok:true,name:data}}

/* ---------- pannello allenatore ---------- */
function planMap(pdef,goal,plan){
  const T=window.OE_TPL;if(!goal?.date||!pdef)return{};
  let rows,race;if(pdef.src==='custom'&&Array.isArray(pdef.d)){rows=pdef.d.map(r=>({d:r[2],t:r[3],km:+r[4]||0,main:r[7]==='main'}));race=pdef.race}
  else if(T){rows=T.PLAN.d.map(r=>({d:r[2],t:r[3],km:+r[4]||0,main:/TUSCANY CROSSING/.test(r[3])}));race=T.TPLRACE}else return{};
  const off=dBetween(race,goal.date),m={};
  for(const r of rows){const d=shD(r.d,off);m[d]={t:r.main?goal.name:r.t,km:r.main?(+goal.km||r.km):r.km}}
  const ov=plan?.ov||{},sh=off-(+plan?.off||0);
  for(const k in ov){const d=shD(k,sh);if(m[d])m[d]={...m[d],...ov[k]}}
  const sd=plan?.str?.days||{},lib=plan?.str?.lib,ids=new Set((Array.isArray(lib)&&lib.length?lib:[{id:'A'},{id:'B'}]).map(w=>w.id));
  for(const d in m){const k=shD(d,-sh);const a=sd[k];
    m[d].gym=Array.isArray(a)?a.some(i=>ids.has(i)):(ids.has(/palestra\s*b\b|forza\s*b\b/i.test(m[d].t||'')?'B':'A')&&/\bforza\b|palestra/i.test(m[d].t||''))}
  return m}
function wk0(){const t=today(),x=pd(t);x.setDate(x.getDate()-(x.getDay()+6)%7);return ymd(x)}
const stRd=(Rd,t)=>{const r=Rd[t];if(!r)return null;if((r.ctx||[]).includes('ill'))return['r','Malattia segnalata oggi'];if(r.lv==='rosso')return['r','Readiness rossa oggi'];if(r.lv==='giallo')return['y','Readiness gialla oggi'];return null};
const stRpe=x=>x?.rpe?' · RPE '+x.rpe:'';
const stLast=(d,txt,t)=>d?['n',`Ultima: ${d===shD(t,-1)?'ieri':fdate(d,{weekday:'short',day:'numeric',month:'short'})} · ${txt}`]:['n','Nessuna attività registrata'];
function stJoin(rd,m){if(!rd)return m;return[rd[0],rd[1]+(m&&/^Oggi: /.test(m[1])?' · '+m[1].slice(6):'')]}
function teamCard(a,D,L,Rd,Gy,so,mon,t){
  const tm=D.plan?.tm||{},lib=Array.isArray(tm.lib)?tm.lib:[],ids=new Set(lib.map(w=>w.id)),days=tm.days||{},wk=[...Array(7)].map((_,i)=>shD(mon,i));
  const as=wk.flatMap(d=>(days[d]||[]).filter(i=>ids.has(i)).map(i=>[d,i])),dn=as.filter(([d,i])=>Gy[d]?.s?.[i]?.st==='ok').length;
  const mn=w=>{const m=String(w?.min||'').match(/\d+/);return m?+m[0]:0};
  const ld=d=>{let s=0;const l=L[d];if(l?.k&&l.st==='ok')s+=(+l.min||0)*(+l.rpe||0);for(const[i,x]of Object.entries(Gy[d]?.s||{}))if(x.st==='ok')s+=(+x.min||mn(lib.find(w=>w.id===i)))*(+x.rpe||0);return s};
  let ac=0,ch=0,hs=0;for(let i=0;i<28;i++){const v=ld(shD(t,-i));ch+=v;if(i<7)ac+=v;if(i>=21)hs+=v}const ratio=ch&&hs?ac/(ch/4):null;
  const acts=[];for(const d of Object.keys(L))if(L[d].k&&L[d].st==='ok')acts.push([d,L[d].k==='match'?'Partita':L[d].k==='race'?'Gara':'Squadra',L[d].rpe]);
  for(const d of Object.keys(Gy))for(const[i,x]of Object.entries(Gy[d]?.s||{}))if(x.st==='ok')acts.push([d,lib.find(w=>w.id===i)?.name||'Seduta',x.rpe]);
  acts.sort((x,y)=>y[0].localeCompare(x[0]));const last=acts.find(x=>x[0]<=t);
  const gymO=so.g==='palestra',tri=so.g==='tri'||so.id==='run'||gymO,rdD=Object.keys(Rd).sort().at(-1),rdl=rdD?Rd[rdD]:null,f=[],hasPlan=!!(lib.length||Object.keys(days).length);
  let race=null;if(tri&&!gymO)for(const[d,e]of Object.entries(tm.ev||{}).sort())if(e?.k==='race'&&d>=t){race=[d,e.t||'Gara'];break}
  let hrs=0;if(tri)for(const d of wk)for(const[i,x]of Object.entries(Gy[d]?.s||{}))if(x.st==='ok')hrs+=+x.min||mn(lib.find(w=>w.id===i));
  if(!hasPlan)f.push(['y','Programma da preparare']);
  if(rdl?.lv==='rosso'&&rdD>=shD(t,-1))f.push(['r','Readiness rossa']);else if(rdl?.lv==='giallo'&&rdD>=shD(t,-1))f.push(['y','Readiness gialla']);else if(rdl?.lv==='verde'&&rdD>=shD(t,-1))f.push(['g','Readiness verde']);
  if((rdl?.ctx||[]).includes('ill')&&rdD>=shD(t,-2))f.push(['r','Malattia']);
  const miss=as.filter(([d,i])=>d<t&&Gy[d]?.s?.[i]?.st!=='ok').length;if(miss)f.push(['y',`${miss} ${tri?(miss===1?'seduta non fatta':'sedute non fatte'):(miss===1?'seduta S&C non fatta':'sedute S&C non fatte')}`]);
  if(ratio!=null&&ch>0&&ratio>1.5)f.push(['r',`Carico in forte aumento (${ratio.toFixed(2)})`]);else if(ratio!=null&&ch>0&&ratio>1.3)f.push(['y',`Carico in aumento (${ratio.toFixed(2)})`]);
  if(acts.some(x=>x[0]>=shD(t,-6)&&+x[2]>=9))f.push(['y','RPE ≥ 9']);
  const tod=[];const evk=(()=>{if(so.g!=='squadra')return null;const e=(tm.ev||{})[t];if(e)return e.k==='none'?null:e.k==='race'?'match':e.k;const w=(pd(t).getDay()+6)%7;if(tm.wk?.md===w)return'match';if((tm.wk?.tr||[]).includes(w))return'tr';return null})();
  if(evk){const l=L[t],nm=evk==='match'?(tm.ev?.[t]?.t?'Partita · '+tm.ev[t].t:'Partita'):'Allenamento squadra';tod.push([l?.st==='ok'?'ok':l?.st==='skip'?'skip':'',nm,l])}
  for(const i of(days[t]||[]).filter(i=>ids.has(i))){const x=Gy[t]?.s?.[i];tod.push([x?.st||'',lib.find(w=>w.id===i)?.name||'Seduta',x])}
  let st;if(tod.length){const S=w=>w==='ok'?'fatta':w==='skip'?'saltata':w==='part'?'in parte':'da fare';
    st=tod.length===1?[tod[0][0]==='ok'?'g':tod[0][0]==='skip'?'y':'b',`Oggi: ${tod[0][1]} · ${S(tod[0][0])}${tod[0][0]==='ok'?stRpe(tod[0][2]):''}`]:(()=>{const k=tod.filter(x=>x[0]==='ok').length;return[k===tod.length?'g':tod.some(x=>x[0]==='skip')?'y':'b',`Oggi: ${tod.map(x=>x[1]).join(' + ')} · ${k}/${tod.length} fatte`]})()}
  else if(last&&last[0]===t)st=['g',`Oggi: ${last[1]} · fatta${last[2]?' · RPE '+last[2]:''}`];
  else if(hasPlan)st=['n','Oggi nessuna seduta'+(last?` · ultima ${last[0]===shD(t,-1)?'ieri':fdate(last[0],{weekday:'short',day:'numeric',month:'short'})}: ${last[1]}`:'')];
  else st=last?stLast(last[0],last[1]+(last[2]?' · RPE '+last[2]:''),t):['n','Nessuna attività registrata'];
  st=stJoin(stRd(Rd,t),st);
  return{...a,st,team:true,grp:so.id==='run'?'running':so.g,tri,gymO,race,hrs,so,spn:so.free&&D.sport?.name?D.sport.name:so.n,days:null,goal:null,f,warn:f.some(x=>x[0]==='r'||x[0]==='y'),hasPlan,D,as:as.length,dn,ac,ratio,last,lastD:last?.[0]}}
const isSess=x=>x&&(+x.km>0||!/^(riposo|recupero|da definire)/i.test(x.t||''));
async function coachScreen(){
  const el=document.createElement('section');el.className='oe-coach';el.id='oe-coach';document.body.appendChild(el);
  const P=OE.profile,link=appURL()+'?invito='+encodeURIComponent(P.invite||'');
  el.innerHTML=`<div class="oe-ch"><div><h1>Atleti</h1><div class="hint">Ciao ${esc((P.name||'').split(' ')[0]||'coach')} · Threshold allenatore</div></div><div class="oe-acts"><button type="button" id="oe-invb">+ Invita</button><button type="button" id="oe-me">Il mio piano</button><button type="button" id="oe-ntb" aria-label="Notifiche" title="Notifiche">🔔</button></div></div>
  <div class="oe-cw" id="oe-invp" hidden>
    <div><button type="button" id="oe-invx">← Atleti</button></div>
    <h2 style="margin:0">Invita un atleta</h2>
    <div class="oe-inv"><h2 style="margin:0">Il tuo codice invito</h2>
      <div class="hint">L'atleta apre il link (o inserisce il codice dal pulsante con il suo nome, in basso a sinistra) e crea il suo account: da quel momento lo trovi nella lista dei tuoi atleti.</div>
      <div class="oe-code">${esc(P.invite||'—')}</div>
      <div class="oe-acts"><button type="button" id="oe-cl">Copia link di invito</button><input readonly value="${esc(link)}" style="flex:1;min-width:220px" aria-label="Link di invito"></div>
      <div class="hint" style="margin-top:4px">Oppure invialo per email: si apre la tua posta con il messaggio già scritto.</div>
      <div class="oe-acts" id="oe-mf"><input type="text" inputmode="email" id="oe-me-to" placeholder="Email dell'atleta (anche più di una, separate da virgola)" autocomplete="off" style="flex:1;min-width:220px" aria-label="Email degli atleti da invitare"><button type="button" id="oe-ms">Invita via email</button><button type="button" id="oe-sh" hidden>Condividi…</button></div>
      <p class="oe-msg" id="oe-mm" role="status" hidden></p>
    </div>
  </div>
  <div class="oe-cw" id="oe-main">
    <div class="oe-sum" id="oe-sum"></div>
    <div class="oe-srch"><input id="oe-q" type="search" placeholder="Cerca atleta" aria-label="Cerca atleta" autocomplete="off"><button type="button" id="oe-fb" aria-expanded="false" aria-controls="oe-tools">Filtri</button><button type="button" id="oe-mv" aria-pressed="false">Mese</button></div>
    <div class="oe-tools" id="oe-tools" hidden><label>Squadra<select id="oe-tf"><option value="">Tutte</option></select></label><label>Sport<select id="oe-sf"><option value="">Tutti</option></select></label><label>Ordina<select id="oe-o"><option value="warn">Prima chi ha segnalazioni</option><option value="name">Nome</option><option value="race">Gara più vicina</option><option value="last">Ultima uscita</option></select></label><button type="button" id="oe-rf">Aggiorna</button></div>
    <details class="oe-grp" id="oe-grp" hidden><summary><span class="oe-gi" aria-hidden="true">👥</span><span><b>Programma di gruppo</b><span class="hint" id="oe-gsum">Assegna sedute a più atleti insieme</span></span></summary>
      <div class="oe-gh"><div class="hint">Seleziona gli atleti con la casella sulla loro scheda, poi assegna a tutti insieme sedute, settimana tipo, partite e gare.</div><button type="button" id="oe-lib">Libreria del gruppo</button></div>
      <div class="oe-acts"><b id="oe-sn">Nessun atleta selezionato</b><button type="button" id="oe-sa">Seleziona tutti quelli mostrati</button><button type="button" id="oe-s0">Deseleziona</button></div>
      <div id="oe-gb"></div><p class="oe-msg" id="oe-gm" role="status" hidden></p>
    </details>
    <div class="oe-list" id="oe-l"><p class="hint">Carico gli atleti…</p></div><div class="oe-mo" id="oe-mo" hidden></div>
  </div>`;
  const $=s=>el.querySelector(s);
  $('#oe-me').onclick=()=>go('a=me');
  {const cn=(P.name||'').trim()||'il tuo allenatore',subj='Invito su Threshold da '+cn,
    txt=`Ciao!\n\nTi ho invitato su Threshold, l'app che useremo per i tuoi allenamenti: qui trovi le sedute che ti assegno e registri come sono andate.\n\n1. Apri questo link: ${link}\n2. Crea il tuo account (nome, email e password).\n3. Sei già collegato a me: non devi fare altro.\n\nSe ti chiede un codice, è ${P.invite||''}.\nSul telefono puoi aggiungere l'app alla schermata Home per averla come un'app vera.\n\n${cn}`;
    const mm=(t,e)=>{const m=$('#oe-mm');m.hidden=false;m.textContent=t;m.classList.toggle('err',!!e)};
    $('#oe-me-to').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('#oe-ms').click()}};$('#oe-ms').onclick=()=>{const to=$('#oe-me-to').value.split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean),bad=to.filter(x=>!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
      if(!to.length)return mm('Scrivi almeno un indirizzo email.',true);if(bad.length)return mm('Controlla questo indirizzo: '+bad[0],true);
      const many=to.length>1,href='mailto:'+(many?'':encodeURIComponent(to[0]))+'?'+(many?'bcc='+to.map(encodeURIComponent).join(',')+'&':'')+'subject='+encodeURIComponent(subj)+'&body='+encodeURIComponent(txt);
      location.href=href;mm(many?`Ho aperto la tua email con ${to.length} destinatari in copia nascosta: controlla il testo e premi Invia.`:'Ho aperto la tua email con il messaggio pronto: controlla e premi Invia. Se non si apre nulla, usa "Copia link di invito".')};
    if(navigator.share){$('#oe-sh').hidden=false;$('#oe-sh').onclick=()=>navigator.share({title:subj,text:txt}).catch(()=>{})}}
  {const sync=()=>{const on=location.hash==='#invita';$('#oe-invp').hidden=!on;$('#oe-main').hidden=on;$('#oe-invb').hidden=on;el.scrollTop=0};
    $('#oe-ntb').onclick=()=>{const a=document.querySelector('#oe-acc');if(!a)return;if(a.getAttribute('aria-expanded')!=='true')a.click();
      let n=0;const t=setInterval(()=>{const b=document.querySelector('#oe-nt');if(b||++n>20){clearInterval(t);if(b){b.scrollIntoView({block:'center',behavior:'smooth'});b.style.outline='2px solid var(--sun,#c9901c)';b.style.outlineOffset='4px';b.style.borderRadius='8px';setTimeout(()=>{b.style.outline=''},2500)}}},100)};
    let pushed=false;$('#oe-invb').onclick=()=>{pushed=true;location.hash='invita'};$('#oe-invx').onclick=()=>{if(pushed){pushed=false;history.back()}else{history.replaceState(null,'',location.pathname+location.search);sync()}};
    addEventListener('hashchange',sync);sync()}
  $('#oe-cl').onclick=async()=>{try{await navigator.clipboard.writeText(link);$('#oe-cl').textContent='Link copiato'}catch(e){el.querySelector('input[readonly]').select()}};
  let A=[],CL=[],GS=new Set(),gOpen=false;
  async function load(){
    const{data:ath,error}=await sb.from('profiles').select('id,name,created_at').eq('coach_id',OE.me).order('name');
    {const{data:mp}=await sb.from('docs').select('data').eq('owner',OE.me).eq('id','plan').maybeSingle();const l=mp?.data?.tm?.lib;CL=Array.isArray(l)&&l.length?l:(window.OE_TM?.TSEED()||[])}
    if(error){$('#oe-l').innerHTML=`<p class="oe-msg err">${esc(errIt(error))}</p>`;return}
    const ids=ath.map(a=>a.id),t=today(),from=shD(t,-27);let docs=[];
    if(ids.length){
      const q1=sb.from('docs').select('owner,id,data').in('owner',ids).in('id',['goal','pdef','plan','profile','sport']);
      const q2=sb.from('docs').select('owner,id,data').in('owner',ids).gte('id',from).lt('id','3');
      const q3=sb.from('docs').select('owner,id,data').in('owner',ids).gte('id','r-'+from).lt('id','r-3');
      const q4=sb.from('docs').select('owner,id,data').in('owner',ids).gte('id','g-'+from).lt('id','g-3');
      const rs=await Promise.all([q1,q2,q3,q4]);for(const r of rs)if(r.data)docs.push(...r.data)}
    const mon=(()=>{const x=pd(t);x.setDate(x.getDate()-(x.getDay()+6)%7);return ymd(x)})();
    A=ath.map(a=>{const D={},L={},Rd={},Gy={};for(const d of docs)if(d.owner===a.id){if(/^\d{4}-/.test(d.id))L[d.id]=d.data;else if(/^r-/.test(d.id))Rd[d.id.slice(2)]=d.data;else if(/^g-\d/.test(d.id))Gy[d.id.slice(2)]=d.data;else D[d.id]=d.data}
      const SP0=window.OE_SPORTS?.SPORTS||[],so0=SP0.find(o=>o.id===D.sport?.id);
      if(so0?.g==='squadra'||so0?.g==='tri'||so0?.g==='palestra'||so0?.id==='run')return teamCard(a,D,L,Rd,Gy,so0,wk0(),t);
      const goal=D.goal,pm=planMap(D.pdef,goal,D.plan),pStart=Object.keys(pm).sort()[0],wk=[...Array(7)].map((_,i)=>shD(mon,i));
      const pl=wk.map(d=>pm[d]).filter(Boolean),plKm=pl.reduce((s,x)=>s+(+x.km||0),0),plN=pl.filter(isSess).length;
      const done=wk.filter(d=>d<=t&&L[d]&&L[d].st!=='skip'),dnKm=done.reduce((s,d)=>s+(+L[d].km||0),0);
      const gyN=wk.filter(d=>pm[d]?.gym).length,gyD=wk.filter(d=>pm[d]?.gym&&Gy[d]?.st==='ok').length;
      const missed=wk.filter(d=>d<t&&isSess(pm[d])&&(!L[d]||L[d].st==='skip')).length;
      const lastD=Object.keys(L).filter(d=>d<=t&&L[d].st!=='skip').sort().at(-1),last=lastD?L[lastD]:null;
      const rdD=Object.keys(Rd).sort().at(-1),rdl=rdD?Rd[rdD]:null;
      const f=[],SP=window.OE_SPORTS?.SPORTS||[],so=SP.find(o=>o.id===D.sport?.id);
      if(!so)f.push(['y','Sport da assegnare']);
      if(!D.pdef)f.push(['r','Piano da creare']);
      if(rdl?.lv==='rosso'&&rdD>=shD(t,-1))f.push(['r','Readiness rossa']);else if(rdl?.lv==='giallo'&&rdD>=shD(t,-1))f.push(['y','Readiness gialla']);else if(rdl?.lv==='verde'&&rdD>=shD(t,-1))f.push(['g','Readiness verde']);
      if((rdl?.ctx||[]).includes('ill')&&rdD>=shD(t,-2))f.push(['r','Malattia']);
      const gi=Object.entries(L).filter(([d,l])=>d>=shD(t,-6)&&l.gi==='ko');if(gi.length)f.push(['r','Problemi GI']);
      const hard=Object.entries(L).filter(([d,l])=>d>=shD(t,-6)&&+l.rpe>=9);if(hard.length)f.push(['y',`RPE ≥ 9 (${hard.length})`]);
      if(missed)f.push(['y',`${missed} ${missed===1?'seduta saltata':'sedute saltate'}`]);
      if(D.pdef&&pStart&&pStart<=shD(t,-7)&&(!lastD||lastD<shD(t,-6)))f.push(['y','Nessuna uscita da 7 giorni']);
      const days=goal?.date?dBetween(t,goal.date):null;
      let st;const p=pm[t],l=L[t],kmT=x=>+x?.km>0?' '+nf(x.km)+' km':'';
      if(p&&isSess(p)){const nm=(p.t||'Seduta')+kmT(p);
        st=l?.st==='ok'||l?.st==='part'?['g',`Oggi: ${nm} · ${l.st==='part'?'in parte':'fatta'}${+l.km>0&&+l.km!==+p.km?' ('+nf(l.km)+' km)':''}${stRpe(l)}`]:l?.st==='skip'?['y',`Oggi: ${nm} · saltata`]:['b',`Oggi: ${nm} · da fare`]}
      else if(l&&l.st!=='skip')st=['g',`Oggi: uscita fatta${kmT(l)}${stRpe(l)}`];
      else if(p)st=['n','Oggi riposo'+(lastD?' · ultima '+(lastD===shD(t,-1)?'ieri':fdate(lastD,{weekday:'short',day:'numeric',month:'short'}))+kmT(last):'')];
      else st=lastD?stLast(lastD,'uscita'+kmT(last)+stRpe(last),t):['n','Nessuna uscita registrata'];
      if(p?.gym)st[1]+=` · palestra ${Gy[t]?.st==='ok'?'fatta':'da fare'}`;
      st=stJoin(stRd(Rd,t),st);
      return{...a,st,so,spn:so?(so.free&&D.sport?.name?D.sport.name:so.n):'',gyN,gyD,pStart,goal,days,plKm,plN,dnKm,dnN:done.length,lastD,last,f,warn:f.some(x=>x[0]==='r'||x[0]==='y'),hasPlan:!!D.pdef,D}});
    draw()}
  let SHOWN=[];
  /* vista mese: atleti × giorni */
  let MV=false,MM=null;const MC={};
  const moMon=m=>{const[y,mm]=m.split('-').map(Number);return{y,mm,from:`${m}-01`,to:ymd(new Date(y,mm,0)),n:new Date(y,mm,0).getDate()}};
  async function moDocs(ids,from,to){const k=from+'|'+ids.join(',');if(MC[k])return MC[k];
    const qs=[sb.from('docs').select('owner,id,data').in('owner',ids).gte('id',from).lte('id',to),
      sb.from('docs').select('owner,id,data').in('owner',ids).gte('id','r-'+from).lte('id','r-'+to),
      sb.from('docs').select('owner,id,data').in('owner',ids).gte('id','g-'+from).lte('id','g-'+to)];
    const rs=await Promise.all(qs),out=[];for(const r of rs){if(r.error)throw r.error;out.push(...(r.data||[]))}MC[k]=out;return out}
  function moDay(a,d,L,Gy,Rd,pm,t){let p=0,ok=0,sk=0,ex=0;const c0=String(a.created_at||'').slice(0,10);const tm=a.D.plan?.tm||{},rd=Rd[d];
    if(a.team){const lib=Array.isArray(tm.lib)?tm.lib:[],ids=new Set(lib.map(w=>w.id));
      let ev=null;if(a.so?.g==='squadra'){const e=(tm.ev||{})[d];if(e)ev=e.k==='none'?null:e.k;else{const w=(pd(d).getDay()+6)%7;if(tm.wk?.md===w)ev='match';else if((tm.wk?.tr||[]).includes(w))ev='tr'}}
      else{const e=(tm.ev||{})[d];if(e&&e.k!=='none')ev=e.k}
      if(ev){p++;const l=L[d];if(l?.st==='ok'||l?.st==='part')ok++;else if(l?.st==='skip')sk++}
      for(const i of(tm.days?.[d]||[]).filter(i=>ids.has(i))){p++;const x=Gy[d]?.s?.[i];if(x?.st==='ok'||x?.st==='part')ok++;else if(x?.st==='skip')sk++}
      if(!p){if(L[d]?.st==='ok')ex++;for(const x of Object.values(Gy[d]?.s||{}))if(x?.st==='ok')ex++}}
    else{const x=pm[d],l=L[d];
      if(isSess(x)){p++;if(l?.st==='ok'||l?.st==='part')ok++;else if(l?.st==='skip')sk++}else if(l&&l.st&&l.st!=='skip')ex++;
      if(x?.gym){p++;if(Gy[d]?.st==='ok')ok++;else if(Gy[d]?.st==='skip')sk++}}
    if(c0&&d<c0&&!ok&&!sk){p=0}
    let c;if(p){c=ok>=p?'ok':ok?'pt':sk?'sk':d<t?'ms':'pl'}else c=ex?'ok':'';
    const lab=p?`${ok}/${p} ${p===1?'seduta fatta':'sedute fatte'}${sk?` · ${sk} saltat${sk===1?'a':'e'}`:''}${!ok&&!sk&&d<t?' · non registrat'+(p===1?'a':'e'):''}${!ok&&!sk&&d>=t?' · previst'+(p===1?'a':'e'):''}`:ex?'attività fuori programma':'riposo';
    return{c,p,ok,sk,lab,red:rd?.lv==='rosso'||(rd?.ctx||[]).includes('ill'),rdl:rd?.lv}}
  async function moSync(){const box=$('#oe-mo');if(!box)return;$('#oe-mv').classList.toggle('on',MV);$('#oe-mv').setAttribute('aria-pressed',MV);
    box.hidden=!MV;$('#oe-l').hidden=MV;if(!MV)return;
    const t=today();if(!MM)MM=t.slice(0,7);const M=moMon(MM),list=SHOWN.slice();
    const head=`<div class="oe-moh"><button type="button" data-mon="-1" aria-label="Mese precedente">‹</button><b>${esc(pd(M.from).toLocaleDateString('it-IT',{month:'long',year:'numeric'}))}</b><button type="button" data-mon="1" aria-label="Mese successivo">›</button>${MM!==t.slice(0,7)?'<button type="button" data-mon="0">Oggi</button>':''}</div>
      <div class="oe-mol"><span><i class="mc ok"></i>Fatto</span><span><i class="mc pt"></i>In parte</span><span><i class="mc sk"></i>Saltato</span><span><i class="mc ms"></i>Non registrato</span><span><i class="mc pl"></i>Previsto</span><span><i class="mc"></i>Riposo</span><span><i class="mc red"></i>Readiness rossa o malattia</span></div>`;
    if(!list.length){box.innerHTML=head+'<p class="hint">Nessun atleta da mostrare.</p>';return}
    box.innerHTML=head+'<p class="hint">Carico il mese…</p>';
    let docs;try{docs=await moDocs(list.map(a=>a.id),M.from,M.to)}catch(e){box.innerHTML=head+`<p class="oe-msg err">${esc(errIt(e))}</p>`;return}
    if(!MV||moMon(MM).from!==M.from)return;
    const ds=[...Array(M.n)].map((_,i)=>ymd(new Date(M.y,M.mm-1,i+1))),wd=['D','L','M','M','G','V','S'];
    const rows=list.map(a=>{const L={},Gy={},Rd={};for(const x of docs)if(x.owner===a.id){if(/^\d{4}-/.test(x.id))L[x.id]=x.data;else if(/^r-/.test(x.id))Rd[x.id.slice(2)]=x.data;else if(/^g-/.test(x.id))Gy[x.id.slice(2)]=x.data}
      const pm=a.team?{}:planMap(a.D.pdef,a.goal||a.D.goal,a.D.plan),cs=ds.map(d=>[d,moDay(a,d,L,Gy,Rd,pm,t)]);
      const past=cs.filter(([d,x])=>d<t||(d===t&&x.ok)),P=past.reduce((s,[,x])=>s+x.p,0),O=past.reduce((s,[,x])=>s+Math.min(x.ok,x.p),0),pc=P?Math.round(O/P*100):null;
      return`<tr><th scope="row"><button type="button" class="oe-mon" data-moa="${a.id}">${esc(a.name||'Atleta')}</button></th>${cs.map(([d,x])=>`<td class="${pd(d).getDay()%6===0?'we':''}${d===t?' td':''}"><button type="button" class="mc ${x.c}${x.red?' red':''}" data-moa="${a.id}" data-mod="${d}" title="${esc(fdate(d,{weekday:'short',day:'numeric',month:'short'}))}: ${esc(x.lab)}${x.red?' · readiness rossa o malattia':''}" aria-label="${esc((a.name||'Atleta')+', '+fdate(d,{weekday:'long',day:'numeric',month:'long'})+': '+x.lab+(x.red?', readiness rossa o malattia':''))}"></button></td>`).join('')}<td class="pc">${pc==null?'—':`<b>${O}/${P}</b><span class="hint">${pc}%</span>`}</td></tr>`}).join('');
    box.innerHTML=head+`<div class="oe-mos"><table class="oe-mot"><thead><tr><th scope="col">Atleta</th>${ds.map(d=>`<th scope="col" class="${pd(d).getDay()%6===0?'we':''}${d===t?' td':''}"><span>${wd[pd(d).getDay()]}</span>${+d.slice(8)}</th>`).join('')}<th scope="col">Fatte</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p class="hint">Tocca una casella per aprire quel giorno dell'atleta. "Fatte" conta le sedute previste fino a oggi.</p>`;
    const sc=box.querySelector('.oe-mos'),tdc=box.querySelector('thead th.td');if(sc&&tdc)sc.scrollLeft=Math.max(0,tdc.offsetLeft-sc.clientWidth/2)}
  function draw(){
    const q=$('#oe-q').value.trim().toLowerCase(),o=$('#oe-o').value;
    const tf=$('#oe-tf'),tv=tf.value,teams=[...new Set(A.map(a=>(a.D.profile?.team||'').trim()).filter(Boolean))].sort();
    tf.innerHTML=`<option value="">Tutte</option>`+teams.map(x=>`<option>${esc(x)}</option>`).join('');tf.value=teams.includes(tv)?tv:'';tf.parentElement.hidden=!teams.length;
    const SO=window.OE_SPORTS||{SPORTS:[],SPG:{}},sf=$('#oe-sf'),sv=sf.value;
    sf.innerHTML=`<option value="">Tutti</option>`+Object.entries(SO.SPG).map(([g,gn])=>`<optgroup label="${esc(gn)}">${SO.SPORTS.filter(x=>x.g===g&&A.some(a=>a.so?.id===x.id)).map(x=>`<option value="${x.id}">${esc(x.n)}</option>`).join('')}</optgroup>`).join('')+(A.some(a=>!a.so)?`<option value="-">Sport da assegnare</option>`:'');
    sf.value=[...sf.options].some(o=>o.value===sv)?sv:'';const fv=sf.value;
    let L=A.filter(a=>(!q||(a.name||'').toLowerCase().includes(q))&&(!fv||(fv==='-'?!a.so:a.so?.id===fv))&&(!tf.value||(a.D.profile?.team||'').trim()===tf.value));SHOWN=L;queueMicrotask(()=>moSync().catch(()=>{}));
    const by={name:(a,b)=>(a.name||'').localeCompare(b.name||''),race:(a,b)=>(a.days??1e9)-(b.days??1e9),last:(a,b)=>(b.lastD||'').localeCompare(a.lastD||''),warn:(a,b)=>(b.f.filter(x=>x[0]==='r').length*10+b.f.length)-(a.f.filter(x=>x[0]==='r').length*10+a.f.length)||by.name(a,b)};
    L.sort(by[o]);
    $('#oe-sum').innerHTML=`<span><b>${A.length}</b> ${A.length===1?'atleta':'atleti'}</span><span><b>${A.filter(a=>a.f.some(x=>x[0]==='r')).length}</b> da controllare</span><span><b>${A.filter(a=>!a.hasPlan).length}</b> senza piano</span>${A.some(a=>!a.so)?`<span><b>${A.filter(a=>!a.so).length}</b> senza sport</span>`:''}`;
    if(!A.length){$('#oe-l').innerHTML=`<div class="oe-empty"><h3>Nessun atleta ancora</h3><p class="hint">Invita i tuoi atleti dal pulsante <b>+ Invita atleti</b>: quando uno crea l'account, lo trovi qui e puoi preparargli il piano.</p><p><button type="button" data-goinv>+ Invita atleti</button></p></div>`;return}
    const opts=x=>A.filter(a=>a.hasPlan&&a.id!==x.id&&(a.grp||'classic')===(x.grp||'classic')).map(a=>`<option value="${a.id}">${esc(a.name||'Atleta')}</option>`).join('');
    $('#oe-l').innerHTML=L.map(a=>{if(a.team)return`<article class="oe-ath${a.f.some(x=>x[0]==='r')?' warn':''}" data-id="${a.id}">
      <div class="top2"><div><h3>${esc(a.name||'Atleta senza nome')}</h3><div class="oe-sp">${spSel(a)}</div><div class="hint">${esc(a.D.profile?.team||'')}${a.D.profile?.pos&&!a.tri?' · '+esc(a.D.profile.pos):''}</div>${a.tri&&!a.gymO?`<div class="hint">${a.race?`${esc(a.race[1])} · ${fdate(a.race[0],{day:'numeric',month:'short',year:'numeric'})} · ${dBetween(today(),a.race[0])} giorni`:'Nessuna gara in calendario'}</div>`:''}</div><label class="oe-ck"><input type="checkbox" data-sel${GS.has(a.id)?' checked':''}> Seleziona</label></div>
      <div class="oe-st ${a.st?.[0]||'n'}">${esc(a.st?.[1]||'')}</div>
      ${a.hasPlan?`<div><div class="hint">Questa settimana: ${a.tri?`sedute <b>${a.dn}/${a.as}</b> · <b>${Math.floor(a.hrs/60)} h ${String(Math.round(a.hrs%60)).padStart(2,'0')}′</b>`:`forza e cardio <b>${a.dn}/${a.as}</b>`} · carico 7 gg <b>${nf(a.ac,0)} UA</b>${a.ratio!=null&&a.ac?` · acuto:cronico ${a.ratio.toFixed(2)}`:''}</div><div class="oe-bar" aria-hidden="true"><i style="width:${a.as?Math.round(a.dn/a.as*100):0}%"></i></div></div>`:''}
      ${/ultima|Nessuna/i.test(a.st?.[1]||'')?'':`<div class="hint">${a.last?`Ultima attività ${fdate(a.last[0],{weekday:'short',day:'numeric',month:'short'})}: ${esc(a.last[1])}${a.last[2]?' · RPE '+esc(a.last[2]):''}`:'Nessuna attività registrata'}</div>`}
      <div class="oe-flags">${a.f.filter(([c,t])=>!(/^(Readiness|Malattia)/.test(a.st?.[1]||'')&&/^(Readiness|Malattia)/.test(t))).map(([c,t])=>`<span class="${c}">${esc(t)}</span>`).join('')}</div>
      <div class="oe-acts"><button type="button" class="pri" data-open>${a.hasPlan?'Apri':'Prepara il programma'}</button>
        ${opts(a)?`<select data-cp aria-label="Copia il programma da un altro atleta"><option value="">Copia il programma di…</option>${opts(a)}</select>`:''}
        <button type="button" data-rm>Rimuovi</button></div></article>`;
      const pc=a.plKm?Math.min(100,Math.round(a.dnKm/a.plKm*100)):0;
      return`<article class="oe-ath${a.f.some(x=>x[0]==='r')?' warn':''}" data-id="${a.id}">
      <div class="top2"><div><h3>${esc(a.name||'Atleta senza nome')}</h3><div class="oe-sp">${spSel(a)}</div><div class="hint">${a.goal?.name?`${esc(a.goal.name)} · ${fdate(a.goal.date,{day:'numeric',month:'short',year:'numeric'})}${a.days!=null?` · ${a.days>=0?a.days+' giorni':'conclusa'}`:''}`:'Gara non impostata'}</div></div></div>
      <div class="oe-st ${a.st?.[0]||'n'}">${esc(a.st?.[1]||'')}</div>
      ${a.hasPlan&&a.pStart>today()?`<div class="hint">Il piano inizia ${fdate(a.pStart,{weekday:'long',day:'numeric',month:'long'})}</div>`:a.hasPlan?`<div><div class="hint">Questa settimana: <b>${nf(a.dnKm)}</b> di ${nf(a.plKm)} km · ${a.dnN}/${a.plN} sedute${a.gyN?` · palestra ${a.gyD}/${a.gyN}`:''}</div><div class="oe-bar" aria-hidden="true"><i style="width:${pc}%"></i></div></div>`:''}
      ${/ultima|Nessuna/i.test(a.st?.[1]||'')?'':`<div class="hint">${a.lastD?`Ultima uscita ${fdate(a.lastD,{weekday:'short',day:'numeric',month:'short'})}: ${nf(a.last.km)} km${a.last.rpe?` · RPE ${a.last.rpe}`:''}${a.last.notes?` · “${esc(String(a.last.notes).slice(0,80))}”`:''}`:'Nessuna uscita registrata'}</div>`}
      <div class="oe-flags">${a.f.filter(([c,t])=>!(/^(Readiness|Malattia)/.test(a.st?.[1]||'')&&/^(Readiness|Malattia)/.test(t))).map(([c,t])=>`<span class="${c}">${esc(t)}</span>`).join('')}</div>
      <div class="oe-acts"><button type="button" class="pri" data-open>${a.hasPlan?'Apri':'Crea il piano'}</button>
        ${opts(a)?`<select data-cp aria-label="Copia il piano da un altro atleta"><option value="">Copia il piano di…</option>${opts(a)}</select>`:''}
        <button type="button" data-rm>Rimuovi</button></div></article>`}).join('');grp()}
  const monOf=d=>shD(d,-((pd(d).getDay()+6)%7));
  const cbOpts=()=>A.filter(a=>a.team&&a.D?.plan?.tm&&Object.keys(a.D.plan.tm.days||{}).length).map(a=>`<option value="${esc(a.id)}">${esc(a.name||'Atleta')}</option>`).join('')||'<option value="">Nessun atleta con sedute assegnate</option>';
  function cbPlan(){const g=$('#oe-gb'),q=s2=>g.querySelector(s2),src=A.find(a=>a.id===q('[data-cbs]')?.value),f0=q('[data-cbf0]')?.value,n=Math.max(1,Math.min(16,+q('[data-cbn]')?.value||0)),t0=q('[data-cbt]')?.value;
    if(!src||!f0||!t0)return null;const tm=tmN(src.D.plan.tm),out=[];let ns=0;
    for(let i=0;i<n*7;i++){const sd=shD(f0,i),dd=shD(t0,i),ids=(tm.days[sd]||[]).filter(id=>tm.lib.some(w=>w.id===id));ns+=ids.length;out.push({sd,dd,ids,ev:tm.ev[sd]})}
    return{src,tm,n,f0,t0,out,ns}}
  function cbPrev(){const p=$('#oe-gb [data-cbp]');if(!p)return;const c=cbPlan();if(!c){p.textContent='';return}
    p.textContent=`${c.ns} ${c.ns===1?'seduta':'sedute'} di ${c.src.name||'atleta'} tra ${fdate(c.f0,{day:'numeric',month:'short'})} e ${fdate(shD(c.f0,c.n*7-1),{day:'numeric',month:'short'})} → per i selezionati tra ${fdate(c.t0,{day:'numeric',month:'short'})} e ${fdate(shD(c.t0,c.n*7-1),{day:'numeric',month:'short',year:'numeric'})}.`+((pd(c.f0).getDay()!==pd(c.t0).getDay())?' Attenzione: le due date cadono in giorni diversi della settimana, quindi le sedute si spostano di giorno.':'')}
  function grp(){const TA=A.filter(a=>a.team);$('#oe-grp').hidden=!TA.length;if(!TA.length)return;
    for(const id of [...GS])if(!TA.some(a=>a.id===id))GS.delete(id);
    $('#oe-gsum').textContent=GS.size?`${GS.size} ${GS.size===1?'atleta selezionato':'atleti selezionati'}`:'Assegna sedute a più atleti insieme';
    $('#oe-sn').textContent=GS.size?`${GS.size} ${GS.size===1?'atleta selezionato':'atleti selezionati'}: ${TA.filter(a=>GS.has(a.id)).map(a=>a.name||'Atleta').join(', ')}`:'Nessun atleta selezionato';
    const KN={swim:'Nuoto',bike:'Bici',run:'Corsa',brick:'Combinato',gym:'Palestra',cardio:'Cardio'};
    const sopt=()=>Object.keys(KN).filter(k=>CL.some(w=>w.k===k)).map(k=>`<optgroup label="${KN[k]}">${CL.filter(w=>w.k===k).map(w=>`<option value="${esc(w.id)}">${esc(w.name)}${w.desc?' · '+esc(w.desc):''}</option>`).join('')}</optgroup>`).join('');
    if($('#oe-gb').childElementCount){const sl=$('#oe-gb [data-gs]'),v=sl.value;sl.innerHTML=sopt();if(CL.some(w=>w.id===v))sl.value=v;
      const cs=$('#oe-gb [data-cbs]'),cv=cs.value;cs.innerHTML=cbOpts();if([...cs.options].some(o=>o.value===cv))cs.value=cv;cbPrev();return}
    const WD=['lun','mar','mer','gio','ven','sab','dom'],T=today(),wd=n=>`<div class="wdays" role="group" aria-label="Giorni della settimana" data-${n}>${WD.map((d,i)=>`<label><input type="checkbox" value="${i}">${d}</label>`).join('')}</div>`;
    $('#oe-gb').innerHTML=`<div class="oe-gf"><h3>Assegna una seduta</h3>
      <label>Seduta<select data-gs>${sopt()}</select></label>
      ${wd('gwd')}<div class="row"><label>Dal<input type="date" data-gfr value="${T}"></label><label>Al<input type="date" data-gto value="${shD(T,27)}"></label></div>
      <label class="chk"><input type="checkbox" data-gnomd checked> Non nei giorni di partita o gara</label><label class="chk"><input type="checkbox" data-gnomd1> Non il giorno prima della partita o della gara</label>
      <p class="hint">Partite e gare sono quelle di ciascun atleta. La seduta viene copiata nella libreria dell'atleta: se l'ha già, viene sostituita con questa versione.</p>
      <div class="oe-acts"><button type="button" class="pri" data-g="as">Assegna</button><button type="button" data-g="rm">Togli nell'intervallo</button><button type="button" data-g="up">Aggiorna solo la scheda</button></div></div>
    <div class="oe-gf" data-cbf><h3>Copia un blocco di settimane</h3>
      <p class="hint">Copia le sedute di più settimane da un atleta a tutti gli atleti selezionati, a partire dalla data che scegli. Per tenere gli stessi giorni della settimana, scegli due lunedì.</p>
      <label>Da quale atleta<select data-cbs>${cbOpts()}</select></label>
      <div class="row"><label>Dalla settimana del<input type="date" data-cbf0 value="${monOf(T)}"></label><label>Quante settimane<input type="number" data-cbn min="1" max="16" value="4" inputmode="numeric"></label></div>
      <label>Per i selezionati, a partire dal<input type="date" data-cbt value="${shD(monOf(T),7)}"></label>
      <label class="chk"><input type="checkbox" data-cbr checked> Sostituisci le sedute già assegnate in quelle settimane</label><label class="chk"><input type="checkbox" data-cbe> Copia anche partite e gare</label>
      <p class="hint" data-cbp aria-live="polite"></p>
      <div class="oe-acts"><button type="button" class="pri" data-g="cb">Copia per i selezionati</button></div></div>
    <div class="oe-gf"><h3>Settimana tipo</h3><p class="hint">Solo sport di squadra: allenamenti e giorno della partita. Sostituisce la settimana tipo degli atleti selezionati.</p>
      <div><b>Allenamenti di squadra</b>${wd('gtr')}</div><label>Giorno della partita<select data-gmd><option value="">Nessuno fisso</option>${WD.map((d,i)=>`<option value="${i}">${d}</option>`).join('')}</select></label>
      <div class="oe-acts"><button type="button" class="pri" data-g="wk">Applica</button></div></div>
    <div class="oe-gf"><h3>Partita o gara</h3><label>Tipo<select data-gpk><option value="match">Partita (sport di squadra)</option><option value="race">Gara (running e triathlon)</option></select></label><div class="row"><label>Data<input type="date" data-gpd value="${T}"></label><label>Avversario, nome o distanza<input data-gpt maxlength="40" placeholder="es. vs Rossi FC, 70.3 Pescara"></label></div>
      <div class="oe-acts"><button type="button" class="pri" data-g="pm">Aggiungi</button><button type="button" data-g="px">Togli</button></div></div>
    <div class="oe-gf"><h3>Importa da Excel o CSV</h3><p class="hint">Un programma intero per tutti gli atleti selezionati: una riga per blocco o esercizio. Colonne: Data (o Settimana e Giorno), Tipo, Seduta, Descrizione, Durata, Distanza, Blocco o esercizio, Serie, Rip. distanza o durata, Intensità o carico, Recupero, Note.</p>
      <div class="oe-acts"><button type="button" data-g="tpl">Scarica il modello</button></div>
      <label>File (.xlsx o .csv)<input type="file" data-gif accept=".xlsx,.csv,text/csv"></label><label>Inizio della settimana 1 (solo con Settimana e Giorno)<input type="date" data-gis></label>
      <label class="chk"><input type="checkbox" data-gir> Sostituisci le sedute già assegnate nelle date del file</label>
      <div class="oe-acts"><button type="button" class="pri" data-g="imp">Importa per i selezionati</button></div></div>`;
    $('#oe-gb [data-cbf]').addEventListener('input',cbPrev);$('#oe-gb [data-cbf]').addEventListener('change',cbPrev);cbPrev()}
  const tmN=t=>({lib:Array.isArray(t?.lib)?t.lib:[],days:t?.days&&typeof t.days==='object'?t.days:{},wk:{tr:Array.isArray(t?.wk?.tr)?t.wk.tr:[],md:Number.isInteger(t?.wk?.md)?t.wk.md:null},ev:t?.ev&&typeof t.ev==='object'?t.ev:{}});
  const wdi=d=>(pd(d).getDay()+6)%7;
  const evK=(tm,d)=>{const e=tm.ev[d];if(e)return e.k==='none'?null:e.k==='race'?'match':e.k;if(tm.wk.md===wdi(d))return'match';if(tm.wk.tr.includes(wdi(d)))return'tr';return null};
  const gmsg=(t,err)=>{const m=$('#oe-gm');m.hidden=false;m.textContent=t;m.className='oe-msg'+(err?' err':'')};
  async function bulk(fn,okMsg){const ids=[...GS];if(!ids.length){gmsg('Seleziona almeno un atleta.',true);return}
    const{data,error}=await sb.from('docs').select('owner,data').in('owner',ids).eq('id','plan');if(error){gmsg(errIt(error),true);return}
    const rows=[];let n=0;for(const id of ids){const pl=data.find(r=>r.owner===id)?.data||{ov:{},off:0},tm=tmN(JSON.parse(JSON.stringify(pl.tm||null)));const c=fn(tm,id);if(c===false)continue;n+=typeof c==='number'?c:0;rows.push({owner:id,id:'plan',data:{...pl,tm,at:Date.now()}})}
    if(!rows.length){gmsg('Nessuna modifica da fare.',true);return}
    const{error:e2}=await sb.from('docs').upsert(rows);if(e2){gmsg(errIt(e2),true);return}gmsg(okMsg(rows.length,n));load()}
  $('#oe-lib').onclick=()=>go('a=lib');
  $('#oe-sa').onclick=()=>{for(const a of SHOWN)if(a.team)GS.add(a.id);draw()};$('#oe-s0').onclick=()=>{GS.clear();draw()};
  $('#oe-tf').onchange=draw;
  $('#oe-gb').onclick=async e=>{const b=e.target.closest('[data-g]');if(!b)return;const g=$('#oe-gb'),q=s2=>g.querySelector(s2),act=b.dataset.g,W=n=>[...g.querySelectorAll(`[data-${n}] input:checked`)].map(i=>+i.value);
    b.disabled=true;try{
    if(act==='as'||act==='rm'||act==='up'){const w=CL.find(x=>x.id===q('[data-gs]').value);if(!w){gmsg('Scegli una seduta.',true);return}
      if(act==='up'){await bulk(tm=>{const i=tm.lib.findIndex(x=>x.id===w.id);if(i<0)return false;tm.lib[i]=JSON.parse(JSON.stringify(w))},n=>`"${w.name}" aggiornata per ${n} ${n===1?'atleta':'atleti'}.`);return}
      const wd=W('gwd');let fr=q('[data-gfr]').value,to=q('[data-gto]').value;if(!fr||!to){gmsg('Scegli le date.',true);return}if(fr>to)[fr,to]=[to,fr];
      if(act==='as'&&!wd.length){gmsg('Scegli almeno un giorno della settimana.',true);return}
      const ds=[];for(let d=fr;d<=to&&ds.length<400;d=shD(d,1))if(!wd.length||wd.includes(wdi(d)))ds.push(d);
      const nomd=q('[data-gnomd]').checked,nomd1=q('[data-gnomd1]').checked;
      if(act==='as')await bulk(tm=>{const i=tm.lib.findIndex(x=>x.id===w.id),cp=JSON.parse(JSON.stringify(w));if(i<0)tm.lib.push(cp);else tm.lib[i]=cp;let n=0;
        for(const d of ds){if(nomd&&evK(tm,d)==='match'||nomd1&&evK(tm,shD(d,1))==='match')continue;const a=tm.days[d]||[];if(!a.includes(w.id)){tm.days[d]=[...a,w.id];n++}}return n},(r,n)=>`"${w.name}" assegnata a ${r} ${r===1?'atleta':'atleti'} (${n} giorni in tutto).`);
      else await bulk(tm=>{let n=0;for(const d of ds){const a=tm.days[d];if(a&&a.includes(w.id)){tm.days[d]=a.filter(x=>x!==w.id);if(!tm.days[d].length)delete tm.days[d];n++}}return n||false},(r,n)=>`"${w.name}" tolta: ${n} giorni su ${r} ${r===1?'atleta':'atleti'}.`);return}
    if(act==='cb'){const c=cbPlan();if(!c){gmsg('Scegli l\'atleta e le date.',true);return}if(!c.ns){gmsg('In quelle settimane l\'atleta scelto non ha sedute assegnate.',true);return}
      const rp=q('[data-cbr]').checked,ce=q('[data-cbe]').checked,used=new Set(c.out.flatMap(x=>x.ids));
      if(!confirm(`Copiare ${c.n} ${c.n===1?'settimana':'settimane'} di ${c.src.name||'atleta'} (${c.ns} sedute) su ${GS.size} ${GS.size===1?'atleta':'atleti'}?${rp?' Le sedute già assegnate in quelle settimane vengono sostituite.':''}`))return;
      await bulk(tm=>{for(const id of used){const w=c.tm.lib.find(x=>x.id===id),cp=JSON.parse(JSON.stringify(w)),i=tm.lib.findIndex(x=>x.id===id);if(i<0)tm.lib.push(cp);else tm.lib[i]=cp}let n=0;
        for(const x of c.out){if(rp)delete tm.days[x.dd];if(x.ids.length){const a=tm.days[x.dd]||[];tm.days[x.dd]=[...a,...x.ids.filter(id=>!a.includes(id))];n+=x.ids.length}
          if(ce&&x.ev&&(x.ev.k==='match'||x.ev.k==='race'))tm.ev[x.dd]=JSON.parse(JSON.stringify(x.ev))}return n},(r,n)=>`Blocco copiato su ${r} ${r===1?'atleta':'atleti'}: ${c.ns} sedute ciascuno, dal ${fdate(c.t0,{day:'numeric',month:'long'})}.`);return}
    if(act==='tpl'){window.OE_TM?.template();return}
    if(act==='imp'){const fl=q('[data-gif]').files[0];if(!fl){gmsg('Scegli il file.',true);return}
      const P=await window.OE_TM.read(fl,q('[data-gis]').value);if(P.err){gmsg(P.err,true);return}const rp=q('[data-gir]').checked;
      await bulk(tm=>{const r=window.OE_TM.merge(tm,P,{replace:rp});return r.nd},(r,n)=>`Importato per ${r} ${r===1?'atleta':'atleti'}: ${P.ss.length} sedute dal file (${n} assegnazioni in tutto)${P.ev.length?`, ${P.ev.length} tra gare e partite`:''}.${P.warn.length?` ${P.warn.length} ${P.warn.length===1?"riga ignorata":"righe ignorate"}.`:''}`);q('[data-gif]').value='';return}
    if(act==='wk'){const tr=W('gtr'),mv=q('[data-gmd]').value;await bulk((tm,id)=>{if(A.find(a=>a.id===id)?.tri)return false;tm.wk={tr,md:mv===''?null:+mv}},r=>`Settimana tipo applicata a ${r} ${r===1?'atleta':'atleti'}.`);return}
    if(act==='pm'||act==='px'){const d=q('[data-gpd]').value,t2=q('[data-gpt]').value.trim().slice(0,40);if(!d){gmsg('Scegli la data.',true);return}
      const pk=q('[data-gpk]').value,pn=pk==='race'?'Gara':'Partita';
      if(act==='pm')await bulk(tm=>{tm.ev[d]={k:pk,...(t2?{t:t2}:{})}},r=>`${pn} del ${fdate(d,{day:'numeric',month:'long'})} aggiunta a ${r} ${r===1?'atleta':'atleti'}.`);
      else await bulk(tm=>{let ch=false;if(tm.ev[d]?.k===pk){delete tm.ev[d];ch=true}if(pk==='race')return ch?0:false;if(tm.wk.md===wdi(d)){tm.ev[d]={k:'none'};ch=true}return ch?0:false},r=>`${pn} del ${fdate(d,{day:'numeric',month:'long'})} tolta per ${r} ${r===1?'atleta':'atleti'}.`)}
    }finally{b.disabled=false}};
  function spSel(a){const SO=window.OE_SPORTS||{SPORTS:[],SPG:{}};
    return`<select data-sp aria-label="Sport di ${esc(a.name||'atleta')}"${a.so?'':' class="need"'}>${a.so?'':'<option value="">Assegna lo sport…</option>'}${Object.entries(SO.SPG).map(([g,gn])=>`<optgroup label="${esc(gn)}">${SO.SPORTS.filter(x=>x.g===g).map(x=>`<option value="${x.id}"${a.so?.id===x.id?' selected':''}>${esc(x.id===a.so?.id?a.spn:x.n)}</option>`).join('')}</optgroup>`).join('')}</select>`}
  const fcount=()=>{const n=[$('#oe-tf').value,$('#oe-sf').value].filter(Boolean).length+($('#oe-o').value!=='warn'?1:0);$('#oe-fb').textContent=n?`Filtri · ${n}`:'Filtri';$('#oe-fb').classList.toggle('on',!!n)};
  $('#oe-fb').onclick=()=>{const t=$('#oe-tools');t.hidden=!t.hidden;$('#oe-fb').setAttribute('aria-expanded',String(!t.hidden))};
  for(const id of ['#oe-tf','#oe-sf','#oe-o'])$(id).addEventListener('change',fcount);
  $('#oe-mv').onclick=()=>{MV=!MV;moSync().catch(()=>{})};$('#oe-mo').addEventListener('click',e=>{const m=e.target.closest('[data-mon]');if(m){const v=+m.dataset.mon;if(!v)MM=null;else{const M=moMon(MM);MM=ymd(new Date(M.y,M.mm-1+v,1)).slice(0,7)}moSync().catch(()=>{});return}const c=e.target.closest('[data-moa]');if(c)go('a='+c.dataset.moa+(c.dataset.mod?'&d='+c.dataset.mod:''))});
  $('#oe-q').oninput=draw;$('#oe-o').onchange=draw;$('#oe-sf').onchange=draw;$('#oe-rf').onclick=()=>load();
  $('#oe-l').onclick=async e=>{if(e.target.closest('[data-goinv]')){$('#oe-invb').click();return}const art=e.target.closest('[data-id]');if(!art)return;const a=A.find(x=>x.id===art.dataset.id);
    if(e.target.closest('[data-open]'))go('a='+a.id);
    if(e.target.closest('[data-rm]')){if(!confirm(`Rimuovere ${a.name||'questo atleta'}? Non vedrai più i suoi dati; lui mantiene tutto e potrà gestire il piano da solo.`))return;const{error}=await sb.rpc('remove_athlete',{a:a.id});if(error)alert(errIt(error));else load()}};
  $('#oe-l').onchange=async e=>{const ck=e.target.closest('[data-sel]');if(ck){const id=ck.closest('[data-id]').dataset.id;if(ck.checked)GS.add(id);else GS.delete(id);grp();return}
    const sp=e.target.closest('[data-sp]');
    if(sp){const art=sp.closest('[data-id]'),a=A.find(x=>x.id===art.dataset.id),o=(window.OE_SPORTS?.SPORTS||[]).find(x=>x.id===sp.value);if(!o)return;
      const data={id:o.id,at:Date.now()};if(o.free){const nm=prompt('Quale sport di squadra?',a.so?.id==='squadra'?a.spn:'');if(nm&&nm.trim())data.name=nm.trim().slice(0,40)}
      sp.disabled=true;const{error}=await sb.from('docs').upsert({owner:a.id,id:'sport',data});if(error){alert(errIt(error));draw()}else load();return}
    const s=e.target.closest('[data-cp]');if(!s||!s.value)return;const art=s.closest('[data-id]'),to=A.find(x=>x.id===art.dataset.id),src=A.find(x=>x.id===s.value);s.value='';
    if(to.team){if(!confirm(`Copiare il programma di ${src.name} (sedute, giorni assegnati e impegni di squadra) su ${to.name}?${to.hasPlan?' Il programma attuale di '+to.name+' viene sostituito (le sedute registrate restano).':''}`))return;
      const{error}=await sb.from('docs').upsert({owner:to.id,id:'plan',data:{...(to.D.plan||{ov:{},off:0}),tm:src.D.plan.tm,at:Date.now()}});if(error)alert(errIt(error));else load();return}
    if(!confirm(`Copiare il piano di ${src.name} su ${to.name}?${to.hasPlan?' Il piano attuale di '+to.name+' viene sostituito (le uscite registrate restano).':''}${to.goal?' Il piano si sposta sulla data della gara di '+to.name+'.':' Anche la gara di '+src.name+' viene impostata.'}`))return;
    const rows=[{owner:to.id,id:'pdef',data:{...src.D.pdef,at:Date.now()}},{owner:to.id,id:'plan',data:{ov:src.D.plan?.ov||{},off:+src.D.plan?.off||0,...(src.D.plan?.str?{str:src.D.plan.str}:{}),at:Date.now()}}];
    if(!to.goal&&src.goal)rows.push({owner:to.id,id:'goal',data:{...src.goal,at:Date.now()}});
    const{error}=await sb.from('docs').upsert(rows);if(error)alert(errIt(error));else load()};
  load();
  sb.channel('coach-'+OE.me).on('postgres_changes',{event:'*',schema:'public',table:'profiles'},()=>load()).subscribe();
}

/* ---------- avvio ---------- */
async function start(session){
  document.getElementById('oe-auth')?.remove();
  const uid=session.user.id;OE.me=uid;OE.email=session.user.email;
  let P=await getProfile(uid);
  const pi=pendingInvite();
  if(pi){try{localStorage.removeItem('oe-invito')}catch(e){}
    if(P.role!=='coach'&&P.coach_id==null){const r=await join(pi);if(r.ok){P=await getProfile(uid);setTimeout(()=>window.toastOE?.(`Collegato a ${r.name}`),1500)}else alert(r.msg)}}
  let wantCoach=null;try{wantCoach=localStorage.getItem('oe-role');localStorage.removeItem('oe-role')}catch(e){}
  if(wantCoach==='coach'&&P.role!=='coach'&&!P.coach_id){const{error}=await sb.rpc('become_coach');if(!error)P=await getProfile(uid)}
  OE.profile=P;OE.role=P.role;
  await stravaReturn();
  const a=qs.get('a')||(qs.get('strava')&&P.role==='coach'?'me':null);
  if(P.role==='coach'&&!a){coachScreen();fab();await maybeReset();return}
  if(P.role==='coach'&&a==='lib'){OE.teamLib=true;document.title='Libreria della squadra · Threshold'}
  if(P.role==='coach'&&a&&a!=='me'&&a!=='lib'){
    const{data}=await sb.from('profiles').select('id,name').eq('id',a).eq('coach_id',uid).maybeSingle();
    if(!data){alert('Atleta non trovato tra i tuoi.');go('');return}
    target=data.id;OE.viewing={id:data.id,name:data.name};document.title=(data.name||'Atleta')+' · Threshold';
  }else{target=uid;OE.locked=P.role!=='coach'&&!!P.coach_id;document.documentElement.classList.toggle('locked',OE.locked)}
  fab();gateOk();maybeReset()}
const ready=()=>new Promise(r=>document.readyState==='loading'?addEventListener('DOMContentLoaded',r,{once:true}):r());
(async()=>{
  await ready();
  const{data:{session}}=await sb.auth.getSession();
  if(session)start(session);else authScreen();
  let started=!!session;
  sb.auth.onAuthStateChange((ev,s)=>{if(ev==='SIGNED_IN'&&s&&!started){started=true;start(s)}if(ev==='SIGNED_OUT'&&started)go('')});
})();
})();
