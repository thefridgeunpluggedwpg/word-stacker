
import math, os, shutil, sys
from playwright.sync_api import sync_playwright

# Run: python tests/test_rotation.py [URL]
# Positive angles are clockwise on screen.
URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:18766/"
CHROME = os.environ.get("CHROME") or shutil.which("google-chrome")

CLOCK = """
(() => {
 const native = window.requestAnimationFrame.bind(window);
 let paused=false, queue=new Map(), id=0, time=performance.now();
 window.requestAnimationFrame=cb=>{
   const n=++id;
   queue.set(n,cb);
   if(!paused) native(t=>{if(!paused && queue.has(n)){queue.delete(n);cb(t);}});
   return n;
 };
 window.cancelAnimationFrame=n=>queue.delete(n);
 const media=window.matchMedia.bind(window);
 let immediate=true;
 window.setImmediateMotion=v=>{immediate=v;};
 window.matchMedia=q=>{
   const m=media(q);
   if(q==='(prefers-reduced-motion: reduce)') return {get matches(){return immediate;},media:q,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}};
   return m;
 };
 window.testClock={
   pause(){paused=true;time=performance.now();},
   step(ms=16,count=1){
     for(let i=0;i<count;i++){
       time+=ms;
       const items=[...queue.values()];queue.clear();
       items.forEach(cb=>cb(time));
     }
   }
 };
})();
"""

