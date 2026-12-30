
'use strict';
// Run: node tests/test_stacking.js [games]
const assert=require('assert'),fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.resolve(__dirname,'..');
vm.runInThisContext(fs.readFileSync(path.join(root,'js/engine.js'),'utf8'));
E.setWords(fs.readFileSync(path.join(root,'assets/data/dictionary.txt'),'utf8').split(/\r?\n/)
 .concat(['RAY','RAVE','TEST','BEST','REST','ZEST','OEST','BEST','TOST']));

function board(lines){
 const g=E.create({type:'online',mode:'standard',players:[{name:'A'},{name:'B'}]});
 g.first=false;let id=1000;
 lines.forEach((line,r)=>[...line].forEach((l,c)=>{if(l!=='.')g.board[6+r][4+c].push({id:id++,l,p:0});}));
 return g;
}
const P=(r,c,l)=>({r,c,l});

{
 const g=board(['TEST']);
 assert.equal(E.validate(g,[P(6,4,'B')]).ok,true);
 for(const moves of [[P(6,4,'B'),P(6,5,'E')]]){
   // Same-letter placement is rejected separately.
   assert.equal(E.validate(g,moves).ok,false);
 }
 const three=board(['CAT']);
 const v=E.validate(three,[P(6,4,'B'),P(6,5,'U')]);
 assert.equal(v.ok,false);
 assert.match(v.reason,/only cover 1 letter of CAT/);
 const two=board(['TE']);
 assert.match(E.validate(two,[P(6,4,'A'),P(6,5,'T')]).reason,/cannot cover every letter of TE/);

 // Extending an existing word does not allow covering that whole word.
 const ext=board(['AT']);
 assert.match(E.validate(ext,[P(6,3,'C'),P(6,4,'U'),P(6,5,'B')]).reason,/every letter|only cover/);

 // Crossing words: horizontal TEST has two covered letters, allowed by its cap of 2,
 // but a vertical two-letter word would be fully unallowed only if both are covered.
 const cross=board(['TEST','A..A']);
 assert.equal(E.stackingError(cross,[P(6,4,'B')]),'');

 const four=board(['TEST']);
 assert.equal(E.stackingError(four,[P(6,4,'B'),P(6,7,'D')]),'');
 assert.match(E.stackingError(four,[P(6,4,'B'),P(6,5,'O'),P(6,7,'D')]),/only cover 2 letters of TEST/);

 // Vertical intersection: covering a whole crossing word horizontally is possible
 // only with one cell per vertical word, unless the play itself is vertical.
 const vertical=board(['C.','A.','T.']);
 assert.match(E.validate(vertical,[P(6,4,'B'),P(7,4,'U')]).reason,/only cover 1 letter of CAT/);

 // Parallel words can impose constraints through crossing words.
 const parallel=board(['CARD','....','....']);
 parallel.board[7][4].push({id:2000,l:'A',p:1});
 parallel.board[7][5].push({id:2001,l:'T',p:1});
 // A vertical play can cover letters across two horizontal words.
 assert.match(E.stackingError(parallel,[P(6,4,'B'),P(7,4,'E')]),/cannot cover every letter of CA/);

 const high=board(['CAT']);
 while(high.board[6][4].length<4)high.board[6][4].push({id:3000+high.board[6][4].length,l:'X',p:0});
 high.board[6][4][3].l='C';
 let rack=high.players[0].rack;
 rack[0]={id:rack[0].id,l:'B'};
 const next=E.apply(high,0,{type:'play',moves:[{id:rack[0].id,r:6,c:4,l:'B'}]});
 assert.equal(next.board[6][4].length,5);
 assert.equal(E.incomingStackingError(high,next),'');
 const too=E.clone(next);too.turn=0;too.players[0].rack.unshift({id:99,l:'D'});
 too.ended=false;
 assert.match(E.validate(too,[P(6,4,'D')]).reason,/5 tiles high/);
 assert.throws(()=>E.apply(too,0,{type:'play',moves:[{id:99,r:6,c:4,l:'D'}]}),/5 tiles high/);

 // Incoming state that violates the covering rule is rejected.
 const bad=E.clone(three);
 bad.board[6][4].push({id:4000,l:'B',p:0});
 bad.board[6][5].push({id:4001,l:'U',p:0});
 bad.history.push({type:'play',player:0,score:0,cells:[[6,4],[6,5]],words:[]});
 assert.match(E.incomingStackingError(three,bad),/only cover 1 letter of CAT/);
}
{
 const lone=board(['A']);
 const v=E.validate(lone,[P(6,4,'D'),P(6,5,'O')]);
 assert.equal(v.ok,false);
 assert.match(v.reason,/single letter A/);
 const word=board(['TO']);
 assert.equal(E.validate(word,[P(6,4,'D')]).ok,true);
 const vertical=board(['T','O']);
 assert.equal(E.validate(vertical,[P(6,4,'D')]).ok,true);
 assert.match(E.validate(word,[P(6,4,'T')]).reason,/must change/);
 assert.match(E.validate(word,[P(6,4,'D'),P(5,4,'A'),P(6,6,'X')]).reason,/straight line/);
 assert.match(E.validate(word,[P(6,4,'A'),P(6,5,'S')]).reason,/cannot cover every letter/);
}
console.log('Rule and incoming-state checks passed.');

function audit(g,moves){
 const cells=new Set(moves.map(p=>p.r+','+p.c));
 for(const p of moves)assert(g.board[p.r][p.c].length<5,'height exceeded');
 for(let line=0;line<15;line++)for(const vertical of [false,true]){
  let run=[];
  const flush=()=>{
   if(run.length>=2){
    const n=run.filter(([r,c])=>cells.has(r+','+c)).length;
    if(n)assert(n<run.length&&n<=Math.max(1,Math.floor(run.length*E.STACK_COVER_FRACTION)),
      'covered too much of an existing word');
   }
   run=[];
  };
  for(let i=0;i<15;i++){
   const r=vertical?i:line,c=vertical?line:i;
   if(g.board[r][c].length)run.push([r,c]);else flush();
  }
  flush();
 }
}

const games=+(process.argv[2]||0);
let turns=0,plays=0,swaps=0,passes=0,stacked=0,finished=0,maxMs=0,hintChecks=0;
const difficulties=['easy','medium','hard'];
for(let n=0;n<games;n++){
 const difficulty=difficulties[n%3];
 let g=E.create({type:'ai',mode:'quick',difficulty,players:[{name:'A',ai:true},{name:'B',ai:true}]});
 for(let t=0;t<80&&!g.ended;t++){
  const start=performance.now(),a=E.chooseAI(g,g.turn);
  maxMs=Math.max(maxMs,performance.now()-start);
  turns++;
  if(a.type==='play'){
   audit(g,a.moves);
   const prev=g;
   g=E.apply(g,g.turn,a);
   assert.equal(E.incomingStackingError(prev,g),'');
   plays++;if(g.history.at(-1).stacked)stacked++;
  }else{
   if(a.type==='swap')swaps++;else passes++;
   console.log('No move:',n,t,difficulty,a.type);
   g=E.apply(g,g.turn,a);
  }
  if(n===0&&t===8){
   const hints=E.findMoves(g,g.turn,'medium');
   for(const h of hints){audit(g,h.moves);hintChecks++;}
  }
 }
 if(g.ended)finished++;
 console.log('game',n+1,difficulty,'turns',g.history.length,'ended',g.ended);
}
if(games)console.log(JSON.stringify({games,turns,plays,swaps,passes,stacked,finished,hintChecks,maxMs:Math.round(maxMs)}));
