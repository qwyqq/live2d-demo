const launchBrowser = require('./test-browser.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');

(async () => {
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await launchBrowser.openDemo(page);
    await page.waitForFunction(() => window.live2d?.ready);
    fs.mkdirSync('debug', { recursive: true });
    for (const [width, height] of [[390, 844], [844, 390], [320, 568]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(w => document.querySelector('#stage').clientWidth === w, width);
      await page.evaluate(() => {
        live2d.frozen = true;
        live2d.reset();
        live2d.settle(1);
      });
      const fits = await page.evaluate(() => {
        const rect = sel => document.querySelector(sel).getBoundingClientRect();
        const a = live2d;
        const top = a.toScreen(0, a.landmarks.hairTop)[1];
        const bottom = a.toScreen(0, window.__MODEL__.height)[1];
        return top >= rect('#toolbar').bottom && bottom <= rect('#mobile-controls').top;
      });
      assert.ok(fits, 'Full body must fit between toolbars at width ' + width);
      await page.screenshot({ path: 'debug/mobile-' + width + '.png' });
      for (const id of ['wardrobe', 'expressions', 'actions', 'voice', 'right']) {
        const tab = page.locator('[aria-controls="' + id + '"]');
        await tab.tap();
        assert.equal(await tab.getAttribute('aria-expanded'), 'true');
        assert.equal(await page.locator('.group.open, #right.open').count(), 1);
        const box = await page.locator('#' + id).boundingBox();
        assert.ok(box && box.y >= 0 && box.y + box.height <= height);
        if (id === 'wardrobe') {
          await page.locator('[data-outfit="cyber"]').tap();
          assert.ok(await page.evaluate(() => live2d.parts.some(p => p.outfit === 'cyber' && p.visible)));
        }
      }
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#right').isVisible(), false);
    }
    await page.locator('#btn-closeup').tap();
    await page.locator('[data-lang="en"]').tap();
    assert.equal(await page.locator('#btn-closeup').textContent(), 'Full Body');
    await page.locator('[aria-controls="actions"]').tap();
    await page.locator('[aria-controls="actions"]').tap();
    assert.equal(await page.locator('#actions').isVisible(), false);
    await page.setViewportSize({ width: 1200, height: 800 });
    await page.locator('#exprs').waitFor();
    assert.equal(await page.locator('#mobile-controls').isVisible(), false);
    assert.deepEqual(errors, []);
    console.log('PASS mobile framing, trays, touch, language and desktop resize');
  } finally { await browser.close(); }
})();
