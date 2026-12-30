const launch = require('./test-browser.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const sharp = require('sharp');

const url = process.env.ART_URL || 'http://localhost/';
async function open(page) {
  if (!process.env.ART_URL) {
    await page.route('http://localhost/**', route => {
      const path = new URL(route.request().url()).pathname;
      const file = path.slice(1) + (path.endsWith('/') ? 'index.html' : '');
      const type = file.endsWith('.js') ? 'application/javascript'
        : file.endsWith('.css') ? 'text/css' : 'text/html; charset=utf-8';
      return route.fulfill({path: file, contentType: type});
    });
  }
  await page.goto(url);
  await page.waitForURL('**/portrait/**');
}

function verifyFile(path, outfit) {
  const data = fs.readFileSync(path);
  assert.equal(data.toString('ascii',0,4), 'glTF');
  assert.equal(data.readUInt32LE(8), data.length);
  const gltf = JSON.parse(data.toString('utf8',20,20 + data.readUInt32LE(12)));
  const names = gltf.nodes.map(n => n.name);
  const garments = {
    swim: ['Swim top','Swim shorts R','Aqua shoe L'],
    sailor: ['Sailor collar','Box pleats','Loafer L']
  };
  const hidden = outfit === 'sailor' ? 'swim' : 'sailor';
  assert.ok(!names.includes(hidden), 'Export included a hidden outfit');
  for (const name of ['Face_front','Hips','Elbow L','Wrist R','Knee R',...garments[outfit]]) {
    assert.ok(names.includes(name), 'Missing ' + name);
  }
  assert.ok(gltf.images.length >= 7 && gltf.meshes.length >= 24);
  const scale = gltf.nodes[0].matrix[0];
  assert.ok(scale > .001 && scale < .002, 'Export should be in metres');
  let triangles = 0;
  for (const mesh of gltf.meshes) {
    for (const p of mesh.primitives) {
      assert.equal(p.attributes.JOINTS_0, undefined, 'Snapshot still needs the live skeleton');
      const colors = gltf.accessors[p.attributes.COLOR_0];
      assert.ok(colors.min.every(v => v >= 0) && colors.max.every(v => v <= 1),
        'glTF vertex colours must be in [0, 1]');
      const positions = gltf.accessors[p.attributes.POSITION];
      assert.ok([...positions.min, ...positions.max].every(Number.isFinite));
      triangles += gltf.accessors[p.indices].count / 3;
    }
  }
  assert.ok(triangles < 200000 && gltf.meshes.length < 60, 'Model exceeds the mobile geometry budget');
  console.log('GLB', gltf.meshes.length, 'meshes', gltf.images.length, 'textures', triangles, 'triangles');
}

async function layout(page, menu) {
  const defects = await page.evaluate(menu => {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const selectors = ['canvas','header','aside','footer','nav'];
    if (menu) selectors.push('#options');
    const errors = selectors.filter(sel => {
      const b = rect(sel);
      return b.left < -1 || b.right > innerWidth + 1 || b.top < -1 || b.bottom > innerHeight + 1;
    });
    if (rect('header').right > rect('aside').left) errors.push('header collision');
    if (menu && innerHeight > innerWidth && rect('#options').bottom > rect('footer').top) {
      errors.push('menu obscures controls');
    }
    return errors;
  }, menu);
  assert.deepEqual(defects, []);
}

async function download(page, selector, file) {
  const dl = page.waitForEvent('download', {timeout: 60000});
  await page.tap(selector);
  await (await dl).saveAs(file);
}

async function verifyOrbit(page) {
  const result = await page.evaluate(async () => {
    const source = performance.getEntriesByType('resource').find(r => r.name.includes('/orbit.js'));
    const {Orbit} = await import(source.name);
    const T = await import('three');
    const orbit = new Orbit();
    const camera = new T.OrthographicCamera(-1,1,1,-1,1,6000);
    orbit.fit(390,844,92,99);
    const frame = spin => {
      orbit.update(camera, 1/60, false, true, false, spin);
      camera.updateMatrixWorld();
    };
    for (let i=0; i<900; i++) frame(true);
    const turn = orbit.view.yaw * 180 / Math.PI;
    const rotation = camera.quaternion.clone();
    let jump = 0, error = 0;
    for (let i=0; i<360; i++) {
      orbit.drag(0, 530 / 180, 16, false);
      frame(false);
      jump = Math.max(jump, rotation.angleTo(camera.quaternion));
      rotation.copy(camera.quaternion);
    }
    const tilt = orbit.view.pitch * 180 / Math.PI;
    for (const degrees of [0, 35, 90, 120, 180, 252, 270]) {
      orbit.goal.pitch = degrees * Math.PI / 180;
      orbit.frame('head');
      frame(false);
      const point = new T.Vector3(.1, -.1, 0).unproject(camera);
      orbit.move(1.24, 214.5, 464.2, 190, 470);
      frame(false);
      point.project(camera);
      error = Math.max(error, Math.abs((1+point.x)*195 - 190), Math.abs((1-point.y)*422 - 470));
    }
    return {turn,tilt,jump,error};
  });
  assert.ok(Math.abs(result.turn - 360) < 1e-5 && Math.abs(result.tilt - 360) < 1e-5);
  assert.ok(result.jump < .018, 'Camera flipped at a pole');
  assert.ok(result.error < .01, 'Zoom moved the pinch centre');
  console.log('PASS 360° yaw, pitch and pinch projection');
}

async function alphaBox(path, includeColumn = () => true) {
  const {data,info} = await sharp(path).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  let left=info.width, right=0, top=info.height, bottom=0;
  for (let i=3; i<data.length; i+=4) if (data[i] > 120) {
    const n=(i-3)/4, x=n%info.width, y=Math.floor(n/info.width);
    if (!includeColumn(x)) continue;
    left = Math.min(x,left);
    right = Math.max(x,right);
    top = Math.min(y,top);
    bottom = Math.max(y,bottom);
  }
  return {left,right,top,bottom,width:right-left,height:bottom-top};
}

(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({
      viewport:{width:390,height:844}, hasTouch:true, isMobile:true, reducedMotion:'reduce'
    });
    page.setDefaultTimeout(55000);
    const errors = [];
    page.on('pageerror', e => { errors.push(e.message); console.log(e.message); });
    page.on('console', m => { if (m.type()==='error') errors.push(m.text().slice(0,500)); });
    await open(page);
    await page.waitForSelector('#stage canvas');
    await page.waitForSelector('#error', {state:'hidden'});
    fs.mkdirSync('debug', {recursive:true});
    await verifyOrbit(page);
    await layout(page, false);
    await page.screenshot({path:'debug/mio-phone.png'});
    assert.equal(await page.getAttribute('body','data-outfit'), 'swim');
    for (const [outfit, file] of [['swim','debug/swim.glb'], ['sailor','debug/portrait.glb']]) {
      await page.tap('#more');
      await layout(page, true);
      await download(page, '#save', file);
      verifyFile(file, outfit);
      await page.tap('#wear');
      const next = outfit === 'swim' ? 'sailor' : 'swim';
      assert.equal(await page.getAttribute('body','data-outfit'), next);
      assert.equal(new URL(page.url()).searchParams.get('outfit'), next);
    }

    await page.tap('#close');
    await download(page, '#photo', 'debug/mio-full.png');
    const front = await alphaBox('debug/mio-full.png');
    console.log('Full figure', front);
    assert.ok(front.width > 180 && front.height > 590);
    assert.ok(front.bottom < 764 && front.top > 76, 'Figure should clear both toolbars');
    assert.ok(Math.abs(front.left + front.right - 390) < 10, 'Mobile figure should be centred');
    await page.tap('#more');
    await page.tap('[data-angle="90"]');
    await download(page, '#photo', 'debug/mio-side.png');
    const side = await alphaBox('debug/mio-side.png');
    assert.ok(side.width < front.width * .76 && Math.abs(side.height - front.height) < 20);
    await page.tap('#more');
    await page.tap('[data-theme="paper"]');
    assert.equal(await page.locator('body').getAttribute('data-sky'), 'paper');
    await page.tap('#reset');
    await page.tap('#more');
    await page.tap('[data-focus="head"]');
    await download(page, '#photo', 'debug/mio-detail.png');
    const detail = await alphaBox('debug/mio-detail.png');
    assert.ok(detail.width >= 380 && detail.top > 160 && detail.top < 265, 'Head detail should fill the view');
    await page.tap('#reset');

    for (const [width,height] of [[320,568],[844,390],[410,806],[1280,800],[390,844]]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(([w,h]) => {
        const canvas = document.querySelector('#stage canvas');
        return canvas.width === w && canvas.height === h && canvas.clientWidth === w;
      }, [width,height]);
      if (width === 410) {
        // On returning to portrait, the fingertips should clear the bottom
        // controls. These outer strips exclude the skirt and legs.
        const file = 'debug/mio-portrait.png';
        await download(page, '#photo', file);
        const dock = await page.locator('footer').evaluate(el => el.getBoundingClientRect().top);
        for (const strip of [x => x < 68, x => x >= width - 68]) {
          const hand = await alphaBox(file, strip);
          assert.ok(hand.bottom < dock - 6 && hand.bottom > dock - 70,
            'Hands should end above the dock after device rotation');
        }
        console.log('PASS portrait framing after landscape');
      }
      await page.tap('#more');
      await layout(page, true);
      await page.keyboard.press('Escape');
      assert.equal(await page.getAttribute('#more','aria-expanded'), 'false');
    }
    await page.tap('#turn');
    await page.evaluate(() => ['smile','talk','wave','spin'].forEach(id => document.getElementById(id).click()));
    for (const id of ['smile','talk','close','spin'])
      assert.equal(await page.getAttribute('#'+id,'aria-pressed'), 'true');
    await page.tap('#reset');
    for (const id of ['smile','talk','close','spin'])
      assert.equal(await page.getAttribute('#'+id,'aria-pressed'), 'false');
    assert.deepEqual(errors, []);
    console.log('PASS',page.url());

    if (!process.env.ART_URL) {
      const fallback = await browser.newPage();
      await fallback.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          return type === 'webgl2' ? null : get.call(this,type,...args);
        };
      });
      await open(fallback);
      await fallback.waitForSelector('#error a[href*="live2d.html"]');
      console.log('PASS WebGL unavailable fallback');
    }
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
