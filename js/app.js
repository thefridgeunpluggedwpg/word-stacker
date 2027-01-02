'use strict';
(()=>{
const VERSION='2.5.2',CHANNEL='live';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store={
 get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d;}catch{return d;}},
 set(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{toast('This device could not save the game. Free some browser storage.');}}
};
let opts=Object.assign({music:45,sfx:75,muted:false,vibrate:true,flat:false,reverseTwist:false},store.get('ws2-options',{}));
let local=store.get('ws2-local',null),rooms=store.get('ws2-rooms',[]);
let G=null,session=null,pending=[],selected=null,busy=false,handoff=false,dictReady=false,screen='home';
let cursor={r:7,c:7},drag=null,syncing=false,syncError=false,modalKind='',installEvent=null,swReg=null;
let rackEls=new Map(),toastTimer,aiTimer,generation=0,viewReady=false;
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),b=>b.toString(16).padStart(2,'0')).join('');
const versionText=()=>'v'+VERSION+' · '+CHANNEL;

const Sound=(()=>{
 let ctx=null,music=null,index=Math.floor(Math.random()*6);
 const tracks=['wood-paneled-lounge','bossa-stacker','velvet-concierge','sunday-crossword','reverie-at-the-round-table','tile-by-tile'];
 const counts={pick:3,place:2,stack:2,paper:3,invalid:1,bell:3},buffers={};
 function unlock(){
  if(!ctx){try{
   ctx=new (window.AudioContext||window.webkitAudioContext)();
   for(const [k,n] of Object.entries(counts)){buffers[k]=[];for(let i=1;i<=n;i++)fetch('./assets/sfx/'+k+'-'+i+'.mp3').then(r=>r.arrayBuffer()).then(a=>ctx.decodeAudioData(a)).then(b=>buffers[k].push(b)).catch(()=>{});}
  }catch{return;}}
  if(ctx.state==='suspended')ctx.resume();
 }
 function apply(){
  if(music){
   music.volume=opts.muted?0:opts.music/100*.55;
   if(opts.muted||!opts.music||screen!=='game'||document.hidden)music.pause();else music.play().catch(()=>{});
  }
  $$('[data-do="mute"]').forEach(b=>{b.innerHTML='<svg><use href="#i-'+(opts.muted?'mute':'sound')+'"/></svg>';b.setAttribute('aria-label',opts.muted?'Unmute sound':'Mute sound');b.title=opts.muted?'Unmute sound':'Mute sound';});
 }
 function start(){
  if(!music){
   music=new Audio();music.preload='none';music.src='./assets/audio/music/'+tracks[index]+'.m4a';
   music.onended=()=>{index=(index+1)%tracks.length;music.src='./assets/audio/music/'+tracks[index]+'.m4a';apply();};
  }
  apply();
 }
 function play(k,delay=0,volume=1){
  if(opts.muted||!ctx||!buffers[k]?.length)return;
  const src=ctx.createBufferSource(),gain=ctx.createGain();
  src.buffer=buffers[k][Math.floor(Math.random()*buffers[k].length)];
  src.playbackRate.value=.94+Math.random()*.12;gain.gain.value=opts.sfx/100*(k==='bell'?.32:.65)*volume;
  src.connect(gain);gain.connect(ctx.destination);src.start(ctx.currentTime+delay);
 }
 return {unlock,start,apply,play};
})();
document.addEventListener('pointerdown',()=>Sound.unlock(),{capture:true});
document.addEventListener('keydown',()=>Sound.unlock(),{capture:true});
function toast(msg,ms=2600){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.hidden=true,ms);}
(()=>{
 const seen=store.get('ws2-seen',{});let changed=false;
 for(const r of rooms)if(r.game&&!Object.prototype.hasOwnProperty.call(seen,r.game.id)){
  seen[r.game.id]=r.game.history.length;changed=true;
 }
 if(changed)store.set('ws2-seen',seen);
})();
function saveOpts(){store.set('ws2-options',opts);Sound.apply();}

// Rack arrangement is local UI state, stored by game, player and tile ID.
const RACK_KEY='ws2-rack-orders';
let rackOrders=store.get(RACK_KEY,{});
if(!rackOrders||typeof rackOrders!=='object'||Array.isArray(rackOrders))rackOrders={};
function writeRackOrders(){store.set(RACK_KEY,rackOrders);}
function gameRackEntry(id,create=true){
 const key=String(id);
 if(!rackOrders[key]&&create){
  rackOrders[key]={};
  const keys=Object.keys(rackOrders);
  while(keys.length>40)delete rackOrders[keys.shift()];
 }
 return rackOrders[key];
}
function mergeRack(rack,order){
 const available=new Map(rack.map(t=>[String(t.id),t]));
 if(!Array.isArray(order))return rack.slice();
 const used=new Set(),slots=[];
 for(const id of order){
  const key=String(id);
  if(available.has(key)&&!used.has(key)){slots.push(available.get(key));used.add(key);}
  else slots.push(null);
 }
 const fresh=rack.filter(t=>{const key=String(t.id);if(used.has(key))return false;used.add(key);return true;});
 let f=0;const merged=[];
 for(const t of slots){
  if(t)merged.push(t);
  else if(f<fresh.length)merged.push(fresh[f++]);
 }
 return merged.concat(fresh.slice(f));
}
function applyRackOrders(){
 if(!G||!session)return;
 const latest=store.get(RACK_KEY,null);
 if(latest&&typeof latest==='object'&&!Array.isArray(latest))rackOrders=latest;
 const entry=gameRackEntry(G.id);let changed=false;
 G.players.forEach((p,i)=>{
  if(session.kind==='online'){
   if(i!==session.index)return;
  }else if(p.ai)return;
  const merged=mergeRack(p.rack,entry[i]);
  p.rack=merged;
  const ids=merged.map(t=>t.id);
  if(!Array.isArray(entry[i])||entry[i].join(',')!==ids.join(',')){entry[i]=ids;changed=true;}
 });
 if(changed)writeRackOrders();
}
function rememberRack(){
 if(!G||!session)return;
 const latest=store.get(RACK_KEY,null);
 if(latest&&typeof latest==='object'&&!Array.isArray(latest))rackOrders=latest;
 const i=viewer(),entry=gameRackEntry(G.id);
 entry[i]=G.players[i].rack.map(t=>t.id);writeRackOrders();
}
// Preserve arrangements saved by earlier versions before the home screen refreshes games.
{
 const legacy=[];
 if(local?.game)legacy.push({game:local.game,kind:'local'});
 for(const r of rooms)if(r?.game)legacy.push({game:r.game,kind:'online',index:r.index});
 let changed=false;
 for(const old of legacy){
  const g=old.game;
  if(g.id==null||!Array.isArray(g.players)||gameRackEntry(g.id,false))continue;
  const entry=gameRackEntry(g.id);
  g.players.forEach((p,i)=>{
   if((old.kind==='online'&&i===old.index)||(old.kind==='local'&&!p.ai))entry[i]=(p.rack||[]).map(t=>t.id);
  });
  changed=true;
 }
 if(changed)writeRackOrders();
}
function preserveDraft(prev,next){
 if(!prev||!next||next.ended||!session||session.kind!=='online')return [];
 const p=next.players[session.index];
 return pending.filter(m=>{
  if(!p?.rack.some(t=>t.id===m.id))return false;
  const before=prev.board[m.r]?.[m.c]||[],after=next.board[m.r]?.[m.c];
  if(!after||after.length>=E.MAX_STACK_HEIGHT)return false;
  if(before.length!==after.length||before.some((t,i)=>t.id!==after[i].id))return false;
  const under=after[after.length-1];
  return !under||under.l!==m.l;
 });
}
function restoreDraftMessage(before,after){
 const count=before-after;
 if(count>0)toast(count===1?'An unplayed tile returned to your rack.':count+' unplayed tiles returned to your rack.');
}

// Each window reads saved games once. Merge rooms that another window created,
// for example when an invitation opens in a separate tab.
let knownRoomCodes=new Set(rooms.map(r=>r.code));
function mergeOtherWindowRooms(){
 try{
  const stored=JSON.parse(localStorage.getItem('ws2-rooms')||'[]');
  if(!Array.isArray(stored))return false;
  let changed=false;
  for(const other of stored){
   if(!other||!other.code||!other.game)continue;
   const mine=rooms.find(r=>r.code===other.code);
   if(!mine){
    if(!knownRoomCodes.has(other.code)){rooms.unshift(other);knownRoomCodes.add(other.code);changed=true;}
   }else if(mine.game&&mine.game.id===other.game.id&&!(session?.kind==='online'&&session.code===mine.code)&&
            typeof Net!=='undefined'&&Net.newer&&Net.newer(mine.game,other.game)===other.game&&other.game!==mine.game){
    mine.game=other.game;changed=true;
   }
  }
  return changed;
 }catch{return false;}
}
function save(){
 mergeOtherWindowRooms();
 if(G&&session)applyRackOrders();
 if(!G||!session){store.set('ws2-active',null);return;}
 const draft=pending.map(p=>({id:p.id,r:p.r,c:p.c,l:p.l,under:(E.top(G,p.r,p.c)?.id??null)}));
 if(session.kind==='local'){local={game:G,draft,handoff};store.set('ws2-local',local);}
 else{
  let r=rooms.find(x=>x.code===session.code);
  if(!r){r={code:session.code};rooms.unshift(r);}
  Object.assign(r,{game:G,draft,index:session.index,token:session.token});
  if(rooms.length>12){
  const keep=rooms.slice(0,12);
  const prev=G?.previousRoom&&rooms.find(x=>x.code===G.previousRoom);
  if(prev&&!keep.includes(prev)){
   let drop=keep.length-1;
   keep[drop]=prev;
  }
  rooms=keep;
 }
 rooms=rooms.slice(0,12);for(const x of rooms)knownRoomCodes.add(x.code);store.set('ws2-rooms',rooms);
 }
 store.set('ws2-active',{kind:session.kind,code:session.code});
 checkTurnAlerts();
}
function canAct(){return !!G&&dictReady&&!busy&&!playback&&!G.ended&&!G.waiting&&!handoff&&!G.players[G.turn].ai&&(session.kind!=='online'||G.turn===session.index);}
function viewer(){return session.kind==='online'?session.index:G.turn;}
function covered(){return handoff||(session.kind==='local'&&G.players[G.turn].ai);}
function canReorder(){return !!G&&!busy&&!playback&&!G.ended&&!covered();}
function setScreen(s){
 screen=s;$('#home').hidden=s!=='home';$('#game').hidden=s!=='game';
 if(viewReady)View.setActive(s==='game');Sound.apply();
}
function watch(){
 if(session?.kind!=='online')return;
 const gen=generation;
 Net.watch(session.code,(s,g)=>{if(gen!==generation)return;if(s)receive(s);if(g)applyGuest(g);});
}
function openGame(g,s,draft=[],returned=false){
 clearReturns();cancelPlayback();aiThinking=false;
 cancelDrag();closeModal();clearTimeout(aiTimer);Net.closeLive();generation++;
 G=g;session=s;busy=false;syncing=false;syncError=false;
 handoff=s.kind==='local'&&g.type==='local'&&!g.ended&&(returned||!!local?.handoff && local.game.id===g.id);
 pending=restore(draft);selected=null;rackEls.clear();
 setScreen('game');View.setFlat(opts.flat);View.reset(false);watch();
 if(s.kind==='online')closeTurnNotification(s.code);
 $('#return-note').hidden=true;
 if(returned){
  const n=$('#return-note');
  n.innerHTML=G.ended?'<b>This game has finished.</b>':G.waiting?'<b>Waiting for your friend</b>':canAct()?'<b>Your turn</b><span>Welcome back. Your game is saved.</span>':
   handoff?'<b>'+esc(G.players[G.turn].name)+'’s turn</b>':'<b>Waiting for '+esc(G.players[G.turn].name)+'</b><span>Your game is saved online.</span>';
  n.hidden=false;const gen=generation;setTimeout(()=>{if(gen===generation)n.hidden=true;},3000);
 }
 const returningOnline=s.kind==='online'&&seenCount(g)!==null;
 if(s.kind==='online'&&!returningOnline)markSeen(g);
 render();save();Sound.start();scheduleAI();
 if(session.kind==='online'){
  refreshAlertSubscriptions();
  if(alertsEnabled())registerPushRooms();
  const missed=unseenOnline();
  if(missed){markSeen();animatePlay(missed,false,true);}
  else markSeen();
  sync();
 }
}
function restore(draft){
 if(!G||!draft||G.ended||(session?.kind!=='online'&&G.turn!==viewer()))return [];
 const p=G.players[viewer()];
 return draft.filter(m=>{
  if(!p.rack.some(t=>t.id===m.id))return false;
  const st=G.board[m.r]?.[m.c];if(!st||st.length>=E.MAX_STACK_HEIGHT)return false;
  const under=st[st.length-1];
  if(Object.prototype.hasOwnProperty.call(m,'under')&&m.under!==(under?.id??null))return false;
  return !under||under.l!==m.l;
 }).map(m=>{const t=p.rack.find(t=>t.id===m.id);return {id:m.id,r:m.r,c:m.c,l:t.l==='_'?m.l:t.l,b:t.l==='_',p:viewer()};});
}
function home(){
 clearReturns();cancelPlayback();aiThinking=false;
 save();cancelDrag();generation++;clearTimeout(aiTimer);Net.closeLive();closeModal();
 G=null;session=null;pending=[];selected=null;busy=false;syncing=false;
 store.set('ws2-active',null);setScreen('home');renderHome();
 clearInviteUrlSafe();
}
function clearInviteUrlSafe(){try{if(location.search||location.hash)history.replaceState(null,'',location.pathname);}catch{}}
let roomGesture=null,roomRenderPending=false,roomSuppressUntil=0;
function roomTime(g){
 const last=[...(g.history||[])].reverse().find(h=>Number.isFinite(h.at));
 const t=last?.at||g.updated;
 if(!Number.isFinite(t))return 'Last played: not recorded';
 const prefix=last?'Last played':'Created';
 const mins=Math.max(0,Math.floor((Date.now()-t)/60000));
 let when;
 if(mins<1)when='just now';
 else if(mins<60)when=mins+' min ago';
 else if(mins<24*60)when=Math.floor(mins/60)+' hr ago';
 else if(mins<48*60)when='yesterday';
 else when=new Date(t).toLocaleDateString(undefined,{month:'short',day:'numeric',...(new Date(t).getFullYear()!==new Date().getFullYear()?{year:'numeric'}:{})});
 return prefix+' '+when;
}
function roomName(r){
 const g=r.game,o=g.players[1-r.index];
 return g.waiting?'Waiting for opponent':(o?.name||'Opponent');
}
function miniBoard(g){
 const occupied=[];
 (g.board||[]).forEach((row,y)=>row.forEach((st,x)=>{if(st.length)occupied.push([x,y,st[st.length-1]]);}));
 let size=7,left=4,top=4;
 if(occupied.length){
  const xs=occupied.map(t=>t[0]),ys=occupied.map(t=>t[1]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  size=Math.min(15,Math.max(5,x1-x0+1,y1-y0+1));
  left=Math.max(0,Math.min(15-size,Math.floor((x0+x1-size+1)/2)));
  top=Math.max(0,Math.min(15-size,Math.floor((y0+y1-size+1)/2)));
 }
 const unit=58/size;
 let cells='';
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const st=g.board?.[top+y]?.[left+x]||[],t=st[st.length-1];
  const color=t?(t.p===0?'#4db8ff':t.p===1?'#ff5360':t.p===2?'#66df8c':'#d8a1ff'):((x+y)%2?'#173d91':'#204aa4');
  cells+='<rect x="'+(1.5+x*unit).toFixed(2)+'" y="'+(1.5+y*unit).toFixed(2)+'" width="'+(unit-1).toFixed(2)+'" height="'+(unit-1).toFixed(2)+'" rx="1" fill="'+color+'"/>';
 }
 if(!occupied.length)cells+='<path d="M30 20l3 7 7.5.7-5.7 5 1.7 7.3-6.5-3.9-6.5 3.9 1.7-7.3-5.7-5 7.5-.7z" fill="#ffc21a"/>';
 return '<svg class="room-board" viewBox="0 0 61 61" aria-hidden="true"><rect width="61" height="61" fill="#12348f"/>'+cells+'</svg>';
}
function renderHome(){
 if(roomGesture){roomRenderPending=true;return;}
 const c=$('#continue');c.hidden=!local||local.game.ended;
 c.textContent=local?.game.type==='ai'?'Continue against the computer':'Continue pass and play';
 const box=$('#saved-games');box.hidden=false;
 let html='<div class="saved-heading"><h2>Your online games</h2></div>';
 if(rooms.some(r=>!r.game.ended)&&!alertsEnabled())html+=alertControlsHTML();
 if(rooms.length){
  const sorted=rooms.slice().sort((a,b)=>(b.game.updated||0)-(a.game.updated||0));
  html+='<div class="room-list">'+inviteHTML()+sorted.map(r=>{
   const g=r.game,o=g.players[1-r.index]||{},mine=!g.ended&&!g.waiting&&g.turn===r.index;
   const state=g.ended?'finished':g.waiting?'waiting':mine?'mine':'theirs';
   const status=g.ended?'Finished':g.waiting?'Waiting':mine?'Your turn':'Their turn';
   const name=roomName(r);
   return '<div class="room-slot"><span class="room-remove-hint" aria-hidden="true">Remove</span>'+
    '<button type="button" class="room-entry is-'+state+(alertState[r.code+':'+g.id]?.unread?' has-new-turn':'')+'" data-room="'+esc(r.code)+'" aria-describedby="room-help" aria-keyshortcuts="Delete">'+
    '<span class="room-top"><span class="room-ticket">ROOM '+esc(r.code)+'</span><span class="room-status">'+status+'</span></span>'+
    '<span class="room-main">'+miniBoard(g)+
      '<span class="room-info"><span class="room-kind">'+(g.waiting?'Invitation':'Playing against')+'</span><strong>'+esc(name)+'</strong></span>'+
      '<span class="room-score"><span>You</span><b>'+esc(g.players[r.index]?.score??0)+'</b><i aria-hidden="true">:</i><b>'+esc(o.score??0)+'</b><span>'+(g.waiting?'Friend':'Them')+'</span></span>'+
    '</span>'+
    '<span class="room-bottom"><span class="room-time">'+esc(roomTime(g))+'</span><span class="room-go">'+(g.ended?'View result':'Continue')+' <span aria-hidden="true">›</span></span></span>'+
    '</button>'+(g.ended?cardRematchHTML(r):'')+'</div>';
  }).join('')+'</div><p class="room-help" id="room-help">Swipe a card or press and hold it to remove the game from this list.</p>';
 }else{
  html+='<div class="room-empty"><span class="room-empty-tiles" aria-hidden="true"><i>P</i><i>L</i><i>A</i><i>Y</i></span>'+
   '<div><strong>No online games yet</strong><p>Start a game with a friend, or join one with their room code. Your games will be saved here.</p>'+
   '<button type="button" class="secondary small room-empty-start" data-do="online">Start or join a game</button></div></div>';
 }
 const stats=store.get('ws2-stats',{games:0,best:0});
 if(stats.games)html+='<p class="stats">Games finished: '+stats.games+' · Best score: '+stats.best+'</p>';
 box.innerHTML=html;
}
function askRemoveRoom(code){
 const r=rooms.find(x=>x.code===code);if(!r||screen!=='home'||$('#modal').open)return;
 const g=r.game,id=g.id;
 const label=g.waiting?'the game waiting in room '+code:'your game with '+roomName(r);
 confirmBox('Remove saved game?',
  'Remove '+esc(label)+(g.waiting?'':' (room '+esc(code)+')')+' from this device? This removes your saved copy and any unplayed tiles. It does not end the game for the other player.',
  'Remove game',()=>{
   rooms=rooms.filter(x=>!(x.code===code&&x.game.id===id));
   store.set('ws2-rooms',rooms);checkTurnAlerts();refreshAlertSubscriptions();renderHome();toast('Game removed from this device.');
  });
}
async function refreshHome(){
 await pollAlertRooms();
 if(screen==='home')renderHome();
}

