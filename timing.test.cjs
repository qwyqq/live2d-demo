const launchBrowser = require('./test-browser.cjs');
const assert = require('node:assert/strict');

(async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
    await page.addInitScript(() => {
      let queue = [];
      window.requestAnimationFrame = cb => queue.push(cb);
      window.tick = now => {
        const pending = queue;
        queue = [];
        pending.forEach(cb => cb(now));
      };
    });
    await launchBrowser.openDemo(page);
    await page.waitForFunction(() => window.live2d?.ready, null, { polling: 50 });
    const result = await page.evaluate(() => {
      const a = live2d;
      const start = performance.now();
      tick(start);
      a.playMotion('hop');
      for (let i = 1; i <= 10; i++) tick(start + i * 100);
      const slow = a.state.t;
      tick(start + 6000);
      const stall = a.state.t - slow;
      a.frozen = true;
      tick(start + 6200);
      return { slow, stall, frozen: a.state.t, stable: a.parts.every(p => p.pos.every(Number.isFinite)) };
    });
    assert.ok(Math.abs(result.slow - 1) < 1e-6);
    assert.ok(Math.abs(result.stall - 0.25) < 1e-6);
    assert.equal(result.frozen, result.slow + result.stall);
    assert.ok(result.stable);
    console.log('PASS 10 FPS animation clock, stall cap, freeze and finite vertices');
  } finally { await browser.close(); }
})();
