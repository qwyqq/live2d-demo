const {chromium}=require('playwright-core'),{pathToFileURL}=require('url'),assert=require('node:assert/strict');
(async()=>{const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-compositing']});try{
const p=await b.newPage({viewport:{width:1200,height:800}});
require('node:fs').mkdirSync('debug',{recursive:true});let errors=[];p.on('pageerror',e=>errors.push(e.message));
await p.goto(pathToFileURL('index.html').href+'?lang=zh');
await p.waitForFunction(()=>window.live2d?.ready,null,{timeout:6000});
const run=fn=>p.evaluate(fn);
await run(()=>{live2d.frozen=true;live2d.settle(1)});
const h=await run(()=>live2d.headBox()),x=h.x+h.w/2,y=h.y+h.h/2;
await p.mouse.click(x,y);assert.equal(await run(()=>live2d.state.reactExpr),'smile');
await p.mouse.down();await p.mouse.move(x+55,y-18);assert(await run(()=>{live2d.settle(.65);return live2d.params.ax>.7}));await p.mouse.up();
await p.mouse.move(x,y+145);await p.mouse.down();await p.mouse.move(x+60,y+175);await p.mouse.up();
assert.equal(await run(()=>live2d.state.panX),60);
await run(()=>{live2d.state.panX=live2d.state.panY=0;live2d.setMode('idle');live2d.settle(2)});
for(const dx of [-23,23,-23,23])await p.mouse.move(x+dx,h.y+h.h*.25);
assert.equal(await run(()=>live2d.state.reactExpr),'smile');
console.log('PASS gestures');
assert.deepEqual(await run(()=>{const a=live2d;a.settle(2);const chains=a.parts.filter(p=>p.spr?.tip);a.setSetting('wind',1);a.settle(.15);const lag=chains.some(p=>Math.abs(p.spr.x-p.spr.tip.x)>.01);a.setAuto({physics:false});a.settle(1);const rest=chains.every(p=>Math.abs(p.spr.tip.x)<.001);a.setAuto({physics:true});a.setSetting('wind',0);return [chains.length,lag,rest]}),[5,true,true]);
for(let outfit of ['sailor','gothic','cyber']){
assert(await p.evaluate(id=>{let a=live2d;a.setOutfit(id);a.state.closeup=true;a.setParams({ax:.9,ay:.45,armR:.98,elbowR:.8,armL:.65,elbowL:.45});a.settle(2);return a.parts.filter(p=>p.visible).every(p=>p.pos.every(Number.isFinite))&&stage.getContext('webgl').getError()===0},outfit));
await p.screenshot({path:'debug/'+outfit+'.png',clip:{x:330,y:125,width:480,height:480}});
}
assert.deepEqual(errors,[]);console.log('PASS outfits');
}finally{await b.close()}})()