function tileHTML(t){
 const blank=t.l==='_'||t.b;
 return '<span class="face"><b>'+esc(t.l==='_'?'★':t.l)+'</b><small>'+(t.l==='_'?(E.value(t,G||null)||''):E.value(t,G||null))+'</small></span>';
}
function render(cells=null){
 if(!G)return;
 applyRackOrders();
 $('#players').className='players count-'+G.players.length;
 $('#players').innerHTML=G.players.map((p,i)=>'<div class="player p'+i+(G.turn===i&&!G.ended?' active':'')+'"><span class="player-name">'+esc(p.name)+(session.kind==='online'&&i===session.index?' <em>(you)</em>':'')+'</span><b>'+p.score+'</b></div>').join('');
 const cur=G.players[G.turn];let title,sub;
 if(G.ended){title='Game finished';sub=resultText();}
 else if(G.waiting){title='Waiting for a friend';sub='Share your room code to begin.';}
 else if(busy){title='Saving your turn…';sub='Saving to your shared game.';}
 else if(cur.ai&&playback){title=esc(G.players[playback.h.player].name)+' played '+esc(playback.word);sub='Watching the tiles land.';}
 else if(cur.ai){title='Computer is thinking…';sub='Look around the board while you wait.';}
 else if(session.kind==='online'&&G.turn!==session.index){title=esc(cur.name)+'’s turn';sub='Close the app anytime. Your game stays saved.';}
 else{title=G.type==='local'?esc(cur.name)+'’s turn':'Your turn';sub=G.first?'Start by crossing the centre star.':'Add letters or stack a tile to change a word.';}
 if(G.final&&!G.ended)sub='Final round: each other player gets one last turn.';
 if(G.sudden&&!G.ended)sub='Tie-breaker: the tied players take another turn.';
 $('#turn').className='turn'+(canAct()?' mine':'');
 $('#turn').innerHTML='<span class="turn-dot"></span><div><b>'+title+'</b><small>'+sub+'</small>'+(session.kind==='online'?'<small class="sync '+(syncError?'offline':'')+'">'+(syncError?'Offline — reconnecting…':'Online game')+'</small>':'')+'</div>';
 $('#bag').textContent=G.bag.length+' in bag · '+(G.target?'Target '+G.target:'Classic');
 $('#bag').title=G.bag.length+' tiles left in the bag. This game started with '+E.bagSize(G)+' tiles.';
 $('#bag').dataset.total=E.bagSize(G);
 $('#bag').setAttribute('aria-label',$('#bag').textContent+'. Starting tile set: '+E.bagSize(G)+' tiles.');
 $('#room-btn').hidden=session.kind!=='online';
 if(session.kind==='online')$('#room-btn').textContent='Room '+session.code;
 $('#history').innerHTML=historyHTML();
 const n=G.history.filter(h=>h.type!=='adjust').length;$('#turn-count').textContent=n?n+(n===1?' turn':' turns'):'';
 if(playback&&G.id===playback.game){
  const chip=$('#players .p'+playback.h.player);
  if(chip&&!playback.scoreShown)chip.querySelector('b').textContent=Math.max(0,G.players[playback.h.player].score-playback.h.score);
 }
 updateThinking();
 $('#handoff').hidden=!handoff||!!playback;if(handoff)$('#handoff-title').textContent=G.players[G.turn].name+', it’s your turn';
 if(returns.size&&(covered()||playback||screen!=='game'||[...returns.values()].some(x=>x.game!==G.id)))clearReturns();
 renderRack();renderPreview();
 if(viewReady){
  const waiting=[...returns.values()].filter(x=>!x.started&&!pending.some(p=>p.id===x.move.id||(p.r===x.move.r&&p.c===x.move.c)))
   .map(x=>({...x.move,returning:true}));
  View.sync(G,[...pending,...waiting],drag?.fromBoard?drag.id:null);if(cells)View.animate(cells);
 }
 $('#game').classList.toggle('finished',!!G.ended);
 $('#finished-bar').hidden=!G.ended;
 if($('#finished-rematch'))$('#finished-rematch').hidden=!G.ended||session?.kind!=='online';
 if(G.ended){handoff=false;$('#handoff').hidden=true;}
 const acting=canAct();
 $('#recall').disabled=!acting||!pending.length;$('#swap').disabled=!acting||G.bag.length<7;$('#pass').disabled=!acting;
 $('.shuffle').disabled=!canReorder();$('#flat-btn').setAttribute('aria-pressed',String(opts.flat));
}
function renderRack(animate=true){
 applyRackOrders();
 const rack=$('#rack'),p=G.players[viewer()],before=new Map();
 for(const [id,el] of rackEls)before.set(id,el.offsetLeft);
 if(covered()){rack.classList.add('covered');rack.innerHTML='<div class="rack-cover">'+(handoff?'Tiles hidden until you’re ready':'Computer’s turn')+'</div>';rackEls.clear();return;}
 rack.classList.remove('covered');const next=new Map();
 for(const t of p.rack){
  let el=rackEls.get(t.id);
  if(!el){el=document.createElement('button');el.type='button';el.dataset.id=t.id;}
  const used=pending.some(m=>m.id===t.id);
  el.className='rack-tile'+(used?' used':'')+(selected===t.id?' selected':'')+(t.l==='_'?' blank':'');
  el.innerHTML=tileHTML(t);
  el.setAttribute('aria-label',(t.l==='_'?'Blank tile'+(E.value(t,G||null)?', '+E.value(t,G||null)+' points':''):'Letter '+t.l+', '+E.value(t,G||null)+' points')+(used?', placed on board':''));
  el.setAttribute('aria-pressed',String(selected===t.id));el.disabled=!canReorder()||used;
  if(returns.has(t.id)&&!returns.get(t.id).landed)el.classList.add('returning');
  next.set(t.id,el);
 }
 rack.replaceChildren(...next.values());rackEls=next;
 if(animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)for(const [id,el] of next){
  if(before.has(id)){const dx=before.get(id)-el.offsetLeft;if(Math.abs(dx)>1)el.animate([{transform:'translateX('+dx+'px)'},{transform:'translateX(0)'}],{duration:180,easing:'cubic-bezier(.23,1,.32,1)'});}
 }
}
function renderPreview(){
 const el=$('#preview');let html='',cls='';
 $('#submit').disabled=true;$('#submit').textContent='Play word';
 if(pending.length){
  const v=E.validate(G,pending);
  if(v.ok){html=v.breakdown.map(w=>esc(w.word)+' <small>+'+w.score+'</small>').join(' · ')+(v.bingo?' · <b>All seven +50</b>':'');cls=' valid';$('#submit').disabled=!canAct();$('#submit').textContent='Play +'+v.total;}
  else{html=esc(v.reason);cls=' invalid';}
 }else if(selected!==null&&canAct())html='Choose a square, or stack onto a letter.';
 else if(canAct())html=G.first?'Arrange your rack, then tap or drag tiles onto the board.':'Tap or drag a tile onto the board.';
 else if(G.ended)html='<button class="link" data-do="result">View final scores</button>';
 else html='Arrange your rack while you wait.';
 el.className='preview'+cls;el.innerHTML=html;
}
function historyHTML(){
 if(!G.history.length)return '<p class="empty-history">No turns yet. The first word starts at the centre star.</p>';
 return '<ol class="history-list">'+G.history.map((h,i)=>({h,i})).reverse().map(({h,i})=>{
  const body=h.type==='play'?h.words.map(w=>'<b>'+esc(w.word)+'</b>').join(', ')+(h.stacked?'<small>Stacked '+h.stacked+'</small>':'')+(h.bingo?'<small>All seven tiles</small>':''):
   h.type==='pass'?'Passed':h.type==='swap'?'Swapped '+h.count+' tile'+(h.count===1?'':'s'):h.type==='resign'?'Resigned':esc(h.text);
  return '<li class="p'+h.player+'"><span class="history-player">'+(i+1)+'. '+esc(G.players[h.player].name)+'</span><span class="history-word">'+body+'</span><strong>'+(h.type==='play'?'+':'')+h.score+'</strong></li>';
 }).join('')+'</ol>';
}

function getTile(id){return G?.players[viewer()].rack.find(t=>t.id===id);}
function place(id,cell,letter=null){
 if(!canAct()){render();return;}
 const t=getTile(id);if(!t)return;
 if(pending.some(p=>p.r===cell.r&&p.c===cell.c&&p.id!==id)){toast('There is already a new tile on that square.');render();return;}
 if(t.l==='_'&&!letter){
  const old=pending.find(p=>p.id===id);
  if(old)letter=old.l;else{chooseBlank(ch=>place(id,cell,ch));return;}
 }
 const l=t.l==='_'?letter:t.l,under=E.top(G,cell.r,cell.c);
 if(under&&under.l===l){toast('Choose a different letter when stacking on '+l+'.');Sound.play('invalid');render();return;}
 if(G.board[cell.r][cell.c].length>=E.MAX_STACK_HEIGHT){toast('This stack is already '+E.MAX_STACK_HEIGHT+' tiles high. Choose another square.');Sound.play('invalid');render();return;}
 cancelReturn(id);
 pending=pending.filter(p=>p.id!==id);pending.push({id,r:cell.r,c:cell.c,l,b:t.l==='_',p:viewer()});
 selected=null;Sound.play(under?'stack':'place');if(opts.vibrate&&navigator.vibrate)navigator.vibrate(10);
 save();render();
}
function chooseBlank(cb){
 openModal('Choose a letter','<p>'+(E.valuesFor(G||null)['_']?'Your blank tile is worth '+E.valuesFor(G||null)['_']+ ' points, whatever letter you choose. Bonus squares still apply.':'Your blank tile scores zero points.')+'</p><div class="alphabet">'+[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>'<button class="rack-like" data-letter="'+c+'">'+c+'</button>').join('')+'</div>','blank');
 // Ignore a compatibility click from the same touch that opened this dialog.
 const opened=performance.now();let pressed=false;
 const choose=b=>{
  b.onpointerdown=()=>{pressed=true;};
  b.onclick=e=>{
   if(e.detail!==0&&!pressed&&performance.now()-opened<600)return;
   closeModal();cb(b.dataset.letter);
  };
 };
 $$('[data-letter]').forEach(choose);
}

let playback=null,aiThinking=false,skipPointer=null,suppressSkipClick=false;
const motionReduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

