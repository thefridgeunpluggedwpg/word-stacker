
"""Run: python tests/test_home_cards.py [URL] [version] [screenshot directory]"""
import re, sys, os
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18766/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.3.2'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-shots'
os.makedirs(OUT,exist_ok=True)

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
   args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,
                 service_workers='block',reduced_motion='reduce',device_scale_factor=1)
 c.add_init_script("""if(!localStorage.getItem('ws2-options'))
 localStorage.setItem('ws2-options',JSON.stringify({muted:true,flat:true}));""")
 pg=c.new_page();pg.set_default_timeout(15000)
 errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
 cdp=c.new_cdp_session(pg)

 def touch(kind,x=0,y=0):
  cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':[] if kind=='touchEnd' else [{'x':x,'y':y,'id':1}]})

 def center(sel):
  pg.locator(sel).scroll_into_view_if_needed()
  r=pg.locator(sel).bounding_box()
  return r['x']+r['width']/2,r['y']+r['height']/2

 def controls(scope):
  result=pg.evaluate("""scope=>{
   const root=document.querySelector(scope),tools=root.querySelector('.toolset');
   const rect=e=>{const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height}};
   const buttons=[...tools.querySelectorAll('button')].map(rect);
   const header=tools.closest('header,.modal-head');
   const overlaps=[];
   const candidates=[...header.querySelectorAll('button,h2,.maker,.player,.mini-logo')];
   for(const t of tools.querySelectorAll('button'))for(const e of candidates){
    if(e===t||t.contains(e)||e.contains(t)||!e.getClientRects().length)continue;
    const a=rect(t),b=rect(e);
    if(b.w&&b.h&&Math.min(a.r,b.r)-Math.max(a.l,b.l)>1&&Math.min(a.b,b.b)-Math.max(a.t,b.t)>1)
      overlaps.push(e.className||e.tagName);
   }
   return {buttons,header:rect(header),overlaps,width:innerWidth,
     style:[getComputedStyle(tools.querySelector('button')).backgroundImage,getComputedStyle(tools.querySelector('button')).borderRadius]};
  }""",scope)
  label=(scope,pg.viewport_size,result)
  assert not result['overlaps'],label
  right=result['buttons'][-1]['r']
  if scope=='#modal':
   right=pg.locator('#modal .modal-head [data-do=close]').bounding_box()
   right=right['x']+right['width']
  edge=result['header']['r'] if scope=='#modal' else result['width']
  if scope!='#modal':
   edge-=pg.evaluate("parseFloat(document.documentElement.style.getPropertyValue('--right'))||0")
  assert 0<=edge-right<=34,label
  for btn in result['buttons']:
   assert btn['l']>=0 and btn['r']<=result['width'] and btn['t']>=0,label
   assert btn['l']>result['width']*.45,label
  return result

 try:
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate('WordStacker.version')==EXPECT
  assert pg.locator('.room-empty').is_visible()
  pg.locator('#saved-games').scroll_into_view_if_needed()
  pg.screenshot(path=OUT+'/v232-home-empty.png')

  # Only local browser fixtures; finished and waiting games avoid writing online rooms.
  pg.evaluate("""()=>{
   const now=Date.now();
   const make=(code,name,index,kind,age)=>{
    const g=E.create({type:'online',mode:'standard',players:[{name:'Kyler',token:'a'},{name,token:index===1?'b':undefined}].map((p,i)=>index===1?{name:i===0?name:'Kyler'}:p)});
    g.first=false;
    [...'CATS'].forEach((l,i)=>g.board[7][6+i].push({id:200+i,l,p:i%2}));
    [...'ONE'].forEach((l,i)=>g.board[8+i][9].push({id:210+i,l,p:(i+1)%2}));
    g.players[index].score=48;g.players[1-index].score=36;
    g.turn=kind==='theirs'?1-index:index;
    g.updated=now-age*60000;g.history=[{type:'play',player:0,score:8,at:g.updated,cells:[],words:[]}];
    if(kind==='waiting'){g.waiting=true;g.board=Array.from({length:15},()=>Array.from({length:15},()=>[]));g.history=[];g.players.forEach(p=>p.score=0);}
    if(kind==='finished'){g.ended=true;g.winners=[index];}
    return {code,game:g,draft:[],index,token:'fixture'};
   };
   const rooms=[make('ABC234','Myleena',0,'mine',5),make('DEF567','Friend',1,'theirs',90),
                make('GHJ892','Friend',0,'waiting',180),make('KLM345','Alex',0,'finished',3000)];
   localStorage.setItem('ws2-rooms',JSON.stringify(rooms));
   localStorage.setItem('ws2-stats',JSON.stringify({games:2,best:111}));
  }""")
  # Keep these browser-local fixtures independent of the public relay.
  mock=pg.evaluate("""()=>true""")
  c.route(re.compile(r'.*/js/net\.js(?:\?.*)?$'),lambda route:route.fulfill(status=200,content_type='text/javascript',
    body="window.Net={load:async()=>null,guest:async()=>null,save:async(c,g)=>g,watch(){},closeLive(){},newer:(a,b)=>b||a};"))
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.locator('.room-entry').count()==4
  texts=pg.locator('.room-entry').all_inner_texts()
  assert 'Myleena' in texts[0] and 'Your turn' in texts[0],texts
  assert 'Their turn' in texts[1],texts
  assert 'Waiting for opponent' in texts[2] and 'GHJ892' in texts[2],texts
  assert 'Finished' in texts[3],texts

  sizes=[(390,844),(320,640),(844,390),(768,1024),(1024,768),(1366,768)]
  styles=[]
  for w,h in sizes:
   pg.set_viewport_size({'width':w,'height':h})
   pg.evaluate("document.querySelector('#home').scrollTop=0")
   pg.wait_for_timeout(120)
   styles.append(controls('#home'))
   overflow=pg.evaluate("""()=>[...document.querySelectorAll('.room-entry')].some(e=>{
     const r=e.getBoundingClientRect();return r.left<0||r.right>innerWidth+1||e.scrollWidth>e.clientWidth+1;
   })||document.querySelector('#home').scrollWidth>innerWidth+1""")
   assert not overflow,('home overflow',w,h)
   pg.locator('#home [data-do=options]').click()
   # Home options is a link; ensure dialog opened.
   styles.append(controls('#modal'))
   pg.locator('#modal [data-do=close]').click()

  pg.set_viewport_size({'width':390,'height':844})
  pg.locator('#saved-games').scroll_into_view_if_needed()
  pg.evaluate("()=>{document.querySelector('#home').scrollTop+=document.querySelector('#saved-games').getBoundingClientRect().top-64}")
  pg.screenshot(path=OUT+'/v232-home-online.png')

  # Sticky placement isn't required, but capture the home header and cards together.
  pg.set_viewport_size({'width':390,'height':844})

  # Long press, cancel, then swipe and confirm.
  x,y=center('[data-room=KLM345]')
  touch('touchStart',x,y);pg.wait_for_timeout(750);touch('touchEnd');pg.wait_for_timeout(150)
  assert pg.locator('#modal').is_visible()
  assert pg.locator('#modal-title').inner_text()=='Remove saved game?'
  pg.locator('#modal-body [data-do=close]').tap()
  assert pg.locator('.room-entry').count()==4

  for code in ['KLM345','GHJ892','DEF567','ABC234']:
   x,y=center('[data-room='+code+']')
   touch('touchStart',x+90,y)
   for k in range(1,7):
    touch('touchMove',x+90-k*20,y);pg.wait_for_timeout(25)
   touch('touchEnd');pg.wait_for_timeout(150)
   assert pg.locator('#modal').is_visible(),code
   assert pg.locator('#modal-title').inner_text()=='Remove saved game?'
   if code=='ABC234':
    pg.locator('#modal-body [data-do=close]').tap()
   else:
    pg.wait_for_timeout(200)
    pg.locator('#confirm-action').tap()
    pg.wait_for_timeout(200)
  assert pg.locator('.room-entry').count()==1
  assert pg.evaluate("JSON.parse(localStorage.getItem('ws2-rooms')).length")==1

  pg.locator('[data-room=ABC234]').tap()
  pg.locator('#game').wait_for(state='visible')
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').tap()

  for w,h in sizes:
   pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(200)
   styles.append(controls('#game'))
   pg.locator('[data-do=menu]').click()
   styles.append(controls('#modal'))
   if (w,h)==(390,844):pg.screenshot(path=OUT+'/v232-game-menu.png')
   pg.locator('#modal .modal-head [data-do=close]').click()
   if (w,h)==(390,844):pg.screenshot(path=OUT+'/v232-game.png')
   if (w,h)==(844,390):pg.screenshot(path=OUT+'/v232-game-landscape.png')

  assert len(set(tuple(s['style']) for s in styles))==1,[s['style'] for s in styles]
  dims=set((round(s['buttons'][0]['w']),round(s['buttons'][0]['h'])) for s in styles)
  print('button sizes',dims,flush=True)

  pg.set_viewport_size({'width':390,'height':844})
  pg.evaluate("""()=>{const r=document.documentElement.style;r.setProperty('--top','30px');r.setProperty('--right','24px');}""")
  pg.wait_for_timeout(150)
  pg.wait_for_timeout(700)
  safe=controls('#game')
  assert safe['buttons'][-1]['r']<=390-24 and safe['buttons'][0]['t']>=30,safe

  pg.locator('[data-do=menu]').click()
  pg.locator('#modal [data-do=home]').click()
  pg.evaluate("document.querySelector('#home').scrollTop=0")
  pg.wait_for_timeout(150)
  safe=controls('#home')
  assert safe['buttons'][-1]['r']<=390-24 and safe['buttons'][0]['t']>=30,safe
  pg.evaluate("""()=>{const r=document.documentElement.style;r.removeProperty('--top');r.removeProperty('--right');}""")
  pg.locator('[data-room=ABC234]').focus()
  pg.keyboard.press('Delete')
  pg.locator('#confirm-action').click()
  assert pg.locator('.room-empty').is_visible()
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.locator('.room-empty').is_visible()
  pg.evaluate("document.querySelector('#home').scrollTop=0")
  pg.screenshot(path=OUT+'/v232-home-top.png')
  assert not errors,errors
  print('PASS home cards, removal, and utility controls',URL,flush=True)
 finally:
  if errors:print('ERRORS',errors)
  b.close()
