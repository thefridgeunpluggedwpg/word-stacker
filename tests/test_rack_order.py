"""Run: python tests/test_rack_order.py [URL] [version] [screenshot directory] [real]"""
import sys, os, re, copy, random, json
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18766/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.3.5'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-shots'
REAL=len(sys.argv)>4 and sys.argv[4]=='real'
os.makedirs(OUT,exist_ok=True)
CODE=''.join(random.choice('ABCDEFGHJKLMNPQRSTUVWXYZ23456789') for _ in range(6))
remote={'state':None,'writes':0}

MOCK=r"""
(() => {
 let watcher=null,last='';
 const poll=async()=>{
  if(!watcher)return;
  const s=await window.bridgeLoad(),key=JSON.stringify(s);
  if(s&&key!==last&&watcher){last=key;watcher(s,null);}
 };
 window.Net={
  load:async()=>await window.bridgeLoad(),
  save:async(c,g)=>await window.bridgeSave(g),
  claim:async()=>{},guest:async()=>null,exists:async()=>true,
  watch:(c,cb)=>{watcher=cb;last='';setTimeout(poll,0);},
  closeLive(){watcher=null;},
  newer:(a,b)=>{
   if(!a)return b;if(!b)return a;
   if((a.rev||0)!==(b.rev||0))return (a.rev||0)>(b.rev||0)?a:b;
   return (a.writeId||'')>=(b.writeId||'')?a:b;
  }
 };
 setInterval(poll,150);
})();
"""

