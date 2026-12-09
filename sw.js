/* Keeps a copy of the app on this computer so it works with no internet. Only the app and blank forms - never your data. */
importScripts('version.js');
const CACHE='gazsafe-pc-'+self.APP_VERSION;
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const list=await(await fetch('files.json',{cache:'reload'})).json();
  const c=await caches.open(CACHE);
  await c.addAll(list.map(f=>new Request(f,{cache:'reload'})));
  await self.skipWaiting();
})()));
/* only ever remove our own old copies */
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  for(const k of await caches.keys())if(k.startsWith('gazsafe-pc-')&&k!==CACHE)await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=='GET'||u.origin!==location.origin||e.request.cache==='no-store')return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    const hit=await c.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'?await c.match('index.html'):null);
    if(hit)return hit;
    const r=await fetch(e.request);
    /* the reading tools (about 12 MB) are saved the first time they are used, then work offline */
    if(r.ok&&/\/lib\/(ocr|pdfjs)\//.test(u.pathname)){try{await c.put(e.request,r.clone());}catch(_){}}
    return r;
  })());
});
