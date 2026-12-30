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
    // With gaze and blink neutral, compare each eye against the underlying
    // cheek at the same rest coordinate, interpolating across the face mesh.
    const drift = await page.evaluate(() => {
      const a = live2d;
      const skin = a.parts.find(p => p.role === 'head_base');
      const eyes = a.parts.find(p => p.role === 'eye_white');
      const cols = skin.rest.findIndex((v,i) => i > 0 && i % 2 === 0 && v === skin.rest[0]) / 2 - 1;
      const rows = skin.n / (cols + 1) - 1;
      let worst = 0;
      a.setAuto({blink:false});
      for (const ax of [-1,1]) for (const ay of [-0.7,0,0.7]) {
        a.setParams({ax,ay,az:-6*ax,eyeL:1,eyeR:1,ebx:0,eby:0},{instant:true,reset:true});
        a.settle(0);
        for (let i = 0; i < eyes.rest.length; i += 2) {
          const x = (eyes.rest[i] - skin.crop.x) * cols / skin.crop.w;
          const y = (eyes.rest[i+1] - skin.crop.y) * rows / skin.crop.h;
          if (x < 0 || x >= cols || y < 0 || y >= rows) continue;
          const u = x % 1, v = y % 1;
          const k = 2 * (Math.floor(y) * (cols + 1) + Math.floor(x));
          for (const axis of [0,1]) {
            const top = k + axis, bottom = top + 2 * (cols + 1);
            const interp = j => skin.pos[j] * (1-u) + skin.pos[j+2] * u;
            const surface = interp(top) * (1-v) + interp(bottom) * v;
            worst = Math.max(worst, Math.abs(eyes.pos[i+axis] - surface));
          }
        }
      }
      return worst;
    });
    assert.ok(drift < 5, 'Eye/skin drift in model coordinates: ' + drift);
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
