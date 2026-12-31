"""Run: python tests/test_tile_values_ui.py [URL] [version] [screenshot directory]"""
import sys, os, json
from playwright.sync_api import sync_playwright

URL=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:18766/'
EXPECT=sys.argv[2] if len(sys.argv)>2 else '2.4.0'
OUT=sys.argv[3] if len(sys.argv)>3 else '/tmp/word-stacker-shots'
os.makedirs(OUT,exist_ok=True)

with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,
  args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
 try:
  c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True,service_workers='block',reduced_motion='reduce')
  pg=c.new_page();pg.set_default_timeout(15000)
  errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
  pg.goto(URL);pg.wait_for_function('document.documentElement.dataset.ready==="true"')
  assert pg.evaluate('WordStacker.version')==EXPECT
  c.add_init_script("""(()=>{const s=sessionStorage.getItem('tile-fixture');if(!s)return;sessionStorage.removeItem('tile-fixture');
   localStorage.setItem('ws2-options',JSON.stringify({muted:true,flat:true}));
   localStorage.setItem('ws2-local',JSON.stringify({game:JSON.parse(s),draft:[],handoff:false}));
   localStorage.setItem('ws2-active',JSON.stringify({kind:'local'}));})();""")
  for legacy in [False,True]:
   pg.evaluate("""legacy=>{
    const g=E.create({type:'local',mode:'standard',players:[{name:'Kyler'},{name:'Myleena'}]});
    const all=[...g.players[0].rack,...g.players[1].rack,...g.bag];
    g.players[0].rack=[...'AUCZ_BT'].map(l=>all.splice(all.findIndex(t=>t.l===l),1)[0]);
    g.players[1].rack=all.splice(0,7);g.bag=all;
    if(legacy){
     delete g.rulesVersion;delete g.tileValues;delete g.tileCounts;
     const kept={};
     const original=[...g.players[0].rack,...g.players[1].rack,...g.bag];
     // Retain the arranged racks, then rebuild the rest with the original counts.
     const fixed=[...g.players[0].rack,...g.players[1].rack];
     for(const t of fixed)kept[t.l]=(kept[t.l]||0)+1;
     g.bag=g.bag.filter(t=>{kept[t.l]=(kept[t.l]||0)+1;return kept[t.l]<=E.L[t.l][0];});
    }
    sessionStorage.setItem('tile-fixture',JSON.stringify(g));
   }""",legacy)
   pg.reload();pg.wait_for_function('document.documentElement.dataset.ready==="true"');pg.wait_for_timeout(200)
   if pg.locator('[data-do=ready]').is_visible():pg.locator('[data-do=ready]').tap()
   values=pg.locator('#rack .rack-tile').evaluate_all("""els=>els.map(e=>e.querySelector('.face b').textContent+':'+e.querySelector('.face small').textContent)""")
   expected=['A:1','U:1','C:3','Z:10','★:','B:3','T:1'] if legacy else ['A:0','U:5','C:4','Z:6','★:5','B:4','T:2']
   assert values==expected,values
   if not legacy:pg.screenshot(path=OUT+'/v236-tile-values.png')
   pg.locator('[data-do=menu]').tap();pg.locator('#modal [data-do=rules]').tap()
   table=pg.locator('.tile-values')
   assert table.is_visible()
   text=table.inner_text()
   tiles={}
   for row in table.locator('tbody tr').all():
    pts,letters=row.locator('th,td').all_inner_texts()
    for letter in letters.split():tiles[letter]=int(pts)
   expected_tiles=pg.evaluate("Object.fromEntries(Object.entries(E.valuesFor(WordStacker.game)))")
   for l,v in expected_tiles.items():assert tiles['Blank' if l=='_' else l]==v,(l,v,tiles)
   assert pg.locator('.tile-counts>div').count()==27
   actual=pg.locator('.tile-counts>div span').all_inner_texts()
   total=100 if legacy else 132
   assert sum(map(int,actual))==total,(actual,total)
   assert pg.locator('#bag').get_attribute('data-total')==str(total)
   assert pg.locator('#bag').text_content().startswith(str(total-14)+' in bag')
 

   if not legacy:
    table.scroll_into_view_if_needed()
    pg.screenshot(path=OUT+'/v236-rules-values.png')
  assert not errors,errors
  print('PASS new and legacy tile faces and rules',URL,flush=True)
 finally:b.close()
