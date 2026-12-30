const launchBrowser = require('./test-browser.cjs');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

async function measure(browser, path) {
  const page = await browser.newPage({ viewport: { width: 1120, height: 720 } });
  try {
    await page.addInitScript(() => {
      // Step the animation manually so comparisons use identical poses.
      Math.random = () => 0.6;
      window.requestAnimationFrame = () => 0;
    });
    await launchBrowser.openDemo(page, path);
    await page.waitForFunction(() => window.live2d?.ready, null, { polling: 50 });
    const results = await page.evaluate(() => {
      const a = live2d, canvas = document.querySelector('#stage'), gl = canvas.getContext('webgl');
      const upload = gl.bufferSubData.bind(gl);
      let calls, bytes;
      gl.bufferSubData = (target, offset, data) => {
        calls++;
        bytes += data.byteLength;
        upload(target, offset, data);
      };
      function capture(name) {
        calls = bytes = 0;
        a.settle(0);
        return { name, calls, bytes, pixels: canvas.toDataURL(), error: gl.getError() };
      }
      a.settle(1);
      const frames = [capture('idle')];
      a.setOutfit('cyber');
      a.setParams({ eyeL: 0, mOpen: 0.72, ax: 0.75, armR: 1, ebx: -0.8 }, { instant: true });
      frames.push(capture('wink'));
      a.toggle('wire', true);
      frames.push(capture('wire'));
      a.toggle('wire', false);
      a.state.explode = 0.55;
      frames.push(capture('layers'));
      return frames;
    });
    return results.map(({ pixels, error, ...frame }) => {
      assert.equal(error, 0);
      assert.ok(pixels.length > 10000);
      return { ...frame, hash: createHash('sha256').update(pixels).digest('hex') };
    });
  } finally { await page.close(); }
}

(async () => {
  const browser = await launchBrowser();
  try {
    const current = await measure(browser, 'live2d.html');
    assert.ok(current.every(f => f.calls <= 21 && f.bytes < 74000), "Default rig buffer upload budget exceeded");
    console.table(current.map(({ hash, ...row }) => row));
    if (process.argv[2]) {
      const baseline = await measure(browser, process.argv[2]);
      console.table(baseline.map(({ hash, ...row }) => row));
      assert.deepEqual(current.map(f => f.hash), baseline.map(f => f.hash));
      console.log('PASS matching render output');
    }
  } finally { await browser.close(); }
})();
