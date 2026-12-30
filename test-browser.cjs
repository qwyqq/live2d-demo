const { chromium } = require('playwright-core');
const { existsSync } = require('node:fs');

module.exports = function launchBrowser() {
  const executablePath = process.env.CHROME_PATH ||
    ['/usr/bin/chromium', '/usr/bin/chromium-browser'].find(path => existsSync(path));
  return chromium.launch({
    ...(executablePath ? { executablePath } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-gpu-compositing']
  });
};

// Serve only the bundled demo in memory, without a file:// permission or a server.
module.exports.openDemo = async function openDemo(page, path = 'live2d.html') {
  const url = 'http://localhost/index.html?lang=zh';
  await page.route(url, route => route.fulfill({ path, contentType: 'text/html; charset=utf-8' }));
  await page.goto(url);
};