function seenCount(g){
 const seen=store.get('ws2-seen',{});
 return Object.prototype.hasOwnProperty.call(seen,g.id)?seen[g.id]:null;
}
function markSeen(g=G){
 if(!g||session?.kind!=='online')return;
 const seen=store.get('ws2-seen',{}),count=g.history.length;
 delete seen[g.id];seen[g.id]=count;
 const keys=Object.keys(seen);for(const k of keys.slice(0,Math.max(0,keys.length-40)))delete seen[k];
 store.set('ws2-seen',seen);
}
function unseenOnline(){
 if(!G||session?.kind!=='online')return null;
 const seen=seenCount(G);
 if(seen===null){markSeen();return null;}
 if(G.history.length<=seen)return null;
 const missed=G.history.slice(seen);
 return [...missed].reverse().find(h=>h.type==='play'&&h.player!==session.index)||null;
}
function centerOf(el){
 if(!el)return null;const b=el.getBoundingClientRect();
 return b.width&&b.height?{x:b.left+b.width/2,y:b.top+b.height/2}:null;
}
function buzz(ms){
 if(!opts.vibrate||!navigator.vibrate||document.hidden)return;
 try{navigator.vibrate(ms);}catch{}
}
function fxLayer(){
 let el=$('#play-fx');
 if(!el){el=document.createElement('div');el.id='play-fx';el.setAttribute('aria-hidden','true');document.body.appendChild(el);}
 return el;
}
function landingFX(r,c,y,stacked,big=false,count=0){
 const p=View.project(r,c,y),stage=$('#stage').getBoundingClientRect();
 const x=Math.max(stage.left+8,Math.min(stage.right-8,p.x));
 const yy=Math.max(stage.top+8,Math.min(stage.bottom-8,p.y));
 const colors=big?['#ffc21a','#e8202f','#45bdf5','#fff4cf']:['#fff4cf','#ffc21a','#ffffff'];
 const n=count||((stacked||big)?9:6);
 for(let i=0;i<n;i++){
  const dot=document.createElement('i');dot.className='landing-puff'+(big||stacked?' sparkle':'');
  dot.style.left=x+'px';dot.style.top=yy+'px';dot.style.background=colors[i%colors.length];
  fxLayer().appendChild(dot);
  const angle=(i/n)*Math.PI*2+Math.random()*.4,dist=(big?42:20)+Math.random()*(big?35:15);
  const anim=dot.animate([
   {transform:'translate(-50%,-50%) scale(.4) rotate(0deg)',opacity:.95},
   {transform:'translate(calc(-50% + '+Math.cos(angle)*dist+'px),calc(-50% + '+(Math.sin(angle)*dist-8)+'px)) scale(1.1) rotate(80deg)',opacity:0}
  ],{duration:big?480:320,easing:'cubic-bezier(.15,.7,.3,1)',fill:'forwards'});
  anim.onfinish=()=>dot.remove();
 }
}
function showScore(p,skipped=false){
 if(playback!==p||p.scoreShown)return;
 p.scoreShown=true;
 const h=p.h,cells=p.cells;
 const r=cells.reduce((s,c)=>s+c[0],0)/cells.length,c=cells.reduce((s,c)=>s+c[1],0)/cells.length;
 const pos=View.project(r,c,.7),stage=$('#stage').getBoundingClientRect();
 const el=document.createElement('div');el.className='score-pop'+(p.big?' big':'');
 if(motionReduced())el.classList.add('still');
 const label=h.bingo?'ALL SEVEN! +50':h.stacked&&h.score>=30?'BIG STACK!':h.stacked?'STACK!':h.score>=30?'GREAT WORD!':'';
 el.innerHTML='<span>'+esc(p.word)+'</span><b>+'+h.score+'</b>'+(label?'<small>'+label+'</small>':'');
 fxLayer().appendChild(el);p.scoreEl=el;
 const half=el.offsetWidth/2+8,hh=el.offsetHeight/2+8;
 el.style.left=Math.max(stage.left+half,Math.min(stage.right-half,pos.x))+'px';
 el.style.top=Math.max(stage.top+hh,Math.min(stage.bottom-hh,pos.y-35))+'px';
 const chip=$('#players .p'+h.player);
 if(chip){chip.querySelector('b').textContent=G.players[h.player].score;if(!motionReduced())chip.animate(
  [{transform:'scale(1)'},{transform:'scale(1.12)'},{transform:'scale(1)'}],{duration:280});}
 if(!skipped){
  Sound.play('bell');
  if(p.big&&!motionReduced()){
   buzz([18,30,18]);
   landingFX(r,c,.6,!!h.stacked,true,18);
  }
 }
 if(p.saved)toast('Turn saved',1600);
}
function animatePlay(h,own=false,frame=false,saved=false){
 if(!h||h.type!=='play'||!h.cells?.length)return;
 if(playback)endPlayback(true,false);
 const cells=[...h.cells].map(c=>[...c]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
 const word=(h.words||[]).slice().sort((a,b)=>b.word.length-a.word.length)[0]?.word||'';
 const big=!!h.bingo||!!h.stacked||h.score>=30;
 let origin;
 if(own)origin=centerOf($('#rack'));
 else{
  origin=centerOf($('#players .p'+h.player));
  const st=$('#stage').getBoundingClientRect();
  // Opponent tiles come from the opponent's score card, entering at the board edge.
  // Enter from the far side of the table so the opponent's tiles remain visible.
  origin={x:st.left+st.width/2,y:st.top+st.height*.08};
 }
 if(frame&&viewReady)View.frameWord(cells,motionReduced());
 const p={h,cells,word,big,saved,game:G.id,scoreShown:false,timer:null,result:false};
 fxLayer().querySelectorAll('.score-pop').forEach(el=>el.remove());
 playback=p;
 $('#toast').hidden=true;clearTimeout(toastTimer);
 if(!viewReady||motionReduced()){
  Sound.play(h.stacked?'stack':'place');buzz(12);
  if(viewReady)showScore(p,true);
  // Keep reduced-motion feedback brief and completely still.
  playback=null;clearTimeout(p.timer);
  removePlaybackUI();
  if(p.scoreEl)setTimeout(()=>p.scoreEl.remove(),900);
  render();scheduleAI();
  if(G.ended)showResult();
  return;
 }
 const info=View.playSequence(cells,{
  origin,big,
  onLand:(i,r,c,y,stacked)=>{
   if(playback!==p)return;
   Sound.play(stacked?'stack':'place');buzz(12);
   landingFX(r,c,y,stacked);
  },
  onScore:()=>showScore(p,false),
  onFinish:(skipped,beforeScore)=>endPlayback(skipped,beforeScore)
 });
 if(!info){endPlayback(false,true);return;}
 updatePlaybackUI();
 render();
 p.timer=setTimeout(()=>{if(playback===p)View.finishSequence(true);},info.duration*1000+700);
}
function updatePlaybackUI(){
 let button=$('#skip-play');
 if(playback){
  if(!button){
   button=document.createElement('button');button.id='skip-play';button.type='button';
   button.innerHTML='Skip animation <span aria-hidden="true">»</span>';
   $('#stage').appendChild(button);
  }
  button.hidden=false;
  $('#handoff').hidden=true;
 }
}
function removePlaybackUI(){
 $('#skip-play')?.remove();
 if(G)$('#handoff').hidden=!handoff;
}
function endPlayback(skipped=false,beforeScore=false,showFeedback=true){
 const p=playback;if(!p)return;
 clearTimeout(p.timer);
 if(viewReady&&View.sequenceState().active){
  // View.finishSequence calls back here.
  playback=p;
  View.finishSequence(skipped);
  return;
 }
 if(showFeedback&&G&&G.id===p.game&&!p.scoreShown)showScore(p,true);
 playback=null;
 removePlaybackUI();
 if(p.scoreEl){
  if(skipped){p.scoreEl.remove();}
  else{
   // Keep the score readable without keeping the controls locked.
   setTimeout(()=>{
    p.scoreEl.classList.add('leaving');
    setTimeout(()=>p.scoreEl.remove(),180);
   },650);
  }
 }
 if(skipped)fxLayer().replaceChildren();
 if(G&&G.id===p.game){
  render();
  if(G.ended)showResult();
  scheduleAI();
 }
}
let returns=new Map(),returnQueue=[],returnActive=null,returnFrame=0;
function returnLayer(){
 let el=$('#return-fx');
 if(!el){el=document.createElement('div');el.id='return-fx';el.setAttribute('aria-hidden','true');document.body.appendChild(el);}
 return el;
}
function clearReturns(){
 cancelAnimationFrame(returnFrame);returnFrame=0;
 for(const x of returns.values())x.el?.remove();
 returns.clear();returnQueue=[];returnActive=null;
}
function cancelReturn(id,silent=true){
 const x=returns.get(id);if(!x)return;
 x.el?.remove();returns.delete(id);returnQueue=returnQueue.filter(q=>q!==id);
 const el=rackEls.get(id);if(el)el.classList.remove('returning');
 if(returnActive===x){returnActive=null;}
 if(!returnActive&&returnQueue.length)nextReturn();
}
function returnFX(x){
 const t=getTile(x.move.id);if(!t){cancelReturn(x.move.id);return false;}
 const target=rackEls.get(t.id);
 if(!target)return false;
 const b=target.getBoundingClientRect();
 if(!x.el){
  const el=document.createElement('div');el.className='return-tile';el.dataset.id=t.id;
  el.innerHTML='<span class="return-pending">'+tileHTML(x.move)+'</span><span class="return-rack">'+tileHTML(t)+'</span>';
  el.style.visibility="hidden";returnLayer().appendChild(el);x.el=el;
 }
 x.el.style.width=b.width+'px';x.el.style.height=b.height+'px';
 x.el.style.fontSize=getComputedStyle(target.querySelector('.face')).fontSize;
 return true;
}
function nextReturn(){
 if(returnActive)return;
 while(returnQueue.length){
  const id=returnQueue.shift(),x=returns.get(id);
  if(!x)continue;
  if(!returnFX(x)){returns.delete(id);continue;}
  returnActive=x;x.started=true;x.time=performance.now();
  const count=returnQueue.length+1;
  x.flight=x.total===1?420:Math.max(135,Math.min(280,1250/Math.max(count,x.total)));
  x.settle=x.total===1?130:65;
  if(viewReady&&G)View.hideTile(id,true);
  if(!returnFrame)returnFrame=requestAnimationFrame(stepReturns);
  return;
 }
}
function stepReturns(now){
 returnFrame=0;
 const x=returnActive;if(!x)return;
 if(!G||G.id!==x.game||screen!=='game'||covered()){clearReturns();return;}
 const target=rackEls.get(x.move.id);
 if(!target){cancelReturn(x.move.id);render();return;}
 const b=target.getBoundingClientRect();
 const end={x:b.left+b.width/2,y:b.top+b.height/2};
 const start=x.from||View.project(x.move.r,x.move.c,.21+(G.board[x.move.r][x.move.c].length)*.26);
 const elapsed=now-x.time,u=Math.max(0,Math.min(1,elapsed/x.flight));
 // Reverse the forward flight: read the same arc and easing from end to beginning.
 const forward=1-u,e=forward*forward*(3-2*forward),arc=Math.sin(Math.PI*forward);
 const px=end.x+(start.x-end.x)*e,py=end.y+(start.y-end.y)*e-arc*Math.min(90,Math.max(40,window.innerHeight*.09));
 const dir=x.index%2?1:-1;
 const cellA=View.project(x.move.r,x.move.c,.21),cellB=View.project(x.move.r,x.move.c+1,.21);
 const boardSize=Math.hypot(cellB.x-cellA.x,cellB.y-cellA.y);
 const startScale=x.from?48/Math.max(1,b.width):Math.max(.35,Math.min(1.25,boardSize/Math.max(1,b.width)));
 let sx=1+(startScale-1)*e*(1-.04*arc),sy=1+(startScale-1)*e*(1+.10*arc);
 let lift=0;
 if(u>=1){
  if(!x.landed){
   x.landed=true;Sound.play('place',0,.42);buzz(8);
   target.classList.remove('returning');x.el.classList.add('landed');
  }
  const q=Math.max(0,Math.min(1,(elapsed-x.flight)/x.settle));
  const squash=Math.sin(Math.PI*q);
  sx=1+.12*squash;sy=1-.16*squash;lift=-Math.sin(Math.PI*q)*2;
 }
 x.el.style.visibility="visible";
 x.el.style.transform='translate3d('+(px-b.width/2)+'px,'+(py-b.height/2+lift)+'px,0) rotate('+(u<1?dir*forward*18+dir*arc*8:0)+'deg) scale('+sx+','+sy+')';
 x.el.querySelector('.return-rack').style.opacity=String(1-e);
 x.el.querySelector('.return-pending').style.opacity=String(e);
 if(elapsed>=x.flight+x.settle){
  x.el.remove();returns.delete(x.move.id);returnActive=null;
  target.classList.remove('returning');
  nextReturn();
  return;
 }
 returnFrame=requestAnimationFrame(stepReturns);
}
function returnToRack(ids,from=null){
 if(!canAct())return;
 const chosen=pending.filter(p=>ids.includes(p.id)).sort((a,b)=>a.r-b.r||a.c-b.c).reverse();
 if(!chosen.length)return;
 const set=new Set(chosen.map(p=>p.id));
 pending=pending.filter(p=>!set.has(p.id));
 $('#toast').hidden=true;clearTimeout(toastTimer);
 save();
 if(!viewReady||motionReduced()){
  render();
  for(const p of chosen){Sound.play('place',0,.42);}
  buzz(8);
 }else{
  for(const [i,p] of chosen.entries()){
   returns.set(p.id,{move:p,game:G.id,from,index:i,total:chosen.length,started:false,landed:false,el:null});
   returnQueue.push(p.id);
  }
  if(!returnActive)nextReturn();
  render();
 }
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden&&returns.size){clearReturns();if(G)render();}
});

function cancelPlayback(){
 const p=playback;if(!p)return;
 clearTimeout(p.timer);playback=null;
 if(viewReady)View.finishSequence(true);
 $('#skip-play')?.remove();fxLayer().replaceChildren();
}
function skipPlayback(){
 if(playback){
  if(viewReady&&View.sequenceState().active)View.finishSequence(true);
  else endPlayback(true,true);
 }
}
window.addEventListener('pointerdown',e=>{
 if(!playback||screen!=='game'){suppressSkipClick=false;return;}
 if(e.target.closest('#modal')||!e.target.closest('#game'))return;
 // Let people leave the game or open its menu without an extra tap.
 const actionButton=e.target.closest('[data-do]');
 if(actionButton?.dataset.do==='home'||actionButton?.dataset.do==='menu'){skipPlayback();return;}
 e.preventDefault();e.stopImmediatePropagation();
 skipPointer=e.pointerId;suppressSkipClick=true;
 skipPlayback();
},true);
for(const type of ['pointermove','pointerup','pointercancel']){
 window.addEventListener(type,e=>{
  if(skipPointer!==null&&e.pointerId===skipPointer){
   e.stopImmediatePropagation();
   if(type!=='pointermove')skipPointer=null;
  }
 },true);
}
window.addEventListener('click',e=>{
 if(suppressSkipClick&&e.detail!==0){
  suppressSkipClick=false;e.preventDefault();e.stopImmediatePropagation();
 }
},true);
window.addEventListener('keydown',e=>{
 if(!playback||screen!=='game'||$('#modal').open)return;
 if(e.key==='Escape'||e.key===' '||e.key==='Enter'){
  e.preventDefault();e.stopImmediatePropagation();skipPlayback();return;
 }
 // Navigation keys must not accidentally change the committed board.
 if(!['Tab','Shift','Control','Alt','Meta'].includes(e.key)){
  e.preventDefault();e.stopImmediatePropagation();
 }
},true);
document.addEventListener('visibilitychange',()=>{if(document.hidden)skipPlayback();});

function updateThinking(){
 const on=!!(G&&screen==='game'&&aiThinking&&!G.ended&&G.players[G.turn].ai);
 $$('#players .player').forEach((el,i)=>{
  const active=on&&i===G.turn;
  el.classList.toggle('thinking',active);
  const dots=el.querySelector('.thinking-dots');
  if(active&&!dots){
   const d=document.createElement('span');d.className='thinking-dots';d.setAttribute('aria-label','thinking');
   d.innerHTML='<i></i><i></i><i></i>';el.querySelector('.player-name').after(d);
  }else if(!active&&dots)dots.remove();
 });
}

async function commit(action){if(canAct())await perform(action,G.turn);}
async function perform(action,actor){
 if(!G||busy)return;
 const base=G,gen=generation;let next;
 try{if(action.type==='play'&&E.VERSION!==VERSION)throw Error('The game and its rules are different versions. Open Options and check for updates.');
  next=E.apply(base,actor,action);}catch(e){toast(e.message);Sound.play('invalid');return;}
 if(session.kind==='online'){
  busy=true;render();
  try{
   const code=session.code;let latest=await Net.load(code);
   if(latest?.waiting)latest=mergeGuest(latest,await Net.guest(code));
   if(gen!==generation)return;
   if(!latest)throw Error('This room could not be found.');
   if(latest.rev!==base.rev){busy=false;receive(latest,true);toast('The board changed. Here is the latest turn.');return;}
   next=await Net.save(code,E.apply(latest,actor,action));
   if(gen!==generation)return;
   pingPushTurn(code,actor,next.ended?'over':'turn',next.players?.[actor]?.name);
   busy=false;syncError=false;
  }catch(e){if(gen!==generation)return;busy=false;syncError=true;render();toast(e.message||'Could not save your turn.',4000);return;}
 }
 clearReturns();G=next;pending=[];selected=null;
 const h=[...G.history].reverse().find(x=>x.type!=='adjust');
 if(action.type!=='play')Sound.play('paper');
 if(G.type==='local'&&!G.ended)handoff=true;
 if(G.ended)record();
 render();save();
 if(session.kind==='online')markSeen();
 if(action.type==='play'){
  animatePlay(h,!G.players[actor].ai,false,session.kind==='online');
 }else{
  scheduleAI();
  if(G.ended)showResult();
  else toast(action.type==='swap'?'Tiles swapped.':'Turn passed.');
 }
}
function record(){
 const done=store.get('ws2-recorded',[]);if(done.includes(G.id))return;
 const stats=store.get('ws2-stats',{games:0,best:0});stats.games++;
 const humans=session.kind==='online'?[G.players[session.index]]:G.players.filter(p=>!p.ai);
 stats.best=Math.max(stats.best,...humans.map(p=>p.score));
 done.push(G.id);store.set('ws2-recorded',done.slice(-50));store.set('ws2-stats',stats);
}
let worker=null,workerSeq=0;const jobs=new Map();
function runAI(g,p,hints=false){
 return new Promise((resolve,reject)=>{
  try{
   if(!worker){
    worker=new Worker('./js/ai-worker.js?v='+VERSION);
    worker.onmessage=e=>{const j=jobs.get(e.data.id);if(j){jobs.delete(e.data.id);e.data.error?j.reject(Error(e.data.error)):j.resolve(e.data.result);}};
    worker.onerror=e=>{for(const j of jobs.values())j.reject(e);jobs.clear();worker?.terminate();worker=null;};
   }
   const id=++workerSeq;jobs.set(id,{resolve,reject});worker.postMessage({id,g,p,hints});
  }catch(e){reject(e);}
 });
}
let aiRunning=false;
function scheduleAI(){
 clearTimeout(aiTimer);
 if(!G||G.ended||!G.players[G.turn].ai||screen!=='game'){aiThinking=false;updateThinking();return;}
 if(playback){aiThinking=false;updateThinking();return;}
 const gen=generation,rev=G.rev;
 aiThinking=true;updateThinking();
 const delay=800+Math.random()*700;
 // Calculate during the pause so computation usually adds no extra waiting time.
 let job=null;
 if(!aiRunning&&!$('#modal').open){
  job=runAI(G,G.turn).catch(()=>{
   if(gen===generation&&G&&G.rev===rev)return E.chooseAI(G,G.turn);
   return null;
  });
 }
 aiTimer=setTimeout(async()=>{
  if(gen!==generation||!G||G.ended||G.rev!==rev)return;
  if($('#modal').open||aiRunning||playback){scheduleAI();return;}
  aiRunning=true;
  try{
   let a;
   try{a=await (job||runAI(G,G.turn));}catch{a=E.chooseAI(G,G.turn);}
   if(!a&&gen===generation&&G&&G.rev===rev)a=E.chooseAI(G,G.turn);
   if(gen===generation&&G&&!G.ended&&G.rev===rev&&!busy){
    aiRunning=false;
    if(($('#modal').open||playback)&&screen==='game'){scheduleAI();return;}
    aiThinking=false;updateThinking();
    await perform(a,G.turn);
   }
  }finally{
   aiRunning=false;
   if(gen===generation&&G&&G.rev!==rev&&!G.ended&&!G.players[G.turn].ai){aiThinking=false;updateThinking();}
  }
 },delay);
}

