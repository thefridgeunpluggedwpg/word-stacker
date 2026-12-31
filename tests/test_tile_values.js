'use strict';
const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'..');
vm.runInThisContext(fs.readFileSync(path.join(root,'js/engine.js'),'utf8'));
E.setWords(fs.readFileSync(path.join(root,'assets/data/dictionary.txt'),'utf8').split(/\r?\n/));

const expected={A:2,B:4,C:4,D:3,E:2,F:5,G:4,H:5,I:2,J:9,K:6,L:2,M:4,N:2,O:2,P:4,Q:11,R:2,S:2,T:2,U:5,V:5,W:5,X:9,Y:5,Z:11,_:0};
const previousValues={...expected};
Object.assign(expected,{A:0,E:0,Z:6,Q:6,J:5,_:5});
const g=E.create({type:'online',mode:'standard',players:[{name:'A'},{name:'B'}]});
assert.equal(g.rulesVersion,4);
assert.deepEqual({...g.tileValues},expected);
const all=[...g.players[0].rack,...g.players[1].rack,...g.bag];
const take=l=>all.splice(all.findIndex(t=>t.l===l),1)[0];
g.players[0].rack=[...'CUP'].map(take);
E.setWords(['CUP']);
const moves=g.players[0].rack.map((t,i)=>({id:t.id,r:7,c:6+i,l:t.l}));
const old=E.clone(g);delete old.rulesVersion;delete old.tileValues;

// Centre square doubles the opening word.
assert.equal(E.validate(old,moves).total,(3+1+3)*2);
assert.equal(E.validate(g,moves).total,(4+5+4)*2);
assert.equal(E.value({l:'_'},g),5);
assert.equal(E.value({l:'U',b:true},g),5);
assert.equal(E.value({l:'U',b:true},old),0);

const otherPhone=JSON.parse(JSON.stringify(g));
assert.equal(E.apply(otherPhone,0,{type:'play',moves}).history[0].score,26);
assert.equal(E.apply(old,0,{type:'play',moves}).history[0].score,14);
assert.equal(E.chooseAI(g,0).type,'play');
assert(E.findMoves(g,0)[0].score>=26);
assert(E.findMoves(old,0)[0].score>=14);

for(const game of [g,old]){
 const end=E.clone(game);
 end.players[0].rack=end.players[0].rack.slice();
 end.players[1].rack=[{id:500,l:'Z'},{id:501,l:'_'}];
 end.bag=end.bag.slice(0,0);
 const played=E.apply(end,0,{type:'play',moves});
 assert.equal(played.players[1].score,game===old?-10:-11+0);
}
assert.match(E.incomingStackingError(old,g),/changed its tile values/);
const unknown=E.clone(g);unknown.rulesVersion=99;
assert.equal(E.validate(unknown,moves).ok,false);
console.log('PASS new and legacy tile values, scoring, AI, hints and final adjustments');
console.log(Object.entries(expected).map(([l,v])=>(l==='_'?'Blank':l)+' '+v).join(', '));
