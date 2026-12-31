'use strict';
const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'..');
vm.runInThisContext(fs.readFileSync(path.join(root,'js/engine.js'),'utf8'));
const make=boardMode=>E.create({type:'online',mode:'standard',boardMode,players:[{name:'A'},{name:'B'}]});
const count=p=>p.flat().filter(Boolean).length;
const distinct=new Set();
let maxMs=0;
for(let seed=0;seed<40;seed++){
 const start=Date.now();
 const g=make('random');g.boardSeed=seed*104729;
 const p=E.layoutFor(g);maxMs=Math.max(maxMs,Date.now()-start);
 assert.equal(p[7][7],3);
 assert.equal(count(p),93);
 assert.equal(p.flat().filter(v=>v===5).length,4);
 distinct.add(JSON.stringify(p));
 assert.deepEqual(E.layoutFor(JSON.parse(JSON.stringify(g))),p);
 for(let r=0;r<15;r++)for(let c=0;c<15;c++){
  assert.equal(p[r][c],p[14-r][14-c]);
  if(p[r][c]===4||p[r][c]===5){
   assert(Math.max(Math.abs(r-7),Math.abs(c-7))>=4);
   for(let y=r-1;y<=r+1;y++)for(let x=c-1;x<=c+1;x++){
    if(y===r&&x===c)continue;
    const v=p[y]?.[x]||0;
    assert(![3,4,5].includes(v),{seed,r,c,y,x,v});
   }
  }
 }
}
assert.equal(distinct.size,40);
const standard=make('pinwheel');
assert.equal(count(E.layoutFor(standard)),61);
assert.notDeepEqual(E.layoutFor(standard),E.P);
assert.equal(E.layoutFor(standard)[7][7],3);
const legacy=E.clone(standard);delete legacy.boardMode;
assert.deepEqual(E.layoutFor(legacy),E.P);

const expected={A:0,B:4,C:4,D:3,E:0,F:5,G:4,H:5,I:2,J:5,K:6,L:2,M:4,N:2,O:2,P:4,Q:6,R:2,S:2,T:2,U:5,V:5,W:5,X:9,Y:5,Z:6,_:5};
assert.deepEqual({...standard.tileValues},expected);
const values=E.valuesFor(standard);
const word=(cells,fresh=true)=>cells.every((x,i)=>i===0||x[0]===cells[0][0]||x[1]===cells[0][1]);
function calc(g,r,c,l,b=false,fresh=true){
 const cs=[{r,c,l,b,fresh},{r:r===14?r-1:r+1,c,l:'A',b:false,fresh:false}];
 return E.score([{word:'XX',cells:cs}],1,g).total;
}
for(const g of [standard,make('random'),legacy]){
 const p=E.layoutFor(g);
 for(let r=0;r<15;r++)for(let c=0;c<15;c++)for(const b of [false,true]){
  const base=b?5:2,k=p[r][c];
  const letter=base*(k===1?2:k===2?3:k===5?4:1);
  assert.equal(calc(g,r,c,'T',b),letter*(k===3?2:k===4?3:1));
  assert.equal(calc(g,r,c,'T',b,false),base);
 }
}

// Blank on a quadruple-letter square, scored by preview, hints and AI.
let g=make('random');
g.boardSeed=12345;
let p=E.layoutFor(g),target=null;
for(let r=0;r<15&&!target;r++)for(let c=0;c<15;c++)if(p[r][c]===5){target=[r,c];break;}
const [r,c]=target;
const nc=c<14?c+1:c-1;
g.first=false;
g.board[r][nc]=[{id:900,l:'A',b:false,p:1}];
let all=[...g.players[0].rack,...g.players[1].rack,...g.bag];
const take=l=>all.splice(all.findIndex(t=>t.l===l),1)[0];
g.players[0].rack=[take('_')];
g.players[1].rack=[take('_'),take('A'),take('Z')];
g.bag=all;
const words=p=>[...p];
// Only this blank and tile position can make a word.
const ax=c<nc?'XA':'AX';
E.setWords([ax]);
let moves=[{id:g.players[0].rack[0].id,r,c,l:'X',b:true}];
// An existing X could extend the line only if adjacent; the board is otherwise empty.
let v=E.validate(g,moves);
assert.equal(v.ok,true,v.reason);
assert.equal(v.total,20);
assert(E.findMoves(g,0)[0].score>=20);
const ai=E.chooseAI(E.clone(g),0);
assert.equal(ai.type,'play');
assert.equal(E.apply(g,0,ai).players[0].score,E.findMoves(g,0)[0].score);

// Score a blank stacked onto an existing square.
const stack=E.clone(g);
g=E.clone(g);
let played=E.apply(g,0,{type:'play',moves});
assert.equal(played.players[0].score,20);

const stacked=stack;
stacked.board[r][c]=[{id:901,l:'T',b:false,p:1}];
E.setWords(c<nc?['TA','XA']:['AT','AX']);
v=E.validate(stacked,moves);
assert.equal(v.ok,true,v.reason);
assert.equal(v.total,20);
assert.equal(E.apply(stacked,0,{type:'play',moves}).players[0].score,20);

// Retained blanks continue to score in crossing words.
const cross=E.clone(played);
const rr=r<14?r+1:r-1;
const tt=cross.players[1].rack.splice(cross.players[1].rack.findIndex(t=>t.l==='Z'),1)[0];
cross.players[1].rack.push(tt);
E.setWords(rr>r?['XZ','AX','XA']:['ZX','AX','XA']);
cross.turn=1;
E.setWords([...(rr>r?['XZ']:['ZX'])]);
v=E.validate(cross,[{id:tt.id,r:rr,c,l:'Z'}]);
assert.equal(v.ok,true,v.reason);

const end=E.clone(played);
// Final turn: the remaining player uses the last tile with an empty bag.
end.players[1].rack=[end.players[1].rack.find(t=>t.l==='Z')];
end.players[0].rack=[{id:950,l:'_'},{id:951,l:'E'}];
end.bag=[];end.turn=1;
E.setWords([...(rr>r?['XZ']:['ZX'])]);
const finished=E.apply(end,1,{type:'play',moves:[{id:tt.id,r:rr,c,l:'Z'}]});
// A tie may continue; the adjustment itself is still recorded.
assert.equal(finished.history.find(h=>h.type==='adjust').score,5);

for(const version of [2,3]){
 const prev=E.clone(standard);prev.rulesVersion=version;delete prev.tileValues;
 assert.equal(E.value({l:'A'},prev),2);
 assert.equal(E.value({l:'Z'},prev),11);
 assert.equal(E.value({l:'_'},prev),0);
}
const changed=E.clone(standard);changed.boardMode='random';changed.boardSeed=1;
assert.match(E.incomingStackingError(standard,changed),/bonus squares/);
console.log('PASS 40 random boards, standard and legacy boards, all multipliers, blanks, stacking, AI and hints; max generation ms',maxMs);