function mergeGuest(g,guest){
 if(!g||!g.waiting||!guest)return g;
 const n=E.clone(g);n.waiting=false;n.players[1].name=String(guest.name||'Friend').slice(0,20);n.players[1].token=guest.token;
 if(guest.pid)n.players[1].pid=String(guest.pid).slice(0,64);
 n.rev=Math.max(n.rev,1);n.writeId='joined-'+guest.token;
 return n;
}
function applyGuest(guest){
 if(G?.waiting&&guest){cancelDrag();G=mergeGuest(G,guest);render();save();toast(G.players[1].name+' joined the game.');}
}
let rejectedOnline='';
function receive(s,force=false){
 if(!G||session?.kind!=='online'||!s||s.id!==G.id||busy)return;
 if(!force&&Net.newer(G,s)===G)return;
 const incomingIssue=E.incomingStackingError(G,s);
 if(incomingIssue){
  const key=G.id+':'+(s.writeId||s.rev);
  if(rejectedOnline!==key){rejectedOnline=key;toast('Online move rejected: '+incomingIssue+' Both players should update the game.',5000);}
  return;
 }
 const prev=G;
 // Keep a rack rearrangement that is in progress when an update arrives.
 if(drag&&drag.mode==='rack'){
  const p=G.players[viewer()];
  p.rack=mergeRack(p.rack,drag.order);rememberRack();
 }
 cancelDrag();
 if(playback){
  // Finish the earlier visual sequence before installing the newer board.
  skipPlayback();
 }
 const draftCount=pending.length,keptDraft=preserveDraft(prev,s);
 clearReturns();G=s;pending=keptDraft;
 if(selected!==null&&!G.players[viewer()].rack.some(t=>t.id===selected))selected=null;
 restoreDraftMessage(draftCount,pending.length);
 const h=G.history.at(-1),old=prev.history.length;
 const incoming=G.history.length>old?[...G.history.slice(old)].reverse().find(x=>x.type==='play'&&x.player!==session.index):null;
 if(G.history.length>old&&h&&h.player!==session.index){
  if(!incoming)Sound.play('paper');
  if(!G.ended&&!incoming){
   const msg=G.players[h.player].name+(h.type==='swap'?' swapped tiles':' passed');
   toast(msg+'. Your turn.',3500);
  }
 }
 if(G.ended)record();
 render();save();markSeen();
 if(incoming)animatePlay(incoming,false,true);
 else if(G.ended&&!prev.ended)showResult();
}
async function sync(){
 if(!G||session?.kind!=='online'||syncing||busy)return;
 const gen=generation,code=session.code;syncing=true;
 try{
  let s=await Net.load(code);
  if(gen!==generation)return;
  const guest=(s?.waiting||G.waiting)?await Net.guest(code):null;
  if(gen!==generation)return;
  if(s?.waiting)s=mergeGuest(s,guest);
  const was=syncError;syncError=false;
  if(s)receive(s);
  if(guest&&G.waiting)applyGuest(guest);
  if(was)render();
 }catch{if(gen===generation&&!syncError){syncError=true;render();}}
 finally{if(gen===generation)syncing=false;}
}
setInterval(sync,4000);
const normalizeCode=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6);
function modeField(mode){
 return '<label class="field"><span>Game length</span><select id="setup-mode">'+
 [['blitz','Blitz — 100 points'],['quick','Quick — 200 points'],['standard','Classic — entire tile bag']].map(([v,l])=>'<option value="'+v+'"'+(v===mode?' selected':'')+'>'+l+'</option>').join('')+'</select></label>';
}
function boardField(mode=store.get('ws2-board','pinwheel')){
 if(mode!=='random')mode='pinwheel';
 const option=(v,title,desc)=>'<label class="board-option"><input type="radio" name="setup-board" value="'+v+'"'+(mode===v?' checked':'')+'><span class="board-option-card"><b>'+title+'</b><small>'+desc+'</small></span></label>';
 return '<fieldset class="board-choices"><legend>Board</legend><div class="board-choice-grid">'+
 option('pinwheel','Standard board','Fixed original layout')+
 option('random','Random board','New bonus squares each game, more multipliers and rare 4× letters')+
 '</div></fieldset>';
}
function chosenBoard(){
 const mode=$('input[name="setup-board"]:checked')?.value||'pinwheel';
 store.set('ws2-board',mode);return mode;
}
function opponentField(){
 const list=knownOpponents();
 if(!list.length)return '';
 return '<label class="field"><span>Invite</span><select id="setup-opponent"><option value="'+esc(list[0].code)+'">'+esc(roomName(list[0]))+' (previous opponent)</option>'+
 list.slice(1).map(r=>'<option value="'+esc(r.code)+'">'+esc(roomName(r))+' (previous opponent)</option>').join('')+
 '<option value="">Someone else — send an invite link</option></select></label>';
}
function onlineModal(invite=''){
 openModal('Play A Friend (Online)',
 '<label class="field"><span>Your name</span><input id="online-name" maxlength="20" autocomplete="given-name" placeholder="Enter your name" value="'+esc(store.get('ws2-name',''))+'"></label>'+
 '<div class="online-grid"><section class="online-part"><h3>Start a game</h3>'+opponentField()+modeField('blitz')+boardField()+'<button class="primary wide" id="create-room">Create room</button></section>'+
 '<section class="online-part"><h3>Join a friend</h3><label class="field"><span>Room code</span><input id="join-code" class="code-input" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABC234" value="'+esc(invite)+'"></label><button class="secondary wide" id="join-room">Join room</button></section></div>'+
 '<p id="online-status" class="form-status" role="status"></p>'+alertControlsHTML()+'<p class="fine">Both players use the same room code. You can close the app and take your next turn hours later.</p>','online');
 $('#create-room').onclick=createRoom;$('#join-room').onclick=joinRoom;
}
function playerName(){const n=$('#online-name').value.trim()||'Player';store.set('ws2-name',n);return n;}
function lockOnline(on,msg=''){$$('#modal input,#modal select,#create-room,#join-room').forEach(e=>e.disabled=on);const s=$('#online-status');if(s)s.textContent=msg;}
let onlineWorking=false;
async function createRoom(){
 if(onlineWorking||rematchWorking)return;
 if(!dictReady)return toast('The dictionary is still loading.');
 const name=playerName(),mode=$('#setup-mode').value,boardMode=chosenBoard(),token=randomId();
 const opponent=$('#setup-opponent')?.value||'';
 if(opponent&&knownOpponentRoom(rooms.find(r=>r.code===opponent))){
  return startOnlineRematch(opponent,{kind:'new',name,mode,boardMode});
 }
 onlineWorking=true;lockOnline(true,'Creating your room…');
 try{
  const code=await newRoomCode();
  const game=E.create({type:'online',mode,boardMode,waiting:true,players:[{name,token},{name:'Friend'}]});
  game.players[0].pid=myPlayerId();
  const g=await Net.save(code,game);
  if(G&&session)save();
  openGame(g,{kind:'online',code,index:0,token});clearInviteUrl();showRoom();refreshInviteWatch();
 }catch(e){lockOnline(false,e.message);}finally{onlineWorking=false;}
}
async function joinRoom(){
 if(onlineWorking)return;
 if(!dictReady)return toast('The dictionary is still loading.');
 const input=$('#join-code').value;
 const code=normalizeCode(input);
 if(code.length!==6){$('#online-status').textContent='Enter the six-character room code.';return;}
 if(rooms.some(r=>r.code===code)){clearInviteUrl();return resume(code);}
 const name=playerName();
 return joinCode(code,name,{dedicated:false});
}
function cardRematchHTML(r){
 const incoming=visibleInvites().find(i=>i.fromCode===r.code||sameOpponent(r,rooms.find(x=>x.code===i.fromCode)));
 if(incoming)return '<button type="button" class="primary card-rematch" data-join-invite="'+esc(incoming.code)+'">Join '+esc(incoming.name)+'’s new game</button>';
 const next=r.nextCode&&rooms.find(x=>x.code===r.nextCode);
 if(next?.game&&!next.game.ended)return '<button type="button" class="primary card-rematch" data-rematch-room="'+esc(r.code)+'">Open rematch'+(knownOpponentRoom(r)?' with '+esc(roomName(r)):'')+'</button>';
 return '<button type="button" class="primary card-rematch" data-rematch-room="'+esc(r.code)+'">'+(knownOpponentRoom(r)?'Rematch with '+esc(roomName(r)):'New game')+'</button>';
}
function resume(code){
 const r=rooms.find(x=>x.code===code);if(r)openGame(r.game,{kind:'online',code,index:r.index,token:r.token},r.draft||[],true);
}
function showRoom(){
 if(session?.kind!=='online')return;
 const code=session.code,url=location.origin+location.pathname+'?room='+code;
 openModal('Your game room','<p class="room-note"><b>'+(G.boardMode==='random'?'Random board':'Standard board')+'</b> · Both players should use the latest version of Word Stacker.</p>'+
 '<div class="room-code">'+esc(code)+'</div><p id="invite-delivery" class="invite-delivery" role="status">'+esc(G.waiting?deliveryText(code):'')+'</p>'+
 '<p>'+(G.waiting?'Your friend can enter this code under <b>Play A Friend (Online)</b>.':'You are playing with <b>'+esc(G.players[1-session.index].name)+'</b>.')+'</p>'+
 alertControlsHTML()+
 '<div class="stack"><button class="primary" id="share-invite">Share invitation</button><button class="secondary" id="copy-code">Copy room code</button><button class="secondary" data-do="close">Back to board</button></div>'+
 '<p class="fine">Return to this game by reopening the app on the same device.</p>','room');
 $('#share-invite').onclick=()=>share('Play Word Stacker with me. Room code: '+code,url);
 $('#copy-code').onclick=()=>copy(code);
}
async function copy(text){
 try{await navigator.clipboard.writeText(text);toast('Copied.');}
 catch{const a=document.createElement('textarea');a.value=text;a.style.cssText='position:fixed;opacity:0';($('#modal').open?$('#modal'):document.body).append(a);a.select();let ok=false;try{ok=document.execCommand('copy');}catch{}a.remove();toast(ok?'Copied.':text,ok?2000:5000);}
}
async function share(text,url){
 if(navigator.share){try{await navigator.share({title:'Word Stacker',text,url});return;}catch(e){if(e.name==='AbortError')return;}}
 copy(text+' '+url);
}
const GAME_INVITE_URL='https://thefridgeunpluggedwpg.github.io/word-stacker/';
let gameShareTimer=0;
 function gameShareStatus(message){
 const el=$('#game-share-status');
 clearTimeout(gameShareTimer);el.textContent=message;el.hidden=!message;
 gameShareTimer=setTimeout(()=>{el.hidden=true;el.textContent='';},3000);
 }
 async function copyGameLink(){
 const url=GAME_INVITE_URL;
 let ok=false;
 try{await navigator.clipboard.writeText(url);ok=true;}
 catch{
  const a=document.createElement('textarea');a.value=url;a.setAttribute('readonly','');
  a.style.cssText='position:fixed;top:0;left:0;opacity:0;font-size:16px';
  document.body.append(a);a.select();
  try{ok=document.execCommand('copy');}catch{}
  a.remove();
 }
 const manual=$('#game-share-manual');manual.hidden=ok;
 if(ok)gameShareStatus('Link copied!');
 else{
  gameShareStatus('Could not copy automatically. Select and copy the link below.');
  manual.focus();manual.select();
 }
 }
 function inviteToGame(){
 const ua=navigator.userAgent||'';
 const mobile=/Android|iPhone|iPad|iPod|Mobile/i.test(ua)||(/Macintosh/i.test(ua)&&navigator.maxTouchPoints>1)||!!(navigator.userAgentData&&navigator.userAgentData.mobile);
 if(!mobile||typeof navigator.share!=='function')return copyGameLink();
 try{
  const result=navigator.share({title:'Word Stacker',text:'Play Word Stacker with me! Install it free:',url:GAME_INVITE_URL});
  return Promise.resolve(result).catch(e=>{
   if(e&&e.name==='AbortError')return;
   return copyGameLink();
  });
 }catch{return copyGameLink();}
 }

window.WS=null;

/* PART TWO */

