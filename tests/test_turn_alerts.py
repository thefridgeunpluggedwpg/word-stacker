"""Run: python tests/test_turn_alerts.py [URL] [version] [screenshot directory] [real]"""
import sys, os, re, json, copy, random
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18766/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.4.1'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-shots'
REAL=len(sys.argv)>4 and sys.argv[4]=='real'
os.makedirs(OUT,exist_ok=True)
alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
CODES=["B"+str(i)+"".join(random.choice(alphabet) for _ in range(4)) for i in range(2)]
remote={}; writes=0

MOCK=r"""
(() => {
 let watchers=new Map(),last={};
 const poll=async()=>{
  const all=await window.alertBridgeRead();
  for(const [code,s] of Object.entries(all)){
   const key=JSON.stringify(s);
   if(last[code]!==key){
    last[code]=key;
    for(const w of watchers.values())if(w.codes.includes(code))w.cb(code,s,null);
   }
  }
 };
 window.Net={
  load:async c=>(await window.alertBridgeRead(true))[c]||null,
  save:async()=>{throw Error('read only test')},
  claim:async()=>{},guest:async()=>null,exists:async()=>true,
  watch:(c,cb)=>watchers.set('one',{codes:[c],cb:(code,s)=>cb(s,null)}),
  watchRooms:(codes,cb)=>{watchers.set('all',{codes:codes.slice(),cb});},
  closeLive(){watchers.delete('one');},
  newer:(a,b)=>{
   if(!a)return b;if(!b)return a;
   if((a.rev||0)!==(b.rev||0))return (a.rev||0)>(b.rev||0)?a:b;
   return (a.writeId||'')>=(b.writeId||'')?a:b;
  }
 };
 setInterval(()=>{if(!window.testDisablePush)poll();},200);
})();
"""

