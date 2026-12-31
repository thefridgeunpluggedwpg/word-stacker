
"""Two-player online rematch and invite test using the real sync relays.
Run: python tests/test_rematch_invites.py [URL] [version] [screenshot directory]
Push relay calls are recorded by a local test double; game sync uses the real relays.
"""
import sys, os, json, hashlib, time
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://localhost:8000/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.5.1'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-rematch'
os.makedirs(OUT,exist_ok=True)
WORKER='https://word-stacker-push.thefridgeunplugged.workers.dev'

def rid(code):
 return hashlib.sha256(('word-stacker-room:0530ea15d97a283a0f1d49a6d38c049a:'+code).encode()).hexdigest()
def ok(msg): print('PASS',msg,flush=True)
def ready(p):
 p.wait_for_function('document.documentElement.dataset.ready==="true"',timeout=45000)
def active(p):
 return p.evaluate("JSON.parse(localStorage.getItem('ws2-active')||'null')?.code||null")
def rooms(p):
 return p.evaluate("JSON.parse(localStorage.getItem('ws2-rooms')||'[]').map(r=>({code:r.code,index:r.index,ended:r.game.ended,waiting:r.game.waiting}))")
def wait_room(p,code,active_game=True):
 p.wait_for_function("""([c,a])=>{const s=JSON.parse(localStorage.getItem('ws2-active')||'null');
 return s&&s.code===c&&WordStacker.game&&(!a||(!WordStacker.game.waiting&&!WordStacker.game.ended))}""",arg=[code,active_game],timeout=60000)
def close(p):
 if p.locator('#modal[open]').count():
  p.evaluate("document.querySelector('#modal .modal-head [data-do=close]').click()")
def go_home(p):
 if p.locator('#home').is_visible():
  close(p);return
 if p.locator('#modal[open] [data-do=home]').count():
  p.locator('#modal[open] [data-do=home]').first.click()
 else:
  close(p)
  if p.locator('#finished-bar').is_visible():
   p.locator('#finished-bar [data-do=home]').click()
  else:
   p.locator('[data-do=menu]:visible').click()
   p.locator('#modal [data-do=home]').click()
 p.locator('#home').wait_for(state='visible')
def finish(p,other):
 close(p)
 for _ in range(15):
  g=p.evaluate("WordStacker.game&&{turn:WordStacker.game.turn,waiting:WordStacker.game.waiting}")
  code=active(p)
  rec=next(r for r in rooms(p) if r['code']==code)
  if g and not g['waiting'] and g['turn']==rec['index']:break
  p,other=other,p
  if p.locator('#modal[open]').count():close(p)
  p.wait_for_timeout(300)
 p.locator('[data-do=menu]:visible').click()
 p.locator('#modal [data-do=resign]').click()
 p.locator('#confirm-action').click()
 for q in (p,other):
  q.wait_for_function('WordStacker.game&&WordStacker.game.ended',timeout=45000)
  q.locator('#modal[open][data-kind=result]').wait_for(timeout=45000)

