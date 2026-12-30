'use strict';
importScripts('./engine.js'+self.location.search);
const loaded=fetch('../assets/data/dictionary.txt').then(r=>{if(!r.ok)throw Error('Dictionary unavailable');return r.text();}).then(t=>E.setWords(t.split(/\r?\n/)));
self.onmessage=async e=>{const {id,g,p,hints}=e.data;try{await loaded;self.postMessage({id,result:hints?E.findMoves(g,p,'medium'):E.chooseAI(g,p)});}catch(err){self.postMessage({id,error:String(err.message||err)});}};