function openModal(title,html,kind=''){
 const finished=typeof screen!=='undefined'&&screen==='game'&&!!G?.ended;
 if(finished&&!['result','menu','join','starting','start-error'].includes(kind)){
  html+='<div class="finished-modal-exit"><button class="primary exit-main" data-do="home">Exit to menu</button></div>';
 }
 const d=$('#modal');modalKind=kind;d.dataset.kind=kind;$('#modal-title').textContent=title;$('#modal-body').innerHTML=html;
 $('#control-pop').hidden=true;if(!d.open)d.showModal();
}
function closeModal(){if($('#modal').open)$('#modal').close();modalKind='';}
$('#modal').addEventListener('click',e=>{if(e.target===$('#modal')){const r=$('#modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});
function setup(type){
 const replace=local&&!local.game.ended?'<p class="fine">A new local game replaces your saved local game. Online games stay saved.</p>':'';
 openModal(type==='ai'?'Single Player (Computer)':'Multiplayer (Pass The Phone)',
 (type==='ai'?'<label class="field"><span>Computer difficulty</span><select id="setup-diff"><option value="easy">Easy</option><option value="medium" selected>Medium</option><option value="hard">Hard</option></select></label>':
 '<label class="field"><span>Players</span><select id="setup-count"><option value="2">2 players</option><option value="3">3 players</option><option value="4">4 players</option></select></label>')+
 '<div id="names" class="names"></div>'+modeField(store.get('ws2-mode','blitz'))+boardField()+'<button class="primary wide" id="start-local">Start game</button>'+replace,'setup');
 const names=()=>{
  const n=type==='ai'?1:+$('#setup-count').value,old=$$('[data-name]').map(i=>i.value);
  $('#names').innerHTML=Array.from({length:n},(_,i)=>'<label class="field"><span>'+(type==='ai'?'Your name':'Player '+(i+1))+'</span><input data-name maxlength="20" placeholder="Player '+(i+1)+'" value="'+esc(old[i]||(i===0?store.get('ws2-name',''):''))+'"></label>').join('');
 };
 names();if($('#setup-count'))$('#setup-count').onchange=names;
 $('#start-local').onclick=()=>{
  if(!dictReady)return toast('The dictionary is still loading.');
  const players=$$('[data-name]').map((el,i)=>({name:el.value.trim()||'Player '+(i+1)}));
  if(type==='ai')players.push({name:'Computer',ai:true});
  const mode=$('#setup-mode').value;store.set('ws2-mode',mode);const boardMode=chosenBoard();local=null;
  openGame(E.create({type,mode,boardMode,difficulty:$('#setup-diff')?.value||'medium',players}),{kind:'local'});
 };
}
function resultText(){
 if(!G?.ended)return '';
 const w=G.winners||[];
 return w.length>1?'It’s a tie between '+w.map(i=>esc(G.players[i].name)).join(' and ')+'.':esc(G.players[w[0]]?.name||'Player')+' wins!';
}
function showResult(){
 if(!G?.ended)return;
 const sorted=G.players.map((p,i)=>({...p,i})).sort((a,b)=>b.score-a.score);
 let best=null;for(const h of G.history)if(h.type==='play'&&(!best||h.score>best.score))best=h;
 openModal(G.winners.length>1?'It’s a tie':G.players[G.winners[0]].name+' wins!',
 '<div class="end-screen"><div class="end-summary"><p class="end-label">Final scores</p><ol class="results">'+sorted.map(p=>'<li class="'+(G.winners.includes(p.i)?'end-winner':'')+'"><span>'+esc(p.name)+(G.winners.includes(p.i)?' <em>★</em>':'')+'</span><b>'+p.score+'</b></li>').join('')+'</ol>'+
 (best?'<p class="end-best">Best turn: <b>'+esc(best.words.map(w=>w.word).join(', '))+'</b> by '+esc(G.players[best.player].name)+', '+best.score+' points.</p>':'')+
 '</div>'+(session?.kind==='online'?
 '<div class="end-actions online-end-actions">'+onlineResultRematch()+
 '<div class="online-end-row"><button class="exit-main" data-do="home">Exit to menu</button></div>'+
 '<div class="end-secondary"><button class="secondary" data-do="share-score">Share score</button><button class="secondary end-view" data-do="close">View board</button></div></div>':
 '<div class="end-actions"><button class="primary exit-main" data-do="home">Exit to menu</button>'+
 '<div class="end-secondary"><button class="secondary" data-do="rematch">Rematch</button><button class="secondary" data-do="share-score">Share score</button><button class="secondary end-view" data-do="close">View board</button></div></div>')+'</div>','result');
}
function onlineResultRematch(){
 const r=rooms.find(x=>x.code===session?.code);
 if(!r)return '';
 const incoming=visibleInvites().find(i=>i.fromCode===r.code||sameOpponent(r,rooms.find(x=>x.code===i.fromCode)));
 if(incoming)return '<button type="button" class="primary rematch-main" data-join-invite="'+esc(incoming.code)+'">Join '+esc(incoming.name)+'’s new game</button>';
 const next=r.nextCode&&rooms.find(x=>x.code===r.nextCode);
 if(next?.game&&!next.game.ended)return '<button type="button" class="primary rematch-main" data-rematch-room="'+esc(r.code)+'">Open rematch</button>';
 return '<button type="button" class="primary rematch-main" data-do="rematch">'+(knownOpponentRoom(r)?'Rematch with '+esc(roomName(r)):'New game')+'</button>';
}
function confirmBox(title,text,label,cb){
 openModal(title,'<p>'+text+'</p><div class="stack"><button class="primary" id="confirm-action">'+label+'</button><button class="secondary" data-do="close">Cancel</button></div>','confirm');
 $('#confirm-action').onclick=()=>{closeModal();cb();};
}
function ruleValuesHTML(){
 const g=screen==='game'?G:null,values=E.valuesFor(g);
 const groups=new Map();
 for(const [l,v] of Object.entries(values)){
  if(!groups.has(v))groups.set(v,[]);
  groups.get(v).push(l==='_'?'Blank':l);
 }
 const rows=[...groups.keys()].sort((a,b)=>a-b).map(v=>'<tr><th scope="row">'+v+'</th><td>'+groups.get(v).join(' ')+'</td></tr>').join('');
 return '<h3>Tile values</h3>'+(g&&(g.rulesVersion||1)!==E.RULES_VERSION?'<p>This game started before the tile values changed and keeps its original values.</p>':'')+
 '<div class="tile-values-wrap"><table class="tile-values"><thead><tr><th scope="col">Points</th><th scope="col">Tiles</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
 +(groups.size&&g&&(g.rulesVersion||1)===1?'':'');
}
function ruleBagHTML(){
 const g=screen==='game'?G:null,counts=E.countsFor(g),total=E.bagSize(g);
 const cells=Object.entries(counts).map(([l,n])=>'<div><b>'+(l==='_'?'Blank':l)+'</b><span>'+n+'</span></div>').join('');
 return '<h3>Tile bag — '+total+' tiles</h3><p>'+(g?'This game started with ':'Each new game starts with ')+total+' tiles, including '+counts._+' blanks.'+
 (g?' <span id="rules-bag-left">'+g.bag.length+' remain in this game’s bag.</span>':'')+
 (g&&(g.rulesVersion||1)<3?' This game started before the tile bag changed and keeps its original tile set.':'')+'</p>'+
 '<div class="tile-counts" aria-label="Starting number of each tile">'+cells+'</div>';
}
function rules(){
 openModal('How to play',
 '<div class="prose"><p><b>Make words on one shared board.</b> Your first word must cross the centre star. Later words must connect to the board. Every word, including crossing words, must be in the dictionary.</p>'+
 '<p><b>Stack to change a letter.</b> Place a tile on top of another to replace its visible letter. The resulting words must be valid. Stacking activates the bonus square underneath again.</p>'+
 '<p><b>Leave part of each word.</b> One play can never cover every letter of an existing word, across or down. At least one original letter of each changed word must stay visible.</p>'+
 '<p><b>Change the letter.</b> A stacked tile must show a different letter from the tile underneath. You cannot cover a single letter that is not part of a word.</p>'+
 '<p><b>One straight line.</b> All tiles in one play must be in a single row or a single column, whether you stack them or place them on empty squares.</p>'+
 '<p><b>Limit on covering letters.</b> In one play, you can cover at most '+esc(E.STACK_COVER_FRACTION===.5?'half':Math.round(E.STACK_COVER_FRACTION*100)+'%')+' of the letters in any existing word in a given direction, rounded down, with a minimum of 1. For example, cover at most '+E.coverLimit(3)+' letter'+(E.coverLimit(3)===1?'':'s')+' of a 3-letter word, '+E.coverLimit(4)+' of a 4-letter word, or '+E.coverLimit(6)+' of a 6-letter word. These limits also apply to crossing words.</p>'+
 '<p><b>Stack height.</b> A square can hold at most '+E.MAX_STACK_HEIGHT+' tiles, including the first tile. The computer, Word ideas and online games all follow these stacking rules.</p>'+
 '<p><b>Score.</b> Each tile shows its letter value. Bonus squares double or triple a letter or a whole word. Random boards also have four purple 4× letter squares, which quadruple a letter. Playing all seven tiles earns 50 extra points. '+(E.valuesFor(screen==='game'?G:null)['_']?'Blanks are worth a flat '+E.valuesFor(screen==='game'?G:null)['_']+' points, whatever letter they represent, including when stacked. Bonus squares apply as normal.':'Blanks score zero.')+'</p>'+
 ruleValuesHTML()+
 ruleBagHTML()+
 '<p><b>Arrange your rack.</b> Slide tiles sideways to spell out a word. Drag a tile upward to place it on the board, or tap a tile and then a square.</p>'+
 '<p><b>Swap or pass.</b> Choose which tiles you want to exchange. Both swapping and passing use your turn.</p>'+
 '<p><b>Finish.</b> Reaching 100 points in Blitz or 200 in Quick gives every other player one final turn. Classic ends when the bag is empty and someone uses their last tile. A run of scoreless turns also ends the game.</p></div>','rules');
}
function controlsHTML(){
 const key=(k,label='')=>'<span class="key '+(label?'used':'')+'"><b>'+k+'</b>'+(label?'<small>'+label+'</small>':'')+'</span>';
 return '<div class="keyboard" aria-label="Keyboard controls">'+
 '<div>'+key('Esc','Cancel / menu')+key('1–7','Select rack tile')+key('0','Fit board')+'</div>'+
 '<div>'+key('Q','Rotate left')+key('E','Rotate right')+key('R','Recall all')+key('V','Flat view')+'</div>'+
 '<div>'+key('S','Shuffle rack')+key('H','Word ideas')+key('F','Full screen')+key('M','Mute')+'</div>'+
 '<div>'+key('← ↑ → ↓','Move cursor')+key('Space','Place / recall')+key('Enter','Play word')+key('+ / −','Zoom')+'</div></div>'+
 '<div class="mouse-guide"><svg viewBox="0 0 70 100" aria-hidden="true"><rect x="8" y="4" width="54" height="90" rx="27"/><path d="M8 38h54M35 4v34"/><rect x="31" y="14" width="8" height="15" rx="4"/></svg><div>'+
 '<p><b>Left mouse:</b> click tiles and squares. Drag movable tiles to move them; drag elsewhere to pan.</p>'+
 '<p><b>Wheel:</b> zoom toward the pointer. Double-click the board to zoom in or out.</p>'+
 '<p><b>Right-drag:</b> orbit around the table.</p></div></div>'+
 '<h3>Touch controls</h3><ul class="touch-guide"><li>Pinch to zoom. Twist two fingers to orbit.</li><li>Pan by dragging empty squares or tiles already played.</li><li>Slide rack tiles sideways to rearrange them, or drag them up onto the board.</li><li>Double-tap the board to zoom in or out.</li></ul>';
}
function options(){
 openModal('Options',
 '<label class="field range"><span>Music <output id="music-out">'+opts.music+'</output></span><input type="range" min="0" max="100" value="'+opts.music+'" id="opt-music"></label>'+
 '<label class="field range"><span>Sound effects <output id="sfx-out">'+opts.sfx+'</output></span><input type="range" min="0" max="100" value="'+opts.sfx+'" id="opt-sfx"></label>'+
 '<label class="check"><input type="checkbox" id="opt-mute" '+(opts.muted?'checked':'')+'> Mute all sound</label>'+
 '<label class="check"><input type="checkbox" id="opt-vibrate" '+(opts.vibrate?'checked':'')+'> Vibration</label>'+
 '<label class="check"><input type="checkbox" id="opt-flat" '+(opts.flat?'checked':'')+'> Keep the board in flat view</label>'+
 '<label class="check"><input type="checkbox" id="opt-reverse-twist" '+(opts.reverseTwist===true?'checked':'')+'> Reverse twist</label>'+
 alertControlsHTML()+
 '<div class="stack modal-gap"><button class="secondary" data-do="install">Install on this device</button><button class="secondary" data-do="check-update">Check for updates</button></div>'+
 '<p class="fine" id="version-info">App: '+versionText()+'<br>Game rules engine: v'+esc(E.VERSION||'unknown')+'</p>'+
 (E.VERSION!==VERSION?'<p role="alert">These versions do not match. Check for updates before playing.</p>':''),'options');
 for(const k of ['music','sfx'])$('#opt-'+k).oninput=e=>{opts[k]=+e.target.value;$('#'+k+'-out').textContent=opts[k];saveOpts();if(screen==='game'&&!document.hidden)Sound.start();};
 $('#opt-sfx').onchange=()=>Sound.play('pick');
 $('#opt-mute').onchange=e=>{opts.muted=e.target.checked;saveOpts();};
 $('#opt-vibrate').onchange=e=>{opts.vibrate=e.target.checked;saveOpts();};
 $('#opt-reverse-twist').onchange=e=>{opts.reverseTwist=e.target.checked;saveOpts();};
 $('#opt-flat').onchange=e=>{opts.flat=e.target.checked;if(viewReady)View.setFlat(opts.flat);saveOpts();if(G)render();};
}
function menu(){
 const ended=!!G?.ended;
 if(ended){
  openModal('Game menu','<div class="stack finished-menu">'+(session.kind==='online'?onlineResultRematch():'')+'<button class="primary exit-main" data-do="home">Exit to menu</button>'+
  '<button class="secondary" data-do="result">Final scores</button><button class="secondary" data-do="close">View board</button>'+
  (session.kind==='online'?'<button class="secondary" data-do="room">Room '+esc(session.code)+'</button>':'')+
  '<button class="secondary" data-do="history">Score history</button><button class="secondary" data-do="last">Show last move</button>'+
  '<button class="secondary" data-do="controls">Controls</button><button class="secondary" data-do="rules">How to play</button><button class="secondary" data-do="options">Options</button>'+
  '</div><p class="fine">'+versionText()+'</p>','menu');
  return;
 }
 openModal('Game menu','<div class="stack"><button class="primary" data-do="close">Back to board</button>'+
 (session.kind==='online'?'<button class="secondary" data-do="room">Room '+esc(session.code)+' and invitation</button>':'')+
 '<button class="secondary" data-do="history">Score history</button><button class="secondary" data-do="last">Show last move</button>'+
 '<button class="secondary landscape-menu-action" data-do="hint"'+(canAct()?'':' disabled')+'>Word ideas</button>'+
 '<button class="secondary landscape-menu-action" data-do="swap"'+(canAct()&&G.bag.length>=7?'':' disabled')+'>Swap tiles</button>'+
 '<button class="secondary landscape-menu-action" data-do="pass"'+(canAct()?'':' disabled')+'>Pass turn</button>'+
 '<button class="secondary" data-do="controls">Controls</button><button class="secondary" data-do="rules">How to play</button><button class="secondary" data-do="options">Options</button>'+
 '<button class="secondary" data-do="home">Save and go to main menu</button>'+
 (!G.ended&&G.players.length===2&&G.type!=='local'&&canAct()?'<button class="danger" data-do="resign">Resign this game</button>':'')+
 '</div><p class="fine">'+versionText()+'</p>','menu');
}
async function hint(){
 if(!canAct())return toast('Word ideas are available on your turn.');
 openModal('Word ideas','<p>Looking for words…</p>','hint');
 const gen=generation,rev=G.rev;let moves;
 try{moves=await runAI(G,G.turn,true);}catch{moves=E.findMoves(G,G.turn,'medium');}
 if(modalKind!=='hint'||gen!==generation||G.rev!==rev)return;
 const seen=new Set();moves=moves.filter(m=>{const w=m.words.join('/');if(seen.has(w))return false;seen.add(w);return true;}).slice(0,5);
 $('#modal-body').innerHTML=moves.length?'<p>Choose a suggestion to place it on the board. You can change it before playing.</p><div class="stack">'+moves.map((m,i)=>'<button class="hint-choice" data-hint="'+i+'"><b>'+esc(m.words.join(' · '))+'</b><span>'+m.score+' points</span></button>').join('')+'</div>':'<p>No move found. Try swapping tiles or passing.</p>';
 $$('[data-hint]').forEach(b=>b.onclick=()=>{
  if(!canAct()||G.rev!==rev)return closeModal();
  const m=moves[+b.dataset.hint];clearReturns();pending=m.moves.map(x=>({...x,b:getTile(x.id).l==='_',p:G.turn}));
  selected=null;closeModal();save();render();m.moves.forEach(x=>View.focusCell(x.r,x.c));
 });
}
function swapModal(){
 if(!canAct())return;
 const rack=G.players[G.turn].rack,chosen=new Set(rack.map(t=>t.id));
 openModal('Swap tiles','<p>Choose the tiles to exchange. Swapping uses your turn.</p><div class="swap-tiles">'+rack.map(t=>'<button class="rack-like chosen" data-swap="'+t.id+'" aria-pressed="true">'+tileHTML(t)+'</button>').join('')+
 '</div><div class="swap-bulk"><button class="link" id="swap-none">Select none</button><button class="link" id="swap-all">Select all</button></div><div class="stack"><button class="primary" id="swap-go"></button><button class="secondary" data-do="close">Cancel</button></div>','swap');
 const update=()=>{$$('[data-swap]').forEach(b=>{const on=chosen.has(+b.dataset.swap);b.classList.toggle('chosen',on);b.setAttribute('aria-pressed',String(on));});$('#swap-go').textContent='Swap '+chosen.size+' tile'+(chosen.size===1?'':'s');$('#swap-go').disabled=!chosen.size;};
 $$('[data-swap]').forEach(b=>b.onclick=()=>{const id=+b.dataset.swap;chosen.has(id)?chosen.delete(id):chosen.add(id);update();});
 $('#swap-none').onclick=()=>{chosen.clear();update();};$('#swap-all').onclick=()=>{rack.forEach(t=>chosen.add(t.id));update();};
 $('#swap-go').onclick=()=>{closeModal();commit({type:'swap',ids:[...chosen]});};update();
}

function fsSupported(){return !!(document.fullscreenEnabled&&document.documentElement.requestFullscreen);}
async function fullscreen(){
 try{if(document.fullscreenElement)await document.exitFullscreen();else if(fsSupported())await document.documentElement.requestFullscreen({navigationUI:'hide'});else install();}
 catch{toast('Full screen is unavailable here. You can install the app instead.');}
 setTimeout(updateFullscreen,150);
}
function updateFullscreen(){
 const on=!!document.fullscreenElement;
 $$('[data-do="fullscreen"]').forEach(b=>{
  if(b.classList.contains('icon'))b.innerHTML='<svg><use href="#i-'+(on?'unfull':'full')+'"/></svg>';else b.textContent=on?'Exit full screen':'Full screen';
  b.title=on?'Exit full screen':'Full screen';b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed',String(on));
 });
 if(viewReady&&screen==='game')requestAnimationFrame(()=>View.resize());
}
async function install(){
 if(installEvent){const e=installEvent;installEvent=null;e.prompt();await e.userChoice.catch(()=>{});return;}
 openModal('Install Word Stacker','<div class="prose"><p><b>iPhone or iPad:</b> open this page in Safari, tap Share, then <b>Add to Home Screen</b>.</p><p><b>Android:</b> open the browser menu and tap <b>Install app</b> or <b>Add to Home screen</b>.</p><p><b>Laptop:</b> use the install icon in the address bar or the browser menu.</p><p>Install the app before starting a game if possible. Some devices keep separate saved games in the browser and the installed app.</p></div>','install');
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;});

function beginDrag(id,x,y,fromBoard=false,touch=false){
 const t=getTile(id);if(!t)return;
 $('#drag-layer').innerHTML='<div class="drag-tile p'+viewer()+'">'+tileHTML(t)+'</div>';
 drag={id,fromBoard,x,y,touch,mode:fromBoard?'board':'rack'};
 rackEls.get(id)?.classList.add('dragging');if(fromBoard)View.hideTile(id,true);
 const r=$('#rack').getBoundingClientRect(),tr=$('.tray').getBoundingClientRect();
 drag.rackRect=r;drag.trayRect=tr;
 const items=[...rackEls.values()];drag.centers=items.map(el=>{const b=el.getBoundingClientRect();return b.left+b.width/2;});
 drag.original=G.players[viewer()].rack.map(t=>t.id);drag.order=drag.original.slice();
 drag.slotWidth=items.length>1?Math.abs(drag.centers[1]-drag.centers[0]):(items[0]?.offsetWidth||44);
 Sound.play('pick');moveDrag(x,y);
}
function moveDrag(x,y){
 if(!drag)return;drag.x=x;drag.y=y;
 const r=drag.rackRect;
 const inRack=x>=r.left-18&&x<=r.right+18&&y>=r.top-22&&y<=r.bottom+22;
 if(!drag.fromBoard){const was=drag.mode;drag.mode=inRack?'rack':'board';if(was!==drag.mode&&drag.mode==='board')rackEls.forEach(el=>el.style.transform='');}
 const lift=drag.touch&&drag.mode==='board'?38:0;
 const layer=$('#drag-layer').firstElementChild;
 if(layer)layer.style.transform='translate3d('+(x-24)+'px,'+(y-24-lift)+'px,0) rotate(-4deg)';
 if(drag.mode==='rack'){
  let index=0;drag.original.forEach((id,i)=>{if(id!==drag.id&&x>drag.centers[i])index++;});
  const order=drag.original.filter(id=>id!==drag.id);order.splice(index,0,drag.id);drag.order=order;
  drag.original.forEach((id,i)=>{if(id!==drag.id){const el=rackEls.get(id);if(el)el.style.transform='translateX('+((order.indexOf(id)-i)*drag.slotWidth)+'px)';}});
  View.showHover(null);
 }else View.showHover(canAct()?View.dropCell(x,y-lift):null);
}
function resetRack(){rackEls.forEach(el=>{el.style.transform='';el.classList.remove('dragging');});$('#drag-layer').innerHTML='';if(viewReady)View.showHover(null);}
function finishDrag(){
 if(!drag)return;const d=drag;drag=null;resetRack();
 if(d.mode==='rack'){
  const p=G.players[viewer()],map=new Map(p.rack.map(t=>[t.id,t]));
  p.rack=mergeRack(p.rack,d.order);rememberRack();save();Sound.play('place');render();return;
 }
 const cell=View.dropCell(d.x,d.y-(d.touch?38:0));
 if(cell&&canAct()){place(d.id,cell);return;}
 const tr=d.trayRect;
 if(d.fromBoard&&d.x>=tr.left&&d.x<=tr.right&&d.y>=tr.top&&d.y<=tr.bottom){
  returnToRack([d.id],{x:d.x,y:d.y-(d.touch?38:0)});return;
 }
 render();
}
function cancelDrag(){if(!drag)return;const id=drag.id;drag=null;resetRack();if(viewReady)View.hideTile(id,false);}
let rackPress=null,suppressClick=false;
$('#rack').addEventListener('pointerdown',e=>{
 const el=e.target.closest('.rack-tile');if(!el||el.disabled||!canReorder()||rackPress||drag)return;
 if(e.pointerType==='mouse'&&e.button!==0)return;
 if(returns.has(+el.dataset.id)){cancelReturn(+el.dataset.id);render();}
 rackPress={id:+el.dataset.id,pointerId:e.pointerId,x:e.clientX,y:e.clientY,touch:e.pointerType!=='mouse'};
 try{el.setPointerCapture(e.pointerId);}catch{}
});
window.addEventListener('pointermove',e=>{
 if(!rackPress||e.pointerId!==rackPress.pointerId)return;
 if(!drag&&Math.hypot(e.clientX-rackPress.x,e.clientY-rackPress.y)>8)beginDrag(rackPress.id,e.clientX,e.clientY,false,rackPress.touch);
 if(drag){e.preventDefault();moveDrag(e.clientX,e.clientY);}
},{passive:false});
window.addEventListener('pointerup',e=>{
 if(!rackPress||e.pointerId!==rackPress.pointerId)return;
 rackPress=null;if(drag){suppressClick=true;finishDrag();setTimeout(()=>suppressClick=false,350);}
});
function abortRack(){rackPress=null;if(drag){cancelDrag();if(G)render();}}
window.addEventListener('pointercancel',e=>{if(rackPress&&e.pointerId===rackPress.pointerId)abortRack();});
window.addEventListener('blur',abortRack);
$('#rack').addEventListener('click',e=>{
 const el=e.target.closest('.rack-tile');if(!el||suppressClick||!canAct())return;
 const id=+el.dataset.id;selected=selected===id?null:id;Sound.play('pick');renderRack(false);renderPreview();
});

function initView(){
 try{
 View.init($('#stage'),{
  reverseTwist:()=>opts.reverseTwist===true,
  canDrag:()=>canAct(),wantsHover:()=>canAct()&&selected!==null,
  height:(r,c)=>G?G.board[r][c].length+(pending.some(p=>p.id!==drag?.id&&p.r===r&&p.c===c)?1:0):0,
  dragStart:(hit,e)=>{if(pending.some(p=>p.id===hit.id))beginDrag(hit.id,e.clientX,e.clientY,true,e.pointerType!=='mouse');},
  dragMove:(x,y)=>moveDrag(x,y),dragEnd:()=>finishDrag(),
  dragCancel:()=>{cancelDrag();if(G)render();},
  frame:dt=>{if(drag?.mode==='board'&&View.autoPan(dt,drag.x,drag.y))View.showHover(View.dropCell(drag.x,drag.y-(drag.touch?38:0)));},
  tap:cell=>{
   if(!cell)return false;cursor={r:cell.r,c:cell.c};
   if(canAct()){
    if(selected!==null){place(selected,cell);return true;}
    if(cell.pending){if(pending.some(p=>p.id===cell.id))returnToRack([cell.id]);return true;}
   }
   const st=G.board[cell.r][cell.c];if(st.length>1)toast('Stack from the bottom: '+st.map(t=>t.l).join(' → '),1800);
   return false;
  }
 });viewReady=true;
 }catch(e){console.error(e);toast('The board could not start. This game needs a browser with WebGL enabled.',8000);}
}

let updating=false;
async function action(a){
 Sound.unlock();
 switch(a){
 case 'close':return closeModal();
 case 'new-ai':return setup('ai');
 case 'new-local':return setup('local');
 case 'online':return onlineModal();
 case 'continue':if(local)return openGame(local.game,{kind:'local'},local.draft||[],true);return;
 case 'home':return home();
 case 'invite-game':return inviteToGame();
 case 'copy-game':return copyGameLink();
 case 'rules':return rules();
 case 'controls':return openModal('Controls',controlsHTML(),'controls');
 case 'options':return options();
 case 'install':return install();
 case 'fullscreen':return fullscreen();
 case 'mute':opts.muted=!opts.muted;saveOpts();if(screen==='game')Sound.start();return;
 case 'menu':if(busy)return toast('Saving your turn…');return menu();
 case 'room':return showRoom();
 case 'history':return openModal('Score history',historyHTML(),'history');
 case 'hint':return hint();
 case 'fit':return View.reset();
 case 'flat':opts.flat=!opts.flat;View.setFlat(opts.flat);saveOpts();return render();
 case 'rotate-left':return View.rotate(-Math.PI/6);
 case 'rotate-right':return View.rotate(Math.PI/6);
 case 'zoom-in':return View.zoom(1.3);
 case 'zoom-out':return View.zoom(1/1.3);
 case 'ready':handoff=false;save();return render();
 case 'result':return showResult();
 case 'shuffle':{
  if(!canReorder())return;
  const p=G.players[viewer()],old=p.rack.map(t=>t.id).join(',');
  if(p.rack.length>1){let n=0;do{E.shuffle(p.rack);}while(p.rack.map(t=>t.id).join(',')===old&&++n<8);}
  rememberRack();Sound.play('paper');save();return renderRack();
 }
 case 'recall':if(canAct()){selected=null;returnToRack(pending.map(p=>p.id));render();}return;
 case 'swap':return swapModal();
 case 'pass':if(canAct())return confirmBox('Pass this turn?','Any tiles you have not played will return to your rack.','Pass turn',()=>commit({type:'pass'}));return;
 case 'submit':if(canAct()&&pending.length)return commit({type:'play',moves:pending.map(p=>({id:p.id,r:p.r,c:p.c,l:p.l}))});return;
 case 'resign':if(canAct())return confirmBox('Resign this game?','The other player will win.','Resign',()=>commit({type:'resign'}));return;
 case 'last':{
  closeModal();const h=[...G.history].reverse().find(h=>h.type==='play');
  if(h){
   const own=session.kind==='online'?h.player===session.index:!G.players[h.player].ai;
   animatePlay(h,own,true,false);
  }
  else toast('No words have been played yet.');return;
 }
 case 'share-score':return share('Word Stacker — '+G.players.map(p=>p.name+': '+p.score).join(' · '),location.origin+location.pathname);
 case 'rematch':{
  const old=G;
  if(old.type==='online')return startOnlineRematch(session.code);
  closeModal();
  const players=old.players.map(p=>({name:p.name,ai:p.ai}));if(players.length>1)players.push(players.shift());
  local=null;return openGame(E.create({type:old.type,mode:old.mode,boardMode:old.boardMode||'pinwheel',difficulty:old.difficulty,players}),{kind:'local'});
 }
 case 'update':return updateGame(false);
 case 'check-update':return updateGame(true);
 }
}
{
 const box=$('#saved-games');
 const finish=()=>{
  const d=roomGesture;if(!d)return;
  clearTimeout(d.timer);roomGesture=null;
  d.card.style.transform='';d.card.classList.remove('swiping');
  d.card.parentElement?.classList.remove('reveal-remove');
  if(roomRenderPending){roomRenderPending=false;renderHome();}
 };
 const trigger=()=>{
  const d=roomGesture;if(!d||d.triggered)return;
  d.triggered=true;roomSuppressUntil=Date.now()+1000;
  buzz(15);askRemoveRoom(d.code);
 };
 box.addEventListener('pointerdown',e=>{
  const card=e.target.closest('.room-entry[data-room]');
  if(!card||roomGesture||(e.pointerType==='mouse'&&e.button!==0))return;
  roomSuppressUntil=0;
  roomGesture={card,code:card.dataset.room,id:e.pointerId,x:e.clientX,y:e.clientY,dx:0,swiping:false,triggered:false,timer:0};
  roomGesture.timer=setTimeout(trigger,600);
 });
 window.addEventListener('pointermove',e=>{
  const d=roomGesture;if(!d||e.pointerId!==d.id)return;
  const dx=e.clientX-d.x,dy=e.clientY-d.y;
  if(d.triggered)return;
  if(Math.hypot(dx,dy)>9)clearTimeout(d.timer);
  if(!d.swiping&&Math.abs(dy)>10&&Math.abs(dy)>Math.abs(dx)){roomSuppressUntil=Date.now()+500;finish();return;}
  if(!d.swiping&&Math.abs(dx)>12&&Math.abs(dx)>Math.abs(dy)*1.3){
   d.swiping=true;d.card.classList.add('swiping');d.card.parentElement.classList.add('reveal-remove');
   try{d.card.setPointerCapture(e.pointerId);}catch{}
  }
  if(d.swiping){
   e.preventDefault();d.dx=dx;
   d.card.style.transform='translateX('+Math.max(-140,Math.min(140,dx))+'px)';
  }
 },{passive:false});
 window.addEventListener('pointerup',e=>{
  const d=roomGesture;if(!d||e.pointerId!==d.id)return;
  if(d.swiping||d.triggered)roomSuppressUntil=Date.now()+1000;
  if(d.swiping&&!d.triggered&&Math.abs(d.dx)>=80)trigger();
  finish();
 });
 box.addEventListener('touchmove',e=>{
  if(roomGesture&&(roomGesture.swiping||roomGesture.triggered)&&e.cancelable)e.preventDefault();
 },{passive:false});
 box.addEventListener('touchend',e=>{
  if(Date.now()<roomSuppressUntil&&e.cancelable)e.preventDefault();
 },{passive:false});
 const cancel=e=>{
  const d=roomGesture;if(!d||e.pointerId!==d.id)return;
  if(d.swiping||d.triggered)roomSuppressUntil=Date.now()+1000;
  finish();
 };
 window.addEventListener('pointercancel',cancel);
 window.addEventListener('blur',e=>{if(e.target===window)finish();});
 document.addEventListener('pointerdown',e=>{
  if(!roomGesture)roomSuppressUntil=0;
 },true);
 document.addEventListener('click',e=>{
  if(e.detail!==0&&Date.now()<roomSuppressUntil&&
     (e.target.closest('.room-entry')||e.target===$('#modal')||e.target.closest('#modal'))){
   e.preventDefault();e.stopImmediatePropagation();roomSuppressUntil=0;
  }
 },true);
 box.addEventListener('contextmenu',e=>{
  const card=e.target.closest('.room-entry[data-room]');if(!card)return;
  e.preventDefault();
  if(roomGesture)trigger();
  else if(Date.now()>=roomSuppressUntil){roomSuppressUntil=Date.now()+700;askRemoveRoom(card.dataset.room);}
 });
 box.addEventListener('keydown',e=>{
  const card=e.target.closest('.room-entry[data-room]');
  if(card&&(e.key==='Delete'||e.key==='Backspace')){e.preventDefault();askRemoveRoom(card.dataset.room);}
 });
}

document.addEventListener('click',e=>{
 const b=e.target.closest('[data-do]');if(b&&!b.disabled)action(b.dataset.do);
 const r=e.target.closest('[data-room]');if(r){Sound.unlock();resume(r.dataset.room);}
});
document.addEventListener('keydown',e=>{
 if($('#modal').open)return;
 if(e.key==='Escape'){$('#control-pop').hidden=true;if(screen==='game'){if(selected!==null||drag){selected=null;cancelDrag();render();}else action('menu');}return;}
 if(screen!=='game'||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select,textarea'))return;
 const k=e.key.toLowerCase();
 if(k==='enter'){if(e.target.closest('button'))return;e.preventDefault();action('submit');return;}
 if(k.startsWith('arrow')){
  e.preventDefault();
  if(k==='arrowleft')cursor.c=Math.max(0,cursor.c-1);
  if(k==='arrowright')cursor.c=Math.min(14,cursor.c+1);
  if(k==='arrowup')cursor.r=Math.max(0,cursor.r-1);
  if(k==='arrowdown')cursor.r=Math.min(14,cursor.r+1);
  View.showHover(cursor);View.focusCell(cursor.r,cursor.c);return;
 }
 if(k===' '){
  if(e.target.closest('button'))return;e.preventDefault();
  if(selected!==null)place(selected,cursor);
  else if(canAct()){returnToRack(pending.filter(p=>p.r===cursor.r&&p.c===cursor.c).map(p=>p.id));}
  return;
 }
 if(/^[1-7]$/.test(k)){if(canAct()){const t=G.players[viewer()].rack[+k-1];if(t&&!pending.some(p=>p.id===t.id)){selected=t.id;renderRack(false);renderPreview();}}return;}
 const map={r:'recall',s:'shuffle',h:'hint',f:'fullscreen',m:'mute','0':'fit',v:'flat',q:'rotate-left',e:'rotate-right','+':'zoom-in','=':'zoom-in','-':'zoom-out'};
 if(map[k]){e.preventDefault();action(map[k]);}
});
let popTimer;
document.addEventListener('pointerover',e=>{
 if(e.pointerType!=='mouse')return;
 const b=e.target.closest('.controls-hover');if(!b||b.closest('#modal'))return;
 clearTimeout(popTimer);const p=$('#control-pop');p.innerHTML=controlsHTML();p.hidden=false;
});
document.addEventListener('pointerout',e=>{
 if(e.target.closest?.('.controls-hover')||e.target.closest?.('#control-pop')){
  clearTimeout(popTimer);popTimer=setTimeout(()=>{if(!$('#control-pop').matches(':hover'))$('#control-pop').hidden=true;},200);
 }
});

// System notifications for online turns. The page must remain alive until a
// separate push service is available.
const ALERT_KEY='ws2-turn-alert-state';
let alertState=store.get(ALERT_KEY,{});
if(!alertState||typeof alertState!=='object'||Array.isArray(alertState))alertState={};
let alertsReady=false,alertPolling=false,alertTimer=null,alertWorker=null,lastBadge=null;
const alertBusy=new Set();

function notificationSupport(){return 'Notification' in window&&'serviceWorker' in navigator;}
function alertsEnabled(){
 return opts.turnAlerts===true&&notificationSupport()&&Notification.permission==='granted';
}
function myOnlineTurn(r){
 const g=r?.game;
 return !!g&&!g.ended&&!g.waiting&&g.turn===r.index;
}
function viewingRoom(code){
 return !document.hidden&&screen==='game'&&session?.kind==='online'&&session.code===code;
}
function turnSignature(g){
 return JSON.stringify([!!g.waiting,!!g.ended,g.turn,g.history.length]);
}
async function notificationRegistration(){
 if(!('serviceWorker' in navigator))return null;
 try{
  const reg=swReg||await navigator.serviceWorker.getRegistration('./');
  return reg?.active?reg:null;
 }catch{return null;}
}
async function closeTurnNotification(code){
 try{
  const reg=await notificationRegistration();
  if(reg)for(const n of await reg.getNotifications({tag:'word-stacker-turn-'+code}))n.close();
 }catch{}
}
function updateTurnBadge(force=false){
 const count=rooms.filter(myOnlineTurn).length;
 if(!force&&lastBadge===count)return;
 lastBadge=count;
 try{
  const p=count&&navigator.setAppBadge?navigator.setAppBadge(count):!count&&navigator.clearAppBadge?navigator.clearAppBadge():navigator.setAppBadge?navigator.setAppBadge(count):null;
  if(p&&p.catch)p.catch(()=>{});
 }catch{}
}
function saveAlertState(){
 try{localStorage.setItem(ALERT_KEY,JSON.stringify(alertState));}catch{}
}
function checkTurnAlerts(){
 if(!alertsReady)return;
 updateTurnBadge();
 try{const saved=JSON.parse(localStorage.getItem(ALERT_KEY)||'null');if(saved&&typeof saved==='object')alertState=saved;}catch{}
 const kept={};let changed=false;
 for(const r of rooms){
  const g=r.game;if(!g)continue;
  const key=r.code+':'+g.id,old=alertState[key],sig=turnSignature(g);
  const next={sig,history:g.history.length,waiting:!!g.waiting,unread:!!old?.unread};
  if(old&&old.sig===sig){
   if(viewingRoom(r.code))next.unread=false;
   kept[key]=next;
   if(next.unread!==!!old.unread)changed=true;
   continue;
  }
  changed=true;
  kept[key]=next;
  if(!old)continue; // First sight of a game establishes its starting point.
  const events=g.history.slice(Math.min(old.history||0,g.history.length));
  const opponent=[...events].reverse().find(h=>h.player!==undefined&&h.player!==r.index);
  const joined=old.waiting&&!g.waiting;
  const name=roomName(r);
  let title='',body='';
  if(myOnlineTurn(r)&&(opponent||joined)){
   title='Your turn vs '+name;
   if(opponent){
    const words=(opponent.words||[]).map(w=>w.word).filter(Boolean).join(', ');
    body=opponent.type==='play'?name+' played '+(words||'a word')+' for '+(opponent.score||0)+' points.':
     name+(opponent.type==='swap'?' swapped tiles.':' passed.');
   }else body=name+' joined the game.';
  }else if(g.ended&&opponent){
   title='Game finished vs '+name;
   body=name+' made the final move. Tap to see the result.';
  }
  if(!title){
   next.unread=false;
   if(old.unread||!myOnlineTurn(r))closeTurnNotification(r.code);
  }else if(viewingRoom(r.code)){
   next.unread=false;
  }else{
   next.unread=true;
   sendTurnNotification(r.code,g.id,title,body);
  }
 }
 if(Object.keys(alertState).length!==Object.keys(kept).length)changed=true;
 const removed=Object.keys(alertState).filter(k=>!Object.prototype.hasOwnProperty.call(kept,k));
 for(const k of removed)closeTurnNotification(k.split(':')[0]);
 alertState=kept;
 if(changed)saveAlertState();
}
async function sendTurnNotification(code,id,title,body){
 if(!alertsEnabled())return;
 try{
  const reg=await notificationRegistration();
  if(!reg)return;
  const options={
   body,tag:'word-stacker-turn-'+code,renotify:true,
   icon:new URL('./icons/icon-192.png',location.href).href,
   badge:new URL('./icons/favicon-32.png',location.href).href,
   data:{code,id},
   silent:!!opts.muted&&!opts.vibrate,
   ...(!opts.muted||opts.vibrate?{vibrate:opts.vibrate?[180,80,180]:[]}:{})
  };
  if(options.silent)delete options.vibrate;
  await reg.showNotification(title,options);
 }catch{}
}
function refreshAlertSubscriptions(){
 if(!alertsReady||typeof Net.watchRooms!=='function')return;
 const codes=rooms.filter(r=>r.game&&!r.game.ended).map(r=>r.code);
 Net.watchRooms(codes,receiveAlertUpdate);
 refreshInviteWatch();pollInvites();
}
async function receiveAlertUpdate(code,s,guest){
 const r=rooms.find(x=>x.code===code);
 if(!r||!r.game)return;
 if(screen==='game'&&session?.kind==='online'&&session.code===code){
  if(s)receive(s);
  if(guest)applyGuest(guest);
  checkTurnAlerts();
  return;
 }
 try{
  if(guest){
   if(!r.game.waiting)return;
   s=mergeGuest(r.game,guest);
  }
  if(!s||s.id!==r.game.id)return;
  const next=Net.newer(r.game,s);
  if(next!==r.game){
   const issue=E.incomingStackingError(r.game,next);
   if(issue)return;
   r.game=next;
   store.set('ws2-rooms',rooms);
   checkTurnAlerts();
   if(screen==='home')renderHome();
   if(next.ended)refreshAlertSubscriptions();
  }
 }catch{}
}
async function pollAlertRooms(){
 refreshAlertSubscriptions();
 if(alertPolling)return;
 alertPolling=true;
 try{
  const active=rooms.filter(r=>r.game&&!r.game.ended).map(r=>({code:r.code,id:r.game.id}));
  let index=0;
  const worker=async()=>{
   while(index<active.length){
    const item=active[index++];
    if(screen==='game'&&session?.kind==='online'&&session.code===item.code)continue;
    try{
     let s=await Net.load(item.code,false);
     const r=rooms.find(x=>x.code===item.code&&x.game.id===item.id);
     if(!r||!s)continue;
     if(s.waiting||r.game.waiting){
      const guest=await Net.guest(item.code);
      if(s.waiting)s=mergeGuest(s,guest);
     }
     await receiveAlertUpdate(item.code,s,null);
    }catch{}
   }
  };
  await Promise.all([worker(),worker()]);
 }finally{alertPolling=false;}
}
function alertControlsHTML(){
 let text='Get a notification on your device when an opponent plays and it is your turn.',button='';
 if(!notificationSupport()){
  const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  text=ios?'On iPhone or iPad, add Word Stacker to your Home Screen and open it from that icon to turn on turn alerts (iOS 16.4 or later).':'This browser does not support system notifications.';
 }else if(Notification.permission==='denied'){
  text='Notifications are blocked. Allow notifications for Word Stacker in your browser or device settings, then return here.';
 }else if(alertsEnabled()){
  text=pushSupported()&&pushState!=='unavailable'?'Turn alerts are on. You will get a notification when a friend plays and it is your turn, even if Word Stacker is closed.':'Turn alerts are on. You will get a system notification while Word Stacker is still running, even in the background. They stop if the app is fully closed or suspended.';
  button='<button type="button" class="link turn-alert-disable" data-turn-alert="disable">Turn off turn alerts</button>';
 }else button='<button type="button" class="secondary turn-alert-enable" data-turn-alert="enable">Turn on turn alerts</button>';
 return '<div class="turn-alert-controls"><p>'+text+'</p>'+button+'</div>';
}
function rerenderAlertControls(){
 for(const el of $$('.turn-alert-controls')){
  const t=document.createElement('template');t.innerHTML=alertControlsHTML();el.replaceWith(t.content.firstElementChild);
 }
}
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-turn-alert]');
 if(!b)return;
 if(b.dataset.turnAlert==='disable'){
  opts={...store.get('ws2-options',{}),...opts,turnAlerts:false};
  saveOpts();
  for(const r of rooms)closeTurnNotification(r.code);
  unregisterPush();
  rerenderAlertControls();return;
 }
 if(!notificationSupport())return;
 try{
  b.disabled=true;
  const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
  opts.turnAlerts=permission==='granted';saveOpts();
  updateTurnBadge(true);
  if(opts.turnAlerts)await registerPushRooms();
 }catch{}
 rerenderAlertControls();
});
function openAlertGame(code){
 if(!alertsReady){setTimeout(()=>openAlertGame(code),300);return;}
 const r=rooms.find(x=>x.code===code);
 if(!r){if(validRoomCode(code))acceptInvite(code);return;}
 closeTurnNotification(code);
 if(screen==='game'&&session?.kind==='online'&&session.code===code){
  closeModal();sync();checkTurnAlerts();return;
 }
 if(busy){setTimeout(()=>openAlertGame(code),500);return;}
 if(G&&session)save();
 resume(code);
 checkTurnAlerts();
}
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{
 if(e.data?.type==='OPEN_TURN_GAME'&&typeof e.data.code==='string')openAlertGame(e.data.code);
});

