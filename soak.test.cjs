// Optional real-time soak. Pass the duration in minutes, e.g. npm run soak -- 20.
const launchBrowser = require('./test-browser.cjs');
const assert = require('node:assert/strict');
const { setTimeout: sleep } = require('node:timers/promises');
const minutes = Number(process.argv[2] || 1);
assert.ok(Number.isFinite(minutes) && minutes > 0);

(async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await launchBrowser.openDemo(page);
    await page.waitForFunction(() => window.live2d?.ready);
    const start = Date.now(), end = start + minutes * 60000;
    let last = 0, checks = 0;
    while (Date.now() < end) {
      // Exercise the live RAF scheduler, with an uninterrupted idle period each cycle.
      const phase = checks % 12;
      if (phase === 0 || phase === 3) {
        await page.setViewportSize(phase === 0 ? { width: 640, height: 360 } : { width: 360, height: 640 });
      }
      const sample = await page.evaluate(i => {
        const a = live2d;
        if (i < 6) {
          a.setOutfit(['cyber', 'gothic', 'sailor'][i % 3]);
          a.toggle('layers', i === 1);
          a.toggle('wire', i === 2);
          a.playMotion(['wave', 'nod', 'tilt', 'waveLeft', 'breeze', 'hop'][i]);
          if (i === 3) a.pat();
        }
        if (i === 6) a.reset();
        const gl = document.querySelector('#stage').getContext('webgl');
        return {
          time: a.state.t,
          valid: a.parts.every(p => p.pos.every(Number.isFinite)),
          glError: gl.getError(), lost: gl.isContextLost(),
          layers: document.querySelectorAll('.layer').length,
          parts: a.parts.length
        };
      }, phase);
      assert.ok(sample.valid && !sample.lost && sample.glError === 0);
      assert.equal(sample.layers, sample.parts);
      if (checks) assert.ok(sample.time > last, 'Animation clock stopped');
      assert.deepEqual(errors, []);
      last = sample.time;
      checks++;
      if (phase === 0) console.log('elapsed', Math.round((Date.now() - start) / 1000), 's, checks', checks);
      await sleep(Math.max(0, Math.min(10000, end - Date.now())));
    }
    assert.deepEqual(errors, []);
    console.log('PASS', minutes, 'minutes,', checks, 'checks');
  } finally { await browser.close(); }
})();
