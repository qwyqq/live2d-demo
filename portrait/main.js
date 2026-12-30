import * as T from '../studio3d/vendor/three.module.min.js';
import {GLTFExporter} from '../studio3d/vendor/GLTFExporter.js';
import {build} from './mesh.js?v=profile2';
const $=id=>document.getElementById(id);
const scene=new T.Scene(),camera=new T.OrthographicCamera(-200,200,200,-200,1,6000);
const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
const canvas=renderer.domElement;
document.body.append(canvas);
const mio=await build();
scene.add(mio.root);
scene.add(new T.HemisphereLight(0xfffaff,0xffedf8,2.55));
function light(c,p,x,y,z){
  const l=new T.DirectionalLight(c,p);l.position.set(x,y,z);scene.add(l);
}
light(0xfff4ee,.85,-4,6,6);light(0xd1ccff,1.25,4,4,-5);
let yaw=0,pitch=0,zoom=1,spin=false,smile=false,full=false,talk=false,wave=-10,turn=-10,t=0;
function resize(){
  const viewport=window.visualViewport;
  const width=document.documentElement.clientWidth;
  const height=viewport && viewport.scale===1 ? Math.round(viewport.height) : innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.setSize(width,height);
}
resize();addEventListener('resize',resize);
window.visualViewport?.addEventListener('resize',resize);
function pressed(id,on){$(id).setAttribute('aria-pressed',String(on));return on}
$('spin').onclick=()=>spin=pressed('spin',!spin);
$('smile').onclick=()=>smile=pressed('smile',!smile);
$('talk').onclick=()=>talk=pressed('talk',!talk);
$('close').onclick=()=>{full=pressed('close',!full);zoom=1};
$('reset').onclick=()=>{spin=pressed('spin',false);full=pressed('close',false);zoom=1;yaw=pitch=0;turn=-10};
$('turn').onclick=()=>{turn=t;spin=pressed('spin',false);yaw=0};
$('wave').onclick=()=>{wave=t;full=pressed('close',true);zoom=1};
const points=new Map();
const dist=()=>{const [a,b]=points.values();return Math.hypot(a.x-b.x,a.y-b.y)};
const scale=k=>zoom=T.MathUtils.clamp(zoom*k,.65,1.85);
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,e);spin=pressed('spin',false)};
canvas.onpointermove=e=>{
  const p=points.get(e.pointerId);if(!p)return;
  const old=points.size===2?dist():0;points.set(e.pointerId,e);
  if(old>0)scale(dist()/old);
  else{yaw+=(e.x-p.x)*.009;pitch=T.MathUtils.clamp(pitch+(e.y-p.y)*.005,-.07,.44)}
};
canvas.onlostpointercapture=canvas.onpointercancel=e=>points.delete(e.pointerId);
canvas.onwheel=e=>{e.preventDefault();scale(Math.exp(-e.deltaY*.001))};
$('save').onclick=async()=>{
  const btn=$('save');btn.disabled=true;btn.textContent='导出中';
  try{
    const data=await new GLTFExporter().parseAsync(mio.root,{binary:true});
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}));
    a.download='Mio.glb';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }finally{btn.disabled=false;btn.textContent='GLB'}
};
let last=performance.now(),blend=0;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
function frame(now){
  const dt=Math.min(.1,(now-last)/1000);last=now;t+=dt;
  if(spin)yaw+=dt*.5;
  blend+=((full?1:0)-blend)*(1-Math.exp(-dt*10));
  const ratio=canvas.clientWidth/canvas.clientHeight;
  const portrait=Math.max(475,378/ratio),whole=Math.max(innerWidth<901?1770:1530,598/ratio);
  const span=T.MathUtils.lerp(portrait,whole,blend)/zoom;
  const target=T.MathUtils.lerp(Math.max(312,140+portrait*.34),innerWidth<901?780:754,blend);
  camera.left=-span*ratio/2;camera.right=-camera.left;
  camera.top=span/2;camera.bottom=-camera.top;camera.updateProjectionMatrix();
  camera.position.set(0,-target+2000*Math.sin(pitch),2000*Math.cos(pitch));camera.lookAt(0,-target,0);
  mio.root.rotation.y=yaw;
  const idle=reduced?0:1,phase=T.MathUtils.clamp((t-turn)/6,0,1);
  const angle=Math.sin(phase*2*Math.PI);
  mio.head.rotation.set(.02*idle*Math.sin(t*1.42),.48*angle+.048*idle*Math.sin(.82*t),.026*idle*Math.sin(1.3*t));
  mio.body.position.y=1.7*idle*Math.sin(t*1.8);
  mio.locks.forEach((g,i)=>g.rotation.z=(2*i-1)*(.034*idle*Math.sin(t*1.8+i)+.04*angle));
  const gesture=Math.sin(Math.PI*T.MathUtils.clamp((t-wave)/2.7,0,1));
  mio.arms[1].rotation.z=gesture*(1.61+.2*Math.sin(10*t));
  mio.skin.map=mio.maps(t%4.3>4.15,smile,talk?[0,.55,1,.55][Math.floor(t*10)%4]:0);
  renderer.render(scene,camera);if(!$('error').hidden)$('error').hidden=true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
