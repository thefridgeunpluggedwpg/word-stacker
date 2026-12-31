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
const players=['#1f5fd1','#e8412c','#1f9a3c','#8a3fd1'];
let faceBump=null;
let viewValues=E.valuesFor(null);
function tileFace(letter,blank,pending){
 const points=blank?viewValues._:(viewValues[letter]??'');
 const key=letter+':'+(blank?1:0)+':'+(pending?1:0)+':'+points;
 if(tileMats[key])return tileMats[key];
 const R=rng(letter.charCodeAt(0)*91+7);
 const t=texture(192,192,(c)=>{
  const g=c.createLinearGradient(0,0,192,192);
  if(pending){g.addColorStop(0,'#b9f5d8');g.addColorStop(1,'#5fd6a6');}
  else{g.addColorStop(0,'#fff8e4');g.addColorStop(.55,'#ffedc2');g.addColorStop(1,'#f6d99a');}
  c.fillStyle=g;c.fillRect(0,0,192,192);
  for(let i=0;i<220;i++){c.fillStyle=R()>.5?'rgba(150,100,40,.07)':'rgba(255,255,255,.35)';c.fillRect(R()*192,R()*192,1+R()*2,1+R()*2);}
  c.strokeStyle=pending?'rgba(10,110,80,.45)':'rgba(170,110,40,.5)';c.lineWidth=4;c.strokeRect(9,9,174,174);
  c.strokeStyle='rgba(255,255,255,.8)';c.lineWidth=3;c.beginPath();c.moveTo(12,14);c.lineTo(180,14);c.stroke();
  c.textAlign='center';c.textBaseline='middle';
  c.fillStyle='rgba(90,50,10,.28)';c.font='400 124px "Titan One", "Arial Black", sans-serif';c.fillText(letter,94,108);
  c.fillStyle=blank?'#1f5fd1':'#1a1a2e';c.fillText(letter,92,102);
  c.font='800 34px Onest, Arial, sans-serif';c.textAlign='right';
  c.fillStyle=blank?'#1f5fd1':'#1a1a2e';
  c.fillText(String(points),172,164);
 });
 if(!faceBump){const hb=cvs(64,64),x=hb.getContext('2d');x.fillStyle='#808080';x.fillRect(0,0,64,64);const RR=rng(5);for(let i=0;i<500;i++){x.fillStyle=RR()>.5?'#8c8c8c':'#747474';x.fillRect(RR()*64,RR()*64,1.5,1.5);}faceBump=normalMap(hb,.6);}
 const m=rim(new THREE.MeshPhysicalMaterial({map:t,normalMap:faceBump,normalScale:new THREE.Vector2(.25,.25),roughness:.32,clearcoat:.85,clearcoatRoughness:.12,transparent:true}),'#fff4d0',2.5,.18);
 return tileMats[key]=m;
}
const sideMats=players.map(c=>rim(new THREE.MeshPhysicalMaterial({color:c,roughness:.3,clearcoat:.9,clearcoatRoughness:.15}),'#ffffff',2.2,.22));
const pendingMat=rim(new THREE.MeshPhysicalMaterial({color:'#16b37a',roughness:.3,clearcoat:.9,transparent:true,opacity:.95}),'#d8ffe8',2.2,.25);
function makeTile(t,pending=false){
 const g=new THREE.Group();
 const body=new THREE.Mesh(tileGeo,pending?pendingMat:sideMats[(t.p||0)%4]);
 body.castShadow=true;body.receiveShadow=true;g.add(body);
 const face=new THREE.Mesh(faceGeo,tileFace(t.l,t.b,pending));face.rotation.x=-Math.PI/2;face.position.y=.252;face.receiveShadow=true;g.add(face);
 g.userData={r:t.r,c:t.c};return g;
}

