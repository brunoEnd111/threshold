/* Threshold · funzionamento offline: prima la rete, poi la copia salvata */
const C='th-v48';
const SHELL=['./','index.html','config.js','supabase.js','oe-cloud.js','bg-home.jpg','manifest.webmanifest','icons/icon-192.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin)return; // i dati di Supabase non passano dalla cache
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok){const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp))}return r})
    .catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match('index.html'))));
});
/* promemoria push */
self.addEventListener('push',e=>{let m={};try{m=e.data?e.data.json():{}}catch(x){m={body:e.data&&e.data.text()}}
  e.waitUntil(self.registration.showNotification(m.title||'Threshold',{body:m.body||'',tag:m.tag||'th',renotify:true,icon:'icons/icon-192.png',badge:'icons/icon-192.png',data:{url:m.url||'./'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const u=new URL(e.notification.data?.url||'./',self.registration.scope).href;
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l)if(c.url.startsWith(self.registration.scope)&&'focus' in c){if(u.includes('?')&&c.url!==u&&'navigate' in c)return c.navigate(u).then(w=>(w||c).focus()).catch(()=>c.focus());return c.focus()}return clients.openWindow(u)}))});
