const launch = require('./test-browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({viewport:{width:480,height:840}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await launch.openDemo(page);
    await page.waitForFunction(() => window.live2d?.ready);
    fs.mkdirSync('debug',{recursive:true});
    const frames = await page.evaluate(() => {
      const a = live2d, canvas = document.querySelector('#stage');
      a.frozen = true;
      a.state.closeup = true;
      a.setAuto({blink:false});
      a.setParams({ax:0.85,ay:0.22,az:-4,armR:0.8,elbowR:0.7});
      a.settle(1.5);
      function capture() {
        a.settle(0);
        return { png:canvas.toDataURL(), x:a.parts.find(p=>p.role==='iris').pos[0] };
      }
      const depth = capture();
      document.querySelector('#btn-depth').click();
      const flat = capture();
      a.toggle('dimensional',true);
      a.setSetting('depth',0);
      const zero = capture();
      a.setSetting('depth',1);
      a.setSetting('light',1);
      const right = capture();
      return {depth,flat,zero,right,error:canvas.getContext('webgl').getError()};
    });
    assert.equal(frames.error,0);
    assert.ok(frames.flat.png === frames.zero.png);
    assert.notEqual(frames.depth.x,frames.flat.x);
    assert.ok(frames.depth.png !== frames.right.png);
    const turns = await page.evaluate(() => {
      const a = live2d;
      a.reset();
      document.querySelector('[data-motion="turn"]').click();
      a.settle(1.5);
      const first = a.params.ax;
      a.settle(3);
      return [first,a.params.ax];
    });
    assert.ok(turns[0] > 0.6 && turns[1] < -0.6);
    assert.deepEqual(errors,[]);
    for (const key of ['depth','flat','right']) fs.writeFileSync('debug/'+key+'.png',Buffer.from(frames[key].png.split(',')[1],'base64'));
    console.log('PASS 2.5D parallax, light direction and zero depth');
  } finally { await browser.close(); }
})();
