'use strict';
const E=(()=>{
const ENGINE_VERSION='2.5.1';
const L={A:[9,1],B:[2,3],C:[2,3],D:[4,2],E:[12,1],F:[2,4],G:[3,3],H:[2,4],I:[9,1],J:[1,8],K:[1,5],L:[4,1],M:[2,3],N:[6,1],O:[8,1],P:[2,3],Q:[1,10],R:[6,1],S:[4,1],T:[6,1],U:[4,1],V:[2,4],W:[2,4],X:[1,8],Y:[2,4],Z:[1,10],_:[2,0]};
const P=Array.from({length:15},()=>Array(15).fill(0));
const marks={4:[[0,0],[0,7]],3:[[1,1],[2,2],[3,3],[4,4]],2:[[1,5],[1,9],[5,5]],1:[[0,3],[2,6],[3,7],[6,6]]};
for(const [k,list] of Object.entries(marks))for(const [r,c] of list){
 for(const [a,b] of [[r,c],[c,r]])for(const x of [a,14-a])for(const y of [b,14-b])P[x][y]=+k;
}
P[7][7]=3;
// Board codes: 1 = double letter, 2 = triple letter, 3 = double word,
// 4 = triple word, 5 = quadruple letter.
function boardRandom(seed){
 let s=seed>>>0;
 return ()=>{
  s=(s+0x6D2B79F5)>>>0;
  let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
  return ((t^(t>>>14))>>>0)/4294967296;
 };
}
const BOARD_PAIRS=(()=>{
 const out=[];
 for(let r=0;r<15;r++)for(let c=0;c<15;c++){
  if(r*15+c<(14-r)*15+(14-c)&&Math.max(Math.abs(r-7),Math.abs(c-7))>=2)
   out.push([[r,c],[14-r,14-c]]);
 }
 return out;
})();

function generateBoard(seed,plan,structured=false){
 const next=boardRandom(seed);
 const p=Array.from({length:15},()=>Array(15).fill(0));p[7][7]=3;
 const placed=[[7,7,3]];
 const isWord=k=>k===3||k===4;
 for(const [kind,target] of plan)for(let n=0;n<target;n++){
  let best=null,bestScore=-Infinity;
  for(const pair of BOARD_PAIRS){
   const [r,c]=pair[0];
   if(p[r][c])continue;
   let valid=true,score=0;
   for(let i=0;i<2&&valid;i++){
    const [y,x]=pair[i],centre=Math.max(Math.abs(y-7),Math.abs(x-7));
    if((kind===4||kind===5)&&centre<4){valid=false;break;}
    let same=8,near=0;
    const check=(b,a,v)=>{
     const dr=Math.abs(y-b),dc=Math.abs(x-a),d=Math.max(dr,dc);
     if(v===kind)same=Math.min(same,Math.hypot(dr,dc));
     if(d===1){
      if((kind===4||kind===5)&&(isWord(v)||v===4||v===5))valid=false;
      if(isWord(kind)&&(v===4||v===5))valid=false;
      if(dr+dc===1){
       if(kind===4||kind===5||v===4||v===5)valid=false;
       near+=12;
      }else near+=.8;
     }else if(d===2)near+=.25;
    };
    for(const [b,a,v] of placed)check(b,a,v);
    check(pair[1-i][0],pair[1-i][1],kind);
    score-=near;
    score+=Math.min(same,kind===4||kind===5?6:4)*.8;
    // The standard board follows staggered horizontal bands.
    if(structured){
     const yy=i===0?y:14-y,xx=i===0?x:14-x;
     const band=yy%2===0;
     if(band)score+=2.2;
     if((xx+3*(yy>>1))%3===0)score+=1.2;
    }
   }
   if(!valid)continue;
   score=score/2+next()*(structured?2.5:2.2);
   if(score>bestScore){bestScore=score;best=pair;}
  }
  if(!best)throw new Error('Could not generate a board layout.');
  for(const [r,c] of best){p[r][c]=kind;placed.push([r,c,kind]);}
 }
 return p;
}
// Pairs: 10 triple word, 4 quadruple letter, 24 double word,
// 18 triple letter and 36 double letter = 92 bonus squares + centre.
const RANDOM_PLAN=[[4,5],[5,2],[3,12],[2,9],[1,18]];
function randomLayout(seed){return generateBoard(seed,RANDOM_PLAN);}

// Fixed original standard layout: staggered bands around the centre star.
const DEFAULT_P=[
 '4..2..3..3..3.1',
 '.......1...1...',
 '3..1..4..2..4.3',
 '.1........1....',
 '2..3..2..3..2.1',
 '.......1...1...',
 '4..1.1...2..3.1',
 '.......3.......',
 '1.3..2...1.1..4',
 '...1...1.......',
 '1.2..3..2..3..2',
 '....1........1.',
 '3.4..2..4..1..3',
 '...1...1.......',
 '1.3..3..3..2..4',
].map(row=>[...row].map(c=>c==='.'?0:+c));

const layoutCache=new Map();
function boardError(g){
 if(!g||g.boardMode===undefined)return '';
 if(g.boardMode==='pinwheel')return '';
 if(g.boardMode==='random'){
  if(!Number.isInteger(g.boardSeed)||g.boardSeed<0||g.boardSeed>4294967295)return 'The received random board is invalid.';
  if(g.boardVersion!==undefined&&g.boardVersion!==1)return 'This game uses a different board. Update the app before playing.';
  return '';
 }
 return 'This game uses a different board. Update the app before playing.';
}
function layoutFor(g){
 if(!g)return DEFAULT_P;
 // Existing games have no board mode and retain the board they started with.
 if(g.boardMode===undefined)return P;
 const error=boardError(g);if(error)throw new Error(error);
 if(g.boardMode==='pinwheel')return DEFAULT_P;
 const key=g.boardSeed;
 if(!layoutCache.has(key)){
  if(layoutCache.size>=16)layoutCache.delete(layoutCache.keys().next().value);
  layoutCache.set(key,randomLayout(key));
 }
 return layoutCache.get(key);
}

let words=new Set(),trie=null;
const clone=x=>JSON.parse(JSON.stringify(x));
function rand(){const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]/4294967296;}
function shuffle(a){for(let i=a.length-1;i>0;i--){const j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function setWords(list){words=new Set(list.map(w=>w.trim().toUpperCase()).filter(w=>w.length>=2));trie=null;}
const RULES_VERSION=4;
const OLD_VALUES=Object.fromEntries(Object.entries(L).map(([l,d])=>[l,l==='_'?0:d[1]]));
const NEW_VALUES=Object.fromEntries(Object.entries(OLD_VALUES).map(([l,v])=>[
 l,l==='_'?0:l==='U'?5:'AEIO'.includes(l)?2:v+1
]));
const BLANK_VALUES={...NEW_VALUES,A:0,E:0,Z:6,Q:6,J:5,_:5};
const OLD_COUNTS=Object.fromEntries(Object.entries(L).map(([l,d])=>[l,d[0]]));
const NEW_COUNTS={A:10,B:3,C:3,D:5,E:13,F:4,G:4,H:4,I:10,J:3,K:2,L:5,M:3,N:7,O:9,P:3,Q:2,R:7,S:5,T:7,U:5,V:3,W:3,X:2,Y:5,Z:2,_:3};
function countsFor(g){
 if(!g||g.rulesVersion===3||g.rulesVersion===4)return NEW_COUNTS;
 if(g.rulesVersion===undefined||g.rulesVersion===1||g.rulesVersion===2)return OLD_COUNTS;
 throw new Error('This game uses a different tile bag. Update the app before playing.');
}
function bagSize(g){return Object.values(countsFor(g)).reduce((a,b)=>a+b,0);}
function valuesFor(g){
 if(!g)return BLANK_VALUES;
 if(g.rulesVersion===undefined||g.rulesVersion===1)return OLD_VALUES;
 if(g.rulesVersion===2||g.rulesVersion===3||g.rulesVersion===4){
  const canonical=g.rulesVersion===4?BLANK_VALUES:NEW_VALUES;
  const stored=g.tileValues;
  if(stored&&Object.keys(canonical).every(l=>stored[l]===canonical[l]))return stored;
  return canonical;
 }
 throw new Error('This game uses different tile values. Update the app before playing.');
}
function rulesError(g){
 if(!g)return '';
 if(boardError(g))return boardError(g);
 const v=g.rulesVersion;
 if(v!==undefined&&![1,2,3,4].includes(v))return 'This game uses different tile values. Update the app before playing.';
 const canonical=v===4?BLANK_VALUES:NEW_VALUES;
 if((v===2||v===3||v===4)&&g.tileValues&&Object.keys(canonical).some(l=>g.tileValues[l]!==canonical[l]))return 'This game uses different tile values. Update the app before playing.';
 return '';
}
const value=(t,g)=>{
 const values=g===undefined?BLANK_VALUES:valuesFor(g);
 return values[(t.l==='_'||t.b)?'_':t.l]||0;
};
function draw(g,p){while(g.players[p].rack.length<7&&g.bag.length)g.players[p].rack.push(g.bag.pop());}
function create(opts){
 const bag=[];let id=0;for(const [l,n] of Object.entries(NEW_COUNTS))for(let i=0;i<n;i++)bag.push({id:id++,l});
 shuffle(bag);
 const g={v:1,id:crypto.randomUUID?crypto.randomUUID():String(Date.now())+Math.random(),type:opts.type,rev:0,
 mode:opts.mode||'blitz',target:opts.mode==='standard'?0:opts.mode==='quick'?200:100,difficulty:opts.difficulty||'medium',
 players:opts.players.map(p=>({name:String(p.name||'Player').slice(0,20),ai:!!p.ai,rack:[],score:0,...(p.token?{token:p.token}:{})})),
 board:Array.from({length:15},()=>Array.from({length:15},()=>[])),bag,turn:0,first:true,scoreless:0,final:null,sudden:null,history:[],ended:false,waiting:!!opts.waiting,updated:Date.now()};
 g.rulesVersion=RULES_VERSION;g.tileValues={...BLANK_VALUES};g.tileCounts={...NEW_COUNTS};
 if(opts.boardMode==='random'){
  const a=new Uint32Array(1);crypto.getRandomValues(a);
  g.boardMode='random';g.boardSeed=opts.boardSeed===undefined?a[0]:opts.boardSeed;g.boardVersion=1;
 }else if(opts.boardMode===undefined||opts.boardMode==='pinwheel')g.boardMode='pinwheel';
 else throw new Error('Unknown board type.');
 if(boardError(g))throw new Error(boardError(g));
 g.players.forEach((_,i)=>draw(g,i));return g;
}
const inside=(r,c)=>r>=0&&r<15&&c>=0&&c<15;
function top(g,r,c){const s=g.board[r]?.[c];return s&&s.length?s[s.length-1]:null;}
function collect(g,pending){
 const m=new Map(pending.map(p=>[p.r*15+p.c,p]));
 const at=(r,c)=>inside(r,c)?(m.get(r*15+c)||top(g,r,c)):null;
 const found=new Map();
 for(const p of pending)for(const [dr,dc] of [[0,1],[1,0]]){
  let r=p.r,c=p.c;while(at(r-dr,c-dc)){r-=dr;c-=dc;}
  const cells=[];while(at(r,c)){cells.push({r,c,l:at(r,c).l,b:!!at(r,c).b,fresh:m.has(r*15+c)});r+=dr;c+=dc;}
  if(cells.length>=2){const key=cells[0].r+','+cells[0].c+','+dr;found.set(key,{word:cells.map(x=>x.l).join(''),cells});}
 }
 return [...found.values()];
}
function score(ws,n,g){
 const values=valuesFor(g),layout=layoutFor(g);
 let total=0;const breakdown=ws.map(w=>{
 let sum=0,mul=1;
 for(const c of w.cells){let v=(c.b||c.l==='_')?values._:values[c.l];if(c.fresh){const p=layout[c.r][c.c];if(p===1)v*=2;if(p===2)v*=3;if(p===3)mul*=2;if(p===4)mul*=3;if(p===5)v*=4;}sum+=v;}
 total+=sum*mul;return {word:w.word,score:sum*mul};});
 const bingo=n===7;if(bingo)total+=50;return {total,breakdown,bingo};
}
// Stacking limits. Change STACK_COVER_FRACTION to tune how much of one existing
// word a single play may cover. At least one original letter must always remain.
const STACK_COVER_FRACTION=0.5;
const MAX_STACK_HEIGHT=5;
function coverLimit(length){
 return Math.max(0,Math.min(length-1,Math.max(1,Math.floor(length*STACK_COVER_FRACTION))));
}
function stackingError(g,pending){
 const covered=new Set();
 for(const p of pending){
  const stack=g.board[p.r]?.[p.c];
  if(!stack)continue;
  if(stack.length>=MAX_STACK_HEIGHT)return 'This stack is already '+MAX_STACK_HEIGHT+' tiles high. Choose another square.';
  if(stack.length){
   if(p.l!==undefined&&String(stack[stack.length-1].l).toUpperCase()===String(p.l).toUpperCase())
    return 'A stacked tile must change the letter underneath.';
   covered.add(p.r*15+p.c);
  }
 }
 if(!covered.size)return '';
 const checked=new Set();
 for(const p of pending){
  if(!top(g,p.r,p.c))continue;
  for(const [dr,dc] of [[0,1],[1,0]]){
   let r=p.r,c=p.c;
   while(inside(r-dr,c-dc)&&top(g,r-dr,c-dc)){r-=dr;c-=dc;}
   const key=r+','+c+','+dr;
   if(checked.has(key))continue;
   checked.add(key);
   let word='',count=0;
   while(inside(r,c)&&top(g,r,c)){
    word+=top(g,r,c).l;
    if(covered.has(r*15+c))count++;
    r+=dr;c+=dc;
   }
   if(!count)continue;
   if(word.length===1){
    // A tile ends a perpendicular run by itself; only reject it if it belongs to no word.
    if(dr===0&&dc===1){
     const a=p.r,b=p.c;
     const adjacent=[[-1,0],[1,0],[0,-1],[0,1]].some(([y,x])=>inside(a+y,b+x)&&top(g,a+y,b+x));
     if(!adjacent)return 'You cannot cover the single letter '+word+'. Place your tile beside it instead.';
    }
    continue;
   }
   const limit=coverLimit(word.length);
   if(count>=word.length)return 'You cannot cover every letter of '+word+'. Leave at least one original letter visible; you can cover only '+limit+' letter'+(limit===1?'':'s')+' of '+word+' in one play.';
   if(count>limit)return 'You can only cover '+limit+' letter'+(limit===1?'':'s')+' of '+word+' in one play.';
  }
 }
 return '';
}
// Verify incoming online plays against the board before those plays.
// Tiles are only added, so each new play takes the next added tile in its cell.
function incomingStackingError(prev,next){
 if(next&&rulesError(next))return rulesError(next);
 if(prev&&next&&(prev.rulesVersion||1)!==(next.rulesVersion||1))return 'The received game changed its tile values or tile bag.';
 if(prev&&next&&(prev.boardMode!==next.boardMode||prev.boardSeed!==next.boardSeed||prev.boardVersion!==next.boardVersion))return 'The received game changed its bonus squares.';
 if(!prev||!next||!Array.isArray(next.board)||next.board.length!==15)return 'The received board is invalid.';
 for(let r=0;r<15;r++){
  if(!Array.isArray(next.board[r])||next.board[r].length!==15)return 'The received board is invalid.';
  for(let c=0;c<15;c++){
   const a=prev.board[r][c],b=next.board[r][c];
   if(!Array.isArray(b)||b.length<a.length)return 'The received board removed existing tiles.';
   for(let k=0;k<a.length;k++)if(a[k].id!==b[k].id||a[k].l!==b[k].l)return 'The received board changed existing tiles.';
   if(b.length>Math.max(MAX_STACK_HEIGHT,a.length))return 'This stack is already '+MAX_STACK_HEIGHT+' tiles high. Choose another square.';
  }
 }
 if(!Array.isArray(next.history)||next.history.length<prev.history.length)return 'The received game history is invalid.';
 const board=prev.board.map(row=>row.map(st=>st.slice()));
 const g={board};
 for(const h of next.history.slice(prev.history.length)){
  if(h.type!=='play')continue;
  if(!Array.isArray(h.cells)||!h.cells.length)return 'The received move is invalid.';
  const pending=[];
  for(const cell of h.cells){
   const [r,c]=cell||[];
   if(!inside(r,c))return 'The received move is invalid.';
   const t=next.board[r][c][board[r][c].length];
   if(!t)return 'The received move does not match the board.';
   pending.push({r,c,l:t.l});
  }
  if(new Set(pending.map(p=>p.r+','+p.c)).size!==pending.length)return 'The received move is invalid.';
  const err=lineError(pending)||stackingError(g,pending);if(err)return err;
  for(const p of pending)board[p.r][p.c].push(next.board[p.r][p.c][board[p.r][p.c].length]);
 }
 for(let r=0;r<15;r++)for(let c=0;c<15;c++)
  if(board[r][c].length!==next.board[r][c].length)return 'The received board contains unrecorded tiles.';
 return '';
}
function lineError(pending){
 if(!pending.length)return 'Place a tile on the board.';
 if(pending.some(p=>!p||!Number.isInteger(p.r)||!Number.isInteger(p.c)||!inside(p.r,p.c)||typeof p.l!=='string'||!/^[A-Z]$/.test(p.l)))return 'That placement is not allowed.';
 if(new Set(pending.map(p=>p.r+','+p.c)).size!==pending.length)return 'Only one new tile per square.';
 const row=pending.every(p=>p.r===pending[0].r),col=pending.every(p=>p.c===pending[0].c);
 if(!row&&!col)return 'Place your tiles in one straight line.';
 return '';
}
function validate(g,pending){
 const lineIssue=lineError(pending);
 if(!pending.length||(lineIssue==='That placement is not allowed.'))return {ok:false,reason:lineIssue,words:[]};
 const fail=reason=>({ok:false,reason,words:collect(g,pending)});
 if(lineIssue)return fail(lineIssue);
 if(new Set(pending.map(p=>p.r+','+p.c)).size!==pending.length)return fail('Only one new tile per square.');
 const row=pending.every(p=>p.r===pending[0].r),col=pending.every(p=>p.c===pending[0].c);
 if(!row&&!col)return fail('Place your tiles in one straight line.');
 const m=new Set(pending.map(p=>p.r*15+p.c));
 const has=(r,c)=>inside(r,c)&&(m.has(r*15+c)||!!top(g,r,c));
 const rs=pending.map(p=>p.r),cs=pending.map(p=>p.c);
 for(let r=Math.min(...rs);r<=Math.max(...rs);r++)for(let c=Math.min(...cs);c<=Math.max(...cs);c++)if(!has(r,c))return fail('Fill the gaps between your tiles.');
 for(const p of pending){const t=top(g,p.r,p.c);if(t&&t.l===p.l)return fail('A stacked tile must change the letter underneath.');}
 const stackIssue=stackingError(g,pending);if(stackIssue)return fail(stackIssue);
 if(g.first&&!pending.some(p=>p.r===7&&p.c===7))return fail('Your first word must cross the centre star.');
 if(!g.first&&!pending.some(p=>top(g,p.r,p.c)||[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>inside(p.r+a,p.c+b)&&top(g,p.r+a,p.c+b))))return fail('Connect your word to the tiles already on the board.');
 const ws=collect(g,pending);
 if(!ws.length)return {ok:false,reason:'Make a word of at least two letters.',words:ws};
 const bad=ws.filter(w=>!words.has(w.word));
 if(bad.length)return {ok:false,reason:'Not in the dictionary: '+bad.map(w=>w.word).join(', '),bad:bad.map(w=>w.word),words:ws};
 if(rulesError(g))return fail(rulesError(g));
 return {ok:true,words:ws,...score(ws,pending.length,g)};
}
function leaders(g){const max=Math.max(...g.players.map(p=>p.score));return g.players.map((p,i)=>p.score===max?i:-1).filter(i=>i>=0);}
function resolve(g,force=false){
 const ls=leaders(g);
 if(ls.length===1||force){g.ended=true;g.winners=ls;return;}
 const can=ls.filter(i=>g.players[i].rack.length);
 if(!can.length){g.ended=true;g.winners=ls;return;}
 g.sudden={eligible:can,index:0,rounds:0,quiet:0};g.turn=can[0];
}
function finish(g){
 // End-of-bag adjustment only when a player has used every tile.
 if(!g.bag.length){
  const out=g.players.findIndex(p=>p.rack.length===0);
  if(out>=0&&!g.adjusted){
   g.adjusted=true;let bonus=0;
   g.players.forEach((p,i)=>{if(i!==out){const v=p.rack.reduce((s,t)=>s+value(t,g),0);p.score-=v;bonus+=v;}});
   g.players[out].score+=bonus;
   g.history.push({type:'adjust',player:out,score:bonus,text:'Leftover tiles counted',at:Date.now()});
  }
 }
 resolve(g);
}
function apply(state,player,action){
 if(rulesError(state))throw new Error(rulesError(state));
 const g=clone(state);
 if(g.ended)throw Error('This game has finished.');
 if(g.waiting)throw Error('Wait for the other player to join.');
 if(g.turn!==player)throw Error('It is not your turn.');
 const p=g.players[player];let entry;
 if(action.type==='play'){
  const pending=(action.moves||[]).map(m=>{
   const t=p.rack.find(t=>t.id===m.id);if(!t)throw Error('That tile is no longer on your rack.');
   const b=t.l==='_';return {id:t.id,r:m.r,c:m.c,l:b?m.l:t.l,b,p:player};
  });
  if(new Set(pending.map(m=>m.id)).size!==pending.length)throw Error('A tile can only be played once.');
  const v=validate(g,pending);if(!v.ok)throw Error(v.reason);
  for(const m of pending)g.board[m.r][m.c].push({id:m.id,l:m.l,b:m.b,p:player});
  p.rack=p.rack.filter(t=>!pending.some(m=>m.id===t.id));p.score+=v.total;
  g.first=false;g.scoreless=0;draw(g,player);
  entry={type:'play',player,score:v.total,words:v.breakdown,bingo:v.bingo,cells:pending.map(m=>[m.r,m.c]),stacked:pending.filter(m=>g.board[m.r][m.c].length>1).length};
 }else if(action.type==='pass'){
  g.scoreless++;entry={type:'pass',player,score:0};
 }else if(action.type==='swap'){
  const ids=action.ids||p.rack.map(t=>t.id);
  if(!ids.length)throw Error('Choose at least one tile to swap.');
  if(new Set(ids).size!==ids.length||ids.some(id=>!p.rack.some(t=>t.id===id)))throw Error('Those tiles are no longer on your rack.');
  if(g.bag.length<Math.max(ids.length,Math.min(7,p.rack.length)))throw Error('There are not enough tiles left in the bag to swap.');
  const old=p.rack.filter(t=>ids.includes(t.id));
  p.rack=p.rack.map((t,i)=>({t,i})).filter(x=>x.t).map(x=>x.t);
  const fresh=g.bag.splice(g.bag.length-ids.length,ids.length);
  p.rack=p.rack.map(t=>ids.includes(t.id)?fresh.pop():t);
  g.bag.push(...old);shuffle(g.bag);
  g.scoreless++;entry={type:'swap',player,score:0,count:ids.length};
 }else if(action.type==='resign'){
  g.history.push({type:'resign',player,score:0,at:Date.now()});
  if(g.players.length===2){g.ended=true;g.winners=[1-player];}
  else{throw Error('Resigning is available in two-player games.');}
  g.rev++;g.updated=Date.now();return g;
 }else throw Error('Unknown action.');
 p.last=Date.now();entry.at=Date.now();g.history.push(entry);
 if(g.sudden){
  const s=g.sudden;s.quiet=entry.score>0?0:s.quiet+1;s.index++;
  if(s.index>=s.eligible.length){const rounds=s.rounds+1,quiet=s.quiet;resolve(g,rounds>=5||quiet>=s.eligible.length*2);if(!g.ended){g.sudden.rounds=rounds;g.sudden.quiet=quiet;}}
  else g.turn=s.eligible[s.index];
 }else if((!g.bag.length&&p.rack.length===0)||g.scoreless>=Math.max(6,g.players.length*2)||(!g.bag.length&&g.players.every(x=>!x.rack.length))){
  if(!g.bag.length&&p.rack.length===0)finish(g);else resolve(g,true);
 }else{
  if(!g.final&&g.target&&p.score>=g.target)g.final={by:player,remaining:g.players.length-1};
  else if(g.final)g.final.remaining--;
  if(g.final&&g.final.remaining<=0)resolve(g);
  else g.turn=(g.turn+1)%g.players.length;
 }
 g.rev++;g.updated=Date.now();return g;
}

function buildTrie(){
 if(trie)return trie;
 trie={};
 for(const w of words){if(w.length>9)continue;let n=trie;for(const ch of w)n=n[ch]||(n[ch]={});n.$=1;}
 return trie;
}
const common=new Set(('AA AE AG AL AR AY BA BI DA DE ED EF EH EL ER ES ET FA FE HE HM ID KA LA MM NA OD OE OH OI OO OW PA QI RE SH TA UH UM UR XI XU YA YE ZA MOR MOA UR D'.split(' ')));
function findMoves(g,player,difficulty='hard',limit=0){
 const root=buildTrie(),rack=g.players[player].rack;
 const results=[],seen=new Set();let nodes=0;
 const budget=g.first?40000:difficulty==='hard'?100000:75000;
 const start=performance.now();
 // Cross-check each tile placed beside existing perpendicular tiles.
 function crossOK(r,c,ch,vertical,pending){
  const dr=vertical?0:1,dc=vertical?1:0;
  let w=ch,rr=r-dr,cc=c-dc;
  while(inside(rr,cc)&&top(g,rr,cc)){w=top(g,rr,cc).l+w;rr-=dr;cc-=dc;}
  rr=r+dr;cc=c+dc;
  while(inside(rr,cc)&&top(g,rr,cc)){w+=top(g,rr,cc).l;rr+=dr;cc+=dc;}
  return w.length===1||words.has(w);
 }
 function run(allowStack){
  for(let line=0;line<15;line++)for(let vertical=0;vertical<2;vertical++){
   for(let s=0;s<15;s++){
    if(nodes>budget)return;
    const R=i=>vertical?i:line,C=i=>vertical?line:i;
    // A word may start by stacking, but usually starts before an existing segment only if previous cell becomes... 
    // If the preceding cell is occupied, the word would extend backward, so skip.
    if(s>0&&top(g,R(s-1),C(s-1)))continue;
    const pending=[],used=new Set();
    function dfs(i,node,stacks,connected){
     if(++nodes>budget)return;
     if((nodes&2047)===0&&performance.now()-start>650){nodes=budget+1;return;}
     if(node.$&&pending.length&&(i===15||!top(g,R(i),C(i)))){
       // Ending exactly before an occupied cell is invalid unless that cell is included.
       const v=validate(g,pending);
       if(v.ok){
        const key=pending.map(p=>p.r+','+p.c+','+p.l).join(';');
        if(!seen.has(key)){seen.add(key);results.push({moves:pending.map(p=>({id:p.id,r:p.r,c:p.c,l:p.l})),score:v.total,words:v.words.map(w=>w.word)});}
       }
     }
     if(i>=15||pending.length>7)return;
     if(g.first&&i<=7&&pending.length+(7-i)>=7)return;
     const r=R(i),c=C(i),t=top(g,r,c);
     if(i-s>=9)return;
     const near=!!t||[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>inside(r+a,c+b)&&!!top(g,r+a,c+b));
     const conn=g.first?(connected||(r===7&&c===7)):(connected||near);
     // First move: keep close to the centre.
     if(g.first&&(i>7&&i-(s)>7))return;
     if(t&&node[t.l])dfs(i+1,node[t.l],stacks,conn);
     if(pending.length>=7)return;
     if(t&&(!allowStack||stacks>=1||g.board[r][c].length>=MAX_STACK_HEIGHT))return;
     const tried=new Set();
     for(let k=0;k<rack.length;k++){
       const tile=rack[k];if(used.has(k)||tried.has(tile.l))continue;
       // Limit opening blank exploration to keep searches responsive.
       if(tile.l==='_'&&!tried.has('blank-seen')){} 
       tried.add(tile.l);
       const letters=tile.l==='_'?Object.keys(node).filter(x=>x!=='$'):[tile.l];
       for(const ch of letters){
        const next=node[ch];if(!next||ch==='$')continue;
        if(t&&t.l===ch)continue;
        if(!crossOK(r,c,ch,vertical,pending))continue;
        // Stop extending far away from the existing board.
        if(!g.first&&!near&&!connected){
          let possible=false;
          for(let j=i+1;j<Math.min(15,i+8-pending.length);j++){
            const rr=R(j),cc=C(j);
            if(top(g,rr,cc)||[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>inside(rr+a,cc+b)&&top(g,rr+a,cc+b))){possible=true;break;}
          }
          if(!possible)continue;
        }
        if(g.first&&i>7&&!conn)continue;
        if(t&&stackingError(g,[...pending,{r,c,l:ch}]))continue;
        used.add(k);pending.push({id:tile.id,r,c,l:ch,b:tile.l==='_',p:player});
        dfs(i+1,next,stacks+(t?1:0),conn);
        pending.pop();used.delete(k);
       }
     }
    }
    // Skip starting cells with no nearby connection within the next several squares.
    if(g.first){if(s>7||s<1||line!==7)continue;}
    else{
      let ok=false;
      for(let j=s;j<Math.min(15,s+8);j++){const r=R(j),c=C(j);if(top(g,r,c)||[[1,0],[-1,0],[0,1],[0,-1]].some(([a,b])=>inside(r+a,c+b)&&top(g,r+a,c+b))){ok=true;break;}}
      if(!ok)continue;
    }
    dfs(s,root,0,false);
   }
  }
 }
 run(false);
 if(!g.first&&difficulty!=='easy'&&performance.now()-start<450){nodes=Math.min(nodes,budget-30000);run(true);}
 // Every horizontal and vertical word is found; duplicate opening orientations are harmless.
 results.sort((a,b)=>b.score-a.score);
 return results;
}
function chooseAI(g,player){
 const d=g.difficulty||'medium';let all=findMoves(g,player,d);
 if(!all.length)return g.bag.length>=7?{type:'swap',ids:g.players[player].rack.map(t=>t.id)}:{type:'pass'};
 const nice=all.filter(m=>m.words.every(w=>!common.has(w)));
 let a=d!=='hard'&&nice.length?nice:all;
 // Earlier rules discouraged spending a zero-point blank. Scored blanks are
 // evaluated like other tiles, using the points they actually earn.
 if(!valuesFor(g)._){
  const noCheapBlank=a.filter(m=>m.score>=18||!m.moves.some(x=>g.players[player].rack.find(t=>t.id===x.id)?.l==='_'));
  if(noCheapBlank.length)a=noCheapBlank;
 }
 let pool;
 if(d==='easy'){pool=a.filter(m=>m.score<=Math.max(10,a[0].score*.45));if(!pool.length)pool=a.slice(-1);pool=pool.slice(0,12);}
 else if(d==='medium'){const lo=Math.floor(a.length*.15),hi=Math.max(lo+1,Math.ceil(a.length*.4));pool=a.slice(lo,hi);}
 else pool=a.filter(m=>m.score>=a[0].score-1).slice(0,4);
 const m=pool[Math.floor(Math.random()*pool.length)];
 return {type:'play',moves:m.moves};
}
return {VERSION:ENGINE_VERSION,RULES_VERSION,valuesFor,countsFor,bagSize,layoutFor,DEFAULT_P,lineError,L,P,STACK_COVER_FRACTION,MAX_STACK_HEIGHT,coverLimit,stackingError,incomingStackingError,create,apply,validate,collect,score,setWords,value,top,findMoves,chooseAI,shuffle,clone,has:w=>words.has(w),count:()=>words.size};
})();
