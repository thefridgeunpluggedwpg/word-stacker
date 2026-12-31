'use strict';
const RELEASE='2.5.1';
const CACHE='word-stacker-v'+RELEASE;
const BASE_ASSETS=['./','./index.html','./icons/favicon.ico','./icons/favicon-32.png','./assets/fonts/titan-one.woff2','./assets/share-v21.png','./assets/logo.png','./style.css','./manifest.webmanifest','./vendor/three.min.js','./js/engine.js','./js/net.js','./js/view.js','./js/app.js','./js/ai-worker.js','./js/turn-timer.js','./assets/data/dictionary.txt','./assets/fonts/onest.woff2','./assets/fonts/zilla-bold.woff2','./icons/apple-touch-icon.png','./icons/icon-192.png','./icons/icon-512.png','./icons/icon-maskable-512.png',
...['pick-1','pick-2','pick-3','place-1','place-2','stack-1','stack-2','paper-1','paper-2','paper-3','invalid-1','bell-1','bell-2','bell-3'].map(n=>'./assets/sfx/'+n+'.mp3')];
const CODE=new Set(['./style.css','./vendor/three.min.js','./js/engine.js','./js/net.js','./js/view.js','./js/app.js','./js/ai-worker.js','./js/turn-timer.js']);
const ASSETS=BASE_ASSETS.map(u=>CODE.has(u)?u+'?v='+RELEASE:u);
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const c=await caches.open(CACHE);
 try{
  await c.addAll(ASSETS.map(u=>new Request(u,{cache:'reload'})));
  const engine=await (await c.match('./js/engine.js?v='+RELEASE)).text();
  const app=await (await c.match('./js/app.js?v='+RELEASE)).text();
  const html=await (await c.match('./index.html')).text();
  if(!engine.includes("const ENGINE_VERSION='"+RELEASE+"'")||
     !app.includes("const VERSION='"+RELEASE+"'")||
     !html.includes('./js/engine.js?v='+RELEASE))throw Error('Update files do not match. Try again shortly.');
 }catch(err){await caches.delete(CACHE);throw err;}
})()));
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
   // Serve the page belonging to this activated release, together with its assets.
   const hit=await cache.match('./index.html');if(hit)return hit;
   return fetch(req,{cache:'no-store'});
  }
  const code=/\.(js|css)$/.test(url.pathname);
  if(code&&url.search){
   // Never substitute another release's script or stylesheet.
   const hit=await cache.match(req);
   if(hit)return hit;
   return fetch(req,{cache:'no-store'});
  }
  const hit=await cache.match(req,{ignoreSearch:!code});if(hit)return hit;
  if(code){
   for(const request of await cache.keys()){
    const key=new URL(request.url);
    if(key.pathname===url.pathname&&key.search==='?v='+RELEASE)return cache.match(request);
   }
  }
  const res=await fetch(req);
  if(res.ok&&res.status===200&&res.type==='basic')await cache.put(url.origin+url.pathname,res.clone());
  return res;
 })());
});

self.addEventListener('notificationclick',e=>{
 e.notification.close();
 const code=e.notification.data?.code;
 if(typeof code!=='string'){
  e.waitUntil((async()=>{const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});const own=list.find(c=>c.url.startsWith(self.registration.scope));if(own){try{await own.focus();}catch{}}else await self.clients.openWindow(self.registration.scope);})());
  return;
 }
 e.waitUntil((async()=>{
  const scope=self.registration.scope;
  const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  const own=list.filter(c=>c.url.startsWith(scope));
  const client=own.find(c=>c.focused)||own.find(c=>c.visibilityState==='visible')||own[0];
  if(client){
   try{await client.focus();}catch{}
   client.postMessage({type:'OPEN_TURN_GAME',code});
   return;
  }
  const url=new URL(scope);url.searchParams.set('room',code);
  await self.clients.openWindow(url.href);
 })());
});