with sync_playwright() as p:
 args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']
 browsers=[p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=args) for _ in range(2)]
 errors=[]

 def save_remote(g):
  remote['writes']+=1
  g=copy.deepcopy(g);g['writeId']='%08d'%remote['writes']
  remote['state']=g
  return g

 def page(c):
  pg=c.new_page();pg.set_default_timeout(20000)
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate('WordStacker.version')==EXPECT
  return pg

 def context(n,state=None):
  c=browsers[n].new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,
   device_scale_factor=1,service_workers='block',storage_state=state)
  c.add_init_script("""if(!localStorage.getItem('ws2-options'))
   localStorage.setItem('ws2-options',JSON.stringify({muted:true,flat:true}));""")
  if not REAL:
   c.expose_function('bridgeLoad',lambda:remote['state'])
   c.expose_function('bridgeSave',save_remote)
   c.route(re.compile(r'.*/js/net\.js(?:\?.*)?$'),lambda route:route.fulfill(status=200,content_type='text/javascript',body=MOCK))
  return c,page(c)

 def order(pg):
  return pg.locator('#rack .rack-tile').evaluate_all("els=>els.map(e=>Number(e.dataset.id))")

 def rack(pg,i):
  return pg.evaluate("i=>WordStacker.game.players[i].rack.map(t=>t.id)",i)

 def settled(pg):
  pg.wait_for_function('WordStacker.game&&!WordStacker.busy&&!WordStacker.animating')
  if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').tap()

 def revision(pg,rev):
  pg.wait_for_function('r=>WordStacker.game&&WordStacker.game.rev>=r&&!WordStacker.busy',arg=rev,timeout=45000)
  settled(pg)

 def arrange(pg):
  before=order(pg)
  first=pg.locator('#rack .rack-tile').first.bounding_box()
  last=pg.locator('#rack .rack-tile').last.bounding_box()
  x=first['x']+first['width']/2;y=first['y']+first['height']/2
  tx=last['x']+last['width']-3
  pg.mouse.move(x,y);pg.mouse.down()
  for i in range(1,13):
   pg.mouse.move(x+(tx-x)*i/12,y);pg.wait_for_timeout(20)
  pg.mouse.up();pg.wait_for_timeout(250)
  after=order(pg)
  assert after==before[1:]+before[:1],(before,after)
  return after

 def place(pg,tid,r,c,letter=None):
  pg.evaluate('View.reset(false)')
  pg.locator('#rack .rack-tile[data-id="%s"]'%tid).tap()
  q=pg.evaluate('([r,c])=>View.project(r,c,-.06)',[r,c])
  pg.touchscreen.tap(q['x'],q['y'])
  if letter:pg.locator('#modal [data-letter="%s"]'%letter).tap()
  pg.wait_for_function('id=>WordStacker.pending.some(p=>p.id===id)',arg=tid)

 def merged(old,new):
  fresh=[i for i in new if i not in old];out=[]
  for i in old:
   if i in new:out.append(i)
   elif fresh:out.append(fresh.pop(0))
  return out+fresh

 def pass_turn(pg):
  settled(pg)
  rev=pg.evaluate('WordStacker.game.rev')
  pg.locator('#pass').tap();pg.locator('#confirm-action').tap()
  pg.wait_for_function('r=>WordStacker.game.rev>r&&!WordStacker.busy',arg=rev)
  return rev+1

 def reload(pg):
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  if not pg.evaluate('!!WordStacker.game') and pg.locator('#continue').is_visible():
   pg.locator('#continue').tap()
  settled(pg)

 def recall(pg):
  pg.locator('#recall').tap()
  pg.wait_for_function('WordStacker.pending.length===0&&WordStacker.returning.length===0')

 try:
  ca,a=context(0);cb,b=context(1)
  fixture=a.evaluate("""()=>{
   const g=E.create({type:'online',mode:'standard',players:[{name:'Kyler',token:'ta'},{name:'Myleena',token:'tb'}]});
   const all=[...g.players[0].rack,...g.players[1].rack,...g.bag];
   const take=s=>[...s].map(l=>all.splice(all.findIndex(t=>t.l===l),1)[0]);
   g.players[0].rack=take('CATA_ER');
   g.players[1].rack=take('A_TEARS');
   g.bag=all;g.turn=0;g.rev=1;return g;
  }""")
  if REAL:
   a.evaluate('async ([c,g])=>{await Net.save(c,g)}',[CODE,fixture])
   initial=a.evaluate('async c=>await Net.load(c)',CODE)
  else:initial=save_remote(fixture)
  for i,pg in enumerate([a,b]):
   seed={
    'ws2-rooms':[{'code':CODE,'game':initial,'draft':[],'index':i,'token':'ta' if i==0 else 'tb'}],
    'ws2-active':{'kind':'online','code':CODE},
    'ws2-seen':{initial['id']:0}
   }
   pg.add_init_script("(function(){if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');"
    "const d="+json.dumps(seed)+";for(const [k,v] of Object.entries(d))localStorage.setItem(k,JSON.stringify(v));}})();")
   reload(pg)

  a_order=arrange(a);b_order=arrange(b)
  stored=b.evaluate("id=>JSON.parse(localStorage.getItem('ws2-rack-orders')||'{}')[id]",fixture['id'])
  assert stored and stored['1']==b_order,stored

  ids=a.evaluate("""()=>{
   const rack=WordStacker.game.players[0].rack.slice();
   return [...'CAT'].map(l=>rack.splice(rack.findIndex(t=>t.l===l),1)[0].id);
  }""")
  for i,tid in enumerate(ids):place(a,tid,7,6+i)
  a.locator('#submit').tap()
  revision(a,2);revision(b,2)
  assert order(b)==b_order,(b_order,order(b))
  assert order(a)==merged(a_order,rack(a,0)),(a_order,order(a))
  b.screenshot(path=OUT+'/v235-rack-preserved.png')
  print('incoming move preserved both arrangements',flush=True)

  b.locator('[data-do=shuffle]').tap();b.wait_for_timeout(200)
  b_order=order(b)
  blank=b.evaluate("WordStacker.game.players[1].rack.find(t=>t.l==='_').id")
  second_a=b.evaluate("WordStacker.game.players[1].rack.filter(t=>t.l==='A')[1].id")
  place(b,blank,6,7,'O');place(b,second_a,8,7)
  reload(b)
  assert order(b)==b_order
  assert sorted(b.evaluate('WordStacker.pending.map(p=>p.id)'))==sorted([blank,second_a])

  state=cb.storage_state();cb.close()
  cb,b=context(1,state);settled(b)
  assert order(b)==b_order,(b_order,order(b))
  assert sorted(b.evaluate('WordStacker.pending.map(p=>p.id)'))==sorted([blank,second_a])
  recall(b);assert order(b)==b_order

  b.locator('[data-do=menu]').tap()
  b.locator('#modal [data-do=last]').tap()
  b.wait_for_timeout(300);settled(b)
  assert order(b)==b_order
  print('reload, reopen, shuffle, recall and replay preserved order',flush=True)

  rev=2
  if not REAL:
   # Simulate an incoming update where one square overlaps the player's draft.
   place(b,blank,6,7,'O');place(b,second_a,8,7)
   incoming=copy.deepcopy(remote['state'])
   t=next(t for t in incoming['players'][0]['rack'] if t['l']=='E')
   incoming['players'][0]['rack'].remove(t)
   incoming['board'][6][7].append({'id':t['id'],'l':'E','b':False,'p':0})
   incoming['rev']+=1
   incoming['history'].append({'type':'play','player':0,'score':0,'at':0,'cells':[[6,7]],'words':[{'word':'EA'}]})
   save_remote(incoming);rev+=1
   revision(b,rev);revision(a,rev)
   assert b.evaluate('WordStacker.pending.map(p=>p.id)')==[second_a],b.evaluate('WordStacker.pending')
   assert order(b)==b_order
   recall(b)

  b.locator('#swap').tap();b.locator('#swap-none').tap()
  b.locator('#modal [data-swap="%s"]'%second_a).tap()
  b.locator('#swap-go').tap();rev+=1
  revision(b,rev);revision(a,rev)
  swapped=merged(b_order,rack(b,1))
  assert second_a not in order(b)
  assert order(b)==swapped,(b_order,order(b),swapped)
  b_order=order(b)

  # B goes home; A plays while B's saved game is refreshed from the home screen.
  b.locator('[data-do=menu]').tap();b.locator('#modal [data-do=home]').tap()
  b.locator('#home').wait_for(state='visible')
  rev=pass_turn(a)
  b.reload();b.wait_for_function('document.documentElement.dataset.ready==="true"')
  if not b.evaluate('!!WordStacker.game'):
   b.locator('[data-room="%s"]'%CODE).tap()
  b.locator('#game').wait_for(state='visible');revision(b,rev)
  assert order(b)==b_order,(b_order,order(b))
  print('swap and reopening from home preserved order',flush=True)

  if not REAL:
   a.locator('[data-do=menu]').tap();a.locator('#modal [data-do=home]').tap()
   a.locator('#home').wait_for(state='visible')
   for typ in ['local','ai']:
    if a.locator('#game').is_visible():
     a.locator('[data-do=menu]').tap();a.locator('#modal [data-do=home]').tap()
     a.locator('#home').wait_for(state='visible')
    a.evaluate("""typ=>{
     const g=E.create({type:typ,mode:'standard',players:[{name:'Kyler'},{name:typ==='ai'?'Computer':'Myleena',ai:typ==='ai'}]});
     localStorage.setItem('ws2-local',JSON.stringify({game:g,draft:[],handoff:false}));
     localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));
    }""",typ)
    reload(a)
    first=arrange(a)
    pass_turn(a)
    if typ=='local':
     a.locator('[data-do=ready]').wait_for(state='visible');settled(a)
     second=arrange(a)
     pass_turn(a)
     a.locator('[data-do=ready]').wait_for(state='visible');settled(a)
    else:revision(a,2)
    assert order(a)==merged(first,rack(a,0)),(typ,first,order(a))
    reload(a)
    assert order(a)==merged(first,rack(a,0))
    if typ=='local':assert rack(a,1)==second

   # Upgrade from a save made before dedicated rack storage existed.
   before=order(a)
   a.evaluate('sessionStorage.setItem("legacy","1")')
   a.add_init_script("""if(sessionStorage.getItem('legacy')){
    sessionStorage.removeItem('legacy');localStorage.removeItem('ws2-rack-orders');
   }""")
   reload(a)
   assert order(a)==before
   assert a.evaluate("!!localStorage.getItem('ws2-rack-orders')")
   print('pass-and-play, computer and legacy save checks passed',flush=True)

  assert not errors,errors
  print('PASS rack order across two players, sync, reload, reopen and replay','real relays' if REAL else 'simulated network',URL,flush=True)
 except Exception:
  for i,br in enumerate(browsers):
   for c in br.contexts:
    for pg in c.pages:
     try:pg.screenshot(path=OUT+'/v235-failure-%d.png'%i)
     except Exception:pass
  raise
 finally:
  if errors:print('ERRORS',errors)
  for br in browsers:br.close()
