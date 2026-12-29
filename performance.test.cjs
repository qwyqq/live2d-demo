const launchBrowser = require('./test-browser.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs');
(async()=>{
  const browser=await launchBrowser();
  try {
    fs.mkdirSync('debug',{recursive:true});
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await launchBrowser.openDemo(page);
    await page.waitForFunction(()=>window.live2d?.ready,null,{timeout:8000});
    const run=fn=>page.evaluate(fn);
    await run(()=>{ live2d.frozen=true;live2d.settle(1); });
    const h=await run(()=>live2d.headBox());
    const x=h.x+h.w/2,y=h.y+h.h/2+165;
    await page.mouse.move(x,y);
    await page.mouse.down();
    // Keep move and release inside the same task, within the 100 ms flick window.
    await page.evaluate(({x,y})=>{
      const opts={pointerId:1,isPrimary:true,clientX:x+85,clientY:y+8,bubbles:true};
      const canvas=document.getElementById('stage');
      canvas.dispatchEvent(new PointerEvent('pointermove',{...opts,buttons:1}));
      canvas.dispatchEvent(new PointerEvent('pointerup',opts));
    },{x,y});
    await page.mouse.up();
    const bounce=await run(()=>{
      const a=live2d;
      a.settle(.1);const offset=a.toScreen(0,0)[0];
      a.settle(1.4);return offset-a.toScreen(0,0)[0];
    });
    assert(bounce>1);
    const states=await run(()=>{
      const a=live2d, actions=[];
      for(let i=0;i<3;i++){a.pat();a.settle(.6);actions.push(a.state.reactExpr)}
      a.reset();a.settle(10.6); actions.push(a.state.idleAction,a.state.fpsLimit);
      // Four 3.4 s actions start at 9, 20, 31 and 42 seconds.
      for(let i=0;i<3;i++){a.settle(11);actions.push(a.state.idleAction)}
      return actions;
    });
    assert.deepEqual(states,['smile','smile','shy','look',30,'seek','yawn','stretch']);
    await page.mouse.move(640,315);
    assert.equal(await run(()=>live2d.state.fpsLimit),60);
    await run(()=>{const a=live2d;a.reset();a.state.panX=a.state.panY=0;a.setMode('idle');a.state.closeup=true;a.setAuto({blink:false});a.settle(1.5)});
    const open=[];
    for(const v of 'AIUEO'){
      await page.locator('[data-vowel="'+v+'"]').click();
      open.push(await run(()=>{live2d.settle(.55);return live2d.params.mOpen.toFixed(2)}));
    }
    assert.equal(new Set(open).size,5);
    console.log('mouth',open);
    await page.locator('[data-vowel=""]').click();
    await run(()=>{const a=live2d;a.reset();a.setParams({armR:.98,elbowR:.8,armL:.65,elbowL:.45,ax:.35});a.settle(2)});
    await page.waitForTimeout(500);
    await page.screenshot({path:'debug/pose.png',clip:{x:334,y:108,width:700,height:555}});
    assert.deepEqual(errors,[]);
    console.log('PASS drag, emotion, idle, frame limit, vowels');
  }finally{await browser.close()}
})();