// Closed-app turn alerts (v2.5.0). A free push relay holds each phone's push
// subscription under a one-way room ID (a salted hash of the room code, never the
// code itself) and the player's seat. After a move is saved, the mover's phone asks
// the relay to push "your turn" to the other seat, which works even when that
// player's app is fully closed. If the relay is unreachable, the older alerts that
// work while the app is running still work.
const PUSH_URL='https://word-stacker-push.thefridgeunplugged.workers.dev';
const PUSH_SALT='0530ea15d97a283a0f1d49a6d38c049a';
const PUSH_KEY='BCtilpfFOsw7FcqrV_wFPa0pAYl6jMmbRKUl7F5KKXkiEOcuW0CrKImPk4Y9MyPIUMfh8k0OnC37Z8SSwEfEPUc';
let pushState='unknown'; // unknown | on | unavailable
const pushRooms=new Map();
function pushSupported(){
 return !!PUSH_URL&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
}
function b64urlBytes(s){
 const pad='='.repeat((4-s.length%4)%4),bin=atob((s+pad).replace(/-/g,'+').replace(/_/g,'/'));
 return Uint8Array.from(bin,c=>c.charCodeAt(0));
}
async function pushRoomId(code){
 const data=new TextEncoder().encode('word-stacker-room:'+PUSH_SALT+':'+String(code).toUpperCase());
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
function pushDb(){
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open('word-stacker-push',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('rooms');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
async function pushDbDo(mode,fn){
 const db=await pushDb();
 try{return await new Promise((resolve,reject)=>{const tx=db.transaction('rooms',mode);const req=fn(tx.objectStore('rooms'));tx.oncomplete=()=>resolve(req?req.result:undefined);tx.onerror=()=>reject(tx.error);});}
 finally{db.close();}
}
async function rememberPushRoom(id,code){try{await pushDbDo('readwrite',s=>s.put(code,id));pushRooms.set(id,code);}catch{}}
async function pushPost(path,body){
 const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
 try{
  const res=await fetch(PUSH_URL+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:ctrl.signal});
  return res.ok;
 }catch{return false;}
 finally{clearTimeout(timer);}
}
async function currentPushSubscription(create){
 const reg=(await notificationRegistration())||await navigator.serviceWorker.ready.catch(()=>null);
 if(!reg||!reg.pushManager)return null;
 let sub=await reg.pushManager.getSubscription();
 if(!sub&&create)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64urlBytes(PUSH_KEY)});
 return sub;
}
function registerPushRooms(force=false){
 if(!pushSupported()||!alertsEnabled())return Promise.resolve(false);
 const p=pushQueue.then(async()=>{
  if(!alertsEnabled())return false;
  try{
   const sub=await currentPushSubscription(true);
   if(!sub){pushState='unavailable';rerenderAlertControls();return false;}
   const list=rooms.filter(r=>r&&r.game&&r.code&&!r.game.ended);
   for(const r of knownOpponents())if(r.game.ended&&!list.includes(r))list.push(r);
   let ok=true;
   for(const r of list){
    if(!alertsEnabled())break;
    if(!await pushRegisterOne(r,force===true))ok=false;
   }
   pushState=ok?'on':'unavailable';
   rerenderAlertControls();
   return ok;
  }catch{pushState='unavailable';rerenderAlertControls();return false;}
 });
 pushQueue=p.catch(()=>{});
 return p;
}
async function unregisterPush(){
 try{
  if(!pushSupported())return;
  const sub=await currentPushSubscription(false);
  if(!sub)return;
  const endpoint=sub.endpoint;
  for(const r of rooms){
   if(!r||!r.code)continue;
   await pushPost('/unsubscribe',{room:await pushRoomId(r.code),seat:r.index===1?1:0,endpoint});
  }
  try{await sub.unsubscribe();}catch{}
  try{await pushDbDo('readwrite',s=>s.clear());}catch{}
  pushRooms.clear();pushRegistered.clear();pushState='unknown';
 }catch{}
}
function pingPushTurn(code,seat,kind,name){
 if(!pushSupported()||!code)return;
 (async()=>{
  try{
   const id=await pushRoomId(code);
   await pushPost('/notify',{room:id,seat:seat===1?1:0,kind,name:String(name||'').slice(0,24)});
  }catch{}
 })();
}
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{
 if(e.data&&e.data.type==='PUSH_ROOM_LOOKUP'&&typeof e.data.room==='string'){
  const port=e.ports&&e.ports[0];
  (async()=>{
   let code=pushRooms.get(e.data.room)||null;
   if(!code){try{code=(await pushDbDo('readonly',s=>s.get(e.data.room)))||null;}catch{}}
   try{if(port)port.postMessage({code});}catch{}
  })();
 }
 if(e.data&&e.data.type==='PUSH_RESUBSCRIBE'&&alertsEnabled()){pushRegistered.clear();registerPushRooms(true);}
 if(e.data&&e.data.type==='PUSH_INVITE')pollInvites(true);
});


