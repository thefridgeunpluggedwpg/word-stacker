"""Run: python tests/test_game_over.py [URL] [version] [screenshot directory]"""
import sys, os, re
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18766/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.3.3'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-shots'
os.makedirs(OUT,exist_ok=True)

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
   args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,
                 service_workers='block',reduced_motion='reduce')
 c.add_init_script("""Object.defineProperty(navigator,'share',{value:async data=>{window.sharedScore=data;}});""")
 c.route(re.compile(r'.*/js/net\.js(?:\?.*)?$'),lambda route:route.fulfill(status=200,content_type='text/javascript',
   body="""window.Net={load:async(c)=>{const r=JSON.parse(localStorage.getItem('ws2-rooms')||'[]').find(x=>x.code===c);return r?r.game:null;},guest:async()=>null,exists:async()=>false,
   save:async(c,g)=>g,watch(){},closeLive(){},newer:(a,b)=>b||a};"""))
 pg=c.new_page();pg.set_default_timeout(10000)
 errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))

 def start(mode='local',players=2):
  pg.set_viewport_size({'width':390,'height':844})
  pg.evaluate("""([mode,n])=>{
   localStorage.clear();
   const names=['Kyler','Myleena','Alex','Jordan'].slice(0,n);
   const g=E.create({type:mode,mode:'standard',players:names.map((name,i)=>({name,ai:mode==='ai'&&i===1,token:'t'+i}))});
   g.first=false;g.scoreless=Math.max(6,n*2)-1;
   [...'CATS'].forEach((l,i)=>g.board[7][6+i].push({id:200+i,l,p:i%2}));
   g.players.forEach((p,i)=>p.score=128-i*27);
   g.history=[{type:'play',player:0,score:24,at:Date.now(),cells:[],words:[{word:'CATS'}]}];
   if(mode==='online'){
    localStorage.setItem('ws2-rooms',JSON.stringify([{code:'ABC234',game:g,draft:[],index:0,token:'t0'}]));
    localStorage.setItem('ws2-active',JSON.stringify({kind:'online',code:'ABC234'}));
   }else{
    localStorage.setItem('ws2-local',JSON.stringify({game:g,draft:[],handoff:false}));
    localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));
   }
   localStorage.setItem('ws2-options',JSON.stringify({muted:true,flat:true}));
  }""",[mode,players])
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  if not pg.evaluate('!!WordStacker.game'):
   if mode=='online':pg.locator('[data-room=ABC234]').click()
   else:pg.locator('#continue').click()
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').click()

 def menu():
  pg.locator('[data-do=menu]').click()
  pg.locator('#modal[open]').wait_for()

 def close():
  pg.locator('#modal .modal-head [data-do=close]').click()

 def finish():
  menu()
  assert pg.locator('#modal [data-do=home]').inner_text()=='Save and go to main menu'
  close()
  pg.locator('#pass').click()
  pg.locator('#confirm-action').click()
  pg.locator('#modal[open][data-kind=result]').wait_for()
  assert pg.evaluate('!!WordStacker.game.ended')

 def visible(sel):
  loc=pg.locator(sel)
  assert loc.is_visible(),sel
  r=loc.bounding_box();v=pg.viewport_size
  assert r['x']>=-1 and r['y']>=-1 and r['x']+r['width']<=v['width']+1 and r['y']+r['height']<=v['height']+1,(sel,v,r)
  hit=loc.evaluate("""e=>{const r=e.getBoundingClientRect();const x=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return x===e||e.contains(x)}""")
  assert hit,(sel,'covered',v,r)
  return r

 def layout(label):
  pg.wait_for_timeout(150)
  buttons=pg.locator('#modal .end-actions button')
  assert buttons.all_inner_texts()==['Exit to menu','Rematch','Share score','View board'],buttons.all_inner_texts()
  rects=[visible('#modal .end-actions [data-do='+a+']') for a in ['home','rematch','share-score','close']]
  for i,a in enumerate(rects):
   for z in rects[i+1:]:
    dx=max(z['x']-(a['x']+a['width']),a['x']-(z['x']+z['width']),0)
    dy=max(z['y']-(a['y']+a['height']),a['y']-(z['y']+z['height']),0)
    assert max(dx,dy)>=12,(label,a,z)
  overflow=pg.locator('#modal').evaluate('e=>e.scrollHeight-e.clientHeight')
  assert overflow<=2,(label,'dialog overflow',pg.viewport_size,overflow)

 def home():
  pg.locator('#home').wait_for(state='visible')
  assert not pg.locator('#modal').is_visible()
  assert not pg.evaluate('!!WordStacker.game')

 try:
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate('WordStacker.version')==EXPECT
  start('local');finish()
  for w,h in [(390,844),(320,568),(844,390),(640,360),(1366,768)]:
   pg.set_viewport_size({'width':w,'height':h})
   layout('2 players')
   if (w,h)==(390,844):pg.screenshot(path=OUT+'/v233-game-over.png')
   if (w,h)==(844,390):pg.screenshot(path=OUT+'/v233-game-over-landscape.png')
  pg.set_viewport_size({'width':390,'height':844})
  pg.locator('#modal [data-do=share-score]').click()
  assert 'Kyler: 128' in pg.evaluate('window.sharedScore.text')

  pg.locator('#modal .end-view').click()
  for w,h in [(390,844),(320,568),(844,390),(640,360),(1366,768)]:
   pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(150)
   visible('#finished-bar [data-do=home]')
   visible('#finished-bar [data-do=result]')
   if (w,h)==(390,844):pg.screenshot(path=OUT+'/v233-finished-board.png')
   if (w,h)==(844,390):pg.screenshot(path=OUT+'/v233-finished-board-landscape.png')
  pg.set_viewport_size({'width':390,'height':844})

  menu()
  assert pg.locator('#modal [data-do=home]').inner_text()=='Exit to menu'
  assert 'Save and' not in pg.locator('#modal').inner_text()
  pg.screenshot(path=OUT+'/v233-finished-menu.png')
  pg.locator('#modal [data-do=history]').click()
  visible('#modal .finished-modal-exit button')
  pg.locator('#modal .finished-modal-exit button').click();home()

  start('online');finish();close()
  visible('#finished-bar [data-do=home]')
  menu();pg.locator('#modal [data-do=room]').click()
  visible('#modal .finished-modal-exit button');close()
  menu();assert pg.locator('#modal [data-do=home]').inner_text()=='Exit to menu'
  pg.locator('#modal [data-do=home]').click();home()
  pg.locator('[data-room=ABC234]').click()
  visible('#finished-bar [data-do=home]')
  pg.locator('#finished-bar [data-do=home]').click();home()

  start('ai');finish()
  pg.locator('#modal .end-actions [data-do=home]').click();home()

  start('local',4);finish()
  for w,h in [(390,844),(320,568),(844,390)]:
   pg.set_viewport_size({'width':w,'height':h});layout('4 players')
  pg.set_viewport_size({'width':390,'height':844})
  pg.locator('#modal [data-do=rematch]').click()
  pg.wait_for_function('WordStacker.game&&!WordStacker.game.ended')
  assert not pg.locator('#finished-bar').is_visible()
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').click()
  assert pg.locator('.rack-tile').count()==7
  menu();assert pg.locator('#modal [data-do=home]').inner_text()=='Save and go to main menu'
  pg.locator('#modal [data-do=home]').click();home()

  assert not errors,errors
  print('PASS game over, exit, view board, sharing and rematch',URL,flush=True)
 except Exception:
  pg.screenshot(path=OUT+'/v233-failure.png')
  raise
 finally:
  if errors:print('ERRORS',errors)
  b.close()