HOOKS=r"""
(() => {
 window.testNotifications=[];window.permissionRequests=0;window.testBadge=null;
 let permission=localStorage.getItem('test-permission')||'default',hidden=false;
 class FakeNotification{
  static get permission(){return permission;}
  static async requestPermission(){window.permissionRequests++;permission='granted';localStorage.setItem('test-permission',permission);return permission;}
 }
 Object.defineProperty(window,'Notification',{value:FakeNotification,configurable:true});
 Object.defineProperty(navigator,'setAppBadge',{configurable:true,value:async n=>{window.testBadge=n;}});
 Object.defineProperty(navigator,'clearAppBadge',{configurable:true,value:async()=>{window.testBadge=0;}});
 Object.defineProperty(document,'hidden',{configurable:true,get:()=>hidden});
 Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>hidden?'hidden':'visible'});
 window.setTestHidden=v=>{hidden=v;document.dispatchEvent(new Event('visibilitychange'));};
 const active=new Map();
 const show=async(title,options)=>{window.testNotifications.push({title,...options});active.set(options.tag,{title,options});};
 const get=async filter=>[...active.entries()].filter(([tag])=>!filter?.tag||tag===filter.tag).map(([tag])=>({close:()=>active.delete(tag)}));
 const fake={active:{},showNotification:show,getNotifications:get};
 const sw=navigator.serviceWorker;
 if(sw){
  const original=sw.getRegistration.bind(sw);
  sw.getRegistration=async(...args)=>(await original(...args))||fake;
 }
 if(window.ServiceWorkerRegistration){
  ServiceWorkerRegistration.prototype.showNotification=show;
  ServiceWorkerRegistration.prototype.getNotifications=get;
 }
 window.testActiveNotifications=()=>[...active.keys()];
})();
"""

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
  args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 errors=[]
 try:
  c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,reduced_motion='reduce',
   service_workers='allow' if REAL else 'block')
  if not REAL:
   c.expose_function('alertBridgeRead',lambda:copy.deepcopy(remote))
   c.route(re.compile(r'.*/js/net\.js(?:\?.*)?$'),lambda route:route.fulfill(status=200,content_type='text/javascript',body=MOCK))
  pg=c.new_page();pg.set_default_timeout(20000)
  pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate('WordStacker.version')==EXPECT
  games=pg.evaluate("""()=>['Myleena','Jamie'].map(name=>{
   const g=E.create({type:'online',mode:'standard',players:[{name,token:'ta'},{name:'Kyler',token:'tb'}]});
   g.turn=0;g.rev=1;return g;
  })""")
  if REAL:
   for code,g in zip(CODES,games):
    remote[code]=pg.evaluate('async ([c,g])=>await Net.save(c,g)',[code,g])
   pg.evaluate("navigator.serviceWorker.ready.then(()=>true)")
  else:
   for code,g in zip(CODES,games):remote[code]=copy.deepcopy(g)

  seed={
   'ws2-options':{'muted':False,'music':0,'flat':True,'vibrate':True},
   'ws2-rooms':[{'code':code,'game':remote[code],'draft':[],'index':1,'token':'tb'} for code in CODES],
   'ws2-active':None
  }
  c.add_init_script(HOOKS)
  c.add_init_script("if(!sessionStorage.getItem('alert-seed')){sessionStorage.setItem('alert-seed','1');const d="+json.dumps(seed)+";for(const [k,v] of Object.entries(d))localStorage.setItem(k,JSON.stringify(v));}")
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate('permissionRequests')==0
  assert pg.evaluate('testBadge')==0
  button=pg.locator('#home').get_by_role('button',name='Turn on turn alerts')
  button.scroll_into_view_if_needed()
  pg.screenshot(path=OUT+'/turn-alerts-enable.png')
  button.tap()
  pg.wait_for_function("JSON.parse(localStorage.getItem('ws2-options')).turnAlerts===true")
  assert pg.evaluate('permissionRequests')==1

  def advance(i):
   global writes
   g=pg.evaluate('g=>E.apply(g,g.turn,{type:"pass"})',remote[CODES[i]])
   if REAL:
    remote[CODES[i]]=pg.evaluate('async ([c,g])=>await Net.save(c,g)',[CODES[i],g])
   else:
    writes+=1;g['writeId']=str(writes).zfill(8);remote[CODES[i]]=g

  advance(0)
  pg.wait_for_function('testNotifications.length===1',timeout=45000)
  n=pg.evaluate('testNotifications[0]')
  assert n['title']=='Your turn vs Myleena',n
  assert n['data']['code']==CODES[0],n
  pg.wait_for_function('testBadge===1')
  assert pg.locator('.room-entry[data-room='+CODES[0]+'].has-new-turn').count()==1
  assert not pg.locator('#toast').is_visible()
  pg.wait_for_timeout(700)
  assert pg.evaluate('testNotifications.length')==1
  pg.locator('.room-entry[data-room='+CODES[0]+']').scroll_into_view_if_needed()
  pg.screenshot(path=OUT+'/turn-alerts-home.png')
  print('PASS permission button, system notification and badge from home',flush=True)

  # Simulate delivery of the service worker's notification-click message.
  pg.evaluate("""code=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'OPEN_TURN_GAME',code}}))""",CODES[0])
  pg.wait_for_function('id=>WordStacker.game&&WordStacker.game.id===id',arg=games[0]['id'])
  pg.wait_for_function('testActiveNotifications().length===0')

  advance(1)
  pg.wait_for_function('testNotifications.length===2',timeout=45000)
  assert pg.evaluate('testNotifications[1].title')=='Your turn vs Jamie'
  pg.wait_for_function('testBadge===2')
  print('PASS notification opens game; other games alert while playing',flush=True)

  advance(0)
  pg.wait_for_function('WordStacker.game.turn===0',timeout=45000)
  pg.wait_for_function('testBadge===1')
  advance(0)
  pg.wait_for_function('WordStacker.game.turn===1',timeout=45000)
  pg.wait_for_function('testBadge===2')
  pg.wait_for_timeout(500)
  assert pg.evaluate('testNotifications.length')==2

  advance(0)
  pg.wait_for_function('WordStacker.game.turn===0',timeout=45000)
  pg.wait_for_function('testBadge===1')
  for w,h in [(320,568),(360,740),(390,844),(430,932)]:
   pg.set_viewport_size({'width':w,'height':h});pg.wait_for_timeout(250)
   boxes=pg.evaluate("""()=>Object.fromEntries(['.game-head','#turn','#turn b','#turn small','.stage','.view-tools'].map(s=>{
    const r=document.querySelector(s).getBoundingClientRect();return [s,{top:r.top,bottom:r.bottom,left:r.left,right:r.right}];}))""")
   assert boxes['.game-head']['bottom']<=boxes['#turn']['top']+1,(w,boxes)
   assert boxes['#turn']['bottom']<=boxes['.stage']['top']+1,(w,boxes)
   assert boxes['#turn']['top']<=boxes['#turn small']['top']+1,(w,boxes)
   assert boxes['#turn small']['bottom']<=boxes['#turn']['bottom']+1,(w,boxes)
   if w==390:pg.screenshot(path=OUT+'/portrait-waiting-fixed.png')
  pg.set_viewport_size({'width':390,'height':844})
  print('PASS visible current game stays quiet; portrait status fits four sizes',flush=True)

  advance(1)
  pg.wait_for_function('testBadge===0',timeout=45000)
  pg.evaluate("()=>{window.testDisablePush=true;setTestHidden(true);}")
  advance(0)
  pg.wait_for_function('testNotifications.length===3',timeout=45000)
  assert pg.evaluate('testNotifications[2].data.code')==CODES[0]
  pg.wait_for_function('testBadge===1')
  pg.evaluate("setTestHidden(false)")
  pg.wait_for_function('testActiveNotifications().length===0')
  pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  pg.wait_for_function('testBadge===1')
  pg.wait_for_timeout(700)
  assert pg.evaluate('testNotifications.length')==0
  assert pg.evaluate('permissionRequests')==0
  print('PASS background notification, badge clearing and no duplicates after reload',flush=True)
  assert not errors,errors
 finally:b.close()