// ---- v2.5.2: automatic invite joining, rematches and live new-game announcements ----
let incomingInvites=store.get('ws2-incoming',[]);
if(!Array.isArray(incomingInvites))incomingInvites=[];
let dismissedInvites=store.get('ws2-dismissed-invites',[]);
if(!Array.isArray(dismissedInvites))dismissedInvites=[];
const INVITE_AGE=14*24*3600*1000;
const validRoomCode=c=>typeof c==='string'&&/^[A-Z0-9]{6}$/.test(c);
const sameName=(a,b)=>String(a||'').trim().toLowerCase()===String(b||'').trim().toLowerCase();

function myPlayerId(){
 let id=store.get('ws2-player-id','');
 if(typeof id!=='string'||!id){id=randomId();store.set('ws2-player-id',id);}
 return id;
}
function knownOpponentRoom(r){
 return !!r&&!!r.game&&!r.game.waiting&&(r.index===0||r.index===1)&&!!r.game.players?.[1-r.index];
}
function newestRooms(){
 return rooms.slice().sort((a,b)=>(b.game?.updated||0)-(a.game?.updated||0));
}
function sameOpponent(a,b){
 if(!knownOpponentRoom(a)||!knownOpponentRoom(b))return false;
 const x=a.game.players[1-a.index],y=b.game.players[1-b.index];
 if(x.pid&&y.pid)return x.pid===y.pid;
 return sameName(x.name,y.name);
}
function knownOpponents(){
 const out=[];
 for(const r of newestRooms())if(knownOpponentRoom(r)&&!out.some(x=>sameOpponent(x,r)))out.push(r);
 return out;
}
function knownName(previous=null){
 const saved=String(store.get('ws2-name','')||'').trim();
 if(previous?.game?.players?.[previous.index]?.name)return String(previous.game.players[previous.index].name).slice(0,20);
 if(saved)return saved.slice(0,20);
 for(const r of newestRooms()){const n=r.game?.players?.[r.index]?.name;if(n)return String(n).slice(0,20);}
 return '';
}
function inviteUrl(code){
 return location.origin+location.pathname+'?room='+encodeURIComponent(code);
}
function parseInvite(href){
 try{
  const u=new URL(href,location.href);
  let raw=u.searchParams.get('room')||u.searchParams.get('join')||u.searchParams.get('code');
  if(!raw&&u.hash){
   const h=u.hash.replace(/^#\/?/,'');
   const hp=new URLSearchParams(h);
   raw=hp.get('room')||hp.get('join')||hp.get('code');
  }
  return raw===null||raw===undefined?null:raw;
 }catch{return null;}
}
function clearInviteUrl(){
 try{if(location.search||location.hash)history.replaceState(null,'',location.pathname);}catch{}
}
function saveIncoming(){store.set('ws2-incoming',incomingInvites);}
function removeIncoming(code){
 const before=incomingInvites.length;
 incomingInvites=incomingInvites.filter(i=>i.code!==code);
 if(before!==incomingInvites.length)saveIncoming();
}
function visibleInvites(){
 const now=Date.now();
 return incomingInvites.filter(i=>i&&validRoomCode(i.code)&&now-(i.at||0)<INVITE_AGE&&!rooms.some(r=>r.code===i.code)&&!dismissedInvites.includes(i.code))
  .sort((a,b)=>(b.at||0)-(a.at||0));
}
function inviteHTML(){
 return visibleInvites().map(i=>'<div class="incoming-invite" data-invite-card="'+esc(i.code)+'">'+
  '<button type="button" class="incoming-invite-open" data-join-invite="'+esc(i.code)+'">'+
  '<span class="incoming-invite-label">'+(i.rematch?'Rematch invitation':'New game invitation')+'</span>'+
  '<strong>'+esc(i.name||'Your opponent')+(i.rematch?' wants a rematch':' started a new game')+'</strong>'+
  '<span class="incoming-invite-go">Tap to join <span aria-hidden="true">›</span></span>'+
  '<small>Room '+esc(i.code)+'</small></button>'+
  '<button type="button" class="incoming-invite-dismiss" data-dismiss-invite="'+esc(i.code)+'" aria-label="Dismiss invitation from '+esc(i.name||'your opponent')+'">Dismiss</button></div>').join('');
}
function receiveInvite(fromCode,a){
 if(!a||!validRoomCode(a.code)||a.code===fromCode)return;
 const r=rooms.find(x=>x.code===fromCode);
 if(!r||!r.game)return;
 if(a.from!==0&&a.from!==1)return;
 if(a.from===r.index)return; // Our own announcement.
 if(rooms.some(x=>x.code===a.code)||dismissedInvites.includes(a.code))return;
 const at=Number(a.at)||Date.now();
 if(Date.now()-at>INVITE_AGE)return;
 if(incomingInvites.some(i=>i.code===a.code))return;
 const name=String(r.game.players?.[a.from]?.name||a.name||'Your opponent').slice(0,20);
 incomingInvites.unshift({code:a.code,fromCode,name,rematch:a.kind!=='new',at});
 incomingInvites=incomingInvites.slice(0,20);
 saveIncoming();
 // Make sure this phone is subscribed so later turn alerts reach it.
 if(alertsEnabled())registerPushRooms();
 if(screen==='home')renderHome();
 if(screen==='game'&&session?.kind==='online'&&G?.ended&&$('#modal').open&&modalKind==='result'&&
    (session.code===fromCode||sameOpponent(rooms.find(x=>x.code===session.code),r)))showResult();
 if(!(screen==='game'&&session?.code===a.code))toast(name+(a.kind==='new'?' started a new game.':' wants a rematch.')+(screen==='home'?'':' Open the main menu to join.'),4500);
}
function refreshInviteWatch(){
 if(!alertsReady||typeof Net.watchInvites!=='function')return;
 const codes=newestRooms().filter(r=>r.game&&validRoomCode(r.code)).map(r=>r.code);
 Promise.resolve(Net.watchInvites(codes,receiveInvite)).catch(()=>{});
}
let invitePolling=false,lastInvitePoll=0;
async function pollInvites(force=false){
 refreshInviteWatch();
 if(!alertsReady||typeof Net.invitations!=='function'||invitePolling)return;
 if(!force&&Date.now()-lastInvitePoll<20000)return;
 invitePolling=true;lastInvitePoll=Date.now();
 try{
  // Live subscription covers every saved room; polling is a fallback for the newest room with each opponent.
  const list=new Set(knownOpponents().map(r=>r.code));
  for(const r of newestRooms().slice(0,3))if(r.game)list.add(r.code);
  const codes=[...list];let index=0;
  const worker=async()=>{
   while(index<codes.length){
    const c=codes[index++];
    try{for(const a of await Net.invitations(c))receiveInvite(c,a);}catch{}
   }
  };
  await Promise.all([worker(),worker()]);
 }finally{invitePolling=false;}
}

function joinStatus(code,message,error=false){
 if(error){
  openModal('Could not join game','<div class="join-state join-error" role="alert"><p>'+esc(message)+'</p>'+
   (code?'<p class="fine">Room '+esc(code)+'</p>':'')+'</div><div class="stack">'+
   (validRoomCode(code)?'<button type="button" class="primary" id="join-retry">Try again</button>':'')+
   '<button type="button" class="secondary" id="join-other">Enter a room code</button>'+
   '<button type="button" class="secondary" id="join-cancel">'+(screen==='game'?'Back to current game':'Back to main menu')+'</button></div>','join');
  if($('#join-retry'))$('#join-retry').onclick=()=>acceptInvite(code);
 }else{
  openModal('Joining game…','<div class="join-state" role="status" aria-live="polite"><span class="join-spinner" aria-hidden="true"></span><p><b>Joining game…</b></p><p>'+esc(message||('Opening room '+code+'.'))+'</p></div>','join');
 }
 if($('#join-other'))$('#join-other').onclick=()=>{clearInviteUrl();onlineModal(validRoomCode(code)?code:'');};
 if($('#join-cancel'))$('#join-cancel').onclick=()=>{clearInviteUrl();closeModal();};
}
const waitMs=ms=>new Promise(r=>setTimeout(r,ms));
function withTimeout(promise,ms=12000){
 let timer;
 return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('The online game took too long to respond. Check your connection and try again.')),ms);})]).finally(()=>clearTimeout(timer));
}
function rememberPreviousLink(previous,newCode){
 if(!previous)return;
 const r=rooms.find(x=>x.code===previous);
 if(r){r.nextCode=newCode;store.set('ws2-rooms',rooms);}
}
function preserveRoom(code){
 if(!code)return;
 // Saving keeps a limited number of rooms. Restore nothing here; see save().
}

let joinToken=0;
let currentJoinCode='';
async function joinCode(code,name,{dedicated=true}={}){
 code=normalizeCode(code);
 const existing=rooms.find(r=>r.code===code);
 if(existing){
  clearInviteUrl();removeIncoming(code);
  if(screen==='game'&&session?.kind==='online'&&session.code===code){closeModal();sync();}
  else{if(G&&session)save();resume(code);}
  if(alertsEnabled())registerPushRooms().catch(()=>{});
  return true;
 }
 if(!dictReady){if(dedicated)joinStatus(code,'The game is still loading. Try again in a moment.',true);else toast('The dictionary is still loading.');return false;}
 if(busy){toast('Saving your turn. Try the invitation again in a moment.',4000);return false;}
 if(onlineWorking)return false;
 onlineWorking=true;
 currentJoinCode=code;
 const run=++joinToken;
 if(dedicated)joinStatus(code,'Opening room '+code+'.');
 else lockOnline(true,'Joining room '+code+'…');
 try{
  // Persist the claim before sending it, so a retry after a lost response can recover the seat.
  const claims=store.get('ws2-pending-claims',{})||{};
  const token=claims[code]||randomId();
  claims[code]=token;
  for(const k of Object.keys(claims).slice(0,Math.max(0,Object.keys(claims).length-20)))delete claims[k];
  store.set('ws2-pending-claims',claims);

  let g=null,lastErr=null;
  for(let attempt=0;attempt<4;attempt++){
   try{g=await withTimeout(Net.load(code,false));lastErr=null;}
   catch(e){lastErr=e;}
   if(g)break;
   if(attempt<3)await waitMs(800*(attempt+1));
  }
  if(!g){
   if(lastErr)throw lastErr;
   throw Error('No room found with that code. The invitation may still be on its way, or the code may be wrong. Try again.');
  }
  let guest=null;
  // The host itself cannot join as the guest.
  const own=rooms.find(r=>r.game?.id===g.id);
  if(own){resume(own.code);clearInviteUrl();return true;}

  let claimedNow=false;
  for(let attempt=0;attempt<3;attempt++){
   try{guest=await withTimeout(Net.guest(code));break;}
   catch(e){if(attempt===2)throw e;await waitMs(700);}
  }
  if(guest&&guest.token!==token)throw Error('This room already has two players. Open it on the device you used to join, or ask your friend for a new game.');
  if(!guest){
   if(g.ended)throw Error('This game has already finished. Ask your friend to start a new one.');
   if(!g.waiting)throw Error('This room already has two players. Open it on the device you used to join, or ask your friend for a new game.');
   await withTimeout(Net.claim(code,{name,token,pid:myPlayerId()}));
   claimedNow=true;
   for(let attempt=0;attempt<4;attempt++){
    try{guest=await withTimeout(Net.guest(code));}catch{}
    if(guest)break;
    await waitMs(600*(attempt+1));
   }
   if(!guest)throw Error('Your place could not be confirmed yet. Check your connection and try again.');
   if(guest.token!==token)throw Error('Another player joined this room first.');
  }
  let latest=null;
  try{latest=await withTimeout(Net.load(code,false));}catch{}
  if(latest&&Net.newer(g,latest)!==g)g=latest;
  const incoming=incomingInvites.find(i=>i.code===code);
  const previous=incoming?.fromCode||g.previousRoom||null;
  if(g.waiting)g=mergeGuest(g,guest);
  if(busy)throw Error('Another turn is being saved. Try the invitation again.');
  if(G&&session)save();
  removeIncoming(code);
  openGame(g,{kind:'online',code,index:1,token});
  clearInviteUrl();
  rememberPreviousLink(previous,code);
  try{
   let saved=g;
   if(latest?latest.waiting:true){
    // Do not overwrite a newer state that arrived meanwhile.
    const current=await withTimeout(Net.load(code,false)).catch(()=>null);
    if(current&&!current.waiting)saved=current;
    else{
     const base=current&&current.waiting?mergeGuest(current,guest):g;
     saved=await withTimeout(Net.save(code,base));
    }
   }
   if(G?.id===g.id){
    if(G.id===saved.id&&(G.rev===saved.rev||Net.newer(G,saved)!==G)){G=Net.newer(G,saved);render();save();}
   }
  }catch{toast('You joined the room. The connection will retry when you continue.');}
  const done=store.get('ws2-pending-claims',{})||{};delete done[code];store.set('ws2-pending-claims',done);
  // Register this phone for the new room before telling the other player that we joined.
  (async()=>{
   try{if(alertsEnabled())await registerRoomPush(code);}catch{}
   if(claimedNow)pingPushTurn(code,1,'join',g.players?.[1]?.name);
  })();
  refreshInviteWatch();
  return true;
 }catch(e){
  const msg=e?.message||'Something went wrong. Check your connection and try again.';
  if(dedicated)joinStatus(code,msg,true);
  else if($('#online-status'))lockOnline(false,msg);
  else joinStatus(code,msg,true);
  return false;
 }finally{onlineWorking=false;}
}
async function acceptInvite(raw){
 const text=String(raw??'').trim();
 let code=text.toUpperCase();
 // Accept a pasted full invitation as well as a plain code.
 if(/[?/#]/.test(text)){const parsed=parseInvite(text);if(parsed!==null)code=parsed.toUpperCase();}
 code=code.replace(/\s+/g,'');
 if(!validRoomCode(code)){joinStatus('', 'This invitation link does not contain a valid room code. Ask your friend to send the link again.',true);return;}
 if(rooms.some(r=>r.code===code))return joinCode(code,'');
 if(!dictReady){joinStatus(code,'The game could not finish loading. Reconnect and reopen the invitation.',true);return;}
 const incoming=incomingInvites.find(i=>i.code===code);
 const previous=incoming?rooms.find(r=>r.code===incoming.fromCode):null;
 const name=knownName(previous);
 if(name)return joinCode(code,name);
 // A brand-new player chooses the name their opponent will see.
 openModal('Join game','<div class="join-state"><p><b>You are invited to room '+esc(code)+'.</b></p></div>'+
  '<label class="field"><span>Your name</span><input id="invite-name" maxlength="20" autocomplete="given-name" placeholder="Enter your name" value=""></label>'+
  '<div class="stack"><button type="button" class="primary wide" id="invite-join">Join game</button><button type="button" class="secondary" id="invite-cancel">Cancel</button></div>','join');
 const go=()=>{const n=$('#invite-name').value.trim()||'Player';store.set('ws2-name',n);joinCode(code,n);};
 $('#invite-join').onclick=go;
 $('#invite-name').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();go();}};
 $('#invite-cancel').onclick=()=>{clearInviteUrl();closeModal();};
}

