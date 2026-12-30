
"""Run: python tests/test_landscape.py [URL] [version] [screenshot directory]"""
import sys, os, json
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18766/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.3.2'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-shots'
os.makedirs(OUT,exist_ok=True)

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
   args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 c=b.new_context(viewport={'width':844,'height':390},is_mobile=True,has_touch=True,
                 service_workers='block',reduced_motion='reduce')
 c.add_init_script("localStorage.setItem('ws2-options',JSON.stringify({muted:true,flat:false}))")
 pg=c.new_page();pg.set_default_timeout(15000)
 errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
 try:
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate('WordStacker.version')==EXPECT
  pg.evaluate("""()=>{
   const g=E.create({type:'local',mode:'standard',players:[{name:'Kyler'},{name:'Myleena'}]});
   g.first=false;
   [...'CATS'].forEach((l,i)=>g.board[7][6+i].push({id:200+i,l,p:i%2}));
   [...'ONE'].forEach((l,i)=>g.board[8+i][9].push({id:210+i,l,p:(i+1)%2}));
   localStorage.setItem('ws2-local',JSON.stringify({game:g,draft:[],handoff:false}));
   localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));
  }""")
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  if not pg.evaluate('!!WordStacker.game'):pg.locator('#continue').click()
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').click()

  def check(w,h,safe=False):
   pg.wait_for_function("""()=>{const s=document.querySelector("#stage").getBoundingClientRect(),c=document.querySelector("#stage canvas");return Math.abs(c.width/c.height-s.width/s.height)<.02;}""",timeout=5000)

   d=pg.evaluate("""safe=>{
    const rect=e=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}};
    const q=s=>rect(document.querySelector(s));
    const canvas=document.querySelector('#stage canvas');
    return {game:q('#game'),stage:q('#stage'),canvas:rect(canvas),tray:q('.tray'),head:q('.game-head'),
      rack:[...document.querySelectorAll('.rack-tile')].map(rect),
      controls:['#recall','#submit','.shuffle','[data-do=menu]','.game-head [data-do=mute]','.game-head [data-do=fullscreen]'].map(s=>({s,...q(s)})),
      corners:[View.project(0,0,0),View.project(0,14,0),View.project(14,0,0),View.project(14,14,0)],
      buffer:[canvas.width,canvas.height],dpr:Math.min(devicePixelRatio,2),
      background:getComputedStyle(document.body).backgroundColor,
      gameBackground:getComputedStyle(document.querySelector('#game')).backgroundColor,
      theme:document.querySelector('meta[name=theme-color]').content,
      secondary:getComputedStyle(document.querySelector('.side-extra')).display,
      turn:q('#turn'),preview:q('.preview-row')};
   }""",safe)
   msg=json.dumps({'size':[w,h],'safe':safe,'data':d})
   for name in ['game','stage','canvas']:
    r=d[name]
    assert abs(r['l'])<=1 and abs(r['r']-w)<=1,(name,msg)
   tray=d['tray']
   assert abs(tray['l'])<=1 and abs(tray['r']-w)<=1 and abs(tray['b']-h)<=1,msg
   assert abs(d['stage']['b']-tray['t'])<=1,msg
   assert abs(d['canvas']['h']-d['stage']['h'])<=1,msg
   assert abs(d['buffer'][0]/d['buffer'][1]-d['stage']['w']/d['stage']['h'])<.02,msg
   assert d['background']=='rgb(11, 37, 112)' and d['gameBackground']==d['background'],msg
   assert d['theme']=='#0b2570',msg
   assert d['secondary']=='none',msg
   assert d['turn']['w']>0 and d['turn']['h']>0,msg
   left=44 if safe else 0;right=47 if safe else 0;top=20 if safe else 0;bottom=21 if safe else 0
   for r in d['rack']+d['controls']:
    assert r['w']>0 and r['h']>0,msg
    assert r['l']>=left-1 and r['r']<=w-right+1 and r['t']>=top-1 and r['b']<=h-bottom+1,msg
   for r in d['rack']:assert r['w']>=30 and r['h']>=40,msg
   items=d['rack']+d['controls'][0:3]
   for i,a in enumerate(items):
    for z in items[i+1:]:
     assert not(min(a['r'],z['r'])-max(a['l'],z['l'])>1 and min(a['b'],z['b'])-max(a['t'],z['t'])>1),('overlap',msg)
   return d

  sizes=[(844,390),(932,430),(1080,412),(2400,1080),(1200,540),(640,360),(740,400)]
  for w,h in sizes:
   pg.set_viewport_size({'width':w,'height':h})
   for safe in ([False,True] if w<=1200 else [False]):
    pg.evaluate("""safe=>{
     const s=document.documentElement.style;
     const vals=safe?{top:20,right:47,bottom:21,left:44}:{top:0,right:0,bottom:0,left:0};
     for(const [k,v] of Object.entries(vals)){
      if(safe)s.setProperty('--'+k,v+'px');else s.removeProperty('--'+k);
     }
    }""",safe)
    pg.wait_for_timeout(550 if safe or w==844 else 250)
    if h<=540:
     d=check(w,h,safe)
     print(w,h,'safe' if safe else 'normal','stage',[round(d['stage'][k]) for k in ['w','h']],
           'header',round(d['head']['h']),'tray',round(d['tray']['h']),
           'board y',[round(d['corners'][0]['y']),round(d['corners'][2]['y'])],flush=True)
    else:
     d=pg.evaluate("""()=>{const c=document.querySelector('#stage canvas').getBoundingClientRect();
       return {left:c.left,width:c.width,right:c.right,height:c.height,game:document.querySelector('#game').getBoundingClientRect().width}}""")
     assert abs(d['game']-w)<=1,d
     print(w,h,'desktop-equivalent',d,flush=True)
    if not safe and (w,h)==(844,390):pg.screenshot(path=OUT+'/v232-game-landscape.png')
    if safe and (w,h)==(932,430):pg.screenshot(path=OUT+'/v232-game-landscape-safe.png')

  pg.set_viewport_size({'width':844,'height':390})
  pg.evaluate("()=>{for(const k of ['top','right','bottom','left'])document.documentElement.style.removeProperty('--'+k)}")
  pg.wait_for_timeout(300)
  pg.locator('[data-do=menu]').click()
  for a in ['hint','swap','pass','rules','controls']:
   assert pg.locator('#modal [data-do='+a+']').is_visible(),a
  pg.screenshot(path=OUT+'/v232-game-landscape-menu.png')
  pg.locator('#modal .modal-head [data-do=close]').click()

  pg.set_viewport_size({'width':390,'height':844});pg.wait_for_timeout(550)
  portrait=pg.evaluate("""()=>{const s=document.querySelector('#stage').getBoundingClientRect(),c=document.querySelector('#stage canvas').getBoundingClientRect();
   return [s.left,s.width,c.width,s.height,c.height]}""")
  assert abs(portrait[0])<1 and abs(portrait[1]-390)<1 and abs(portrait[1]-portrait[2])<1 and abs(portrait[3]-portrait[4])<1,portrait
  pg.set_viewport_size({'width':844,'height':390});pg.wait_for_timeout(550)
  check(844,390)

  pg.locator('.game-head [data-do=fullscreen]').click()
  pg.wait_for_timeout(600)
  entered=pg.evaluate('!!document.fullscreenElement')
  assert entered,'fullscreen did not open'
  check(pg.viewport_size['width'],pg.viewport_size['height'])
  pg.locator('.game-head [data-do=fullscreen]').click()
  pg.wait_for_timeout(600)
  assert not pg.evaluate('!!document.fullscreenElement')
  check(844,390)

  # Drag a rack tile onto the board in landscape.
  tile=pg.locator('.rack-tile').first
  r=tile.bounding_box()
  target=pg.evaluate("""()=>{return View.project(7,10,-.06)}""")
  cdp=c.new_cdp_session(pg)
  def touch(kind,x=0,y=0):
   cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if kind=='touchEnd' else [{'x':x,'y':y,'id':1}]})
  x=r['x']+r['width']/2;y=r['y']+r['height']/2
  touch('touchStart',x,y)
  for k in range(1,11):
   touch('touchMove',x+(target['x']-x)*k/10,y+(target['y']+38-y)*k/10)
   pg.wait_for_timeout(25)
  touch('touchEnd');pg.wait_for_timeout(300)
  assert pg.evaluate('WordStacker.pending.length')==1,pg.locator('#toast').inner_text()
  pg.locator('#recall').tap()
  pg.wait_for_timeout(700)
  assert pg.evaluate('WordStacker.pending.length')==0
  pg.evaluate("()=>{View.setFlat(true);View.reset(false)}")
  pg.wait_for_timeout(300)
  check(844,390)
  assert not errors,errors
  print('PASS landscape, safe areas, rotation, fullscreen and drag',URL,flush=True)
 finally:
  if errors:print('ERRORS',errors)
  b.close()
