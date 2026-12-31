"""Run: python tests/test_share_game.py [URL] [version] [screenshot directory]"""
import sys, os
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18766/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.3.4'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-shots'
LINK='https://thefridgeunpluggedwpg.github.io/word-stacker/'
os.makedirs(OUT,exist_ok=True)

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
   args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 try:
  for kind in ['phone','desktop']:
   opts=dict(viewport={'width':390,'height':844},service_workers='block',reduced_motion='reduce')
   if kind=='phone':
    opts.update(is_mobile=True,has_touch=True,device_scale_factor=2,
      user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36')
   else:opts['viewport']={'width':1366,'height':768}
   c=b.new_context(**opts)
   c.add_init_script("""localStorage.setItem('ws2-options',JSON.stringify({muted:true,flat:true}));
   window.shared=[];window.copied=[];window.shareMode='ok';window.clipFail=false;
   const mockShare=async d=>{
    window.shared.push({data:d,active:navigator.userActivation.isActive});
    if(window.shareMode!=='ok')throw new DOMException('Share failed',window.shareMode);
   };
   Object.defineProperty(navigator,'share',{configurable:true,value:mockShare});
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{
    if(window.clipFail)throw new Error('denied');window.copied.push(t);
   }}});""")
   pg=c.new_page();pg.set_default_timeout(15000)
   errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
   pg.goto(URL+'?room=ABC234')
   pg.wait_for_function('document.documentElement.dataset.ready==="true"')
   assert pg.evaluate('WordStacker.version')==EXPECT
   if pg.locator('#modal').is_visible():pg.locator('#modal .modal-head [data-do=close]').click()
   pg.evaluate("document.querySelector('#home').scrollTop=document.querySelector('#home').scrollHeight")
   send=pg.locator('[data-do=invite-game]');copy=pg.locator('[data-do=copy-game]')
   status=pg.locator('#game-share-status')

   def reset():
    pg.evaluate("()=>{shared=[];copied=[];}")

   def copied():
    pg.wait_for_function("document.querySelector('#game-share-status').textContent==='Link copied!' && !document.querySelector('#game-share-status').hidden")
    assert pg.evaluate('copied')==[LINK],pg.evaluate('copied')

   assert pg.evaluate("document.querySelector('#game-share').nextElementSibling.matches('.home-foot')")
   if kind=='phone':
    pg.locator('#game-share').scroll_into_view_if_needed()
    pg.screenshot(path=OUT+'/v234-share.png')
    pg.locator('#game-share').screenshot(path=OUT+'/v234-share-card.png')
    send.tap();pg.wait_for_function('shared.length===1')
    s=pg.evaluate('shared[0]')
    assert s['data']=={'title':'Word Stacker','text':'Play Word Stacker with me! Install it free:','url':LINK},s
    assert s['active'],s
    assert pg.evaluate('copied')==[]

    reset();pg.evaluate("shareMode='AbortError'")
    send.tap();pg.wait_for_timeout(150)
    assert pg.evaluate('copied')==[]
    reset();pg.evaluate("shareMode='NotAllowedError'")
    send.tap();copied()
    reset();pg.evaluate("Object.defineProperty(navigator,'share',{configurable:true,value:undefined})")
    send.tap();copied()
   else:
    send.click();copied()
    assert pg.evaluate('shared')==[]
    pg.locator('#game-share').scroll_into_view_if_needed()
    pg.screenshot(path=OUT+'/v234-share-desktop.png')

   reset();copy.click();copied()
   pg.evaluate("()=>{clipFail=true;document.execCommand=()=>false;}")
   copy.click()
   manual=pg.locator('#game-share-manual')
   manual.wait_for(state='visible')
   assert manual.input_value()==LINK
   pg.evaluate("clipFail=false")
   reset();copy.click();copied()
   assert not manual.is_visible()

   sizes=[(320,568),(390,844),(844,390)] if kind=='phone' else [(1366,768),(768,1024)]
   for w,h in sizes:
    pg.set_viewport_size({'width':w,'height':h})
    pg.locator('#game-share').scroll_into_view_if_needed()
    bad=pg.locator('#game-share').evaluate("""e=>{
      const r=e.getBoundingClientRect();
      return r.left<0||r.right>innerWidth||e.scrollWidth>e.clientWidth+1||
       [...e.querySelectorAll('button')].some(b=>b.scrollWidth>b.clientWidth+1);
    }""")
    assert not bad,(kind,w,h)
    if (w,h)==(320,568):pg.locator('#game-share').screenshot(path=OUT+'/v234-share-small.png')

   assert pg.locator('meta[property="og:url"]').get_attribute('content')==LINK
   image=pg.locator('meta[property="og:image"]').get_attribute('content')
   assert image==LINK+'assets/share-v21.png'
   assert pg.locator('meta[name="twitter:image"]').get_attribute('content')==image
   assert not errors,errors
   c.close()
  print('PASS game sharing, cancellation, mobile and desktop copy fallback',URL,flush=True)
 finally:
  b.close()