calls=[]
def setup(c,who,standalone=False):
 c.set_default_timeout(30000)
 script="""(()=>{
 if(location.protocol==='about:')return;
 if(!localStorage.getItem('ws2-options'))localStorage.setItem('ws2-options',JSON.stringify({muted:true,music:0,sfx:0,flat:true,vibrate:false,turnAlerts:true}));
 Object.defineProperty(navigator,'share',{value:async d=>{localStorage.setItem('test-share',JSON.stringify(d))}});
 class N{static get permission(){return 'granted'}static async requestPermission(){return 'granted'}}
 Object.defineProperty(window,'Notification',{value:N,configurable:true});
 const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test-WHO',toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'test',auth:'test'}}},async unsubscribe(){return true}};
 if(window.PushManager){PushManager.prototype.getSubscription=async()=>sub;PushManager.prototype.subscribe=async()=>sub;}
 window.launchConsumers=[];
 })()""".replace('WHO',who)
 c.add_init_script(script)
 if standalone:
  c.add_init_script("""(()=>{const m=matchMedia.bind(window);window.matchMedia=q=>q.includes('display-mode: standalone')?{matches:true,media:q,addListener(){},removeListener(){},addEventListener(){},removeEventListener(){}}:m(q);Object.defineProperty(navigator,'standalone',{value:true});
  Object.defineProperty(window,'launchQueue',{value:{setConsumer(fn){window.launchConsumer=fn;}},configurable:true});})()""")
 def handle(route):
  req=route.request
  headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'}
  if req.method=='OPTIONS':return route.fulfill(status=204,headers=headers)
  try:body=json.loads(req.post_data or '{}')
  except:body={}
  calls.append({'who':who,'path':req.url.replace(WORKER,''),'body':body})
  route.fulfill(status=200,content_type='application/json',headers=headers,body=json.dumps({'ok':True,'targets':1,'sent':1}))
 c.route(WORKER+'/**',handle)

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
   args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 opts=dict(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='reduce')
 A=b.new_context(**opts);B=b.new_context(**opts)
 setup(A,'A',True);setup(B,'B')
 errors=[]
 def page(c):
  pg=c.new_page()
  pg.on('pageerror',lambda e:(errors.append(str(e)),print('PAGEERROR',str(e),flush=True)))
  return pg
 a=page(A);bp=page(B)
 for pg in (a,bp):pg.goto(URL);ready(pg)
 assert a.evaluate('WordStacker.version')==EXPECT

 def create(pg,name,opponent=None):
  go_home(pg)
  pg.locator('#home [data-do=online]').first.click()
  pg.locator('#online-name').fill(name)
  if pg.locator('#setup-opponent').count() and opponent is not None:
   pg.locator('#setup-opponent').select_option(opponent)
  pg.locator('#setup-mode').select_option('standard')
  pg.locator('#create-room').click()
  pg.locator('#share-invite').wait_for(timeout=60000)
  pg.locator('#share-invite').click()
  link=pg.evaluate("JSON.parse(localStorage.getItem('test-share')).url")
  return link,link.split('?room=')[1]

 # Brand-new player gets a focused name prompt, then joins.
 link,old=create(bp,'HostB')
 a.goto(link);ready(a)
 a.locator('#invite-name').fill('GuestA')
 a.locator('#invite-join').click()
 wait_room(a,old)
 wait_room(bp,old)
 ok('first invitation joins a new player after entering a name')

 finish(bp,a)
 primary=bp.locator('#modal .end-actions button').first
 assert primary.inner_text().startswith('Rematch with'),primary.inner_text()
 assert a.locator('#modal .rematch-main').is_visible()
 a.screenshot(path=OUT+'/result.png')
 for w,h in [(320,568),(844,390)]:
  a.set_viewport_size({'width':w,'height':h});a.wait_for_timeout(200)
  a.screenshot(path=OUT+f'/result-{w}x{h}.png')
  print('result overflow',w,h,a.locator('#modal').evaluate('e=>e.scrollHeight-e.clientHeight'),flush=True)
 a.set_viewport_size({'width':390,'height':844})
 go_home(a)
 assert a.locator('[data-rematch-room="'+old+'"]').is_visible()
 a.locator('#saved-games').scroll_into_view_if_needed()
 a.screenshot(path=OUT+'/home-finished.png')
 ok('finished game shows prominent rematch on result screen and main-menu card')

 # B rematches; A is on the menu and receives the invitation without a link.
 start=time.time()
 bp.locator('#modal .rematch-main').click()
 bp.locator('#share-invite').wait_for(timeout=60000)
 rem=active(bp)
 assert rem and rem!=old
 a.locator('[data-invite-card="'+rem+'"] [data-join-invite]').wait_for(timeout=45000)
 assert active(a) is None
 ok(f'rematch invitation appears in opponent list without a link ({time.time()-start:.1f}s incl. creation)')
 a.screenshot(path=OUT+'/home-incoming.png')
 a.locator('[data-invite-card="'+rem+'"] [data-join-invite]').click()
 wait_room(a,rem);wait_room(bp,rem)
 close(bp)
 ok('opponent taps invitation and joins rematch')

 # Play the first word through the game UI.
 bp.evaluate("document.querySelector('[data-do=hint]').click()")
 bp.locator('[data-hint]').first.wait_for(timeout=45000)
 bp.locator('[data-hint]').first.click()
 bp.locator('#submit').click()
 bp.wait_for_function('WordStacker.game.history.length===1&&!WordStacker.busy',timeout=45000)
 a.wait_for_function('WordStacker.game&&WordStacker.game.history.length===1',timeout=45000)
 assert a.evaluate('WordStacker.game.id')==bp.evaluate('WordStacker.game.id')
 assert active(a)==rem
 ok('first word in rematch reaches the other player')

 def has_sub(who,code,seat):
  return any(c['who']==who and c['path']=='/subscribe' and c['body'].get('room')==rid(code) and c['body'].get('seat')==seat for c in calls)
 deadline=time.time()+15
 while time.time()<deadline and not (has_sub('B',rem,0) and has_sub('A',rem,1)):
  a.wait_for_timeout(300)
 assert has_sub('B',rem,0),[c for c in calls if c['path']=='/subscribe']
 assert has_sub('A',rem,1)
 pushes=[c for c in calls if c['path']=='/notify' and c['body'].get('kind')=='rematch']
 assert pushes and pushes[-1]['body']['room']==rid(old) and pushes[-1]['body']['nextCode']==rem,pushes
 assert any(c['path']=='/notify' and c['body'].get('kind')=='join' and c['body']['room']==rid(rem) for c in calls)
 ok('rematch push sent through previous room; both players registered for the new room')

 # Old finished game remains viewable.
 go_home(a)
 a.locator('[data-room="'+old+'"]').click()
 a.wait_for_function('WordStacker.game&&WordStacker.game.ended')
 assert active(a)==old
 go_home(a)
 a.locator('[data-room="'+rem+'"]').click()
 wait_room(a,rem)
 ok('old finished game remains viewable and does not replace the new game')

 finish(a,bp)
 go_home(a)

 # Normal "new game" from the menu also announces to the known opponent.
 link3,third=create(bp,'HostB')
 a.locator('[data-invite-card="'+third+'"] [data-join-invite]').wait_for(timeout=45000)
 assert 'started a new game' in a.locator('[data-invite-card="'+third+'"]').inner_text()
 a.wait_for_timeout(1500)
 assert any(c['path']=='/notify' and c['body'].get('kind')=='newgame' and c['body'].get('nextCode')==third for c in calls)
 ok('regular new game with a known opponent appears in the list and sends a push')

 # Cold start in installed-like context, with service worker controlling the page.
 a.close()
 a=page(A)
 a.goto(link3)
 ready(a)
 wait_room(a,third)
 wait_room(bp,third)
 assert '?room=' not in a.url
 ok('cold-start invite link automatically joins in installed-like context')

 # Finish and make a separate link-only invitation.
 finish(bp,a)
 go_home(a)
 link4,fourth=create(bp,'HostB',opponent='')
 a.wait_for_timeout(1000)
 assert a.locator('[data-invite-card="'+fourth+'"]').count()==0

 # Existing installed window receives a launch through launchQueue.
 result=a.evaluate("""link=>{if(!window.launchConsumer)return false;window.launchConsumer({targetURL:link});return true}""",link4)
 assert result
 wait_room(a,fourth);wait_room(bp,fourth)
 ok('already-open installed app joins an invitation delivered to it')

 # Cold browser invite, using a separate browser context with the same saved games.
 finish(bp,a)
 go_home(a);go_home(bp)
 link5,fifth=create(bp,'HostB',opponent='')
 saved=A.storage_state()
 C=b.new_context(storage_state=saved,**opts);setup(C,'C')
 c=page(C);c.goto(link5);ready(c);wait_room(c,fifth)
 ok('cold browser invite automatically joins despite saved finished games')

 # Reopening the same link resumes the same seat.
 c.goto('about:blank');c.goto(link5);ready(c);wait_room(c,fifth)
 assert next(r for r in rooms(c) if r['code']==fifth)['index']==1
 ok('opening a previously joined invitation resumes that game')

 # Another window: join in a new tab, then make the old tab save.
 D=b.new_context(storage_state=saved,**opts);setup(D,'D')
 # Use A and B for a hash invitation and an additional tab.
 finish(bp,c)
 link6,sixth=create(bp,'HostB',opponent='')
 a2=page(A)
 a.goto(URL);ready(a)
 a2.goto(URL+'#room='+sixth);ready(a2);wait_room(a2,sixth)
 a.wait_for_timeout(1000)
 a.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
 assert any(r['code']==sixth for r in rooms(a))
 a.reload();ready(a)
 assert any(r['code']==sixth for r in rooms(a))
 ok('hash invitation joins in another tab without losing the game')

 # Failure is explicit and retryable.
 a.goto(URL+'?room=ZZZZZZ');ready(a)
 a.locator('#modal[open] .join-error').wait_for(timeout=60000)
 assert a.locator('#join-retry').is_visible()
 a.screenshot(path=OUT+'/join-error.png')
 ok('failed invitation shows an error and a retry button')

 assert not errors,errors
 b.close()
print('PASS all rematch and invite tests',flush=True)
