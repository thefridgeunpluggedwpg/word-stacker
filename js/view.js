'use strict';
const View=(()=>{
let renderer,scene,camera,canvas,host,tileGroup,ghostGroup,hover,markGroup;
let w=1,h=1,rect={left:0,top:0,width:1,height:1},dirty=true;
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const cam={zoom:1,x:0,z:0,yaw:0},target={zoom:1,x:0,z:0,yaw:0};
let vx=0,vz=0,flat=false,active=false,last=performance.now(),interacting=false;
let handlers={},lastBoardKey='',animations=[];
const tileMats={},pointers=new Map();
let gesture=null,lastTap={time:0,x:0,y:0};
const MIN=1,MAX=3.6;
const ray=new THREE.Raycaster(),plane=new THREE.Plane(new THREE.Vector3(0,1,0),0);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
function rng(seed){return()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};}
function texture(width,height,draw,repeat=false){
 const c=document.createElement('canvas');c.width=width;c.height=height;
 const x=c.getContext('2d');draw(x,width,height);
 const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;
 t.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
 if(repeat){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeat,repeat);}
 return t;
}
function material(color,extra={}){return new THREE.MeshStandardMaterial({color,roughness:.65,...extra});}
function box(parent,sx,sy,sz,x,y,z,mat,shadow=false){
 const m=new THREE.Mesh(new THREE.BoxGeometry(sx,sy,sz),mat);m.position.set(x,y,z);
 m.receiveShadow=true;m.castShadow=shadow;parent.add(m);return m;
}
function rounded(w,h,r){
 const s=new THREE.Shape(),a=-w/2,b=-h/2;
 s.moveTo(a+r,b);s.lineTo(a+w-r,b);s.quadraticCurveTo(a+w,b,a+w,b+r);
 s.lineTo(a+w,b+h-r);s.quadraticCurveTo(a+w,b+h,a+w-r,b+h);
 s.lineTo(a+r,b+h);s.quadraticCurveTo(a,b+h,a,b+h-r);
 s.lineTo(a,b+r);s.quadraticCurveTo(a,b,a+r,b);return s;
}
let tileGeo,faceGeo,ghostGeo;
const players=['#236b91','#b85b35','#527b45','#73598e'];
function tileFace(letter,blank,pending){
 const key=letter+':'+(blank?1:0)+':'+(pending?1:0);
 if(tileMats[key])return tileMats[key];
 const R=rng(letter.charCodeAt(0)*91+7);
 const t=texture(128,128,(c)=>{
  const g=c.createLinearGradient(0,0,128,128);
  g.addColorStop(0,pending?'#e5f3ef':'#fff9e8');g.addColorStop(.5,pending?'#cfe5df':'#f6ecd4');g.addColorStop(1,pending?'#bad8d2':'#e8d9b9');
  c.fillStyle=g;c.fillRect(0,0,128,128);
  for(let i=0;i<180;i++){c.fillStyle=R()>.5?'rgba(90,65,40,.09)':'rgba(255,255,255,.32)';c.fillRect(R()*128,R()*128,1+R()*2,1+R()*2);}
  c.strokeStyle='rgba(120,91,55,.23)';c.lineWidth=2;c.strokeRect(7,7,114,114);
  c.strokeStyle='rgba(255,255,255,.65)';c.beginPath();c.moveTo(8,10);c.lineTo(118,10);c.stroke();
  c.textAlign='center';c.textBaseline='middle';c.fillStyle='rgba(255,255,255,.8)';
  c.font='700 83px "Zilla Slab", Georgia, serif';c.fillText(letter,62,67);
  c.fillStyle=blank?'#386f88':'#203c49';c.fillText(letter,61,64);
  c.font='700 24px Onest, sans-serif';c.textAlign='right';
  c.fillText(blank?'0':String(E.L[letter]?.[1]??''),114,108);
 });
 return tileMats[key]=new THREE.MeshStandardMaterial({map:t,roughness:.38,transparent:true});
}
const sideMats=players.map(c=>material(c,{roughness:.48}));
const pendingMat=material('#4e9a95',{roughness:.4,transparent:true,opacity:.88});
function makeTile(t,pending=false){
 const g=new THREE.Group();
 const body=new THREE.Mesh(tileGeo,pending?pendingMat:sideMats[(t.p||0)%4]);
 body.castShadow=true;body.receiveShadow=true;g.add(body);
 const face=new THREE.Mesh(faceGeo,tileFace(t.l,t.b,pending));face.rotation.x=-Math.PI/2;face.position.y=.252;face.receiveShadow=true;g.add(face);
 g.userData={r:t.r,c:t.c};return g;
}
function buildRoom(){
 const R=rng(12);
 const wood=texture(512,512,(c,w,h)=>{
  for(let i=0;i<8;i++){
   const y=i*64;c.fillStyle=['#82532f','#8d5c35','#79502f','#94643c'][i%4];c.fillRect(0,y,w,64);
   for(let j=0;j<34;j++){c.strokeStyle=R()>.45?'rgba(55,29,16,.16)':'rgba(255,218,160,.13)';c.lineWidth=.6+R()*2;c.beginPath();
    const yy=y+R()*64;c.moveTo(0,yy);for(let x=0;x<=w;x+=32)c.lineTo(x,yy+Math.sin(x*.018+j)*2.5+Math.sin(x*.041+i)*1.2);c.stroke();}
   c.fillStyle='rgba(45,25,15,.42)';c.fillRect(0,y,w,2);
   const seam=(i*173)%512;c.fillRect(seam,y,2,64);
  }
 },1);
 wood.wrapS=wood.wrapT=THREE.RepeatWrapping;wood.repeat.set(2,1.5);
 box(scene,31,1.2,24,0,-1.0,0,material('#ffffff',{map:wood,roughness:.48}),false);
 const dark=material('#4c3022',{roughness:.6});
 box(scene,30.5,.7,23.5,0,-1.9,0,dark);
 for(const x of [-13.5,13.5])for(const z of [-10,10])box(scene,1.3,10,1.3,x,-7,z,dark);
 const floor=texture(256,256,(c,w,h)=>{c.drawImage(wood.image,0,0,w,h);c.fillStyle='rgba(48,32,24,.35)';c.fillRect(0,0,w,h);},12);
 box(scene,90,.4,90,0,-12,0,material('#ffffff',{map:floor,roughness:.85}));
 const rug=texture(512,512,(c,w,h)=>{
  c.fillStyle='#7a3e32';c.fillRect(0,0,w,h);
  for(const [inset,col,lw] of [[12,'#c9a66c',12],[32,'#304f50',20],[50,'#c9a66c',4]]){c.strokeStyle=col;c.lineWidth=lw;c.strokeRect(inset,inset,w-2*inset,h-2*inset);}
  for(let x=80;x<450;x+=70)for(let y=80;y<450;y+=70){c.fillStyle='rgba(218,184,124,.32)';c.beginPath();c.moveTo(x,y-20);c.lineTo(x+20,y);c.lineTo(x,y+20);c.lineTo(x-20,y);c.closePath();c.fill();}
 });
 box(scene,48,.12,40,0,-11.7,0,material('#ffffff',{map:rug,roughness:1}));
 const wallTex=texture(256,256,(c,w,h)=>{
  c.fillStyle='#52766d';c.fillRect(0,0,w,h);
  c.fillStyle='rgba(220,207,157,.13)';for(let x=0;x<256;x+=32)c.fillRect(x,0,12,256);
  c.fillStyle='rgba(30,62,57,.18)';
  for(let y=16;y<256;y+=64)for(let x=16;x<256;x+=64){c.beginPath();c.ellipse(x+(y%128?16:0),y,5,10,0,0,Math.PI*2);c.fill();}
 },1);
 wallTex.wrapS=wallTex.wrapT=THREE.RepeatWrapping;wallTex.repeat.set(12,5);
 const wall=material('#ffffff',{map:wallTex,roughness:.95});
 const panel=material('#67452f',{roughness:.7}),trim=material('#b58b58',{roughness:.55});
 // Four walls keep the room complete when orbiting.
 for(let side=0;side<4;side++){
  const g=new THREE.Group();g.rotation.y=side*Math.PI/2;scene.add(g);
  const d=side%2?25:29;
  box(g,60,34, .6,0,4,-d,wall);
  box(g,60,9,.8,0,-7.5,-d+.5,panel);
  box(g,60,.45,1,0,-2.9,-d+.8,trim);
  for(let x=-27;x<=27;x+=6)box(g,.22,8,.3,x,-7.5,-d+1,trim);
  if(side===0||side===2){
   // Evening window with curtains.
   const night=texture(256,256,(c)=>{const gr=c.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#243f59');gr.addColorStop(1,'#c58b62');c.fillStyle=gr;c.fillRect(0,0,256,256);
    c.fillStyle='#f5dfaa';c.beginPath();c.arc(181,62,18,0,Math.PI*2);c.fill();
    for(let i=0;i<30;i++){c.fillStyle='rgba(255,244,215,.7)';c.fillRect(R()*256,R()*130,2,2);}
    c.fillStyle='#314d4a';for(let i=0;i<9;i++){c.beginPath();c.moveTo(i*34-20,256);c.lineTo(i*34+4,145+R()*45);c.lineTo(i*34+40,256);c.fill();}});
   box(g,12.8,11,.5,-5,5,-d+1,trim);
   const win=new THREE.Mesh(new THREE.PlaneGeometry(11.8,10),new THREE.MeshBasicMaterial({map:night}));win.position.set(-5,5,-d+1.28);g.add(win);
   box(g,.35,10,.3,-5,5,-d+1.45,panel);box(g,11.8,.35,.3,-5,5,-d+1.45,panel);
   const curtain=material(side===0?'#a4543b':'#a47a3d',{roughness:1});
   for(const x of [-12,-11.2,1.2,2]){const m=new THREE.Mesh(new THREE.CylinderGeometry(.65,.8,13,10),curtain);m.position.set(x,4.7,-d+1.8);g.add(m);}
   shelf(g,12,-d+2,R);
   picture(g,-20,5,-d+1,side);
  }else{
   shelf(g,-10,-d+2,R);shelf(g,14,-d+2,R);
   picture(g,2,5,-d+1,side+2);
  }
 }
 // Tabletop still life, outside the board.
 const linen=texture(256,256,(c,w,h)=>{c.fillStyle='#d8c6a1';c.fillRect(0,0,w,h);c.fillStyle='rgba(43,91,103,.55)';for(let i=0;i<256;i+=32)c.fillRect(0,i,256,5);c.fillStyle='rgba(255,255,255,.2)';for(let i=0;i<256;i+=4)c.fillRect(i,0,1,256);});
 box(scene,4,.06,20,-12.3,-.36,0,material('#ffffff',{map:linen,roughness:1}));
 // Lamp at the back-right.
 const brass=material('#a77c3e',{metalness:.55,roughness:.35});
 const base=new THREE.Mesh(new THREE.CylinderGeometry(1.25,1.5,.35,24),brass);base.position.set(12.1,-.2,-7.8);scene.add(base);
 const stem=new THREE.Mesh(new THREE.CylinderGeometry(.17,.22,5,12),brass);stem.position.set(12.1,2.4,-7.8);scene.add(stem);
 const shade=new THREE.Mesh(new THREE.CylinderGeometry(1.25,2.35,2.5,32,1,true),material('#e8b96d',{side:THREE.DoubleSide,emissive:'#a86525',emissiveIntensity:.45}));
 shade.position.set(12.1,5.5,-7.8);scene.add(shade);
 const lamp=new THREE.PointLight('#ffc77e',.9,35,1.3);lamp.position.set(12,5,-7);scene.add(lamp);
 // Books and a mug.
 const books=[['#315f65',.5],['#a34f39',.42],['#c2a36d',.35]];let by=-.4;
 books.forEach(([col,th],i)=>{const b=box(scene,3.4-i*.25,th,2.5-i*.15,11.8,by+th/2,5.8-i*.1,material(col));b.rotation.y=.15-i*.19;b.castShadow=true;by+=th;
  box(scene,3.15-i*.25,th*.55,2.53-i*.15,11.8,by-th/2,5.8-i*.1,material('#eadfc4')).rotation.y=b.rotation.y;
 });
 const cup=new THREE.Group();cup.position.set(-12.1,-.3,3.5);scene.add(cup);
 const ceramic=material('#e8ddc2',{roughness:.28});
 const saucer=new THREE.Mesh(new THREE.CylinderGeometry(1.45,1.2,.15,32),ceramic);cup.add(saucer);
 const mug=new THREE.Mesh(new THREE.CylinderGeometry(.9,.72,1.45,32),material('#28677a',{roughness:.3}));mug.position.y=.8;mug.castShadow=true;cup.add(mug);
 const coffee=new THREE.Mesh(new THREE.CircleGeometry(.76,32),material('#3d261b',{roughness:.2}));coffee.rotation.x=-Math.PI/2;coffee.position.y=1.53;cup.add(coffee);
 const handle=new THREE.Mesh(new THREE.TorusGeometry(.43,.15,10,20),material('#28677a'));handle.position.set(.94,.8,0);cup.add(handle);
 // Small potted plant.
 const pot=new THREE.Mesh(new THREE.CylinderGeometry(1,.72,1.5,20),material('#b96b48'));pot.position.set(-12,.35,-7);pot.castShadow=true;scene.add(pot);
 for(let i=0;i<9;i++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(1,10,8),material(i%2?'#3f7151':'#59875a'));const a=i*2.4;
 leaf.scale.set(.38,1.25,.16);leaf.position.set(-12+Math.cos(a)*.5,1.7+(i%3)*.2,-7+Math.sin(a)*.5);leaf.rotation.set(Math.sin(a)*.7,0,-Math.cos(a)*.7);scene.add(leaf);}
 // Cloth drawstring tile bag.
 const bag=new THREE.Mesh(new THREE.SphereGeometry(1.35,18,14),material('#365e65',{roughness:1}));bag.scale.set(1,.65,.85);bag.position.set(11.8,.35,-1);bag.castShadow=true;scene.add(bag);
 const neck=new THREE.Mesh(new THREE.CylinderGeometry(.65,.4,.7,14),material('#365e65',{roughness:1}));neck.position.set(11.8,1.25,-1);scene.add(neck);
}
function shelf(g,x,z,R){
 const wood=material('#5b3b28');
 for(const dx of [-4,4])box(g,.4,15,2,x,-1,z,wood);
 for(let k=0;k<4;k++){
  const y=-8+k*4.5;box(g,8.4,.35,2,x,y,z,wood);
  if(k===3)continue;
  let xx=x-3.5;
  while(xx<x+3.3){const bw=.35+R()*.45,bh=2+R()*1.6;
   box(g,bw,bh,1.2,xx+bw/2,y+.18+bh/2,z+.15,material(['#9e503b','#c0a06a','#315c60','#ddd0ac','#596d43','#754b46'][Math.floor(R()*6)]));xx+=bw+.08;}
 }
}
function picture(g,x,y,z,seed){
 box(g,6.5,7.5,.35,x,y,z,material('#8b603b'));
 box(g,5.7,6.7,.4,x,y,z+.1,material('#eee0bd'));
 const art=texture(128,160,(c)=>{c.fillStyle=['#d9b77d','#c77b55','#93aaa0','#d6c7a4'][seed%4];c.fillRect(0,0,128,160);
 c.fillStyle='#eadbb5';c.beginPath();c.arc(78,47,23,0,7);c.fill();
 c.fillStyle='#315e61';c.beginPath();c.moveTo(0,110);c.lineTo(43,55);c.lineTo(100,120);c.lineTo(128,90);c.lineTo(128,160);c.lineTo(0,160);c.fill();
 c.fillStyle='#8c4936';c.beginPath();c.moveTo(0,140);c.quadraticCurveTo(75,90,128,130);c.lineTo(128,160);c.lineTo(0,160);c.fill();});
 const p=new THREE.Mesh(new THREE.PlaneGeometry(4.8,5.8),new THREE.MeshBasicMaterial({map:art}));p.position.set(x,y,z+.32);g.add(p);
}
function buildBoard(){
 const frame=material('#174f70',{roughness:.38});
 box(scene,16.5,.7,16.5,0,-.43,0,frame,true);
 const edge=material('#d9c49c',{roughness:.4});
 box(scene,16.7,.16,16.7,0,-.75,0,edge);
 const R=rng(44);
 const t=texture(1536,1536,(c,W)=>{
  const S=W/15;
  c.fillStyle='#174f70';c.fillRect(0,0,W,W);
  for(let r=0;r<15;r++)for(let col=0;col<15;col++){
   const p=E.P[r][col],x=col*S,y=r*S;
   const colors=['#e6dfc8','#b4d4d5','#78aebc','#e8c88e','#c94e2d'];
   c.fillStyle=colors[p];c.beginPath();
   if(c.roundRect)c.roundRect(x+2,y+2,S-4,S-4,7);else c.rect(x+2,y+2,S-4,S-4);c.fill();
   c.fillStyle='rgba(255,255,255,.32)';c.fillRect(x+8,y+4,S-16,2);
   c.fillStyle='rgba(45,55,48,.12)';c.fillRect(x+7,y+S-6,S-14,3);
   for(let j=0;j<12;j++){c.fillStyle='rgba(80,65,45,.08)';c.fillRect(x+R()*S,y+R()*S,2,2);}
   if(r===7&&col===7){
    c.fillStyle='#174f70';c.beginPath();for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,rad=i%2?14:32;c.lineTo(x+S/2+Math.cos(a)*rad,y+S/2+Math.sin(a)*rad);}c.closePath();c.fill();
   }else if(p){
    c.textAlign='center';c.textBaseline='middle';c.fillStyle=p===4?'#fff9e8':'#173e50';
    c.font='700 43px "Zilla Slab", Georgia, serif';c.fillText(p===1||p===3?'2×':'3×',x+S/2,y+S*.43);
    c.font='700 20px Onest, sans-serif';c.fillText(p<=2?'LETTER':'WORD',x+S/2,y+S*.76);
   }else{
    c.fillStyle='rgba(23,79,112,.16)';c.beginPath();c.arc(x+S/2,y+S/2,3,0,Math.PI*2);c.fill();
   }
  }
 });
 const board=new THREE.Mesh(new THREE.PlaneGeometry(15,15),material('#ffffff',{map:t,roughness:.82}));
 board.rotation.x=-Math.PI/2;board.position.y=-.065;board.receiveShadow=true;scene.add(board);
 const corner=material('#e9dcc0',{roughness:.35});
 for(const x of [-7.9,7.9])for(const z of [-7.9,7.9]){const m=new THREE.Mesh(new THREE.CylinderGeometry(.19,.19,.08,4),corner);m.position.set(x,-.04,z);scene.add(m);}
}
function init(el,hnd){
 host=el;handlers=hnd;canvas=document.createElement('canvas');canvas.id='board-canvas';canvas.tabIndex=0;
 canvas.setAttribute('aria-label','Game board. Drag to pan, scroll to zoom. Use arrow keys and Enter to play with the keyboard.');
 host.prepend(canvas);
 renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'default'});
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.75));
 renderer.outputEncoding=THREE.sRGBEncoding;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
 scene=new THREE.Scene();scene.background=new THREE.Color('#52766d');
 camera=new THREE.PerspectiveCamera(36,1,.1,180);
 scene.add(new THREE.HemisphereLight('#fff5df','#8b7760',.85));
 const key=new THREE.DirectionalLight('#fff0d5',.85);key.position.set(-8,22,10);key.castShadow=true;
 key.shadow.mapSize.set(1024,1024);Object.assign(key.shadow.camera,{left:-16,right:16,top:16,bottom:-16,near:1,far:60});
 key.shadow.bias=-.0006;key.shadow.normalBias=.025;scene.add(key);
 const fill=new THREE.DirectionalLight('#dcecf2',.35);fill.position.set(10,12,-8);scene.add(fill);
 tileGeo=new THREE.ExtrudeGeometry(rounded(.86,.86,.09),{depth:.16,bevelEnabled:true,bevelThickness:.045,bevelSize:.045,bevelSegments:2,steps:1,curveSegments:3});
 tileGeo.rotateX(-Math.PI/2);tileGeo.translate(0,.17,0);
 // The extruded shape is centered on its depth through the following adjustment.
 tileGeo.computeBoundingBox();const bb=tileGeo.boundingBox;tileGeo.translate(0,-(bb.min.y+bb.max.y)/2,0);
 tileGeo.computeBoundingBox();
 faceGeo=new THREE.PlaneGeometry(.82,.82);
 // Place face just above the actual top of the beveled body.
 buildRoom();buildBoard();
 tileGroup=new THREE.Group();ghostGroup=new THREE.Group();markGroup=new THREE.Group();scene.add(tileGroup,ghostGroup,markGroup);
 hover=new THREE.Mesh(new THREE.PlaneGeometry(.96,.96),new THREE.MeshBasicMaterial({color:'#e3a72f',transparent:true,opacity:.65,depthWrite:false,side:THREE.DoubleSide}));
 hover.rotation.x=-Math.PI/2;hover.visible=false;scene.add(hover);
 new ResizeObserver(resize).observe(host);
 bind();resize();requestAnimationFrame(loop);
}
let faceTop=.13;
function clear(g){while(g.children.length)g.remove(g.children[0]);}
function sync(g,pending=[],hidden=null){
 if(!renderer||!g)return;
 clear(tileGroup);clear(ghostGroup);clear(markGroup);animations=[];
 const newGame=lastBoardKey!==g.id;lastBoardKey=g.id;
 tileGeo.computeBoundingBox();faceTop=tileGeo.boundingBox.max.y+.003;
 const H=.26;
 g.board.forEach((row,r)=>row.forEach((st,c)=>st.forEach((t,k)=>{
  const m=makeTile({...t,r,c});m.position.set(c-7,.08+k*H,r-7);m.children[1].position.y=faceTop;
  m.userData={r,c,id:t.id,pending:false};tileGroup.add(m);
 })));
 for(const p of pending){
  const k=g.board[p.r][p.c].length;const m=makeTile(p,true);m.position.set(p.c-7,.08+k*H,p.r-7);m.children[1].position.y=faceTop;
  m.userData={r:p.r,c:p.c,id:p.id,pending:true};
  if(hidden===p.id)m.visible=false;
  ghostGroup.add(m);
 }
 const lastPlay=[...g.history].reverse().find(x=>x.type==='play');
 if(lastPlay&&!newGame||lastPlay){
  for(const [r,c] of lastPlay.cells){
   const ring=new THREE.Mesh(markGeo||(markGeo=new THREE.PlaneGeometry(.98,.98)),markMat||(markMat=new THREE.MeshBasicMaterial({color:'#f0b93e',transparent:true,opacity:.9,side:THREE.DoubleSide})));
   ring.rotation.x=-Math.PI/2;ring.position.set(c-7,-.045,r-7);markGroup.add(ring);
  }
 }
 dirty=true;
}
let markGeo=null,markMat=null;
function animate(cells){
 if(!renderer||reduced.matches)return;
 cells.forEach(([r,c],i)=>{
  const list=tileGroup.children.filter(m=>m.userData.r===r&&m.userData.c===c);
  const m=list[list.length-1];if(m)animations.push({m,y:m.position.y,t:-i*.045});
 });dirty=true;
}
function resize(){
 if(!host)return;const b=host.getBoundingClientRect();
 if(b.width<1||b.height<1)return;
 const oldW=w,oldH=h;rect={left:b.left,top:b.top,width:b.width,height:b.height};w=b.width;h=b.height;
 renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;
 updateCamera();
}
function updateCamera(){
 if(!camera)return;
 const tilt=flat?0:smooth((cam.zoom-1)/1.8)*(1.08);
 // Orbiting at the overview also introduces a gentle tilt so the rotation remains useful.
 const yaw=cam.yaw;
 const angle=tilt;
 const fov=camera.fov*Math.PI/180;
 const fitV=8.65/Math.tan(fov/2);
 const fitH=8.65/(Math.tan(fov/2)*camera.aspect);
 const topBar=host?.querySelector('.view-tools');
 const desktopTools=matchMedia('(min-width:1000px) and (min-height:541px)').matches;
 const tools=document.querySelector('.view-tools');
 if(tools){if(desktopTools&&tools.parentElement===host)document.querySelector('.game-head').insertBefore(tools,document.querySelector('.game-head .toolset'));else if(!desktopTools&&tools.parentElement!==host)host.appendChild(tools);}
 let reserved=0,reservedRight=0;
 const activeTopBar=host?.querySelector('.view-tools');
 if(activeTopBar){
  if(activeTopBar.offsetHeight>activeTopBar.offsetWidth*1.5)reservedRight=Math.min(w*.3,activeTopBar.offsetWidth+22);
  else reserved=Math.min(h*.25,activeTopBar.offsetTop+activeTopBar.offsetHeight+4);
 }
 const lens=smooth((angle)/1.22);
 const newFov=36+10*lens;
 if(Math.abs(camera.fov-newFov)>.001){camera.fov=newFov;}
 const lensScale=Math.tan(36*Math.PI/360)/Math.tan(newFov*Math.PI/360);
 let dist=Math.max(fitV*h/Math.max(1,h-reserved),fitH*w/Math.max(1,w-reservedRight))/cam.zoom*lensScale;
 camera.setViewOffset(w,h,reservedRight/2,-reserved/2,w,h);
 // Give rotated overview enough room to keep the whole board visible.
 const extra=1+(Math.abs(Math.sin(yaw))+Math.abs(Math.cos(yaw))-1)*.0;
 dist*=extra;
 const cy=Math.cos(angle);
 camera.position.set(cam.x+Math.sin(yaw)*Math.sin(angle)*dist,cy*dist,cam.z+Math.cos(yaw)*Math.sin(angle)*dist);
 camera.up.set(-Math.sin(yaw),0,-Math.cos(yaw));
 // At top-down, use a rotated up vector; at tilt, world up is stable.
 const up=new THREE.Vector3(-Math.sin(yaw)*Math.cos(angle),Math.sin(angle),-Math.cos(yaw)*Math.cos(angle));
 camera.up.copy(up);
 camera.lookAt(cam.x,0,cam.z);camera.rotateX(.20*lens);camera.updateMatrixWorld(true);
}
function setRay(clientX,clientY){
 // Cached viewport bounds; resizing and scrolling refresh them.
 const x=(clientX-rect.left)/w*2-1,y=-(clientY-rect.top)/h*2+1;
 ray.setFromCamera(new THREE.Vector2(x,y),camera);
}
function ground(clientX,clientY,y=0){
 if(!camera)return null;setRay(clientX,clientY);plane.constant=-y;
 const p=new THREE.Vector3();return ray.ray.intersectPlane(plane,p)?p:null;
}
function pick(clientX,clientY){
 if(!renderer)return null;
 setRay(clientX,clientY);
 const hits=ray.intersectObjects([...ghostGroup.children,...tileGroup.children].filter(o=>o.visible),true);
 for(const hit of hits){let o=hit.object;while(o&&o.parent!==tileGroup&&o.parent!==ghostGroup)o=o.parent;if(o&&o.visible){
   // Use the topmost tile in the same stack.
   const {r,c}=o.userData;
   const pg=ghostGroup.children.find(m=>m.userData.r===r&&m.userData.c===c);
   return {...(pg||o).userData};
 }}
 return groundCell(clientX,clientY);
}
function groundCell(clientX,clientY){
 const p=ground(clientX,clientY,-.06);if(!p)return null;
 const c=Math.round(p.x+7),r=Math.round(p.z+7);
 return r>=0&&r<15&&c>=0&&c<15?{r,c,pending:false}:null;
}
function dropCell(clientX,clientY){
 if(clientX<rect.left||clientX>rect.left+w||clientY<rect.top||clientY>rect.top+h)return null;
 return pick(clientX,clientY);
}
function project(r,c,y=.1){
 const v=new THREE.Vector3(c-7,y,r-7).project(camera);
 return {x:rect.left+(v.x+1)/2*w,y:rect.top+(1-v.y)/2*h};
}
function showHover(cell){
 if(!hover)return;hover.visible=!!cell;
 if(cell){hover.position.set(cell.c-7,-.025,cell.r-7);const s=handlers.height?.(cell.r,cell.c)||0;hover.position.y=s?-.05+s*.26+.02:-.025;}
 dirty=true;
}
function bounds(){
 const z=target.zoom;
 if(z<=1.015)return {x:0,z:0};
 const lim=Math.min(7.2,7.8*(1-1/z)+.6);
 return {x:lim,z:lim};
}
function constrain(obj=target){const b=boundsFor(obj.zoom);obj.zoom=clamp(obj.zoom,MIN,MAX);obj.x=clamp(obj.x,-b,b);obj.z=clamp(obj.z,-b,b);}
function boundsFor(z){return z<=1.015?0:Math.min(7.2,7.8*(1-1/z)+.6);}
function pan(dx,dy){
 // Convert screen movement into board movement using the current camera.
 const cx=rect.left+w/2,cy=rect.top+h/2;
 const a=ground(cx,cy),b=ground(cx+dx,cy+dy);
 let mx,mz;
 if(a&&b){mx=a.x-b.x;mz=a.z-b.z;}
 else{
  const scale=16/Math.min(w,h)/cam.zoom;
  mx=(-dx*Math.cos(cam.yaw)-dy*Math.sin(cam.yaw))*scale;
  mz=(dx*Math.sin(cam.yaw)-dy*Math.cos(cam.yaw))*scale;
 }
 // Derive a stable scale from the camera distance; avoid extreme horizon jumps.
 const maxMove=(Math.abs(dx)+Math.abs(dy)+1)*80/Math.min(w,h)/cam.zoom;
 if(Math.hypot(mx,mz)>maxMove){const f=maxMove/Math.hypot(mx,mz);mx*=f;mz*=f;}
 const lim=boundsFor(Math.max(target.zoom,cam.zoom));
 const rubber=(v,d)=> {
   if(lim===0)return clamp(v+d*.22,-.8,.8);
   if(Math.abs(v)>lim&&Math.sign(d)===Math.sign(v))d*=.28;
   return clamp(v+d,-lim-1.5,lim+1.5);
 };
 target.x=rubber(target.x,mx);target.z=rubber(target.z,mz);
 cam.x=target.x;cam.z=target.z;dirty=true;updateCamera();
 return {mx,mz};
}
function zoomAt(next,clientX,clientY,immediate=false){
 next=clamp(next,MIN,MAX);
 const p=ground(clientX,clientY);
 const old=target.zoom;
 if(p){
  // Preserve the point under the cursor approximately as scale changes.
  const f=old/next;
  target.x=p.x+(target.x-p.x)*f;
  target.z=p.z+(target.z-p.z)*f;
 }
 target.zoom=next;constrain();
 if(next===1){target.x=0;target.z=0;}
 if(immediate){Object.assign(cam,target);updateCamera();}
 vx=vz=0;dirty=true;
}
function reset(animateReset=true){
 target.zoom=1;target.x=0;target.z=0;
 target.yaw=Math.round(cam.yaw/(Math.PI*2))*Math.PI*2;
 vx=vz=0;if(!animateReset)Object.assign(cam,target);dirty=true;
}
function rotate(delta){target.yaw+=delta;if(target.zoom<1.25&&!flat)target.zoom=1.65;dirty=true;}
function setFlat(v){flat=!!v;dirty=true;updateCamera();}
function normalizeAngle(a){while(a>Math.PI)a-=Math.PI*2;while(a< -Math.PI)a+=Math.PI*2;return a;}
function pair(){const [a,b]=[...pointers.values()];return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(b.x-a.x,b.y-a.y),a:Math.atan2(b.y-a.y,b.x-a.x)};}
function bind(){
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button>2)return;
  refreshRect();vx=vz=0;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});interacting=true;
  if(pointers.size===1){
   const hit=pick(e.clientX,e.clientY);
   gesture={type:e.button===2||e.button===1||e.altKey?'orbit':'tap',id:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,time:performance.now(),hit,
    canDrag:!!hit?.pending&&handlers.canDrag?.(),samples:[]};
  }else if(pointers.size===2){
   if(gesture?.type==='tile')handlers.dragCancel?.();
   gesture={type:'multi',prev:pair()};showHover(null);
  }
 });
 canvas.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId)){
   if(e.pointerType==='mouse')showHover(handlers.wantsHover?.()?pick(e.clientX,e.clientY):null);
   return;
  }
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(!gesture)return;
  if(gesture.type==='multi'){
   if(pointers.size<2)return;
   const p=pair(),q=gesture.prev;
   const dx=p.x-q.x,dy=p.y-q.y;
   if(Math.abs(dx)+Math.abs(dy)>.01)pan(dx,dy);
   if(q.d>0&&p.d>0){
    let nz=target.zoom*p.d/q.d;
    // Slight elastic resistance beyond zoom limits.
    if(nz<MIN)nz=Math.max(.88,target.zoom+(nz-target.zoom)*.18);
    if(nz>MAX)nz=Math.min(MAX+.3,target.zoom+(nz-target.zoom)*.18);
    const anchor=ground(p.x,p.y),old=cam.zoom;
    cam.zoom=nz;target.zoom=nz;
    updateCamera();
    if(anchor&&nz>=MIN&&nz<=MAX){
      const after=ground(p.x,p.y);
      if(after){cam.x+=anchor.x-after.x;cam.z+=anchor.z-after.z;}
    }
    const da=normalizeAngle(p.a-q.a);
    cam.yaw-=da;target.yaw=cam.yaw;
    if(cam.zoom>1.01&&cam.zoom<=MAX)constrain(cam);
    else if(cam.zoom<=1.01){cam.x*=.85;cam.z*=.85;}
    Object.assign(target,{x:cam.x,z:cam.z});
    updateCamera();dirty=true;
   }
   gesture.prev=p;return;
  }
  const dx=e.clientX-gesture.lastX,dy=e.clientY-gesture.lastY;
  if(gesture.type==='tap'&&Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>7){
   if(gesture.canDrag){gesture.type='tile';handlers.dragStart?.(gesture.hit,e);}
   else gesture.type='pan';
  }
  if(gesture.type==='tile')handlers.dragMove?.(e.clientX,e.clientY);
  else if(gesture.type==='pan'){
   const d=pan(dx,dy),now=performance.now();
   gesture.samples.push({...d,now});if(gesture.samples.length>5)gesture.samples.shift();
  }else if(gesture.type==='orbit'){
   target.yaw-=dx*.009;cam.yaw=target.yaw;
   if(!flat&&target.zoom<1.3){target.zoom=1.65;}
   dirty=true;updateCamera();
  }
  gesture.lastX=e.clientX;gesture.lastY=e.clientY;
 });
 function end(e,cancel=false){
  if(!pointers.has(e.pointerId))return;
  pointers.delete(e.pointerId);
  const g=gesture;
  if(g?.type==='multi'){
   constrain();
   // Do not turn the remaining finger into a tap.
   if(pointers.size===1){const [id,p]=[...pointers.entries()][0];gesture={type:'ignore',id};}
   else if(!pointers.size)gesture=null;
  }else if(g){
   if(g.type==='tile'){if(cancel)handlers.dragCancel?.();else handlers.dragEnd?.(e.clientX,e.clientY);}
   else if(g.type==='pan'){
    const s=g.samples;
    if(!cancel&&s.length>1&&performance.now()-s[s.length-1].now<100){
      const dt=Math.max(16,s[s.length-1].now-s[0].now)/1000;
      vx=clamp(s.slice(1).reduce((a,b)=>a+b.mx,0)/dt,-18,18);
      vz=clamp(s.slice(1).reduce((a,b)=>a+b.mz,0)/dt,-18,18);
    }
    // Keep momentum within the normal bounds; spring back if released outside.
    const lim=boundsFor(cam.zoom);
    if(Math.abs(cam.x)>lim||Math.abs(cam.z)>lim){vx=vz=0;constrain();}
   }else if(g.type==='tap'&&!cancel){
    const now=performance.now();
    const cell=pick(e.clientX,e.clientY);
    const dbl=now-lastTap.time<310&&Math.hypot(e.clientX-lastTap.x,e.clientY-lastTap.y)<25;
    const consumed=handlers.tap?.(cell,e,dbl);
    if(dbl&&!consumed){zoomAt(target.zoom>1.3?1:2.15,e.clientX,e.clientY);lastTap.time=0;}
    else lastTap={time:now,x:e.clientX,y:e.clientY};
   }
   gesture=null;
  }
  if(!pointers.size)interacting=false;
 }
 canvas.addEventListener('pointerup',e=>end(e));
 canvas.addEventListener('pointercancel',e=>end(e,true));
 canvas.addEventListener('lostpointercapture',e=>{if(pointers.has(e.pointerId))end(e,true);});
 canvas.addEventListener('pointerleave',()=>{if(!pointers.size)showHover(null);});
 canvas.addEventListener('wheel',e=>{
  e.preventDefault();refreshRect();
  const unit=e.deltaMode===1?16:e.deltaMode===2?h:1;
  if(e.shiftKey){target.yaw-=e.deltaY*unit*.003;dirty=true;return;}
  const delta=(e.deltaY||0)*unit;
  // Trackpad pinch is delivered as a ctrl+wheel event.
  const sensitivity=e.ctrlKey?.012:.0022;
  if(Math.abs(e.deltaX)>Math.abs(e.deltaY)&&!e.ctrlKey){pan(-e.deltaX*unit,0);constrain();return;}
  zoomAt(target.zoom*Math.exp(-delta*sensitivity),e.clientX,e.clientY);
 },{passive:false});
 window.addEventListener('scroll',refreshRect,{passive:true});
}
function refreshRect(){if(!host)return;const b=host.getBoundingClientRect();rect={left:b.left,top:b.top,width:b.width,height:b.height};}
function autoPan(dt,x,y){
 if(x<rect.left-30||x>rect.left+w+30||y<rect.top-30||y>rect.top+h+30)return false;
 if(target.zoom<=1.02)return false;
 const edge=48;let dx=0,dy=0;
 if(x<rect.left+edge)dx=(rect.left+edge-x)/edge;
 else if(x>rect.left+w-edge)dx=-(x-(rect.left+w-edge))/edge;
 if(y<rect.top+edge)dy=(rect.top+edge-y)/edge;
 else if(y>rect.top+h-edge)dy=-(y-(rect.top+h-edge))/edge;
 if(!dx&&!dy)return false;
 const speed=400*dt;
 target.x=clamp(target.x, -boundsFor(target.zoom),boundsFor(target.zoom));
 pan(clamp(dx,-1,1)*speed,clamp(dy,-1,1)*speed);constrain();Object.assign(cam,{x:target.x,z:target.z});updateCamera();return true;
}
function focusCell(r,c){
 if(target.zoom<1.05)return;
 const p=project(r,c);
 if(p.x<rect.left+30||p.x>rect.left+w-30||p.y<rect.top+30||p.y>rect.top+h-30){target.x=c-7;target.z=r-7;constrain();dirty=true;}
}
function loop(now){
 requestAnimationFrame(loop);
 const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;
 if(!active||document.hidden)return;
 if(!interacting&&(Math.abs(vx)>.01||Math.abs(vz)>.01)){
  target.x+=vx*dt;target.z+=vz*dt;
  const lim=boundsFor(target.zoom);
  if(Math.abs(target.x)>lim){vx*=-.15;target.x=clamp(target.x,-lim-.5,lim+.5);}
  if(Math.abs(target.z)>lim){vz*=-.15;target.z=clamp(target.z,-lim-.5,lim+.5);}
  const decay=Math.exp(-4.8*dt);vx*=decay;vz*=decay;
  if(Math.abs(vx)<.08&&Math.abs(vz)<.08){vx=vz=0;constrain();}
  dirty=true;
 }else if(!interacting){
   const lim=boundsFor(target.zoom);
   if(target.zoom<MIN||target.zoom>MAX||Math.abs(target.x)>lim+.001||Math.abs(target.z)>lim+.001)constrain();
 }
 const k=reduced.matches?1:1-Math.exp(-13*dt);
 for(const p of ['zoom','x','z','yaw']){
  const d=target[p]-cam[p];
  if(Math.abs(d)>.0005){cam[p]+=d*k;dirty=true;}else if(d){cam[p]=target[p];dirty=true;}
 }
 for(let i=animations.length-1;i>=0;i--){
  const a=animations[i];a.t+=dt;
  if(a.t<0)continue;
  const t=Math.min(1,a.t/.32);
  a.m.position.y=a.y+(1-t)*(1-t)*1.6;
  a.m.rotation.z=Math.sin(t*Math.PI)*.06;
  if(t===1){a.m.position.y=a.y;a.m.rotation.z=0;animations.splice(i,1);}
  dirty=true;
 }
 handlers.frame?.(dt);
 if(dirty){updateCamera();renderer.render(scene,camera);dirty=false;}
}
function setActive(v){active=v;if(v){resize();dirty=true;}else{pointers.clear();gesture=null;interacting=false;}}
function hideTile(id,hidden){for(const m of ghostGroup?.children||[])if(m.userData.id===id)m.visible=!hidden;dirty=true;}
return {init,sync,animate,reset,rotate,setFlat,pick,dropCell,project,showHover,autoPan,setActive,resize,hideTile,focusCell,
 zoom:f=>zoomAt(target.zoom*f,rect.left+w/2,rect.top+h/2),
 state:()=>({...cam,target:{...target},flat}),
 snapshot:()=>{if(!renderer)return '';renderer.render(scene,camera);return renderer.domElement.toDataURL('image/png');},
 isFlat:()=>flat};
})();
