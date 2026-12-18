const CACHE='family-connect-demo-v10';
const ASSETS=['./','./index.html','./style.css','./app.js','./manifest.webmanifest','./icon.svg','./relay.html','./relay.css','./relay.js','./family-v1.html','./family-v1.css','./family-v1.js'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
 // Prefer current GitHub Pages content. Never cache or silently serve 404 as a new release.
 event.respondWith(fetch(request).then(response=>{
  if(response.ok)return response;
  return caches.match(request,{ignoreSearch:true}).then(cached=>cached||response);
 }).catch(()=>caches.match(request,{ignoreSearch:true})));
});
