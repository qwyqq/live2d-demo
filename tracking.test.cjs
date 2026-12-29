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
const pose={landmarks:[pts]};
ctx.applyMediaPipe(face,pose,.03);
const t=ctx.api.camTrack.target;
ctx.releaseMissing(249);assert.equal(t.eyeL,0);
now=250;ctx.applyMediaPipe(null,pose,.03);ctx.releaseMissing(now);
assert(!('eyeL' in t)&&'armL' in t&&!ctx.api.camTrack.hasEyes);
now=500;ctx.applyMediaPipe(face,null,.03);ctx.releaseMissing(now);
assert(!('armL' in t)&&'eyeL' in t&&'bx' in t);
ctx.releaseMissing(750);assert.equal(Object.keys(t).length,0);
console.log('PASS');
})();