const PHONE=matchMedia('(pointer:coarse)').matches||Math.min(screen.width,screen.height)<820;
const TEXQ=PHONE?.6:1;
function linTex(c){const t=new THREE.CanvasTexture(c);t.anisotropy=Math.min(PHONE?2:8,renderer.capabilities.getMaxAnisotropy());return t;}
function cvs(w,h){const c=document.createElement('canvas');c.width=Math.max(2,Math.round(w));c.height=Math.max(2,Math.round(h));return c;}
// Turn a height canvas into a tangent-space normal map.
function normalMap(hc,strength=2.2,repeat=null){
 const w=hc.width,h=hc.height,src=hc.getContext('2d').getImageData(0,0,w,h).data;
 const out=cvs(w,h),o=out.getContext('2d'),img=o.createImageData(w,h),d=img.data;
 const H=(x,y)=>src[(((y+h)%h)*w+((x+w)%w))*4]/255;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const dx=(H(x+1,y)-H(x-1,y))*strength,dy=(H(x,y+1)-H(x,y-1))*strength;
  const l=Math.hypot(dx,dy,1),i=(y*w+x)*4;
  d[i]=(-dx/l*.5+.5)*255;d[i+1]=(dy/l*.5+.5)*255;d[i+2]=(1/l*.5+.5)*255;d[i+3]=255;
 }
 o.putImageData(img,0,0);
 const t=linTex(out);if(repeat){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeat[0],repeat[1]);}
 return t;
}
function greyTex(c,repeat=null){const t=linTex(c);if(repeat){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeat[0],repeat[1]);}return t;}
function colourTex(c,repeat=null){const t=linTex(c);t.encoding=THREE.sRGBEncoding;if(repeat){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(repeat[0],repeat[1]);}return t;}
// Soft value noise drawn as blurred blobs; used for mottling.
function mottle(c,w,h,R,n,alpha,dark,light){
 for(let i=0;i<n;i++){const r=6+R()*Math.max(w,h)*.12;const g=c.createRadialGradient(0,0,0,0,0,r);
  const col=R()>.5?dark:light;g.addColorStop(0,col.replace('A',String(alpha)));g.addColorStop(1,col.replace('A','0'));
  c.save();c.translate(R()*w,R()*h);c.fillStyle=g;c.beginPath();c.arc(0,0,r,0,7);c.fill();c.restore();}
}
// Fresnel rim light on a standard material.
function rim(mat,color,power,amount){
 mat.onBeforeCompile=sh=>{
  sh.uniforms.rimColor={value:new THREE.Color(color)};
  sh.fragmentShader=sh.fragmentShader.replace('#include <dithering_fragment>',
   'float wsRim=pow(1.0-clamp(dot(normalize(normal),normalize(vViewPosition)),0.0,1.0),'+power.toFixed(2)+');gl_FragColor.rgb+=rimColor*wsRim*'+amount.toFixed(3)+';\n#include <dithering_fragment>');
  sh.fragmentShader='uniform vec3 rimColor;\n'+sh.fragmentShader;
 };
 return mat;
}
// Triplanar wood: projects the grain from world axes so table edges and legs never stretch.
function triplanar(mat,scale,sharp=4){
 mat.onBeforeCompile=sh=>{
  sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vTriPos;varying vec3 vTriNrm;')
   .replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvTriPos=(modelMatrix*vec4(transformed,1.0)).xyz;vTriNrm=normalize(mat3(modelMatrix)*objectNormal);');
  sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vTriPos;varying vec3 vTriNrm;')
   .replace('#include <map_fragment>',[
    'vec3 triW=pow(abs(normalize(vTriNrm)),vec3('+sharp.toFixed(1)+'));triW/=max(triW.x+triW.y+triW.z,0.0001);',
    'vec4 triX=texture2D(map,vTriPos.zy*'+scale.toFixed(4)+');',
    'vec4 triY=texture2D(map,vTriPos.xz*'+scale.toFixed(4)+');',
    'vec4 triZ=texture2D(map,vTriPos.xy*'+scale.toFixed(4)+');',
    'vec4 sampledDiffuseColor=triX*triW.x+triY*triW.y+triZ*triW.z;',
    'diffuseColor*=sampledDiffuseColor;'].join('\n'));
 };
 mat.customProgramCacheKey=()=>'triplanar'+scale;
 return mat;
}
function envTune(m,v){if(m&&'envMapIntensity' in m)m.envMapIntensity=v;return m;}
function uv2(geo){if(!geo.attributes.uv2&&geo.attributes.uv)geo.setAttribute('uv2',geo.attributes.uv);return geo;}
function buildRoom(){
 const R=rng(12);
 // Polished cherry game table with triplanar grain, normal-mapped grain and a glossy coat.
 const woodC=cvs(512*TEXQ*1.5,512*TEXQ*1.5),woodH=cvs(woodC.width,woodC.height),woodR=cvs(woodC.width,woodC.height);
 {
  const c=woodC.getContext('2d'),hc=woodH.getContext('2d'),rc=woodR.getContext('2d'),W=woodC.width,Hh=woodC.height;
  const planks=6,ph=Hh/planks;
  for(let i=0;i<planks;i++){
   const y=i*ph;c.fillStyle=['#9c3a10','#ad4514','#8c320c','#b84e18','#96380e','#a64212'][i%6];c.fillRect(0,y,W,ph);
   hc.fillStyle='#808080';hc.fillRect(0,y,W,ph);rc.fillStyle='#5a5a5a';rc.fillRect(0,y,W,ph);
   for(let j=0;j<46;j++){
    const yy=y+R()*ph,amp=1+R()*3.5,dark=R()>.4;
    c.strokeStyle=dark?'rgba(92,28,6,'+(0.12+R()*.28)+')':'rgba(255,176,96,'+(0.1+R()*.22)+')';
    c.lineWidth=.6+R()*2.2;c.beginPath();c.moveTo(0,yy);
    for(let x=0;x<=W;x+=24)c.lineTo(x,yy+Math.sin(x*.012+j)*amp+Math.sin(x*.037+i)*1.4);
    c.stroke();
    hc.strokeStyle=dark?'rgba(0,0,0,.35)':'rgba(255,255,255,.25)';hc.lineWidth=c.lineWidth;hc.beginPath();hc.moveTo(0,yy);
    for(let x=0;x<=W;x+=24)hc.lineTo(x,yy+Math.sin(x*.012+j)*amp+Math.sin(x*.037+i)*1.4);hc.stroke();
   }
   // cathedral grain arcs
   for(let k=0;k<3;k++){c.strokeStyle='rgba(110,36,8,.22)';c.lineWidth=1.4;c.beginPath();c.ellipse(R()*W,y+ph/2,30+R()*60,ph*.32,0,0,7);c.stroke();}
   c.fillStyle='rgba(50,14,4,.75)';c.fillRect(0,y,W,2.5);
   hc.fillStyle='#202020';hc.fillRect(0,y,W,3);
   const seam=(i*173)%W|0;c.fillStyle='rgba(50,14,4,.6)';c.fillRect(seam,y,2.5,ph);hc.fillStyle='#303030';hc.fillRect(seam,y,3,ph);
  }
  mottle(c,W,Hh,R,40,.12,'rgba(60,20,5,A)','rgba(255,190,120,A)');
 }
 const woodMap=colourTex(woodC),woodN=normalMap(woodH,1.6),woodRough=greyTex(woodR);
 const tableMat=triplanar(new THREE.MeshPhysicalMaterial({color:'#ffffff',map:woodMap,normalMap:woodN,normalScale:new THREE.Vector2(.55,.55),roughnessMap:woodRough,roughness:.55,metalness:0,clearcoat:0,clearcoatRoughness:.22,envMapIntensity:.2}),.045);
 const tableTop=new THREE.Mesh(uv2(new THREE.BoxGeometry(31,1.2,24)),tableMat);tableTop.position.set(0,-1.0,0);tableTop.receiveShadow=true;scene.add(tableTop);
 // Rounded bullnose edge trim in deep navy lacquer with a gold line.
 const trimMat=new THREE.MeshPhysicalMaterial({color:'#12327a',roughness:.25,clearcoat:1,clearcoatRoughness:.12});
 const apron=new THREE.Mesh(new THREE.BoxGeometry(31.4,.55,24.4),trimMat);apron.position.set(0,-1.25,0);apron.castShadow=true;scene.add(apron);
 const gold=new THREE.MeshStandardMaterial({color:'#f2b21b',metalness:.75,roughness:.28});
 const goldLine=new THREE.Mesh(new THREE.BoxGeometry(31.5,.08,24.5),gold);goldLine.position.set(0,-.98,0);scene.add(goldLine);
 const dark=new THREE.MeshStandardMaterial({color:'#7a2c12',roughness:.45});
 box(scene,30.2,.9,23.2,0,-1.95,0,dark);
 for(const x of [-13.5,13.5])for(const z of [-10,10]){const leg=new THREE.Mesh(new THREE.CylinderGeometry(.75,1.05,10,14),triplanarLeg(dark));leg.position.set(x,-7,z);leg.castShadow=true;scene.add(leg);}
 // Floor: bold checkerboard in warm cream and teal, with a patterned rug.
 const floorC=cvs(256,256);{const c=floorC.getContext('2d');for(let y=0;y<4;y++)for(let x=0;x<4;x++){c.fillStyle=(x+y)%2?'#1f8f86':'#f3d9a4';c.fillRect(x*64,y*64,64,64);}c.strokeStyle='rgba(40,20,10,.25)';c.lineWidth=2;for(let i=0;i<=4;i++){c.beginPath();c.moveTo(i*64,0);c.lineTo(i*64,256);c.moveTo(0,i*64);c.lineTo(256,i*64);c.stroke();}mottle(c,256,256,R,30,.08,'rgba(0,0,0,A)','rgba(255,255,255,A)');}
 box(scene,90,.4,90,0,-12,0,new THREE.MeshStandardMaterial({map:colourTex(floorC,[14,14]),roughness:.35,metalness:.02}));
 const rugC=cvs(512,512),rugH=cvs(256,256);
 {
  const c=rugC.getContext('2d');c.fillStyle='#c8202c';c.fillRect(0,0,512,512);
  for(const [inset,col,lw] of [[14,'#f6c21b',16],[36,'#153a8a',26],[70,'#f6c21b',5],[84,'#f7ecd0',3]]){c.strokeStyle=col;c.lineWidth=lw;c.strokeRect(inset,inset,512-2*inset,512-2*inset);}
  for(let x=110;x<420;x+=52)for(let y=110;y<420;y+=52){c.fillStyle=((x+y)/52)%2?'#f6c21b':'#1f4fb8';c.beginPath();c.moveTo(x,y-18);c.lineTo(x+18,y);c.lineTo(x,y+18);c.lineTo(x-18,y);c.closePath();c.fill();}
  c.fillStyle='#f6c21b';c.beginPath();c.arc(256,256,46,0,7);c.fill();c.fillStyle='#c8202c';c.beginPath();c.arc(256,256,30,0,7);c.fill();
  const h=rugH.getContext('2d');h.fillStyle='#808080';h.fillRect(0,0,256,256);
  for(let y=0;y<256;y+=3)for(let x=0;x<256;x+=3){h.fillStyle=(x+y)%6?'#9a9a9a':'#666666';h.fillRect(x,y,2,2);}
 }
 const rug=new THREE.Mesh(uv2(new THREE.BoxGeometry(48,.12,40)),new THREE.MeshStandardMaterial({map:colourTex(rugC),normalMap:normalMap(rugH,1.2),roughness:.95}));
 rug.position.set(0,-11.7,0);rug.receiveShadow=true;scene.add(rug);
 // Wallpaper: saturated teal with a gold diamond lattice, normal-mapped paper grain, AO toward the floor.
 const wallC=cvs(256,256),wallH=cvs(128,128),wallAO=cvs(64,256);
 {
  const c=wallC.getContext('2d');c.fillStyle='#0f7f86';c.fillRect(0,0,256,256);
  c.fillStyle='#149aa0';for(let y=0;y<256;y+=64)for(let x=0;x<256;x+=64){c.fillRect(x,y,32,32);c.fillRect(x+32,y+32,32,32);}
  c.strokeStyle='rgba(255,205,64,.85)';c.lineWidth=3;
  for(let y=-32;y<288;y+=64)for(let x=-32;x<288;x+=64){c.beginPath();c.moveTo(x+32,y);c.lineTo(x+64,y+32);c.lineTo(x+32,y+64);c.lineTo(x,y+32);c.closePath();c.stroke();}
  c.fillStyle='#ffd24a';for(let y=0;y<256;y+=64)for(let x=0;x<256;x+=64){c.beginPath();c.arc(x+32,y+32,5,0,7);c.fill();c.beginPath();c.arc(x,y,5,0,7);c.fill();}
  mottle(c,256,256,R,26,.07,'rgba(0,30,40,A)','rgba(255,255,255,A)');
  const h=wallH.getContext('2d');h.fillStyle='#808080';h.fillRect(0,0,128,128);for(let i=0;i<900;i++){h.fillStyle=R()>.5?'#a0a0a0':'#606060';h.fillRect(R()*128,R()*128,1.5,1.5);}
  const a=wallAO.getContext('2d');const g=a.createLinearGradient(0,0,0,256);g.addColorStop(0,'#ffffff');g.addColorStop(.7,'#f2f2f2');g.addColorStop(1,'#8a8a8a');a.fillStyle=g;a.fillRect(0,0,64,256);
 }
 const wallMap=colourTex(wallC,[7,3]),wallN=normalMap(wallH,.8,[7,3]),wallAOTex=greyTex(wallAO);
 const wall=new THREE.MeshStandardMaterial({map:wallMap,normalMap:wallN,normalScale:new THREE.Vector2(.35,.35),aoMap:wallAOTex,aoMapIntensity:.9,roughness:.85});
 const panelC=cvs(256,128);{const c=panelC.getContext('2d');c.fillStyle='#b8341f';c.fillRect(0,0,256,128);for(let x=0;x<256;x+=3){c.fillStyle=R()>.5?'rgba(255,140,80,.12)':'rgba(80,10,0,.14)';c.fillRect(x,0,1.2,128);}}
 const panel=new THREE.MeshPhysicalMaterial({map:colourTex(panelC,[6,1]),roughness:.4,clearcoat:.5});
 const trim=new THREE.MeshStandardMaterial({color:'#f4b91f',roughness:.35,metalness:.15});
 const rail=new THREE.MeshStandardMaterial({color:'#fff3d6',roughness:.4});
 for(let side=0;side<4;side++){
  const g=new THREE.Group();g.rotation.y=side*Math.PI/2;scene.add(g);
  const d=side%2?25:29;
  const wgeo=uv2(new THREE.BoxGeometry(60,34,.6));
  const wm=new THREE.Mesh(wgeo,wall);wm.position.set(0,4,-d);wm.receiveShadow=true;g.add(wm);
  box(g,60,9,.8,0,-7.5,-d+.5,panel);
  box(g,60,.5,1.1,0,-2.9,-d+.8,trim);
  box(g,60,.35,1.2,0,-2.45,-d+.8,rail);
  box(g,60,.4,1,0,19.5,-d+.6,rail);
  // Instanced wainscot panels.
  const pg=new THREE.BoxGeometry(.26,7.4,.32),pm=new THREE.InstancedMesh(pg,trim,10),mm=new THREE.Matrix4();
  for(let i=0;i<10;i++){mm.makeTranslation(-27+i*6,-7.5,-d+1);pm.setMatrixAt(i,mm);}g.add(pm);pm.boundingSphere=new THREE.Sphere(new THREE.Vector3(),40);
  const hp=new THREE.InstancedMesh(new THREE.BoxGeometry(5.2,.26,.32),trim,10);
  for(let i=0;i<10;i++){mm.makeTranslation(-24+i*6,-4.1,-d+1);hp.setMatrixAt(i,mm);}g.add(hp);hp.boundingSphere=new THREE.Sphere(new THREE.Vector3(),40);
  if(side===0||side===2){
   // Sunny window: bright sky, warm light.
   const day=texture(256,256,(c)=>{const gr=c.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#2f8dff');gr.addColorStop(.65,'#8fd3ff');gr.addColorStop(1,'#ffe08a');c.fillStyle=gr;c.fillRect(0,0,256,256);
    c.fillStyle='#fff4b0';c.beginPath();c.arc(190,58,26,0,Math.PI*2);c.fill();
    c.fillStyle='rgba(255,255,255,.92)';for(const [x,y,r] of [[60,70,22],[88,62,28],[116,74,20],[40,150,16],[70,146,20]]){c.beginPath();c.arc(x,y,r,0,7);c.fill();}
    c.fillStyle='#2faa4a';c.beginPath();c.moveTo(0,256);c.lineTo(0,200);c.quadraticCurveTo(70,170,140,205);c.quadraticCurveTo(200,180,256,200);c.lineTo(256,256);c.fill();
    c.fillStyle='#1f7f3a';for(let i=0;i<7;i++){c.beginPath();c.arc(i*40+10,215,22,Math.PI,0);c.fill();}});
   box(g,13.4,11.6,.5,-5,5,-d+1,rail);
   const win=new THREE.Mesh(new THREE.PlaneGeometry(11.8,10),new THREE.MeshBasicMaterial({map:day}));win.position.set(-5,5,-d+1.28);g.add(win);
   box(g,.35,10,.3,-5,5,-d+1.45,rail);box(g,11.8,.35,.3,-5,5,-d+1.45,rail);
   box(g,14,.45,1.6,-5,-1.05,-d+1.6,rail);
   const curtain=new THREE.MeshStandardMaterial({color:side===0?'#e8323c':'#f5a623',roughness:.9});
   for(const x of [-12.3,-11.4,1.4,2.3]){const m=new THREE.Mesh(new THREE.CylinderGeometry(.6,.85,13.4,12),curtain);m.position.set(x,4.6,-d+1.8);m.castShadow=true;g.add(m);}
   box(g,16,.35,.5,-5,11.4,-d+1.9,gold);
   shelf(g,12,-d+2,R);
   picture(g,-20,5.5,-d+1,side);
   lightShaft(g,-5,5,-d+2.2,side);
  }else{
   shelf(g,-10,-d+2,R);shelf(g,14,-d+2,R);
   picture(g,2,5.5,-d+1,side+2);
   clock(g,-20,7,-d+1);
  }
 }
 // Tabletop still life, outside the board.
 const linenC=cvs(256,256);{const c=linenC.getContext('2d');c.fillStyle='#f7f1df';c.fillRect(0,0,256,256);c.fillStyle='#e0333c';for(let i=0;i<256;i+=32)c.fillRect(0,i,256,7);c.fillStyle='#1d4fb8';for(let i=16;i<256;i+=32)c.fillRect(0,i,256,3);for(let i=0;i<256;i+=32){c.fillRect(i,0,3,256);}c.fillStyle='rgba(255,255,255,.25)';for(let i=0;i<256;i+=4)c.fillRect(i,0,1,256);}
 box(scene,4,.06,20,-12.3,-.36,0,new THREE.MeshStandardMaterial({map:colourTex(linenC),roughness:.95}));
 // Brass lamp with a warm glowing shade.
 const brass=new THREE.MeshStandardMaterial({color:'#e0a526',metalness:.8,roughness:.28});
 const base=new THREE.Mesh(new THREE.CylinderGeometry(1.25,1.5,.35,24),brass);base.position.set(12.1,-.2,-7.8);scene.add(base);
 const stem=new THREE.Mesh(new THREE.CylinderGeometry(.17,.22,5,12),brass);stem.position.set(12.1,2.4,-7.8);scene.add(stem);
 const shade=new THREE.Mesh(new THREE.CylinderGeometry(1.25,2.35,2.5,32,1,true),new THREE.MeshStandardMaterial({color:'#ff8a1f',side:THREE.DoubleSide,emissive:'#ff7a10',emissiveIntensity:1.1,roughness:.6}));
 shade.position.set(12.1,5.5,-7.8);scene.add(shade);
 glow(12.1,5.2,-7.8,7,'#ffb347',.55);
 const lamp=new THREE.PointLight('#ffc27a',1.1,35,1.3);lamp.position.set(12,5,-7);scene.add(lamp);
 // Books and a mug.
 const books=[['#1d4fb8',.5],['#e0333c',.42],['#f2b21b',.35]];let by=-.4;
 books.forEach(([col,th],i)=>{const b=box(scene,3.4-i*.25,th,2.5-i*.15,11.8,by+th/2,5.8-i*.1,new THREE.MeshStandardMaterial({color:col,roughness:.6}));b.rotation.y=.15-i*.19;b.castShadow=true;by+=th;
  box(scene,3.15-i*.25,th*.55,2.53-i*.15,11.8,by-th/2,5.8-i*.1,material('#fff4dc')).rotation.y=b.rotation.y;
 });
 const cup=new THREE.Group();cup.position.set(-12.1,-.3,3.5);scene.add(cup);
 const ceramic=new THREE.MeshPhysicalMaterial({color:'#fff6e0',roughness:.25,clearcoat:.8});
 const saucer=new THREE.Mesh(new THREE.CylinderGeometry(1.45,1.2,.15,32),ceramic);cup.add(saucer);
 const mugMat=rim(new THREE.MeshPhysicalMaterial({color:'#e0333c',roughness:.22,clearcoat:1}),'#ffd9a0',2.2,.35);
 const mug=new THREE.Mesh(new THREE.CylinderGeometry(.9,.72,1.45,32),mugMat);mug.position.y=.8;mug.castShadow=true;cup.add(mug);
 const coffee=new THREE.Mesh(new THREE.CircleGeometry(.76,32),material('#3d1e10',{roughness:.2}));coffee.rotation.x=-Math.PI/2;coffee.position.y=1.53;cup.add(coffee);
 const handle=new THREE.Mesh(new THREE.TorusGeometry(.43,.15,10,20),mugMat);handle.position.set(.94,.8,0);cup.add(handle);
 // Potted plant: leaves use a cheap subsurface wrap so they glow when backlit.
 const pot=new THREE.Mesh(new THREE.CylinderGeometry(1,.72,1.5,20),new THREE.MeshPhysicalMaterial({color:'#f28c1e',roughness:.35,clearcoat:.6}));pot.position.set(-12,.35,-7);pot.castShadow=true;scene.add(pot);
 for(let i=0;i<11;i++){const leaf=new THREE.Mesh(new THREE.SphereGeometry(1,10,8),leafMat(i%2?'#1f9a3c':'#4cc23f'));const a=i*2.4;
 leaf.scale.set(.38,1.35,.16);leaf.position.set(-12+Math.cos(a)*.55,1.8+(i%3)*.22,-7+Math.sin(a)*.55);leaf.rotation.set(Math.sin(a)*.7,0,-Math.cos(a)*.7);leaf.castShadow=true;scene.add(leaf);}
 // Drawstring tile bag in royal blue with a gold cord.
 const bagMat=new THREE.MeshStandardMaterial({color:'#1d4fb8',roughness:.9});
 const bag=new THREE.Mesh(new THREE.SphereGeometry(1.35,18,14),bagMat);bag.scale.set(1,.65,.85);bag.position.set(11.8,.35,-1);bag.castShadow=true;scene.add(bag);
 const neck=new THREE.Mesh(new THREE.CylinderGeometry(.65,.4,.7,14),bagMat);neck.position.set(11.8,1.25,-1);scene.add(neck);
 const cord=new THREE.Mesh(new THREE.TorusGeometry(.62,.08,8,20),gold);cord.rotation.x=Math.PI/2;cord.position.set(11.8,1.12,-1);scene.add(cord);
 // Spare letter tiles stacked beside the board.
 [['#fff1cf','A'],['#fff1cf','Z']].forEach((_,i)=>{});
}
function triplanarLeg(m){return new THREE.MeshStandardMaterial({color:'#8a3214',roughness:.4});}
let leafShaderMat=null;
function leafMat(color){
 const m=new THREE.MeshStandardMaterial({color,roughness:.55,side:THREE.DoubleSide});
 m.onBeforeCompile=sh=>{
  sh.uniforms.sssColor={value:new THREE.Color('#c8ff6a')};
  sh.fragmentShader='uniform vec3 sssColor;\n'+sh.fragmentShader.replace('#include <dithering_fragment>',
   'float wsBack=pow(clamp(dot(normalize(vViewPosition),-normalize(normal)),0.0,1.0),2.0);gl_FragColor.rgb+=sssColor*wsBack*.22;\n#include <dithering_fragment>');
 };
 return m;
}
function glowTexture(){
 if(glowTexture.t)return glowTexture.t;
 const c=cvs(128,128),x=c.getContext('2d'),g=x.createRadialGradient(64,64,0,64,64,64);
 g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.35,'rgba(255,255,255,.45)');g.addColorStop(1,'rgba(255,255,255,0)');
 x.fillStyle=g;x.fillRect(0,0,128,128);return glowTexture.t=new THREE.CanvasTexture(c);
}
function glow(x,y,z,size,color,opacity){
 const s=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture(),color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false}));
 s.position.set(x,y,z);s.scale.set(size,size,1);scene.add(s);return s;
}
// Volumetric-looking sun shaft from the window: stacked additive slices fading with distance.
function lightShaft(g,x,y,z,side){
 const grp=new THREE.Group();grp.position.set(x,y,z);grp.rotation.x=Math.PI*.36;grp.rotation.z=side===0?.18:-.18;g.add(grp);
 const n=PHONE?3:6;
 for(let i=0;i<n;i++){
  const len=16,geo=new THREE.CylinderGeometry(3.2+i*.0,5.6,len,18,1,true);
  const m=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({color:'#ffe7a0',transparent:true,opacity:(PHONE?.05:.045)*(1-i/(n+2)),blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
  m.position.y=-len/2;grp.add(m);
 }
 const core=new THREE.Mesh(new THREE.CylinderGeometry(1.6,3.2,16,16,1,true),new THREE.MeshBasicMaterial({color:'#fff3c4',transparent:true,opacity:PHONE?.06:.07,blending:THREE.AdditiveBlending,depthWrite:false,side:THREE.DoubleSide}));
 core.position.y=-8;grp.add(core);
}
function clock(g,x,y,z){
 const face=new THREE.Mesh(new THREE.CylinderGeometry(2.6,2.6,.3,32),new THREE.MeshStandardMaterial({color:'#fff6dc',roughness:.4}));
 face.rotation.x=Math.PI/2;face.position.set(x,y,z+.2);g.add(face);
 const ring=new THREE.Mesh(new THREE.TorusGeometry(2.65,.22,10,36),new THREE.MeshStandardMaterial({color:'#e0333c',roughness:.35}));ring.position.set(x,y,z+.35);g.add(ring);
 const h1=new THREE.Mesh(new THREE.BoxGeometry(.18,1.5,.06),material('#153a8a'));h1.position.set(x,y+.6,z+.4);g.add(h1);
 const h2=new THREE.Mesh(new THREE.BoxGeometry(1.9,.18,.06),material('#153a8a'));h2.position.set(x+.8,y,z+.4);g.add(h2);
}
function shelf(g,x,z,R){
 const wood=new THREE.MeshStandardMaterial({color:'#8a3b16',roughness:.45});
 for(const dx of [-4,4])box(g,.4,15,2,x,-1,z,wood);
 for(let k=0;k<4;k++){
  const y=-8+k*4.5;box(g,8.4,.35,2,x,y,z,wood);
  if(k===3)continue;
  let xx=x-3.5;
  while(xx<x+3.3){const bw=.35+R()*.45,bh=2+R()*1.6;
   box(g,bw,bh,1.2,xx+bw/2,y+.18+bh/2,z+.15,new THREE.MeshStandardMaterial({color:['#e0333c','#f2b21b','#1d4fb8','#fff1cf','#1f9a3c','#f26b1d','#7b3fbf'][Math.floor(R()*7)],roughness:.55}));xx+=bw+.08;}
 }
}
function picture(g,x,y,z,seed){
 box(g,6.5,7.5,.35,x,y,z,new THREE.MeshStandardMaterial({color:'#f2b21b',metalness:.45,roughness:.35}));
 box(g,5.7,6.7,.4,x,y,z+.1,material('#eee0bd'));
 const art=texture(128,160,(c)=>{c.fillStyle=['#ffd23f','#ff7a3d','#3fc1c9','#ff5a7a'][seed%4];c.fillRect(0,0,128,160);
 c.fillStyle='#eadbb5';c.beginPath();c.arc(78,47,23,0,7);c.fill();
 c.fillStyle='#1d4fb8';c.beginPath();c.moveTo(0,110);c.lineTo(43,55);c.lineTo(100,120);c.lineTo(128,90);c.lineTo(128,160);c.lineTo(0,160);c.fill();
 c.fillStyle='#1f9a3c';c.beginPath();c.moveTo(0,140);c.quadraticCurveTo(75,90,128,130);c.lineTo(128,160);c.lineTo(0,160);c.fill();});
 const p=new THREE.Mesh(new THREE.PlaneGeometry(4.8,5.8),new THREE.MeshBasicMaterial({map:art}));p.position.set(x,y,z+.32);g.add(p);
}
function paintBoard(g){
 const key=g?JSON.stringify([g.boardMode??'legacy',g.boardSeed??null,g.boardVersion??null]):'default';
 if(boardSurface&&paintedBoard===key)return;
 const layout=E.layoutFor(g||null);
 const R=rng(44);
 const N=PHONE?1280:1792;
 const t=cvs(N,N),hc=cvs(N/2,N/2),rc=cvs(N/2,N/2),ao=cvs(N/2,N/2);
 const c=t.getContext('2d'),h=hc.getContext('2d'),rc2=rc.getContext('2d'),a2=ao.getContext('2d');
 const S=N/15,hs=hc.width/15;
 c.fillStyle='#0f2f86';c.fillRect(0,0,N,N);
 h.fillStyle='#404040';h.fillRect(0,0,hc.width,hc.height);
 rc2.fillStyle='#707070';rc2.fillRect(0,0,rc.width,rc.height);
 a2.fillStyle='#ffffff';a2.fillRect(0,0,ao.width,ao.height);
 const colors=['#fff3cf','#45bdf5','#1f55d8','#ffb800','#f01e2c','#a20ee8'];
 const ink=['#1b2a55','#0d2f66','#ffffff','#5a2a00','#ffffff','#ffffff'];
 for(let r=0;r<15;r++)for(let col=0;col<15;col++){
  const p=layout[r][col],x=col*S,y=r*S;
  const g=c.createLinearGradient(x,y,x+S,y+S);
  g.addColorStop(0,colors[p]);g.addColorStop(1,p===0?'#fbe7b0':colors[p]);
  c.fillStyle=g;c.fillRect(x+2.5,y+2.5,S-5,S-5);
  // printed gloss stripe and inner keyline
  c.fillStyle='rgba(255,255,255,'+(p===0?.38:.22)+')';c.fillRect(x+6,y+5,S-12,S*.07);
  c.strokeStyle=p===0?'rgba(150,110,40,.35)':'rgba(255,255,255,.55)';c.lineWidth=2;c.strokeRect(x+7,y+7,S-14,S-14);
  for(let j=0;j<10;j++){c.fillStyle='rgba(90,60,20,.05)';c.fillRect(x+R()*S,y+R()*S,2,2);}
  // height: raised printed squares with a groove between them
  const hx=col*hs,hy=r*hs;
  h.fillStyle='#b0b0b0';h.fillRect(hx+1.5,hy+1.5,hs-3,hs-3);
  rc2.fillStyle=p===0?'#4a4a4a':'#3a3a3a';rc2.fillRect(hx+1.5,hy+1.5,hs-3,hs-3);
  // ambient occlusion in the grooves
  a2.strokeStyle='rgba(0,0,0,.45)';a2.lineWidth=2;a2.strokeRect(hx+.5,hy+.5,hs-1,hs-1);
  if(r===7&&col===7){
   c.fillStyle='#123a8f';c.beginPath();for(let i=0;i<10;i++){const an=-Math.PI/2+i*Math.PI/5,rad=i%2?S*.13:S*.31;const px=x+S/2+Math.cos(an)*rad,py=y+S/2+Math.sin(an)*rad;i?c.lineTo(px,py):c.moveTo(px,py);}c.closePath();c.fill();
   c.strokeStyle='#f2b21b';c.lineWidth=S*.035;c.stroke();
  }else if(p){
   c.textAlign='center';c.textBaseline='middle';
   c.fillStyle='rgba(0,0,0,.22)';
   c.font='400 '+(S*.50).toFixed(0)+'px "Titan One", "Arial Black", sans-serif';c.fillText(p===1||p===3?'2×':p===5?'4×':'3×',x+S/2+2,y+S*.42+3);
   c.fillStyle=ink[p];c.fillText(p===1||p===3?'2×':p===5?'4×':'3×',x+S/2,y+S*.42);
   c.font='800 '+(S*.19).toFixed(0)+'px Onest, Arial, sans-serif';c.fillText(p===3||p===4?'WORD':'LETTER',x+S/2,y+S*.77);
  }else{
   c.fillStyle='rgba(18,58,143,.14)';c.beginPath();c.arc(x+S/2,y+S/2,S*.035,0,Math.PI*2);c.fill();
  }
 }
 // Printed border lettering on the frame, drawn on the board texture edges is not possible; frame carries a gold rule instead.
 const map=colourTex(t);
 const roughness=greyTex(rc);
 if(!boardSurface){
 boardSurface=new THREE.Mesh(uv2(new THREE.PlaneGeometry(15,15)),new THREE.MeshPhysicalMaterial({map,normalMap:normalMap(hc,1.4),normalScale:new THREE.Vector2(.35,.35),roughnessMap:roughness,roughness:.7,aoMap:greyTex(ao),aoMapIntensity:.8,clearcoat:0,clearcoatRoughness:.12,envMapIntensity:.15}));
 boardSurface.rotation.x=-Math.PI/2;boardSurface.position.y=-.035;boardSurface.receiveShadow=true;scene.add(boardSurface);
 }else{
  const oldMap=boardSurface.material.map,oldRough=boardSurface.material.roughnessMap;
  boardSurface.material.map=map;boardSurface.material.roughnessMap=roughness;
  boardSurface.material.needsUpdate=true;
  oldMap.dispose();oldRough.dispose();
 }
 paintedBoard=key;paintedLayout=layout.map(row=>row.slice());dirty=true;
}
let boardSurface=null,paintedBoard=null,paintedLayout=null;
function buildBoard(){
 // Glossy printed family-game board: navy frame, gold rule, bold primary premium squares.
 const frame=new THREE.MeshStandardMaterial({color:'#0a2472',roughness:.32,metalness:.05});
 box(scene,16.6,.72,16.6,0,-.44,0,frame,true);
 const edge=new THREE.MeshStandardMaterial({color:'#f2b21b',metalness:.55,roughness:.3});
 box(scene,16.85,.18,16.85,0,-.78,0,edge);
 const lip=new THREE.MeshStandardMaterial({color:'#081c5c',roughness:.35});
 box(scene,16.35,.12,16.35,0,-.1,0,lip);
 paintBoard(null);
 const corner=new THREE.MeshStandardMaterial({color:'#f2b21b',metalness:.6,roughness:.28});
 for(const x of [-7.95,7.95])for(const z of [-7.95,7.95]){const m=new THREE.Mesh(new THREE.CylinderGeometry(.2,.2,.08,16),corner);m.position.set(x,-.0,z);scene.add(m);}
}

// Post-processing: emissive bloom on bright lamps, windows and gloss, plus colour grading.
let post=null;
function makePost(){
 const rtOpts={minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat};
 const pr=renderer.getPixelRatio();
 const W=Math.max(2,Math.round(w*pr)),H=Math.max(2,Math.round(h*pr));
 const sceneRT=new THREE.WebGLRenderTarget(W,H,{...rtOpts,depthBuffer:true});
 sceneRT.texture.encoding=THREE.LinearEncoding;
 const div=PHONE?4:2;
 const bw=Math.max(2,Math.round(W/div)),bh=Math.max(2,Math.round(H/div));
 const bA=new THREE.WebGLRenderTarget(bw,bh,rtOpts),bB=new THREE.WebGLRenderTarget(bw,bh,rtOpts);
 const quadCam=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
 const quadScene=new THREE.Scene();
 const vert='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
 const bright=new THREE.ShaderMaterial({uniforms:{tDiffuse:{value:null},threshold:{value:.93}},vertexShader:vert,
  fragmentShader:'uniform sampler2D tDiffuse;uniform float threshold;varying vec2 vUv;void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;float l=dot(c,vec3(.2126,.7152,.0722));float k=smoothstep(threshold,threshold+.18,l);gl_FragColor=vec4(c*k,1.0);}'});
 const blur=new THREE.ShaderMaterial({uniforms:{tDiffuse:{value:null},dir:{value:new THREE.Vector2(1,0)},res:{value:new THREE.Vector2(bw,bh)}},vertexShader:vert,
  fragmentShader:'uniform sampler2D tDiffuse;uniform vec2 dir;uniform vec2 res;varying vec2 vUv;void main(){vec2 o=dir/res;vec3 c=texture2D(tDiffuse,vUv).rgb*.227027;c+=(texture2D(tDiffuse,vUv+o*1.3846).rgb+texture2D(tDiffuse,vUv-o*1.3846).rgb)*.316216;c+=(texture2D(tDiffuse,vUv+o*3.2308).rgb+texture2D(tDiffuse,vUv-o*3.2308).rgb)*.070270;gl_FragColor=vec4(c,1.0);}'});
 const comp=new THREE.ShaderMaterial({uniforms:{tDiffuse:{value:null},tBloom:{value:null},bloom:{value:PHONE?.22:.38},sat:{value:1.22},contrast:{value:1.07}},vertexShader:vert,
  fragmentShader:[
   'uniform sampler2D tDiffuse;uniform sampler2D tBloom;uniform float bloom;uniform float sat;uniform float contrast;varying vec2 vUv;',
   'void main(){',
   ' vec3 c=texture2D(tDiffuse,vUv).rgb;',
   ' vec3 b=texture2D(tBloom,vUv).rgb;',
   ' c+=b*bloom;',
   ' float l=dot(c,vec3(.2126,.7152,.0722));',
   ' c=mix(vec3(l),c,sat);',
   ' c=(c-.5)*contrast+.5;',
   ' c+=vec3(.012,.004,-.01)*(1.0-l);', // colour grading: warm shadows slightly, cool highlights kept
   ' vec2 q=vUv-.5;c*=1.0-.22*dot(q,q);', // gentle vignette
   ' gl_FragColor=vec4(clamp(c,0.0,1.0),1.0);',
   ' #include <encodings_fragment>',
   '}'].join('\n')});
 const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),comp);quad.frustumCulled=false;quadScene.add(quad);
 post={sceneRT,bA,bB,quadCam,quadScene,quad,bright,blur,comp,W,H,bw,bh};
}
function disposePost(){if(!post)return;post.sceneRT.dispose();post.bA.dispose();post.bB.dispose();post=null;}
function draw(mat){post.quad.material=mat;renderer.render(post.quadScene,post.quadCam);}
function renderFrame(){
 if(!post)makePost();
 const r=renderer;
 r.setRenderTarget(post.sceneRT);r.render(scene,camera);
 post.bright.uniforms.tDiffuse.value=post.sceneRT.texture;
 r.setRenderTarget(post.bA);draw(post.bright);
 const passes=PHONE?1:2;
 for(let i=0;i<passes;i++){
  post.blur.uniforms.tDiffuse.value=post.bA.texture;post.blur.uniforms.dir.value.set(1,0);
  r.setRenderTarget(post.bB);draw(post.blur);
  post.blur.uniforms.tDiffuse.value=post.bB.texture;post.blur.uniforms.dir.value.set(0,1);
  r.setRenderTarget(post.bA);draw(post.blur);
 }
 post.comp.uniforms.tDiffuse.value=post.sceneRT.texture;post.comp.uniforms.tBloom.value=post.bA.texture;
 r.setRenderTarget(null);draw(post.comp);
}

