import re

import json, time, sys
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:18766/"
OUT="/workspace/word-stacker-tools/shots"

MOCK=r"""
(() => {
 window.__remote=JSON.parse(localStorage.getItem('test-remote')||'null');
 window.__watch=null;
 window.Net={
  load:async()=>window.__remote,
  save:async(c,g)=>{g=E.clone(g);g.rev++;window.__remote=g;localStorage.setItem('test-remote',JSON.stringify(g));return g;},
  claim:async()=>{},guest:async()=>null,
  watch:(c,cb)=>{window.__watch=cb;},closeLive(){window.__watch=null;},
  newer:(a,b)=>!a?b:(b&&b.rev>a.rev?b:a),exists:async()=>true
 };
})();
"""
INIT=r"""
if(!localStorage.getItem('ws2-options'))localStorage.setItem('ws2-options',JSON.stringify({muted:false,sfx:75,vibrate:true}));
window.__vib=[];
Object.defineProperty(navigator,'vibrate',{value:v=>{window.__vib.push({v,t:performance.now()});return true;},configurable:true});
window.__sounds=[];
if(window.AudioBufferSourceNode){
 const start=AudioBufferSourceNode.prototype.start;
 AudioBufferSourceNode.prototype.start=function(...args){window.__sounds.push(performance.now());return start.apply(this,args);};
}
"""

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
   args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox','--autoplay-policy=no-user-gesture-required'])
 errors=[]
 def context(reduced=False,mock=True):
  c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,device_scale_factor=1,
                  service_workers='block',reduced_motion='reduce' if reduced else 'no-preference')
  c.add_init_script(INIT)
  if mock:c.route(re.compile(r'.*/js/net\.js(?:\?.*)?$'),lambda route:route.fulfill(status=200,content_type='text/javascript',body=MOCK))
  pg=c.new_page();pg.set_default_timeout(15000)
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  return c,pg

 def setup_local(pg,typ='ai'):
  pg.evaluate("""typ=>{
   const players=[{name:'Kyler'},{name:typ==='ai'?'Computer':'Myleena',ai:typ==='ai'}];
   const g=E.create({type:typ,mode:'standard',players});
   const letters='CAT'.split('');
   // Give the first player letters that form CAT.
   for(const [i,l] of letters.entries()){
     if(g.players[0].rack.some((t,j)=>j>=i&&t.l===l)){
       const j=g.players[0].rack.findIndex((t,j)=>j>=i&&t.l===l);
       [g.players[0].rack[i],g.players[0].rack[j]]=[g.players[0].rack[j],g.players[0].rack[i]];
     }else{
       const j=g.bag.findIndex(t=>t.l===l);
       [g.players[0].rack[i],g.bag[j]]=[g.bag[j],g.players[0].rack[i]];
     }
   }
   localStorage.setItem('ws2-local',JSON.stringify({game:g,draft:[],handoff:false}));
   localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));
  }""",typ)
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  if not pg.evaluate("!!WordStacker.game"):
    pg.locator('#continue').tap()
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').tap()

 def place_cat(pg):
  pg.evaluate("View.reset(false)")
  ids=pg.evaluate("WordStacker.game.players[0].rack.slice(0,3).map(t=>t.id)")
  # Place in reverse order to verify animation sorts the word.
  for i in (2,1,0):
   pg.locator(f'.rack-tile[data-id="{ids[i]}"]').tap()
   q=pg.evaluate("c=>View.project(7,c,-.06)",6+i)
   pg.touchscreen.tap(q['x'],q['y'])
  assert pg.evaluate("WordStacker.pending.length")==3,pg.evaluate("WordStacker.pending")
  pg.locator('#submit').tap()

 try:
  c,pg=context()
  setup_local(pg,'ai')
  place_cat(pg)
  first=pg.evaluate("""()=>({anim:WordStacker.animating,seq:View.sequenceState(),h:WordStacker.game.history,saved:JSON.parse(localStorage.getItem('ws2-local')).game.history.length})""")
  print('own duration',first['seq'].get('duration'),flush=True)
  assert first['anim'] and first['saved']==1
  assert [[t['r'],t['c']] for t in first['seq']['tiles']]==[[7,6],[7,7],[7,8]]

  # Picking during flight must still use the final board position.
  picked=pg.evaluate("()=>{const q=View.project(7,6,.13);return View.pick(q.x,q.y)}")
  print('pick mid animation',picked,flush=True)
  assert picked and picked['r']==7 and picked['c']==6,picked
  pg.wait_for_timeout(180)
  pg.screenshot(path=OUT+'/v220-phone-flight.png')
  pg.wait_for_selector('.score-pop')
  print('score',pg.locator('.score-pop').inner_text(),'vib',pg.evaluate('__vib'),'sounds',pg.evaluate('__sounds.length'),flush=True)
  pg.wait_for_timeout(120)
  pg.screenshot(path=OUT+'/v220-phone-score.png')
  pg.wait_for_function('!WordStacker.animating')
  pg.wait_for_selector('#players .thinking')
  think=time.time()
  print('thinking',pg.locator('#players').inner_html(),flush=True)
  pg.screenshot(path=OUT+'/v220-phone-thinking.png')
  pg.wait_for_function('WordStacker.game.history.length>=2')
  print('observed remaining thinking seconds',round(time.time()-think,2),flush=True)
  ai=pg.evaluate("()=>({h:WordStacker.game.history.at(-1),seq:View.sequenceState()})")
  print('ai',ai['h']['type'],ai['h'].get('score'),flush=True)
  if ai['h']['type']=='play':
   assert ai['seq']['active']
   before=pg.evaluate("JSON.stringify(WordStacker.game)")
   pg.locator('#skip-play').tap()
   pg.wait_for_function('!WordStacker.animating')
   assert pg.evaluate("JSON.stringify(WordStacker.game)")==before
   assert pg.evaluate("WordStacker.pending.length")==0
   assert not pg.locator('#modal').evaluate("e=>e.open")
   print('skipped computer animation; state unchanged',flush=True)
  c.close()

  # Pass and play: tapping the board skips without placing a tile.
  c,pg=context()
  setup_local(pg,'local')
  place_cat(pg)
  assert not pg.locator('#handoff').is_visible()
  q=pg.evaluate("View.project(7,6,.13)")
  pg.touchscreen.tap(q['x'],q['y'])
  pg.wait_for_function('!WordStacker.animating')
  assert pg.locator('#handoff').is_visible()
  assert pg.evaluate("WordStacker.game.history.length")==1
  assert pg.evaluate("WordStacker.pending.length")==0
  print('pass-and-play skip shows handoff',flush=True)
  c.close()

  # Online mock: incoming move, home refresh, reopening, and no duplicate replay.
  c,pg=context()
  pg.evaluate("""()=>{
   let g=E.create({type:'online',mode:'standard',players:[{name:'Kyler',token:'a'},{name:'Myleena',token:'b'}]});
   localStorage.setItem('ws2-rooms',JSON.stringify([{code:'ABCDEF',game:g,draft:[],index:1,token:'b'}]));
   localStorage.setItem('ws2-seen',JSON.stringify({[g.id]:0}));
   localStorage.setItem('ws2-active',JSON.stringify({kind:'online',code:'ABCDEF'}));
   localStorage.setItem('test-remote',JSON.stringify(g));
  }""")
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  if not pg.evaluate("!!WordStacker.game"):
   pg.locator('[data-room=ABCDEF]').tap()

  def push(notify=True):
   return pg.evaluate("""notify=>{
    let g=JSON.parse(localStorage.getItem('test-remote'));
    const m=E.chooseAI(g,g.turn);
    g=E.apply(g,g.turn,m);g.rev++;
    window.__remote=g;localStorage.setItem('test-remote',JSON.stringify(g));
    if(notify)window.__watch(g,null);
    return g.history.at(-1);
   }""",notify)

  h=push(True)
  pg.wait_for_function('WordStacker.animating || View.state().target.zoom>1')
  print('online incoming',h['type'],'animating',pg.evaluate("WordStacker.animating"),flush=True)
  pg.wait_for_timeout(450)
  pg.screenshot(path=OUT+'/v220-phone-online.png')
  pg.wait_for_function('!WordStacker.animating')
  cam=pg.evaluate("View.state()")
  assert cam['zoom']>1,cam
  print('online camera settled',cam,flush=True)

  pg.evaluate("document.querySelector('[data-do=menu]').click()")
  pg.locator('#modal [data-do=home]').tap()

  # Make the other player's next... create a fresh opponent-only saved scenario.
  # Return to home, advance a new game entirely for player 0, and refresh home.
  pg.evaluate("""()=>{
   let g=E.create({type:'online',mode:'standard',players:[{name:'Kyler',token:'a'},{name:'Myleena',token:'b'}]});
   localStorage.setItem('ws2-rooms',JSON.stringify([{code:'ABCDEF',game:g,draft:[],index:1,token:'b'}]));
   localStorage.setItem('ws2-seen',JSON.stringify({[g.id]:0}));
   localStorage.setItem('ws2-active','null');
   localStorage.setItem('test-remote',JSON.stringify(g));
  }""")
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  push(False)
  pg.evaluate("window.dispatchEvent(new Event('online'))")
  pg.wait_for_function("JSON.parse(localStorage.getItem('ws2-rooms'))[0].game.history.length===1")
  pg.locator('[data-room=ABCDEF]').tap()
  pg.wait_for_function('WordStacker.animating')
  print('reopened unseen move animated',pg.evaluate("View.sequenceState().tiles.map(t=>[t.r,t.c])"),flush=True)
  if pg.evaluate("WordStacker.animating"):
   pg.keyboard.press('Escape')
  pg.wait_for_function('!WordStacker.animating')
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  pg.wait_for_timeout(500)
  assert not pg.evaluate("WordStacker.animating")
  assert pg.evaluate("WordStacker.game.history.length")==1
  print('already seen move not replayed',flush=True)
  c.close()

  c,pg=context(reduced=True)
  setup_local(pg,'local')
  place_cat(pg)
  reduced=pg.evaluate("""()=>({animating:WordStacker.animating,seq:View.sequenceState(),
    history:WordStacker.game.history.length,handoff:!document.querySelector('#handoff').hidden,
    particles:document.querySelectorAll('.landing-puff').length})""")
  print('reduced',reduced,flush=True)
  assert not reduced['animating'] and not reduced['seq']['active'] and reduced['history']==1
  assert reduced['handoff'] and reduced['particles']==0
  c.close()
  assert not errors,errors
  print('PASS phone animation tests',flush=True)
 finally:
  if errors:print('ERRORS',errors,flush=True)
  b.close()
