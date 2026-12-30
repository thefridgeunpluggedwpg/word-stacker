
import math, os, shutil, sys
from playwright.sync_api import sync_playwright

# Run: python tests/test_rotation.py [URL]
# Positive angles are clockwise on screen.
# Desired directions, positive clockwise on screen:
# - twist: the board follows the two fingers;
# - right-drag: unchanged, the near edge follows the pointer to the right;
# - buttons: follow their arrows.
DIRECTIONS = {"twist":1, "drag":-1, "button":1, "shift-wheel":-1}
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
        ctx.add_init_script("if(!localStorage.getItem('ws2-options'))localStorage.setItem('ws2-options',JSON.stringify({muted:true}))")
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
                expected = DIRECTIONS[name]*d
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
                if dy< -1e-5:
                    failures.append(("pinch + twist",start,end,i,change,dy,x["zoom"]))
                if dy>1e-5: moved+=1
                prev_angle,prev_yaw=x["angle"],x["yaw"]
            assert moved>0 and delta(initial_mark,mark())> 10
            assert abs((state()["yaw"]-initial_yaw)-.4)<.01, state()
            assert min(zooms)<1.12 and max(zooms)>1.9, zooms
            print("continuous pinch + twist",start,"->",end,flush=True)

        # Restart each eased transition at its starting view and interrupt it at
        # a different intermediate point, while the camera is still moving.
        pg.evaluate("() => {window.motionImmediate=false;}")
        for name in ("twist","drag","button"):
            for start,end in ((1,2.8),(2.8,1)):
                samples=[]
                expected=DIRECTIONS[name]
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
                expected=DIRECTIONS[name]
                if change*expected<=0:
                    failures.append(("toggle",flat,name,change))

        # The arrowheads are at the start of each curved path.
        # Trace backwards along the arc to determine the direction the arrow points.
        for side in ("left", "right"):
            icon=pg.locator(f'[data-do=rotate-{side}]').evaluate("""el => {
                const svg=el.querySelector('svg');
                const use=svg.querySelector('use');
                const symbol=document.querySelector(use.getAttribute('href'));
                const d=symbol.querySelector('path').getAttribute('d');
                const arc=document.createElementNS('http://www.w3.org/2000/svg','path');
                arc.setAttribute('d','M'+d.slice(1).split(/[Mm]/)[0]);
                svg.appendChild(arc);
                const len=arc.getTotalLength();
                const pts=[1,.75,.5,.25,0].map(t=>{
                    const q=arc.getPointAtLength(len*t);return [q.x,q.y];
                });
                arc.remove();
                let area=0;
                for(let i=0;i<pts.length;i++){
                    const a=pts[i],b=pts[(i+1)%pts.length];
                    area+=a[0]*b[1]-b[0]*a[1];
                }
                return {d,direction:Math.sign(area),transform:getComputedStyle(svg).transform};
            }""")
            assert icon["d"] == {
                "left": "M4 10a8 8 0 1 1 2 8M4 4v6h6",
                "right": "M20 10a8 8 0 1 0-2 8m2-14v6h-6"
            }[side], icon
            assert icon["transform"]=="none",icon
            assert icon["direction"]==(1 if side=="right" else -1),icon
            for flat in (True,False):
                setup(flat,2)
                before=mark()
                button(1 if side=="right" else -1)
                settle()
                change=delta(before,mark())
                if change*icon["direction"]<=1:
                    failures.append(("button arrow",side,flat,change))
        print("PASS: rotate buttons follow their arrow icons.",flush=True)

        def near_x():
            return pg.evaluate("() => View.project(10,7).x-View.project(7,7).x")

        def option_toggle(enabled):
            pg.locator('[data-do=options]').first.evaluate("el=>el.click()")
            toggle=pg.locator("#opt-reverse-twist")
            toggle.set_checked(enabled)
            pg.locator('#modal [data-do=close]').click()

        pg.locator('[data-do=options]').first.evaluate("el=>el.click()")
        assert not pg.locator("#opt-reverse-twist").is_checked(), "Reverse twist must default to off"
        pg.locator('#modal [data-do=close]').click()

        def check_settings(reversed_twist):
            for flat in (True,False):
                # Check yaw, which gives the exact amount as well as direction.
                setup(flat,2)
                before=mark()
                twist(1)
                settle()
                change=delta(before,mark())
                assert change*(-1 if reversed_twist else 1)>1,(flat,reversed_twist,change)
                assert abs(state()["yaw"]-(-.4 if reversed_twist else .4))<.01,state()

                setup(flat,2)
                before_near=near_x()
                drag(1)
                settle()
                assert near_x()>before_near+1,(flat,"right drag near edge")
                assert abs(state()["yaw"]+96*.009)<.001,state()

                for d in (1,-1):
                    setup(flat,2)
                    button(d)
                    settle()
                    assert abs(state()["yaw"]-d*math.pi/6)<.001,state()

                # One-finger touch drag still pans the board with the finger.
                setup(flat,2)
                before_pos=pg.evaluate("View.project(7,7)")
                pt=before_pos
                cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":pt["x"],"y":pt["y"],"id":1}]})
                for k in range(1,5):
                    cdp.send("Input.dispatchTouchEvent",{"type":"touchMove","touchPoints":[{"x":pt["x"]+k*8,"y":pt["y"],"id":1}]})
                    pg.wait_for_timeout(30)
                cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
                settle()
                after_pos=pg.evaluate("View.project(7,7)")
                assert after_pos["x"]>before_pos["x"]+1,(flat,before_pos,after_pos)
                assert abs(state()["yaw"])<.001,state()

        check_settings(False)
        option_toggle(True)
        assert pg.evaluate("JSON.parse(localStorage.getItem('ws2-options')).reverseTwist") is True

        pg.reload()
        pg.wait_for_function('document.documentElement.dataset.ready==="true"')
        pg.locator('[data-do=options]').first.evaluate("el=>el.click()")
        assert pg.locator("#opt-reverse-twist").is_checked(), "Reverse twist did not persist"
        pg.locator('#modal [data-do=close]').click()
        if not pg.locator("#board-canvas").is_visible():
            pg.click('#continue')
        pg.wait_for_timeout(300)
        pg.evaluate("() => {testClock.pause();window.motionImmediate=true;}")
        if pg.locator('[data-do=ready]').is_visible():
            pg.locator('[data-do=ready]').click()
        check_settings(True)

        option_toggle(False)
        assert pg.evaluate("JSON.parse(localStorage.getItem('ws2-options')).reverseTwist") is False
        check_settings(False)
        print("PASS: Reverse twist defaults off, persists after reload, and leaves drag and buttons unchanged.",flush=True)

        assert not errors,errors
        assert not failures,failures
        print("PASS: twist follows the fingers; drag and rotate buttons keep their previous directions.",flush=True)
    finally:
        browser.close()
