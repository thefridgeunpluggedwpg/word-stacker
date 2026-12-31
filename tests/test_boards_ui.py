"""Run: python tests/test_boards_ui.py [URL] [version] [screenshot directory] [real]"""
import sys, os, json
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18766/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.4.0'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-shots'
REAL=len(sys.argv)>4 and sys.argv[4]=='real'
os.makedirs(OUT,exist_ok=True)

with sync_playwright() as p:
 args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']
 browsers=[p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=args) for _ in range(2)]
 errors=[]
 def page(i):
  c=browsers[i].new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block',reduced_motion='reduce')
  c.add_init_script("""localStorage.setItem('ws2-options',JSON.stringify({muted:true,flat:true}));""")
  pg=c.new_page();pg.set_default_timeout(30000)
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate('WordStacker.version')==EXPECT
  return pg
 def close(pg):
  if pg.locator('#modal[open]').count():
   pg.locator('#modal .modal-head [data-do=close]').tap()
 def home(pg):
  close(pg)
  pg.locator('[data-do=menu]').tap()
  pg.locator('#modal [data-do=home]').tap()
  pg.locator('#home').wait_for(state='visible')
 def ready(pg):
  pg.locator('#game').wait_for(state='visible')
  pg.wait_for_timeout(300)
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').tap()
 def layout(pg):
  return pg.evaluate("""()=>({mode:WordStacker.game.boardMode??'legacy',seed:WordStacker.game.boardSeed??null,
   engine:E.layoutFor(WordStacker.game),view:View.boardLayout()})""")
 def check(pg):
  pg.wait_for_function('WordStacker.game&&JSON.stringify(View.boardLayout())===JSON.stringify(E.layoutFor(WordStacker.game))')
  return layout(pg)
 def load(pg,g,kind='local',code=None,index=0):
  pg.evaluate("""([g,kind,code,index])=>{
   sessionStorage.setItem('board-fixture',JSON.stringify({g,kind,code,index}));
  }""",[g,kind,code,index])
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  ready(pg);return check(pg)
 FIXTURE="""(()=>{const raw=sessionStorage.getItem('board-fixture');if(!raw)return;sessionStorage.removeItem('board-fixture');
 const {g,kind,code,index}=JSON.parse(raw);
 if(kind==='local'){localStorage.setItem('ws2-local',JSON.stringify({game:g,draft:[],handoff:false}));localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));}
 else{localStorage.setItem('ws2-rooms',JSON.stringify([{code,game:g,draft:[],index,token:index===0?'ta':'tb'}]));localStorage.setItem('ws2-active',JSON.stringify({kind:'online',code}));}
 })();"""
 try:
  a=page(0);b=page(1)
  previous={}
  for entry,mode in [('new-ai','pinwheel'),('new-local','random'),('new-local','random')]:
   a.locator(f'#home [data-do={entry}]').tap()
   a.locator(f'.board-option:has(input[value={mode}])').tap()
   assert a.locator('input[name=setup-board]:checked').input_value()==mode
   if mode=='random' and not previous.get('shot'):
    a.screenshot(path=OUT+'/board-setup.png');previous['shot']=True
   a.locator('#start-local').tap();ready(a)
   l=check(a);assert l['mode']==mode,l
   if mode=='pinwheel':
    a.wait_for_timeout(500);a.screenshot(path=OUT+'/standard-board.png')
   else:
    assert l['seed'] is not None
    assert l['seed']!=previous.get('seed')
    previous['seed']=l['seed']
   home(a)
  print('PASS local board selection',flush=True)

  # Two browsers open the same saved online game after a seeded online move.
  for pg in [a,b]:pg.add_init_script(FIXTURE)
  if REAL:
   a.locator('#home [data-do=online]').first.tap()
   a.locator('#online-name').fill('Board test A')
   a.locator('.board-option:has(input[value=random])').tap()
   a.locator('#create-room').tap()
   a.locator('.room-code').wait_for(state='visible',timeout=60000)
   code=a.locator('.room-code').inner_text().strip()
   close(a)
   b.locator('#home [data-do=online]').first.tap()
   b.locator('#online-name').fill('Board test B')
   b.locator('#join-code').fill(code)
   b.locator('#join-room').tap()
   ready(b)
   a.wait_for_function('WordStacker.game&&!WordStacker.game.waiting',timeout=60000)
   la,lb=check(a),check(b)
   assert la['mode']=='random' and la==lb,(la,lb)
   a.wait_for_timeout(600);b.wait_for_timeout(600)
   a.screenshot(path=OUT+'/random-board-a.png')
   b.screenshot(path=OUT+'/random-board-b.png')
   print('PASS two browsers created and joined the same random board',code,la['seed'],flush=True)

   # Play a pass from the first player; the other browser must keep the board.
   a.locator('#pass').tap();a.locator('#confirm-action').tap()
   b.wait_for_function('WordStacker.game.history.length>=1',timeout=60000)
   assert check(b)==la
   b.reload();b.wait_for_function('document.documentElement.dataset.ready==="true"')
   ready(b);assert check(b)==la
   print('PASS same random board after synced turn and reload',flush=True)

  games=a.evaluate("""()=>{
   const out={};
   for(const mode of ['pinwheel','random','legacy']){
    const g=E.create({type:'local',mode:'standard',boardMode:mode==='legacy'?'pinwheel':mode,players:[{name:'Kyler'},{name:'Myleena'}]});
    if(mode==='legacy')delete g.boardMode;
    const all=[...g.players[0].rack,...g.players[1].rack,...g.bag];
    g.players[0].rack=[...'AEC_IPT'].map(l=>all.splice(all.findIndex(t=>t.l===l),1)[0]);
    g.players[1].rack=all.splice(0,7);g.bag=all;out[mode]=g;
   }return out;
  }""")
  for mode,g in games.items():
   l=load(a,g)
   assert l['mode']==mode
   values=a.locator('#rack .rack-tile').evaluate_all("""els=>els.map(e=>e.querySelector('.face b').textContent+':'+e.querySelector('.face small').textContent)""")
   assert values==['A:0','E:0','C:4','★:5','I:2','P:4','T:2'],values
   if mode=='random':
    a.wait_for_timeout(500);a.screenshot(path=OUT+'/random-board-tiles.png')
    # Put C, blank (A), T across the centre and compare the visible preview.
    a.evaluate('View.reset(false)')
    for i,letter in enumerate(['C','_','T']):
     t=next(t for t in g['players'][0]['rack'] if t['l']==letter)
     a.locator(f'#rack .rack-tile[data-id="{t["id"]}"]').tap()
     q=a.evaluate('([r,c])=>View.project(r,c,-.06)',[7,6+i])
     a.wait_for_timeout(250)
     a.touchscreen.tap(q['x'],q['y'])
     a.wait_for_timeout(350)
     if letter=='_':
      a.locator('#modal[open][data-kind=blank]').wait_for(state='visible')
      assert '5 points' in a.locator('#modal').inner_text()
      a.locator('#modal [data-letter=A]').tap()
     a.wait_for_function('id=>WordStacker.pending.some(p=>p.id===id)',arg=t['id'])
    expected=a.evaluate('E.validate(WordStacker.game,WordStacker.pending).total')
    actual=a.locator('#submit').inner_text()
    assert actual.strip()==f'Play +{expected}',(actual,expected)
    a.wait_for_timeout(800)
    a.screenshot(path=OUT+'/random-board-preview.png')
    a.locator('[data-do=menu]').tap();a.locator('#modal [data-do=rules]').tap()
    rules=a.locator('#modal').inner_text()
    assert '4× letter' in rules and '132 tiles' in rules and 'flat 5 points' in rules
    a.locator('.tile-values').scroll_into_view_if_needed()
    a.screenshot(path=OUT+'/random-board-rules.png')
    close(a)
  print('PASS standard, random and legacy rendering, zero-point faces, blank preview and rules',flush=True)
  assert not errors,errors
 except Exception:
  if 'a' in locals():
   a.screenshot(path=OUT+'/failure.png')
   print('DEBUG',a.evaluate("()=>({pending:WordStacker.pending,modal:document.querySelector('#modal').open,kind:document.querySelector('#modal').dataset.kind,text:document.body.innerText.slice(-1500)})"),flush=True)
  raise
 finally:
  for br in browsers:br.close()
