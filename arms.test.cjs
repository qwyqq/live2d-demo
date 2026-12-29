const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({channel:'chrome', args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-gpu-compositing']});
  try {
    const page = await browser.newPage({viewport:{width:1280,height:800}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(pathToFileURL('index.html').href+'?lang=zh');
    await page.waitForFunction(()=>window.live2d?.ready,null,{timeout:8000});
    fs.mkdirSync('debug',{recursive:true});
    await page.evaluate(()=>{
      const a=live2d;
      a.frozen=true;
      a.setAuto({blink:false,breath:false});
      a.setParams({}); a.setMode('idle'); a.settle(1);
    });
    for (const side of ['L','R']) {
      const name = side==='L'?'waveLeft':'wave';
      await page.locator('[data-motion="'+name+'"]').click();
      const result = await page.evaluate(side=>{
        const a=live2d;
        a.settle(1.45);
        return [a.params['arm'+side],a.params['elbow'+side],a.params[side==='L'?'armR':'armL']];
      },side);
      assert(result[0]>.65 && result[1]>.28 && result[2]<.3);
      await page.screenshot({path:'debug/wave'+side+'.png',clip:{x:275,y:90,width:650,height:605}});
      assert(await page.evaluate(side=>{
        const a=live2d;
        a.settle(2.5);
        return !a.state.motion && a.params['arm'+side]<.25 && a.params['elbow'+side]<.18;
      },side));
    }
    for (const k of ['elbowL','elbowR']) {
      const slider=page.locator('.srow').filter({has:page.locator('[data-i18n=p_'+k+']')}).locator('input');
      await slider.fill('0.72');
      assert(await page.evaluate(k=>{live2d.settle(.8);return Math.abs(live2d.params[k]-.72)<.01},k));
      await slider.dblclick();
      assert(await page.evaluate(k=>!(k in live2d.state.pin),k));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS waves and independent elbow controls');
  } finally { await browser.close(); }
})();