const pushRegistered=new Map();
let pushQueue=Promise.resolve();
async function pushRegisterOne(r,force=false){
 if(!pushSupported()||!alertsEnabled()||!r?.code||!r.game)return false;
 const sub=await currentPushSubscription(true);
 if(!sub)return false;
 const j=sub.toJSON(),id=await pushRoomId(r.code);
 await rememberPushRoom(id,r.code);
 if(!alertsEnabled())return false;
 const seat=r.index===1?1:0;
 const name=(r.game.players&&r.game.players[seat]&&r.game.players[seat].name)||'';
 const sig=[PUSH_URL,id,seat,j.endpoint,name].join('|');
 const old=pushRegistered.get(sig);
 if(!force&&old&&Date.now()-old<6*3600*1000)return true;
 const sent=await pushPost('/subscribe',{room:id,seat,subscription:{endpoint:j.endpoint,keys:j.keys},name});
 if(sent)pushRegistered.set(sig,Date.now());
 return sent;
}
function registerRoomPush(code){
 const p=pushQueue.then(async()=>{
  const r=rooms.find(x=>x.code===code);
  return r?await pushRegisterOne(r):false;
 }).catch(()=>false);
 pushQueue=p;
 return p;
}
async function sendNewGamePush(previous,newCode,name,kind){
 if(!pushSupported()||!previous)return false;
 try{
  return await pushPost('/notify',{room:await pushRoomId(previous.code),seat:previous.index===1?1:0,
   kind:kind==='new'?'newgame':'rematch',name:String(name||'').slice(0,24),
   nextCode:newCode,nextRoom:await pushRoomId(newCode)});
 }catch{return false;}
}

async function announceNewGame(previous,newGame,newCode,kind){
 if(!knownOpponentRoom(previous)||typeof Net.announce!=='function')return false;
 const name=newGame.players[0].name;
 const announcement={code:newCode,gameId:newGame.id,from:previous.index===1?1:0,name,kind:kind==='new'?'new':'rematch',at:Date.now()};
 // Publish over the room both players already share. Add another recent shared room as a fallback.
 const channels=[previous];
 for(const r of newestRooms()){
  if(channels.length>=2)break;
  if(r.code!==previous.code&&sameOpponent(previous,r))channels.push(r);
 }
 let delivered=false;
 for(const ch of channels){
  for(let attempt=0;attempt<2&&!delivered;attempt++){
   try{await withTimeout(Net.announce(ch.code,announcement));delivered=true;}catch{await waitMs(500);}
  }
  if(delivered){
   // The chosen room succeeded. Still send once over the newest shared room only if needed.
   break;
  }
 }
 try{if(alertsEnabled())await registerRoomPush(newCode);}catch{}
 let pushed=false;
 for(const ch of channels){
  pushed=await sendNewGamePush(ch,newCode,name,kind);
  if(pushed)break;
 }
 return delivered||pushed;
}

async function newRoomCode(){
 const abc='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 for(let i=0;i<5;i++){
  const code=Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>abc[b%32]).join('');
  if(rooms.some(r=>r.code===code))continue;
  if(!await withTimeout(Net.exists(code)))return code;
 }
 throw Error('Could not create a room. Try again.');
}

let rematchWorking=false;
async function startOnlineRematch(previousCode,settings={}){
 if(rematchWorking||onlineWorking)return;
 if(busy){toast('Saving your turn. Try again in a moment.');return;}
 if(!dictReady){toast('The dictionary is still loading.');return;}
 const previous=rooms.find(r=>r.code===previousCode);
 if(!previous?.game){toast('That saved game is no longer on this device.');return;}
 const kind=settings.kind==='new'?'new':'rematch';
 if(kind==='rematch'){
  // If the opponent already offered a rematch, join theirs instead of making a second room.
  const offered=visibleInvites().find(i=>i.fromCode===previousCode||sameOpponent(previous,rooms.find(r=>r.code===i.fromCode)));
  if(offered&&Date.now()-offered.at<24*3600*1000)return acceptInvite(offered.code);
  // Repeated taps reopen the rematch already created for this finished game.
  const next=previous.nextCode&&rooms.find(r=>r.code===previous.nextCode);
  if(next?.game&&!next.game.ended&&previous.game.ended){
   if(G&&session)save();
   resume(next.code);
   if(next.game.waiting)showRoom();
   return;
  }
 }
 const old=previous.game;
 const name=settings.name||old.players[previous.index]?.name||knownName()||'Player';
 const mode=settings.mode||old.mode||'blitz';
 const boardMode=settings.boardMode||(old.boardMode==='random'?'random':'pinwheel');
 const token=randomId();
 rematchWorking=true;
 openModal(kind==='new'?'Starting a new game':'Starting a rematch','<div class="join-state" role="status"><span class="join-spinner" aria-hidden="true"></span><p><b>Creating a new game…</b></p><p>'+(knownOpponentRoom(previous)?'Inviting '+esc(roomName(previous))+'.':'')+'</p></div>','starting');
 try{
  if(G&&session)save();
  const code=await newRoomCode();
  const game=E.create({type:'online',mode,boardMode,waiting:true,players:[{name,token},{name:knownOpponentRoom(previous)?roomName(previous):'Friend'}]});
  game.players[0].pid=myPlayerId();
  if(knownOpponentRoom(previous)){
   game.previousRoom=previous.code;
   const op=old.players[1-previous.index];
   if(op?.pid)game.invitedPid=op.pid;
  }
  const saved=await withTimeout(Net.save(code,game));
  openGame(saved,{kind:'online',code,index:0,token});
  clearInviteUrl();
  // Preserve the old game even when the saved list reaches its limit.
  if(!rooms.some(r=>r.code===previous.code)){
   const idx=rooms.findIndex((r,i)=>i>0&&i===rooms.length-1);
   if(rooms.length>=12&&idx>=0)rooms.splice(idx,1);
   rooms.push(previous);store.set('ws2-rooms',rooms);
  }
  if(kind==='rematch')rememberPreviousLink(previous.code,code);
  refreshAlertSubscriptions();refreshInviteWatch();
  showRoom();
  const roomRun=code;
  if(knownOpponentRoom(previous)){
   setInviteDelivery(roomRun,'sending');
   const ok=await announceNewGame(previous,saved,code,kind);
   setInviteDelivery(roomRun,ok?'sent':'failed');
  }
  return code;
 }catch(e){
  openModal('Could not start game','<div class="join-state join-error" role="alert"><p>'+esc(e?.message||'Check your connection and try again.')+'</p></div>'+
   '<div class="stack"><button type="button" class="primary" id="rematch-retry">Try again</button><button type="button" class="secondary" data-do="close">Close</button></div>','start-error');
  $('#rematch-retry').onclick=()=>startOnlineRematch(previousCode,settings);
 }finally{rematchWorking=false;}
}
const inviteDelivery=new Map();
function deliveryText(code){
 const r=rooms.find(x=>x.code===code);if(!r?.game)return '';
 const name=r.game.waiting?(r.game.players[1]?.name&&r.game.players[1].name!=='Friend'?r.game.players[1].name:'your friend'):r.game.players[1-r.index].name;
 const st=inviteDelivery.get(code);
 if(st==='sending')return 'Sending the invitation to '+name+'…';
 if(st==='sent')return 'Invitation sent to '+name+'. It will appear in their online games list.';
 if(st==='failed')return 'The automatic invitation could not be sent. Share the link below with '+name+'.';
 return '';
}
function setInviteDelivery(code,state){
 inviteDelivery.set(code,state);
 if(session?.kind==='online'&&session.code===code){
  const el=$('#invite-delivery');if(el)el.textContent=deliveryText(code);
 }
}

document.addEventListener('click',e=>{
 const re=e.target.closest('[data-rematch-room]');
 if(re){e.preventDefault();Sound.unlock();startOnlineRematch(re.dataset.rematchRoom);return;}
 const join=e.target.closest('[data-join-invite]');
 if(join){e.preventDefault();Sound.unlock();acceptInvite(join.dataset.joinInvite);return;}
 const dismiss=e.target.closest('[data-dismiss-invite]');
 if(dismiss){
  e.preventDefault();const code=dismiss.dataset.dismissInvite;
  dismissedInvites=[code,...dismissedInvites.filter(c=>c!==code)].slice(0,50);
  store.set('ws2-dismissed-invites',dismissedInvites);removeIncoming(code);renderHome();
 }
});

let routerReady=false,lastLaunch='';
let queuedInvite=null;
const acceptInviteNow=acceptInvite;
function queueOrAccept(raw){
 const code=String(raw??'').toUpperCase();
 if(onlineWorking){
  const pendingActive=screen==='game'&&session?.kind==='online'&&session.code===code;
  if(pendingActive||queuedInvite===code)return;
  // Avoid repeating the invitation that is currently being joined.
  if($('#modal').open&&modalKind==='join'&&currentJoinCode===code)return;
  queuedInvite=code;
  const retry=()=>{
   if(onlineWorking){setTimeout(retry,300);return;}
   const next=queuedInvite;queuedInvite=null;
   if(next)acceptInviteNow(next);
  };
  setTimeout(retry,300);return;
 }
 return acceptInviteNow(raw);
}
function routeInviteUrl(href=location.href){
 const raw=parseInvite(href);
 if(raw===null)return false;
 if(!routerReady)return false;
 queueOrAccept(raw);
 return true;
}
function initInviteRouter(){
 routerReady=true;
 window.addEventListener('storage',e=>{
  if(e.key==='ws2-rooms'){
   const changed=mergeOtherWindowRooms();
   if(changed){if(screen==='home')renderHome();refreshAlertSubscriptions();}
  }else if(e.key==='ws2-incoming'){
   const other=store.get('ws2-incoming',[]);
   if(Array.isArray(other)){
    for(const i of other)if(i&&validRoomCode(i.code)&&!incomingInvites.some(x=>x.code===i.code))incomingInvites.push(i);
    if(screen==='home')renderHome();
   }
  }
 });
 window.addEventListener('hashchange',()=>routeInviteUrl());
 window.addEventListener('popstate',()=>routeInviteUrl());
 window.addEventListener('pageshow',e=>{if(e.persisted)routeInviteUrl();});
 // Installed app: handle an invitation delivered to an already open window.
 if('launchQueue' in window&&window.launchQueue){
  window.launchQueue.setConsumer(params=>{
   const target=params?.targetURL;
   if(!target)return;
   const raw=parseInvite(target);
   if(raw===null)return;
   const code=String(raw).toUpperCase();
   // The initial launch may also be handled by boot().
   if(screen==='game'&&session?.kind==='online'&&session.code===code)return;
   if(onlineWorking)return;
   if(lastLaunch===target&&$('#modal').open&&modalKind==='join')return;
   lastLaunch=target;
   acceptInvite(raw);
  });
 }
}

function startTurnAlerts(){
 alertsReady=true;
 checkTurnAlerts();updateTurnBadge(true);
 let lastPoll=Date.now();
 const tick=()=>{
  refreshAlertSubscriptions();
  const now=Date.now();
  if(now-lastPoll>=12000){lastPoll=now;pollAlertRooms();}
  if(document.hidden)sync();
 };
 try{
  alertWorker=new Worker('./js/turn-timer.js?v='+VERSION);
  alertWorker.onmessage=tick;
  alertWorker.onerror=()=>{
   alertWorker?.terminate();alertWorker=null;
   if(!alertTimer)alertTimer=setInterval(tick,5000);
  };
 }catch{alertTimer=setInterval(tick,5000);}
 refreshAlertSubscriptions();pollAlertRooms();
 if(alertsEnabled())registerPushRooms();
}
document.addEventListener('visibilitychange',()=>{
 if(!alertsReady)return;
 if(!document.hidden&&screen==='game'&&session?.kind==='online')closeTurnNotification(session.code);
 checkTurnAlerts();rerenderAlertControls();refreshAlertSubscriptions();
 if(!document.hidden)pollInvites(true);
 if(document.hidden)sync();else pollAlertRooms();
});
window.addEventListener('pageshow',()=>{if(alertsReady){refreshAlertSubscriptions();pollAlertRooms();updateTurnBadge(true);}});
window.addEventListener('online',()=>{if(alertsReady)pollAlertRooms();});

async function boot(){
 $$('.version').forEach(e=>e.textContent=versionText());
 if(E.VERSION!==VERSION)showUpdate();
 $$('.toolset').forEach(el=>el.innerHTML='<button class="icon" data-do="mute" aria-label="Mute sound"></button><button class="icon" data-do="fullscreen" aria-label="Full screen"></button>');
 updateFullscreen();Sound.apply();
 try{await Promise.race([Promise.all([document.fonts.load('700 20px "Zilla Slab"'),document.fonts.load('400 40px "Titan One"'),document.fonts.load('16px Onest')]),new Promise(r=>setTimeout(r,1500))]);}catch{}
 initView();renderHome();
 const earlyInvite=parseInvite(location.href);
 if(earlyInvite!==null)joinStatus(String(earlyInvite).toUpperCase(),'Opening your invitation.');
 try{
  const r=await fetch('./assets/data/dictionary.txt');if(!r.ok)throw Error('Dictionary unavailable');
  E.setWords((await r.text()).split(/\r?\n/));dictReady=true;
 }catch{
  if(earlyInvite!==null)joinStatus(String(earlyInvite).toUpperCase(),'Could not load the game. Reconnect and reopen the invitation.',true);
  else toast('Could not load the dictionary. Reconnect and reopen the app.',10000);
  return;
 }
 const active=store.get('ws2-active',null),invite=parseInvite(location.href);
 initInviteRouter();
 if(invite!==null){
  // An explicit invitation always wins over any saved or finished game.
  lastLaunch=location.href;
  acceptInvite(invite);
 }
 else if(active?.kind==='online'&&rooms.some(r=>r.code===active.code)){
  // If this finished game already led to an unfinished rematch, reopen the newer game.
  let code=active.code;
  const seen=new Set();
  while(!seen.has(code)){
   seen.add(code);
   const r=rooms.find(x=>x.code===code),n=r?.nextCode&&rooms.find(x=>x.code===r.nextCode);
   if(r?.game?.ended&&n?.game)code=n.code;else break;
  }
  resume(code);
 }
 else if(active?.kind==='local'&&local&&!local.game.ended)openGame(local.game,{kind:'local'},local.draft||[],true);
 if(screen==='home')refreshHome();
 document.documentElement.dataset.ready='true';
 startTurnAlerts();
 refreshInviteWatch();pollInvites(true);
}
window.addEventListener('pagehide',save);
document.addEventListener('visibilitychange',async()=>{
 save();Sound.apply();
 if(document.hidden)return;
 if(screen==='game'&&session?.kind==='online'){
  const gen=generation;watch();await sync();
  if(gen===generation&&G&&canAct())toast('Your turn. Welcome back.');
 }else if(screen==='home')refreshHome();
});
window.addEventListener('online',()=>screen==='game'?sync():refreshHome());
document.addEventListener('fullscreenchange',updateFullscreen);
window.addEventListener('resize',()=>{abortRack();if(viewReady&&screen==='game')requestAnimationFrame(()=>View.resize());});
{
 let resizeTimers=[];
 const redraw=()=>{
  resizeTimers.forEach(clearTimeout);resizeTimers=[];
  const run=()=>{if(viewReady&&screen==='game')View.resize();};
  requestAnimationFrame(run);
  // Mobile browsers can report the final viewport size after rotation or fullscreen.
  resizeTimers=[setTimeout(run,120),setTimeout(run,450)];
 };
 window.addEventListener('orientationchange',redraw);
 window.addEventListener('pageshow',redraw);
 document.addEventListener('fullscreenchange',redraw);
 document.addEventListener('webkitfullscreenchange',redraw);
 if(window.visualViewport){
  visualViewport.addEventListener('resize',redraw);
  visualViewport.addEventListener('scroll',()=>{if(viewReady&&screen==='game')View.resize();});
 }
 if(window.screen&&window.screen.orientation)window.screen.orientation.addEventListener('change',redraw);
}
let refreshing=false,updateChecking=false;
function reloadUpdated(){
 if(refreshing)return;
 refreshing=true;save();location.reload();
}
function showUpdate(){$('#update').hidden=false;}
async function updateGame(manual=false){
 if(updateChecking)return;
 if(busy){toast('Saving your turn… Try updating again in a moment.');return;}
 updateChecking=true;save();
 try{
  if(!('serviceWorker' in navigator)){if(!manual)reloadUpdated();else toast('This browser is loading '+versionText()+'.');return;}
  const reg=swReg||await navigator.serviceWorker.getRegistration('./');
  if(!reg){if(!manual)reloadUpdated();else toast('Updates are not available offline. Reconnect and try again.');return;}
  swReg=reg;
  try{await reg.update();}catch(err){
   if(!reg.waiting){toast('Could not check for updates. Reconnect and try again.');return;}
  }
  const installing=reg.installing;
  if(installing)await new Promise(resolve=>{
   const timer=setTimeout(finish,12000);
   function finish(){clearTimeout(timer);installing.removeEventListener('statechange',changed);resolve();}
   function changed(){if(['installed','activated','redundant'].includes(installing.state))finish();}
   installing.addEventListener('statechange',changed);changed();
  });
  if(busy){toast('Saving your turn… Try updating again in a moment.');return;}
  if(reg.waiting){
   updating=true;
   const waiting=reg.waiting;
   waiting.postMessage({type:'SKIP_WAITING'});
   setTimeout(()=>{if(!refreshing){if(waiting.state==='activated')reloadUpdated();else toast('The update is taking longer than expected. Please try again.');}},5000);
   return;
  }
  if(!manual||E.VERSION!==VERSION){reloadUpdated();return;}
  // The active worker may already be newer than this open page.
  const keys=(await caches.keys()).filter(k=>k.startsWith('word-stacker-v'));
  if(keys.some(k=>k!=='word-stacker-v'+VERSION)){reloadUpdated();return;}
  if(installing?.state==='redundant'){toast('The update could not finish. Please try again shortly.');return;}
  toast('You have the latest version: v'+VERSION+'.');
 }catch(err){toast('Could not update the game. Reconnect and try again.');}
 finally{updateChecking=false;}
}
if('serviceWorker' in navigator){
 window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(reg=>{
  swReg=reg;
  const ready=()=>{
   if(reg.waiting&&navigator.serviceWorker.controller)showUpdate();
  };
  ready();
  reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',ready));
  const check=()=>{if(!document.hidden&&navigator.onLine!==false)reg.update().catch(()=>{});};
  check();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check();});
  window.addEventListener('online',check);
  window.addEventListener('focus',check);
  window.addEventListener('pageshow',e=>{if(e.persisted)check();});
  setInterval(check,5*60*1000);
 }).catch(e=>console.warn('Offline support unavailable',e)));
 let hadController=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(updating){reloadUpdated();return;}
  if(hadController)showUpdate();
  hadController=true;
 });
}
window.WordStacker={engineVersion:E.VERSION,get returning(){return [...returns.values()].map(x=>({id:x.move.id,started:x.started,landed:x.landed}));},get animating(){return !!playback;},get game(){return G;},get pending(){return pending;},get busy(){return busy;},version:VERSION};
boot();
})();
