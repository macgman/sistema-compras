const V='compra-shell-v59-archivo-historial',SHELL=['./','./index.html','./manifest.webmanifest','./icon.svg'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).catch(()=>{}))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);
  if(r.method!=='GET'||u.origin!==location.origin)return; // Firebase, servidor de acceso y CDN van directo a la red
  if(u.searchParams.has('v')){ // CSS/JS con ?v=: la versión va en la dirección, así que la copia guardada es idéntica
    // → se sirve al instante desde la caché (antes se volvía a descargar todo en cada apertura).
    // Una actualización cambia ?v= y por lo tanto se descarga la versión nueva.
    e.respondWith(caches.match(r).then(m=>m||fetch(r,{cache:'no-store'}).then(res=>{if(res.ok&&res.status===200){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp)).catch(()=>{})}return res})));return}
  if(/\/img\//.test(u.pathname)){ // imágenes: primero red, caché como respaldo
    e.respondWith(fetch(r,{cache:'no-store'}).then(res=>{if(res.ok&&res.status===200){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp)).catch(()=>{})}return res}).catch(()=>caches.match(r)));return}
  e.respondWith(fetch(r).then(res=>{if(res.ok&&res.status===200){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp)).catch(()=>{})}return res}).catch(()=>caches.match(r).then(m=>m||caches.match('./index.html'))))});
