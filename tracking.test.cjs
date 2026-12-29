const assert=require('node:assert/strict'),vm=require('node:vm');
const s=require('fs').readFileSync('viewer/extras.js','utf8');
const el={setAttribute(){},addEventListener(){},getContext(){return null},play(){return new Promise(r=>play=r)}};
let play, now=0, pending=[], stopped=0;
const ctx={api:{camTrack:{target:{}}},performance:{now:()=>now},document:{createElement:()=>el},$:()=>el,window:el,cancelAnimationFrame(){},showToast(){},tStr:x=>x,clamp:(x,l,h)=>Math.min(h,Math.max(l,x)),navigator:{mediaDevices:{getUserMedia:()=>new Promise(r=>pending.push(r))}}};
vm.runInNewContext(s.slice(s.indexOf('function makeOneEuro'),s.indexOf('function makeOneEuro')+s.slice(s.indexOf('function makeOneEuro')).indexOf('\n  }')+4)+'\n'+s.slice(s.indexOf('let micStream'),s.indexOf('  api.startCam =')),ctx);
const input={getTracks:()=>[{stop(){stopped++},addEventListener(){}}]};
(async()=>{
for(const k of ['Cam','Mic']){
 const p=ctx['start'+k]();ctx['start'+k]();assert.equal(pending.length,1);
 ctx['stop'+k]();pending.shift()(input);await p;
}
assert.equal(stopped,2);
const p=ctx.startCam();pending.shift()(input);await new Promise(setImmediate);ctx.stopCam();play();await p;
assert.equal(ctx.api.camTrack.active,false);assert.equal(stopped,3);
const pts=Array.from({length:478},()=>({x:.5,y:.5,z:0}));
const face={faceLandmarks:[pts],faceBlendshapes:[{categories:[{categoryName:'eyeBlinkRight',score:1}]}]};
const joints=Array.from({length:17},()=>({x:.5,y:.5,z:0}));
const pose={landmarks:[joints]};
joints[11]={x:.6,y:.3}; joints[13]={x:.8,y:.3}; joints[15]={x:.8,y:.1};
joints[12]={x:.4,y:.3}; joints[14]={x:.4,y:.5}; joints[16]={x:.4,y:.7};
ctx.applyMediaPipe(face,pose,.03);
const t=ctx.api.camTrack.target;
ctx.releaseMissing(249);assert.equal(t.eyeL,0);
now=250;ctx.applyMediaPipe(null,pose,.03);ctx.releaseMissing(now);
assert(!('eyeL' in t)&&'armL' in t&&!ctx.api.camTrack.hasEyes);
now=500;ctx.applyMediaPipe(face,null,.03);ctx.releaseMissing(now);
assert(!('armL' in t)&&'eyeL' in t&&'bx' in t);
ctx.releaseMissing(750);assert.equal(Object.keys(t).length,0);
// Mirror direction, occlusion expiry per joint, and independent recovery.
now=800;
ctx.applyMediaPipe(null,pose,.03);
assert(t.armL>1 && t.elbowL>.9 && t.armR<=0 && Math.abs(t.elbowR)<1e-6);
joints[15].visibility=.1;
joints[14].presence=.1;
now=1020;ctx.applyMediaPipe(null,pose,.03);ctx.releaseMissing(now);
assert(t.elbowL>.9 && 'armR' in t);
ctx.releaseMissing(1050);
assert('armL' in t && !('elbowL' in t) && !('armR' in t) && !('elbowR' in t));
joints[14]={x:.2,y:.3}; joints[16]={x:.2,y:.1};
now=1060;ctx.applyMediaPipe(null,pose,.03);
assert(t.armR>1 && t.elbowR>.9);
ctx.stopCam();
el.videoWidth=1280;el.videoHeight=720;
joints[13]={x:.6+.2*720/1280,y:.5};
ctx.applyMediaPipe(null,pose,.03);
assert(Math.abs(ctx.api.camTrack.target.armL-(Math.PI/4-.14)/1.15)<1e-6);
console.log('PASS tracking, mirror, occlusion and aspect ratio');
})();