function roomEnv(){
 const c=cvs(256,128),x=c.getContext('2d');
 const g=x.createLinearGradient(0,0,0,128);g.addColorStop(0,'#fff4d0');g.addColorStop(.45,'#ffd27a');g.addColorStop(.55,'#1aa0a6');g.addColorStop(1,'#8a3b16');
 x.fillStyle=g;x.fillRect(0,0,256,128);
 x.fillStyle='rgba(255,255,255,.9)';x.fillRect(150,8,40,34);
 x.fillStyle='rgba(255,220,120,.8)';x.fillRect(30,20,26,20);
 const t=new THREE.CanvasTexture(c);t.mapping=THREE.EquirectangularReflectionMapping;t.encoding=THREE.sRGBEncoding;
 const pmrem=new THREE.PMREMGenerator(renderer);const env=pmrem.fromEquirectangular(t).texture;pmrem.dispose();t.dispose();
 return env;
}
function init(el,hnd){
 host=el;handlers=hnd;canvas=document.createElement('canvas');canvas.id='board-canvas';canvas.tabIndex=0;
 canvas.setAttribute('aria-label','Game board. Drag to pan, scroll to zoom. Use arrow keys and Enter to play with the keyboard.');
 host.prepend(canvas);
 renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'default'});
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,PHONE?1.5:2));
 renderer.outputEncoding=THREE.LinearEncoding; // r128 stores material colours as sRGB; sRGB output encoded them twice and washed every colour
 renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=.92;
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=true;
 scene=new THREE.Scene();scene.background=new THREE.Color('#0f6f78');
 scene.fog=new THREE.Fog('#1b7f86',46,120); // height-free distance fog for depth past the table
 scene.environment=roomEnv();
 camera=new THREE.PerspectiveCamera(36,1,.1,180);
 scene.add(new THREE.HemisphereLight('#fff1d6','#b5502a',.62));
 const key=new THREE.DirectionalLight('#fff3dc',1.05);key.position.set(-10,24,12);key.castShadow=true;
 key.shadow.mapSize.set(PHONE?1024:2048,PHONE?1024:2048);Object.assign(key.shadow.camera,{left:-24,right:24,top:24,bottom:-24,near:1,far:70});
 key.shadow.radius=3;
 key.shadow.bias=-.0006;key.shadow.normalBias=.025;scene.add(key);
 const fill=new THREE.DirectionalLight('#9fd0ff',.32);fill.position.set(10,12,-8);scene.add(fill);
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
 matchMedia('(min-width:1000px) and (min-height:541px)').addEventListener('change',()=>{if(host.clientWidth>0)resize();});
 bind();resize();requestAnimationFrame(loop);
}
let faceTop=.13;
function clear(g){while(g.children.length)g.remove(g.children[0]);}
function sync(g,pending=[],hidden=null){
 if(!renderer||!g)return;
 viewValues=E.valuesFor(g);
 paintBoard(g);
 clear(tileGroup);clear(ghostGroup);clear(markGroup);animations=[];
 if(renderer)renderer.shadowMap.needsUpdate=true;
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
 if(sequence){
  if(newGame)finishSequence(true);
  else attachSequence();
 }
}


