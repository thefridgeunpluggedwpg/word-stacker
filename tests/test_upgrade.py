
import functools, http.server, subprocess, tarfile, io, json, threading, tempfile, shutil, os
from pathlib import Path
from playwright.sync_api import sync_playwright

tmp=Path(tempfile.mkdtemp(prefix='ws-upgrade-'))
old=tmp/'old';old.mkdir()
data=subprocess.check_output(['git','-C',str(Path(__file__).resolve().parents[1]),'archive','e62d861'])
tarfile.open(fileobj=io.BytesIO(data)).extractall(old,filter='data')
state={'root':str(old)}
class Handler(http.server.SimpleHTTPRequestHandler):
 def __init__(self,*args,**kw):super().__init__(*args,directory=state['root'],**kw)
 def log_message(self,*args):pass
 def end_headers(self):
  self.send_header('Cache-Control','max-age=600')
  super().end_headers()

server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Handler)
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
try:
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
  try:
   c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
   c.add_init_script("if(!localStorage.getItem('ws2-options'))localStorage.setItem('ws2-options',JSON.stringify({muted:true,flat:true}))")
   pg=c.new_page();errors=[]
   pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.goto(url);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
   pg.evaluate('navigator.serviceWorker.ready.then(()=>true)')
   pg.wait_for_function('!!navigator.serviceWorker.controller')
   assert pg.evaluate('WordStacker.version')=='2.3.0'
   pg.evaluate("""()=>{
    const g=E.create({type:'local',mode:'standard',players:[{name:'A'},{name:'B'}]});
    localStorage.setItem('ws2-local',JSON.stringify({game:g,draft:[],handoff:false}));
    localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));
   }""")
   pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
   if not pg.evaluate('!!WordStacker.game'):pg.locator('#continue').tap()
   game=pg.evaluate('WordStacker.game.id')

   state['root']='/workspace/word-stacker-build'
   # 2.3.0 installed the update without immediately showing its banner.
   pg.evaluate('navigator.serviceWorker.getRegistration().then(r=>r.update())')
   pg.wait_for_function("navigator.serviceWorker.getRegistration().then(r=>!!r.waiting)",timeout=20000)
   if not pg.locator('#update').is_visible():
    pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"')
    print('after reload',pg.evaluate("""()=>({version:WordStacker.version,hidden:document.querySelector('#update').hidden})"""),flush=True)
   pg.locator('#update').wait_for(state='visible',timeout=20000)
   pg.locator('#update [data-do=update]').tap()
   pg.wait_for_function("window.WordStacker && WordStacker.version==='2.3.1' && document.documentElement.dataset.ready==='true'",timeout=20000)
   result=pg.evaluate("""async()=>({app:WordStacker.version,engine:E.VERSION,game:WordStacker.game&&WordStacker.game.id,
     caches:await caches.keys(),engineUrl:document.querySelector('script[src*="engine.js"]').src})""")
   print(result,flush=True)
   assert result['engine']=='2.3.1' and result['game']==game
   assert result['caches']==['word-stacker-v2.3.1']

   # Future release: the 2.3.1 Options button must also install an update.
   # Simulate a later release by changing only version labels in a copy.
   future=tmp/'future'
   shutil.copytree('/workspace/word-stacker-build',future,ignore=shutil.ignore_patterns('.git','tests'))
   for name in ['index.html','sw.js','js/app.js','js/engine.js']:
    f=future/name;f.write_text(f.read_text().replace('2.3.1','2.3.2'))
   if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').tap()
   pg.locator('[data-do=menu]').tap()
   pg.locator('#modal [data-do=options]').tap()
   pg.locator('[data-do=check-update]').tap()
   pg.wait_for_function("document.querySelector('#toast') && !document.querySelector('#toast').hidden && document.querySelector('#toast').textContent.includes('latest version')",timeout=15000)
   print('manual check without update =>',pg.locator('#toast').inner_text(),flush=True)
   state['root']=str(future)

   pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.update())")
   pg.locator('#update').wait_for(state='visible',timeout=15000)
   print('future update banner => visible without reloading',flush=True)
   pg.locator('[data-do=check-update]').tap()
   pg.wait_for_function("window.WordStacker && WordStacker.version==='2.3.2' && document.documentElement.dataset.ready==='true'",timeout=20000)
   assert pg.evaluate('E.VERSION')=='2.3.2'
   print('manual check with simulated future update => updated',flush=True)
   assert not errors,errors
   print('PASS upgrades',flush=True)
  finally:b.close()
finally:
 server.shutdown()
 shutil.rmtree(tmp)
