"""Phone UI regression test. Run:
  /workspace/.venv-pw/bin/python tests/test_human_play.py [URL] [version] [screenshot directory]
Uses its own browser storage; does not create online rooms.
"""

import sys
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else "http://127.0.0.1:18766/"
EXPECT=sys.argv[2] if len(sys.argv)>2 else "2.3.1"
OUT=sys.argv[3] if len(sys.argv)>3 else None

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
   args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,
                 reduced_motion='no-preference')
 c.add_init_script("""
 if(!localStorage.getItem('ws2-options'))localStorage.setItem('ws2-options',JSON.stringify({muted:false,sfx:75,music:0,vibrate:true,flat:true}));
 window.__vib=[];
 Object.defineProperty(navigator,'vibrate',{value:v=>{__vib.push({v,t:performance.now()});return true;},configurable:true});
 window.__sounds=[];
 const originalStart=AudioBufferSourceNode.prototype.start;
 AudioBufferSourceNode.prototype.start=function(...args){__sounds.push(performance.now());return originalStart.apply(this,args);};
 window.__frames=[];
 new MutationObserver(()=>{
   const tiles=[...document.querySelectorAll('.return-tile')];
   window.__frames.push({t:performance.now(),ids:tiles.map(e=>+e.dataset.id)});
 }).observe(document,{childList:true,subtree:true});
 """)
 pg=c.new_page();pg.set_default_timeout(15000)
 errors=[]
 pg.on('pageerror',lambda e:errors.append(str(e)))
 cdp=c.new_cdp_session(pg)

 def touch(kind,x=0,y=0):
  cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if kind=='touchEnd' else [{'x':x,'y':y,'id':1}]})

 def drag(a,z,lift=38):
  touch('touchStart',a['x'],a['y'])
  for k in range(1,11):
   x=a['x']+(z['x']-a['x'])*k/10
   y=a['y']+(z['y']+lift-a['y'])*k/10
   touch('touchMove',x,y)
   pg.wait_for_timeout(25)
  touch('touchEnd')
  pg.wait_for_timeout(400)

 def center(sel):
  box=pg.locator(sel).bounding_box()
  assert box,sel
  return {'x':box['x']+box['width']/2,'y':box['y']+box['height']/2}

 def cell(r,col):
  return pg.evaluate("""([r,c])=>{
   const g=WordStacker.game;
   const n=g.board[r][c].length+WordStacker.pending.filter(p=>p.r===r&&p.c===c).length;
   return View.project(r,c,n?(n-1)*.26+.13:-.06);
  }""",[r,col])

 def rack(id):
  return center(f'.rack-tile[data-id="{id}"]')

 def put(letter,r,col):
  id=pg.evaluate("""l=>{const used=new Set(WordStacker.pending.map(p=>p.id));
   const g=WordStacker.game;return g.players[g.turn].rack.find(t=>t.l===l&&!used.has(t.id)).id;}""",letter)
  before=pg.evaluate("WordStacker.pending.length")
  drag(rack(id),cell(r,col))
  got=pg.evaluate("WordStacker.pending")
  assert len(got)==before+1 and any(p['id']==id and p['r']==r and p['c']==col for p in got),(letter,r,col,got,pg.locator('#toast').inner_text())
  return id

 def load(kind='word'):
  # Return home first so unloading cannot overwrite the fixture with an old game.
  if pg.evaluate("!!window.WordStacker && !!WordStacker.game"):
   pg.evaluate("document.querySelector('[data-do=menu]').click()")
   pg.locator('#modal [data-do=home]').click()
  pg.evaluate("""kind=>{
   const g=E.create({type:'local',mode:'standard',players:[{name:'Kyler'},{name:'Myleena'}]});
   g.first=false;
   const word=kind==='lone'?'A':'TO';
   [...word].forEach((l,i)=>g.board[7][7+i].push({id:200+i,l,p:1}));
   g.players[0].rack='DOXATES'.split('').map((l,i)=>({id:400+i,l}));
   localStorage.setItem('ws2-local',JSON.stringify({game:g,draft:[],handoff:false}));
   localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));
  }""",kind)
  pg.reload()
  pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  if not pg.evaluate("!!WordStacker.game"):pg.locator('#continue').tap()
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').tap()
  pg.evaluate("()=>{View.setFlat(true);View.reset(false);}")
  pg.wait_for_timeout(300)

 def assert_rejected(label):
  before=pg.evaluate("JSON.stringify(WordStacker.game)")
  preview=pg.locator('#preview').inner_text()
  disabled=pg.locator('#submit').is_disabled()
  assert disabled,(label,'Play button enabled',preview)
  # Even a forced submission must be rejected by the commit path.
  pg.locator('#submit').evaluate("el=>{el.disabled=false;el.click();}")
  pg.wait_for_timeout(200)
  after=pg.evaluate("JSON.stringify(WordStacker.game)")
  assert after==before,(label,'commit changed game')
  print(label,'=>',preview,flush=True)


 def wait_returns():
  pg.wait_for_function("!window.WordStacker.returning || WordStacker.returning.length===0")
  pg.wait_for_timeout(100)

 def clear_feedback():
  pg.evaluate("()=>{__vib=[];__sounds=[];__frames=[];}")

 def check_returns(label,ids):
  fly=pg.evaluate("()=>[...document.querySelectorAll('.return-tile')].map(e=>+e.dataset.id)")
  assert len(fly)<=1,(label,'multiple flying tiles',fly)
  if OUT and label=='Recall all':
   pg.wait_for_timeout(100)
   pg.screenshot(path=OUT+'/v231-return.png')
  wait_returns()
  pg.wait_for_timeout(150)
  data=pg.evaluate("()=>({v:__vib,s:__sounds,f:__frames,pending:WordStacker.pending})")
  assert data['pending']==[],(label,data)
  assert len(data['v'])==len(ids),(label,'vibrations',data)
  assert all(v['v']==8 for v in data['v']),(label,data['v'])
  assert len(data['s'])>=len(ids),(label,'sounds',data)
  starts=[x['ids'][0] for x in data['f'] if x['ids']]
  ordered=[]
  for i in starts:
   if not ordered or ordered[-1]!=i:ordered.append(i)
  assert all(len(x['ids'])<=1 for x in data['f']),(label,data['f'])
  assert ordered==ids,(label,'return order',ordered,ids)
  for id in ids:
   assert pg.locator(f'.rack-tile[data-id="{id}"]').is_enabled()
   assert 'returning' not in (pg.locator(f'.rack-tile[data-id="{id}"]').get_attribute('class') or '')
  print(label,'=> returned',ordered,'with sound and vibration',flush=True)

 def recall(check=False):
  ids=[p['id'] for p in sorted(pg.evaluate("WordStacker.pending"),key=lambda p:(p['r'],p['c']),reverse=True)]
  clear_feedback()
  pg.locator('#recall').tap()
  if check:check_returns('Recall all',ids)
  else:wait_returns()
  assert pg.evaluate("WordStacker.pending.length")==0

 try:
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  pg.evaluate("navigator.serviceWorker.ready.then(()=>true)")
  load()
  pg.wait_for_function("!!navigator.serviceWorker.controller")
  pg.locator('[data-do=menu]').first.tap()
  pg.locator('#modal [data-do=options]').tap()
  info=pg.locator('#version-info').inner_text()
  assert 'App: v'+EXPECT in info and 'Game rules engine: v'+EXPECT in info,info
  if OUT:pg.screenshot(path=OUT+'/v231-options.png')
  pg.locator('#modal [data-do=close]').tap()
  assets=pg.evaluate("""async()=>({
    scripts:[...document.scripts].map(s=>s.getAttribute('src')).filter(Boolean),
    caches:await caches.keys(),
    cached:(await (await caches.open('word-stacker-v'+WordStacker.version)).keys()).map(r=>r.url)
  })""")
  for name in ['engine','net','view','app']:
   assert f'./js/{name}.js?v={EXPECT}' in assets['scripts'],assets
   assert any(u.endswith(f'/js/{name}.js?v={EXPECT}') for u in assets['cached']),assets
  assert assets['caches']==['word-stacker-v'+EXPECT],assets['caches']
  print('versions and cache =>',info.replace('\n',' | '),assets['caches'],flush=True)

  for attempt in range(2):
   put('D',7,7)   # stacked on T
   put('A',6,7)   # empty square above
   put('X',7,9)   # empty square to the right
   assert_rejected('two directions, attempt '+str(attempt+1))
   recall(check=attempt==0)

  for attempt in range(2):
   put('A',7,7)
   put('S',7,8)
   assert_rejected('fully cover TO, attempt '+str(attempt+1))
   recall()

  # Tapping a pending tile returns only that tile.
  first=put('D',7,7)
  second=put('X',7,9)
  clear_feedback()
  q=cell(7,7);pg.touchscreen.tap(q['x'],q['y'])
  pg.wait_for_timeout(50)
  assert [p['id'] for p in pg.evaluate("WordStacker.pending")]==[second]
  # check_returns expects no pending tiles, so verify this single return directly.
  wait_returns()
  assert len(pg.evaluate("__vib"))==1 and len(pg.evaluate("__sounds"))>=1
  print('tap single tile => returned with sound and vibration',flush=True)

  clear_feedback()
  source=cell(7,9)
  target=center('.rack-tile[data-id="'+str(second)+'"]')
  drag(source,target)
  check_returns('drag single tile back',[second])

  for attempt in range(2):
   drag(rack(404),cell(7,7))
   assert pg.evaluate("WordStacker.pending.length")==0
   assert 'different letter' in pg.locator('#toast').inner_text()
   if attempt==0:
    put('D',7,7);recall()
  print('same letter => rejected before and after Recall',flush=True)

  # A saved invalid draft must also be rejected after reopening the game.
  pg.evaluate("document.querySelector('[data-do=menu]').click()")
  pg.locator('#modal [data-do=home]').click()
  pg.evaluate("""()=>{
   const saved=JSON.parse(localStorage.getItem('ws2-local'));
   saved.draft=[{id:400,r:7,c:7,l:'D'},{id:403,r:6,c:7,l:'A'},{id:402,r:7,c:9,l:'X'}];
   saved.handoff=false;
   localStorage.setItem('ws2-local',JSON.stringify(saved));
   localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));
  }""")
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  if not pg.evaluate("!!WordStacker.game"):pg.locator('#continue').tap()
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').tap()
  assert pg.evaluate("WordStacker.pending.length")==3
  assert_rejected('restored two-direction draft')
  recall()

  # Load a lone tile; covering it and adding O would otherwise make DO.
  load('lone')
  for attempt in range(2):
   put('D',7,7)
   put('O',7,8)
   assert_rejected('cover lone letter, attempt '+str(attempt+1))
   assert 'single letter' in pg.locator('#preview').inner_text()
   recall()

  # Positive control: a legal vertical move after Recall must really commit.
  load()
  put('D',7,7);recall()
  put('A',8,7)
  # T above A forms TA.
  assert pg.locator('#submit').is_enabled(),pg.locator('#preview').inner_text()
  recall()
  put('D',7,7)
  assert pg.locator('#submit').is_enabled(),pg.locator('#preview').inner_text()
  pg.locator('#submit').tap()
  pg.wait_for_function("WordStacker.game.history.length===1")
  result=pg.evaluate("""()=>({top:WordStacker.game.board[7][7].map(t=>t.l),
    words:WordStacker.game.history[0].words.map(w=>w.word),pending:WordStacker.pending.length})""")
  assert result=={'top':['T','D'],'words':['DO'],'pending':0},result
  print('legal stack after Recall => committed DO',flush=True)

  # Offline reload uses the same complete release.
  pg.wait_for_function("!WordStacker.animating")
  c.set_offline(True)
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate("[WordStacker.version,WordStacker.engineVersion]")==[EXPECT,EXPECT]
  c.set_offline(False)
  print('offline reload => matching versions',flush=True)
  assert not errors,errors
  print('PASS human-path tests',URL,flush=True)
 finally:
  if errors:print('ERRORS',errors)
  b.close()