def delta(a, b):
    return math.degrees(math.atan2(math.sin(b-a), math.cos(b-a)))

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True,
        args=["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox"])
    try:
        ctx = browser.new_context(viewport={"width":960,"height":600}, service_workers="block", reduced_motion="reduce")
        ctx.add_init_script("localStorage.setItem('ws2-options',JSON.stringify({muted:true}))")
        ctx.add_init_script(CLOCK)
        pg = ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL)
        pg.wait_for_function('document.documentElement.dataset.ready==="true"')
        pg.click('[data-do=new-local]')
        pg.click('#start-local')
        pg.wait_for_timeout(300)
        pg.evaluate("() => {testClock.pause();window.motionImmediate=true;}")
        cdp = ctx.new_cdp_session(pg)
        box = pg.locator("#board-canvas").bounding_box()
        cx, cy = box["x"] + box["width"]/2, box["y"] + box["height"]/2

        def state():
            return pg.evaluate("View.state()")

        def mark():
            return pg.evaluate("""() => {
                const a=View.project(7,7), b=View.project(1,7);
                return Math.atan2(b.y-a.y,b.x-a.x);
            }""")

        def settle():
            pg.evaluate("""() => {
            const previous=window.motionImmediate;
            setImmediateMotion(true);testClock.step(50,2);
            setImmediateMotion(previous);
        }""")

        def setup(flat, zoom):
            pg.evaluate("""([f,z]) => {View.setFlat(f);View.reset(false);View.zoom(z);}""", [flat,zoom])
            settle()
            s = state()
            assert s["flat"] == flat and abs(s["zoom"]-zoom)<.02, s

        def touch(kind, radius=90, angle=0):
            pts = [] if kind == "touchEnd" else [
                {"x":cx-radius*math.cos(angle),"y":cy-radius*math.sin(angle),"id":1},
                {"x":cx+radius*math.cos(angle),"y":cy+radius*math.sin(angle),"id":2}]
            cdp.send("Input.dispatchTouchEvent", {"type":kind,"touchPoints":pts})

        def twist(d):
            touch("touchStart")
            for k in range(1,9):
                touch("touchMove",90,d*k*.05)
            touch("touchEnd")

        def drag(d):
            pg.mouse.move(cx,cy)
            pg.mouse.down(button="right")
            for k in range(1,9):
                pg.mouse.move(cx+d*k*12,cy)
            pg.mouse.up(button="right")

        def button(d):
            selector = '[data-do=rotate-right]' if d==1 else '[data-do=rotate-left]'
            pg.locator(selector).evaluate("el=>el.click()")

        def wheel(d):
            pg.locator("#board-canvas").evaluate("""(el,d)=>el.dispatchEvent(new WheelEvent('wheel',
                {bubbles:true,cancelable:true,shiftKey:true,deltaY:100*d}))""", d)

        actions = {"twist":twist,"drag":drag,"button":button,"shift-wheel":wheel}
        failures = []
        for d in (1,-1):
            for name, action in actions.items():
                values = {}
                for view, flat, zoom in (("tilted",False,2),("flat",True,1),
                                         ("flat-zoomed",True,2),("overview",False,1)):
                    setup(flat,zoom)
                    before = mark()
                    action(d)
                    settle()
                    values[view] = round(delta(before,mark()),1)
                print(name, "input", d, values, flush=True)
                expected = d if name=="button" else -d
                for view, value in values.items():
                    if abs(value)<=1 or value*expected<=0:
                        failures.append((name,d,view,values))

        # One continuous gesture pinches across the old flat/tilt threshold while twisting.
        for start,end in ((1,2),(2,1)):
            setup(False,start)
            touch("touchStart",45 if end>start else 90)
            initial_mark=mark()
            samples=[]
            pg.evaluate("""() => {
                window.pinchSamples=[];
                window.pinchListener=()=>{
                    const a=View.project(7,7),b=View.project(1,7);
                    pinchSamples.push({zoom:View.state().zoom,yaw:View.state().yaw,
                        angle:Math.atan2(b.y-a.y,b.x-a.x)});
                };
                window.addEventListener('pointermove',pinchListener);
            }""")
            initial_yaw=state()["yaw"]
            for k in range(1,17):
                z=start+(end-start)*k/16
                touch("touchMove",45*z,k*.025)
            touch("touchEnd")
            samples=pg.evaluate("""() => {
                window.removeEventListener('pointermove',pinchListener);
                return pinchSamples;
            }""")
            zooms=[start]+[x["zoom"] for x in samples]
            prev_angle,prev_yaw=initial_mark,initial_yaw
            moved=0
            for i,x in enumerate(samples):
                change=delta(prev_angle,x["angle"])
                dy=x["yaw"]-prev_yaw
                # Moving one finger changes both zoom and angle; individual
                # finger updates may move partially, but must not reverse.
                if dy>1e-5:
                    failures.append(("pinch + twist",start,end,i,change,dy,x["zoom"]))
                if dy< -1e-5: moved+=1
                prev_angle,prev_yaw=x["angle"],x["yaw"]
            assert moved>0 and delta(initial_mark,mark())< -10
            assert abs((state()["yaw"]-initial_yaw)+.4)<.01, state()
            assert min(zooms)<1.12 and max(zooms)>1.9, zooms
            print("continuous pinch + twist",start,"->",end,flush=True)

        # Restart each eased transition at its starting view and interrupt it at
        # a different intermediate point, while the camera is still moving.
        pg.evaluate("() => {window.motionImmediate=false;}")
        for name in ("twist","drag","button"):
            for start,end in ((1,2.8),(2.8,1)):
                samples=[]
                expected=1 if name=="button" else -1
                for frames in (1,2,5):
                    setup(False,start)
                    pg.evaluate("f=>View.zoom(f)",end/start)
                    pg.evaluate("n=>testClock.step(8,n)",frames)
                    s=state()
                    z=s["zoom"]
                    assert 1<z<2.8, s
                    before=mark()
                    actions[name](1)
                    pg.evaluate("testClock.step(50,3)")
                    change=delta(before,mark())
                    yaw_change=state()["yaw"]-s["yaw"]
                    samples.append((round(z,2),round(change,1)))
                    if change*expected<=0 or yaw_change*expected<=0:
                        failures.append(("eased",name,start,end,z,change,yaw_change))
                print("eased",name,start,"->",end,samples,flush=True)

        setup(False,2)
        for flat in (True,False,True,False):
            pg.evaluate("f=>View.setFlat(f)",flat)
            for name in ("twist","drag","button"):
                before=mark()
                actions[name](1)
                pg.evaluate("testClock.step(16,3)")
                change=delta(before,mark())
                expected=1 if name=="button" else -1
                if change*expected<=0:
                    failures.append(("toggle",flat,name,change))

        assert not errors,errors
        assert not failures,failures
        print("PASS: twist, drag and buttons keep matching directions across views and transitions.",flush=True)
    finally:
        browser.close()
