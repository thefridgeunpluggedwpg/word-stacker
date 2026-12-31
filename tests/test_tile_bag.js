'use strict';
const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'..');
vm.runInThisContext(fs.readFileSync(path.join(root,'js/engine.js'),'utf8'));

const expected={A:10,B:3,C:3,D:5,E:13,F:4,G:4,H:4,I:10,J:3,K:2,L:5,M:3,N:7,O:9,P:3,Q:2,R:7,S:5,T:7,U:5,V:3,W:3,X:2,Y:5,Z:2,_:3};
const tiles=g=>[...g.bag,...g.players.flatMap(p=>p.rack),...g.board.flat(2)];
const counts=g=>{const c={};for(const t of tiles(g))c[t.l]=(c[t.l]||0)+1;return c;};
const players=n=>Array.from({length:n},(_,i)=>({name:'P'+i,ai:i>0}));
for(const type of ['ai','local','online'])for(const mode of ['blitz','quick','standard']){
 for(const n of (type==='local'?[2,3,4]:[2])){
  const g=E.create({type,mode,players:players(n)});
  assert.equal(g.rulesVersion,4);
  assert.deepEqual(counts(g),expected);
  assert.equal(tiles(g).length,132);
  assert.equal(new Set(tiles(g).map(t=>t.id)).size,132);
  assert.equal(E.bagSize(g),132);
  assert.equal(g.bag.length,132-7*n);
 }
}

const base=E.create({type:'online',mode:'standard',players:players(2)});
function legacy(version){
 const g=E.clone(base);
 if(version===1){delete g.rulesVersion;delete g.tileValues;}else {g.rulesVersion=version;delete g.tileValues;}
 delete g.tileCounts;
 // Reconstruct a game with the original 100-tile distribution.
 const bag=[];let id=0;
 for(const [l,[n]] of Object.entries(E.L))for(let i=0;i<n;i++)bag.push({id:id++,l});
 g.players.forEach(p=>p.rack=bag.splice(0,7));g.bag=bag;
 return g;
}
E.setWords(['CUP']);
for(const original of [base,legacy(1),legacy(2)]){
 const g=JSON.parse(JSON.stringify(original)),total=tiles(g).length;
 assert.equal(E.bagSize(g),total);
 assert.equal(E.incomingStackingError(original,g),'');
 const swapped=E.apply(g,0,{type:'swap',ids:g.players[0].rack.map(t=>t.id)});
 assert.deepEqual(counts(swapped),counts(g));
 assert.equal(swapped.bag.length,g.bag.length);

 const ai=E.clone(g);
 E.setWords([]);
 const choice=E.chooseAI(ai,0);
 assert.equal(choice.type,'swap');
 assert.doesNotThrow(()=>E.apply(ai,0,choice));
 ai.players[1].rack.push(...ai.bag.splice(0)); 
 assert.equal(E.chooseAI(ai,0).type,'pass');
 E.setWords(['CUP']);

 // Remove all remaining tiles to prepare a final play, keeping one tile in the bag first.
 const end=E.clone(g),all=tiles(end);
 const take=l=>all.splice(all.findIndex(t=>t.l===l),1)[0];
 end.players[0].rack=[...'CUP'].map(take);
 end.players[1].rack=[take('Z'),take('_')];
 end.bag=[take('Y')];
 const moves=end.players[0].rack.map((t,i)=>({id:t.id,r:7,c:6+i,l:t.l}));
 const partial=E.apply(end,0,{type:'play',moves});
 assert.equal(partial.ended,false);
 assert.equal(partial.bag.length,0);
 assert.equal(partial.players[0].rack.length,1);

 end.players[1].rack.push(...end.bag);end.bag=[];
 const done=E.apply(end,0,{type:'play',moves});
 assert.equal(done.ended,true);
 const remaining=end.players[1].rack.reduce((s,t)=>s+E.value(t,end),0);
 assert.equal(done.players[1].score,-remaining);
 assert.equal(done.players[0].score,E.validate(end,moves).total+remaining);
 const short=E.clone(g);
 short.bag=short.bag.slice(0,6);
 assert.throws(()=>E.apply(short,0,{type:'swap'}));
}
assert.match(E.incomingStackingError(legacy(2),base),/changed/);
assert.equal(E.value({l:'A'},legacy(2)),2);
console.log('PASS 132-tile bags in every mode, legacy bags, swaps, AI and final scoring');