let sequence=null;
function restTile(a){
 if(!a.m)return;
 a.m.visible=true;a.m.position.copy(a.end);a.m.rotation.set(0,0,0);a.m.scale.set(1,1,1);
}
function attachSequence(){
 if(!sequence)return;
 for(const a of sequence.tiles){
  a.m=tileGroup.children.find(m=>m.userData.id===a.id&&m.userData.r===a.r&&m.userData.c===a.c)||null;
 }
 updateSequence(true);
}
function launchPoint(origin,end){
 const x=clamp(origin?.x??rect.left+w/2,rect.left+w*.08,rect.left+w*.92);
 const y=clamp(origin?.y??rect.top+h*.85,rect.top+h*.06,rect.top+h*.94);
 const p=ground(x,y,1.8);
 if(p&&Number.isFinite(p.x)&&Math.hypot(p.x-end.x,p.z-end.z)<24)return p;
 const yaw=cam.yaw;
 const side=y<rect.top+h/2?-1:1;
 return new THREE.Vector3(
  clamp(end.x+Math.sin(yaw)*side*7,-12,12),1.8,
  clamp(end.z+Math.cos(yaw)*side*7,-12,12));
}
function playSequence(cells,opts={}){
 if(!renderer)return null;
 if(sequence)finishSequence(true);
 const tiles=[];
 for(const [r,c] of cells){
  const list=tileGroup.children.filter(m=>m.userData.r===r&&m.userData.c===c);
  const m=list[list.length-1];if(!m)continue;
  const end=m.position.clone();
  tiles.push({m,id:m.userData.id,r,c,end,start:new THREE.Vector3(),landed:false,stacked:list.length>1});
 }
 if(!tiles.length)return null;
 animations=[];
 const n=tiles.length;
 const landingTime=n<=2?.40*n+.10:Math.min(1.72,.62+n*.205);
 const tail=opts.big?.62:.50;
 sequence={game:lastBoardKey,tiles,start:performance.now(),slot:landingTime/n,landingTime,
  duration:landingTime+tail,scored:false,opts,origin:opts.origin};
 updateCamera();
 for(const a of tiles)a.start.copy(launchPoint(opts.origin,a.end));
 const result={landingTime,duration:sequence.duration,order:tiles.map(a=>[a.r,a.c])};
 updateSequence();
 return result;
}
function updateSequence(reattach=false){
 const s=sequence;if(!s)return;
 if(reduced.matches){finishSequence(false);return;}
 const t=(performance.now()-s.start)/1000;
 for(let i=0;i<s.tiles.length;i++){
  const a=s.tiles[i],m=a.m;if(!m)continue;
  const local=t-i*s.slot,flight=s.slot*.68;
  if(local<0){m.visible=false;continue;}
  m.visible=true;
  if(local<flight){
   const u=local/flight,e=u*u*(3-2*u);
   m.position.lerpVectors(a.start,a.end,e);
   m.position.y+=Math.sin(Math.PI*u)*2.3;
   const dir=i%2?-1:1;
   m.rotation.set(Math.sin(Math.PI*u)*.18,dir*(1-e)*.65,dir*Math.sin(Math.PI*u)*.16);
   const stretch=Math.sin(Math.PI*u)*.10;
   m.scale.set(1-stretch*.4,1+stretch,1-stretch*.4);
  }else{
   if(!a.landed){
    a.landed=true;
    s.opts.onLand?.(i,a.r,a.c,a.end.y,a.stacked);
    if(sequence!==s)return;
   }
   const u=clamp((local-flight)/(s.slot-flight),0,1);
   restTile(a);
   if(u<.55){
    const q=Math.sin(Math.PI*u/.55);
    m.scale.set(1+.15*q,1-.30*q,1+.15*q);
    m.position.y=a.end.y-.025*q;
   }else if(u<1){
    m.position.y=a.end.y+Math.sin(Math.PI*(u-.55)/.45)*.18;
   }
  }
 }
 if(t>=s.landingTime&&!s.scored){
  s.scored=true;s.opts.onScore?.(false);
  if(sequence!==s)return;
 }
 renderer.shadowMap.needsUpdate=true;dirty=true;
 if(t>=s.duration)finishSequence(false);
}
function finishSequence(skipped=true){
 const s=sequence;if(!s)return;
 sequence=null;
 for(const a of s.tiles)restTile(a);
 if(renderer)renderer.shadowMap.needsUpdate=true;
 dirty=true;
 if(scene&&camera)scene.updateMatrixWorld(true);
 s.opts.onFinish?.(skipped,!s.scored);
}
function frameWord(cells,immediate=false){
 if(!renderer||!cells?.length)return;
 const rs=cells.map(c=>c[0]),cs=cells.map(c=>c[1]);
 const r=(Math.min(...rs)+Math.max(...rs))/2,c=(Math.min(...cs)+Math.max(...cs))/2;
 const span=Math.max(Math.max(...rs)-Math.min(...rs),Math.max(...cs)-Math.min(...cs))+1;
 const wide=w/h>1.15;
 // Desktop tilted cameras are pulled back farther, so use a little more zoom there.
 let zoom=wide?(flat?1.55:1.85):(flat?1.18:1.28);
 if(span>=6)zoom-=wide?.25:.15;
 target.zoom=zoom;target.x=c-7;target.z=r-7;constrain();
 vx=vz=0;
 if(immediate||reduced.matches)Object.assign(cam,target);
 updateCamera();dirty=true;
}
function sequenceState(){
 if(!sequence)return {active:false};
 const s=sequence;
 return {active:true,elapsed:(performance.now()-s.start)/1000,duration:s.duration,landingTime:s.landingTime,
  scored:s.scored,tiles:s.tiles.map(a=>({id:a.id,r:a.r,c:a.c,landed:a.landed,visible:!!a.m?.visible,
   position:a.m?a.m.position.toArray():null,start:a.start.toArray(),end:a.end.toArray()}))};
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
 renderer.setSize(w,h,false);disposePost();camera.aspect=w/h;camera.updateProjectionMatrix();dirty=true;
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
 const phoneLandscape=matchMedia('(orientation:landscape) and (max-height:540px)').matches;
 const activeTopBar=host?.querySelector('.view-tools');
 if(activeTopBar&&!phoneLandscape){
  if(activeTopBar.offsetHeight>activeTopBar.offsetWidth*1.5)reservedRight=Math.min(w*.3,activeTopBar.offsetWidth+22);
  else reserved=Math.min(h*.25,activeTopBar.offsetTop+activeTopBar.offsetHeight+4);
 }
 const lens=smooth((angle)/1.22);
 const wide=w/h>1.15;
 const newFov=36+10*lens;
 if(Math.abs(camera.fov-newFov)>.001){camera.fov=newFov;}
 const lensScale=Math.tan(36*Math.PI/360)/Math.tan(newFov*Math.PI/360);
 let dist=Math.max(fitV*h/Math.max(1,h-reserved),fitH*w/Math.max(1,w-reservedRight))/cam.zoom*lensScale;
 // Pull back as the camera tilts so the table and room stay in view.
 dist*=1+lens*(wide?1.7:.7);
 if(phoneLandscape){
  // Fit the full board to the available height; camera controls sit beside it.
  dist=Math.max(fitV,fitH)/cam.zoom*lensScale*(8.15/8.65);
  dist*=1+lens*.65;
 }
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
 camera.lookAt(cam.x,0,cam.z);camera.rotateX((wide?.06:.02)*lens);camera.updateMatrixWorld(true);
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
 // Hit-test the committed board, never the temporary positions of flying tiles.
 const saved=[];
 if(sequence){
  for(const a of sequence.tiles)if(a.m){
   saved.push({a,position:a.m.position.clone(),rotation:a.m.rotation.clone(),scale:a.m.scale.clone(),visible:a.m.visible});
   restTile(a);
  }
  scene.updateMatrixWorld(true);
 }
 try{return pickResting(clientX,clientY);}
 finally{
  for(const v of saved){const m=v.a.m;m.position.copy(v.position);m.rotation.copy(v.rotation);m.scale.copy(v.scale);m.visible=v.visible;}
  if(saved.length)scene.updateMatrixWorld(true);
 }
}
function pickResting(clientX,clientY){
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
    // A clockwise twist turns the board clockwise, unless Reverse twist is enabled.
    cam.yaw+=(handlers.reverseTwist?.()?-1:1)*da;target.yaw=cam.yaw;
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
 if(host.clientWidth>0&&host.clientHeight>0&&(Math.abs(host.clientWidth-w)>1||Math.abs(host.clientHeight-h)>1))resize();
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
 updateSequence();
 handlers.frame?.(dt);
 if(dirty){updateCamera();renderFrame();dirty=false;}
}
function setActive(v){active=v;if(v){resize();dirty=true;}else{pointers.clear();gesture=null;interacting=false;}}
function hideTile(id,hidden){for(const m of ghostGroup?.children||[])if(m.userData.id===id)m.visible=!hidden;dirty=true;}
return {init,sync,animate,playSequence,finishSequence,frameWord,sequenceState,reset,rotate,setFlat,pick,dropCell,project,showHover,autoPan,setActive,resize,hideTile,focusCell,
 zoom:f=>zoomAt(target.zoom*f,rect.left+w/2,rect.top+h/2),
 state:()=>({...cam,target:{...target},flat}),
 snapshot:()=>{if(!renderer)return '';renderFrame();return renderer.domElement.toDataURL('image/png');},
 isFlat:()=>flat,boardLayout:()=>paintedLayout};
})();
