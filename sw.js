'use strict';
const CACHE='word-stacker-v2.3.0';
const ASSETS=['./','./index.html','./icons/favicon.ico','./icons/favicon-32.png','./assets/fonts/titan-one.woff2','./assets/share-v21.png','./assets/logo.png','./style.css','./manifest.webmanifest','./vendor/three.min.js','./js/engine.js','./js/net.js','./js/view.js','./js/app.js','./js/ai-worker.js','./assets/data/dictionary.txt','./assets/fonts/onest.woff2','./assets/fonts/zilla-bold.woff2','./icons/apple-touch-icon.png','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable-512.png',
...['pick-1','pick-2','pick-3','place-1','place-2','stack-1','stack-2','paper-1','paper-2','paper-3','invalid-1','bell-1','bell-2','bell-3'].map(n=>'./assets/sfx/'+n+'.mp3')];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS.map(u=>new Request(u,{cache:'reload'}))))));
self.addEventListener('message',e=>{if(e.data?.type==='SKIP_WAITING')self.skipWaiting();});
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const k of await caches.keys())if(k.startsWith('word-stacker-')&&k!==CACHE)await caches.delete(k);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const req=e.request,url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
 if(req.headers.has('range'))return;
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  if(req.mode==='navigate'){
   const hit=await cache.match('./index.html');if(hit)return hit;
   try{return await fetch(req);}catch(err){throw err;}
  }
  const hit=await cache.match(req,{ignoreSearch:true});if(hit)return hit;
  const res=await fetch(req);
  if(res.ok&&res.status===200&&res.type==='basic')await cache.put(url.origin+url.pathname,res.clone());
  return res;
 })());
});
