import * as T from 'three';
import {createMio} from './model.js';
import {GLTFExporter} from './vendor/GLTFExporter.js';
const $=id=>document.getElementById(id);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(29,1,.12,80);
const renderer=new T.WebGLRenderer({antialias:true,alpha:true});
const canvas=renderer.domElement;
document.body.append(canvas);
const mio=createMio();scene.add(mio.root);
scene.add(new T.HemisphereLight(0xfff5f8,0xffdfef,1.68));
function light(color,power,x,y,z){
  const l=new T.DirectionalLight(color,power);l.position.set(x,y,z);scene.add(l);
}
light(0xffefdf,2.05,-4,7,5);light(0xc2bbff,3,4,4,-4);light(0xffc6dd,.43,3,0,5);
const stand=new T.Mesh(new T.CylinderGeometry(1.56,1.61,.13,96),new T.MeshStandardMaterial({color:0x514464}));
stand.position.y=-.066;scene.add(stand);
const rim=new T.Mesh(new T.TorusGeometry(1.5,.012,8,96),new T.MeshBasicMaterial({color:0xffbfd8}));
rim.rotation.x=(Math.PI/2);scene.add(rim);

const shadow=new T.Mesh(new T.CircleGeometry(1,48),new T.MeshBasicMaterial({color:0x171128,transparent:true,opacity:.46}));
shadow.rotation.x=-(Math.PI/2);shadow.position.y=.009;shadow.scale.set(.75,.48,1);scene.add(shadow);
let yaw=.22,pitch=.06,zoom=1,spin=false,smile=false,close=false,style=0,hair=0,wave=-10,t=0;
function resize(){
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(innerWidth,innerHeight);
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
}
resize();addEventListener('resize',resize);
function pressed(id,on){$(id).setAttribute('aria-pressed',String(on));return on}
$('spin').onclick=()=>spin=pressed('spin',!spin);
$('smile').onclick=()=>smile=pressed('smile',!smile);
$('close').onclick=()=>{close=pressed('close',!close);zoom=1};
$('reset').onclick=()=>{spin=pressed('spin',false);close=pressed('close',false);zoom=1;yaw=0;pitch=.06};
$('wave').onclick=()=>wave=t;
$('style').onclick=()=>mio.dress(++style);
$('hair').onclick=()=>mio.dye(++hair);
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
  }finally{btn.disabled=false;btn.textContent='导出 GLB'}
};
let last=performance.now(),height=3.28,radius=16;
function frame(now){
  const dt=Math.min(.1,(now-last)/1000);last=now;t+=dt;
  if(spin)yaw+=dt*.54;
  const f=1-Math.exp(-dt*9);
  radius+=((close?Math.max(6.9,5.1/camera.aspect):Math.max(16.2,8.4/camera.aspect))/zoom-radius)*f;
  height+=((close?5.19:3.25)-height)*f;
  camera.position.set(0,height+radius*Math.sin(pitch),radius*Math.cos(pitch));camera.lookAt(0,height,0);
  mio.root.rotation.y=yaw;
  mio.update(t,smile,Math.sin(Math.PI*T.MathUtils.clamp((t-wave)/2.7,0,1))**.65);
  renderer.render(scene,camera);if(!$('error').hidden)$('error').hidden=true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