function pushLookupRoom(id){
 return new Promise(resolve=>{
  let done=false;const finish=v=>{if(!done){done=true;resolve(v);}};
  setTimeout(()=>finish(null),1500);
  (async()=>{
   try{
    const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    if(list.length){
     const ch=new MessageChannel();
     ch.port1.onmessage=e=>{if(e.data&&typeof e.data.code==='string')finish(e.data.code);};
     for(const c of list)c.postMessage({type:'PUSH_ROOM_LOOKUP',room:id},[ch.port2]);
     // If no open page answers (for example another site's tab), fall back to IndexedDB below.
     setTimeout(fromDb,700);
     return;
    }
   }catch{}
   fromDb();
  })();
  function fromDb(){
   try{
    const req=indexedDB.open('word-stacker-push',1);
    req.onupgradeneeded=()=>{try{req.result.createObjectStore('rooms');}catch{}};
    req.onsuccess=()=>{
     try{const g=req.result.transaction('rooms','readonly').objectStore('rooms').get(id);g.onsuccess=()=>finish(g.result||null);g.onerror=()=>finish(null);}catch{finish(null);}
    };
    req.onerror=()=>finish(null);
   }catch{finish(null);}
  }
 });
}
self.addEventListener('push',e=>{
 let data={};try{data=e.data?e.data.json():{};}catch{}
 e.waitUntil((async()=>{
  const id=typeof data.room==='string'?data.room:null;
  const invitation=(data.kind==='rematch'||data.kind==='newgame')&&typeof data.nextCode==='string'&&/^[A-Z0-9]{6}$/.test(data.nextCode);
  let code=invitation?data.nextCode:(id?await pushLookupRoom(id):null);
  if(invitation&&typeof data.nextRoom==='string'){
   try{await pushStoreRoom(data.nextRoom,code);}catch{}
  }
  const name=typeof data.name==='string'?data.name.trim().slice(0,24):'';
  let title='Your turn in Word Stacker',body=name?name+' played. It is your turn.':'Your opponent played. It is your turn.';
  if(data.kind==='join'){title=name?name+' joined your Word Stacker game':'A friend joined your Word Stacker game';body='Tap to open the game.';}
  if(data.kind==='over'){title=name?'Game finished vs '+name:'Word Stacker game finished';body=(name||'Your opponent')+' made the final move. Tap to see the result.';}
  if(data.kind==='rematch'){title=(name||'Your opponent')+' wants a rematch';body='Tap to join the new Word Stacker game.';}
  if(data.kind==='newgame'){title=(name||'Your opponent')+' started a new game';body='Tap to join the new Word Stacker game.';}
  const options={body,icon:new URL('./icons/icon-192.png',self.registration.scope).href,badge:new URL('./icons/favicon-32.png',self.registration.scope).href,data:{code,room:id}};
  if(code){options.tag='word-stacker-turn-'+code;options.renotify=true;}
  await self.registration.showNotification(title,options);
  if(invitation){try{for(const c of await self.clients.matchAll({type:'window',includeUncontrolled:true}))if(c.url.startsWith(self.registration.scope))c.postMessage({type:'PUSH_INVITE'});}catch{}}
  try{
   if(self.navigator.setAppBadge){
    const shown=await self.registration.getNotifications();
    await self.navigator.setAppBadge(Math.max(1,shown.length));
   }
  }catch{}
 })());
});
self.addEventListener('pushsubscriptionchange',e=>{
 e.waitUntil((async()=>{
  try{
   const sub=await self.registration.pushManager.subscribe((e.oldSubscription&&e.oldSubscription.options)||{userVisibleOnly:true});
   const list=await self.clients.matchAll({type:'window',includeUncontrolled:true});
   for(const c of list)c.postMessage({type:'PUSH_RESUBSCRIBE'});
   return sub;
  }catch{}
 })());
});

function pushStoreRoom(id,code){
 return new Promise(resolve=>{
  try{
   const req=indexedDB.open('word-stacker-push',1);
   req.onupgradeneeded=()=>{try{req.result.createObjectStore('rooms');}catch{}};
   req.onsuccess=()=>{
    try{const db=req.result,tx=db.transaction('rooms','readwrite');tx.objectStore('rooms').put(code,id);
     tx.oncomplete=()=>{db.close();resolve(true);};tx.onerror=()=>{db.close();resolve(false);};}catch{resolve(false);}
   };
   req.onerror=()=>resolve(false);
  }catch{resolve(false);}
 });
}
