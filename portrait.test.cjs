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
  for (const name of ['Face_front','Hips','Elbow L','Wrist R','Knee R','Thumb L 3',
    'Little R 3','Ponytail L 6',...garments[outfit]]) {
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
    const saved = new URLSearchParams();
    orbit.share(saved);
    const other = new Orbit();
    other.fit(390,844,92,99);
    const restored = other.restore(saved);
    const diff = Math.max(...['x','y','z','span'].map(k => Math.abs(orbit.view[k]-other.view[k])));
    const named = other.restore(new URLSearchParams('yaw=-126&pitch=365'));
    const label = other.reading();
    const invalid = other.restore(new URLSearchParams('camera=NaN,0,0,-1&pitch=1e52&yaw='));
    const safe = other.restore(new URLSearchParams('camera=300,0,-200,0.1'));
    return {turn,tilt,jump,error,restored,diff,named,label,invalid,safe,crop:other.view};
  });
  assert.ok(Math.abs(result.turn - 360) < 1e-5 && Math.abs(result.tilt - 360) < 1e-5);
  assert.ok(result.jump < .018, 'Camera flipped at a pole');
  assert.ok(result.error < .01, 'Zoom moved the pinch centre');
  assert.ok(result.restored && result.diff < .051 && result.named && !result.invalid);
  assert.equal(result.label,'左后 234° · 俯仰 5°');
  assert.ok(result.safe && result.crop.x === 195 && result.crop.y === 145 &&
    result.crop.z === -111 && result.crop.span > 200);
  console.log('PASS 360° yaw, pitch, pinch projection and camera links');
}

async function verifyHair(page) {
  const result = await page.evaluate(async () => {
    const {makeRig} = await import('./rig.js');
    const {motion} = await import('./motion.js');
    const T = await import('three');
    function simulate(fps) {
      const root = new T.Group(), rig = makeRig(root);
      const hair = rig.bones.filter(b => b.name.startsWith('Ponytail '));
      const previous = hair.map(b => b.quaternion.clone());
      const animate = motion({pose:rig.pose, expression(){}});
      const path = [];
      let jump = 0, flex = 0;
      for (let i=0; i<=fps*6; i++) {
        const time=i/fps;
        animate({time,turn:0,wave:1.2,tap:3,focus:-.2,reduced:false,
          lookX:Math.sin(time*2.6),lookY:Math.cos(time),yaw:time*.4},1/fps);
        root.updateMatrixWorld(true);
        hair.forEach((b,k) => {
          if (i) jump = Math.max(jump,previous[k].angleTo(b.quaternion));
          previous[k].copy(b.quaternion);
          flex = Math.max(flex, 1-Math.abs(b.quaternion.w));
          if (i % fps === 0) path.push(b.getWorldPosition(new T.Vector3()));
        });
      }
      return {count:hair.length,jump,flex,path};
    }
    const reference = simulate(60), slow = simulate(12);
    const deviation = Math.max(...slow.path.map((p,i) => p.distanceTo(reference.path[i])));
    return {count:reference.count,jump:reference.jump,flex:reference.flex,deviation};
  });
  assert.equal(result.count,12);
  assert.ok(result.flex > .001 && result.jump < .075, 'Hair should flex without snapping');
  assert.ok(result.deviation < 3, 'Frame rate changed the ponytail trajectory');
  console.log('PASS hair dynamics',result);
}

async function verifyHands(page) {
  const result = await page.evaluate(async () => {
    const {makeRig} = await import('./rig.js');
    const {motion} = await import('./motion.js');
    const {Orbit} = await import(performance.getEntriesByType('resource').find(r => r.name.includes('/orbit.js')).name);
    const {buildHand} = await import('./hands.js');
    const {buildSleeves} = await import('./arms.js');
    const T = await import('three');
    const root = new T.Group(), rig = makeRig(root);
    const mats = {skin:new T.MeshBasicMaterial(),cloth:new T.MeshBasicMaterial()};
    for (const limb of rig.limbs) buildHand(limb,rig,mats);
    buildSleeves(root,rig,mats);
    const v = new T.Vector3(), w = new T.Vector3();
    const spread = side => root.getObjectByName('Thumb '+side+' 3').getWorldPosition(v)
      .distanceTo(root.getObjectByName('Little '+side+' 3').getWorldPosition(w));
    const spans = [];
    let outside = 0, vertices = 0;
    for (const wave of [0,.4,.83,1,.76,.17,0]) {
      root.rotation.y = wave*5.2;
      rig.pose({wave,wavePhase:wave*7,breathe:0,sway:0,tilt:0,yaw:0,
        nod:0,wind:0,lag:0,dt:1/30});
      root.updateMatrixWorld(true);
      rig.updateBounds();
      spans.push([spread('L'),spread('R')]);
      root.traverse(mesh => {
        if (!mesh.isSkinnedMesh) return;
        for (let i=0;i<mesh.geometry.attributes.position.count;i++) {
          mesh.getVertexPosition(i,v);
          if (!mesh.frustumCulled || !mesh.boundingSphere.containsPoint(v)) outside++;
          vertices++;
        }
      });
    }
    // Distance in XZ bounds the projected horizontal extent for every yaw.
    // Include the camera easing from portrait as well as the return stroke.
    const orbit = new Orbit(), camera = new T.OrthographicCamera();
    const animate = motion({pose:rig.pose,expression(){}});
    orbit.fit(390,844,92,99);
    orbit.frame('full');
    root.rotation.y=0;
    const hand=rig.limbs[1].handArt.children[0];
    let margin=Infinity;
    for (let i=0;i<=93;i++) {
      const time=i/30;
      const view=orbit.update(camera,1/30,false,false,false,false,true);
      animate({time,wave:0,turn:-10,tap:-10,focus:-10,lookX:0,lookY:0,yaw:0,reduced:false},1/30);
      root.updateMatrixWorld(true);
      for (let k=0;k<hand.geometry.attributes.position.count;k+=3) {
        hand.getVertexPosition(k,v).applyMatrix4(hand.matrixWorld);
        margin=Math.min(margin,195-Math.hypot(v.x,v.z)*844/view.span);
      }
    }
    orbit.update(camera,1/30,false,true,false,false,false);
    return {spans,outside,vertices,margin,restored:orbit.view.span===orbit.full};
  });
  const {spans,outside,vertices} = result;
  assert.ok(spans[3][0] > 1.25*spans[0][0], 'Fingers did not open on the raised hand');
  assert.ok(Math.abs(spans[0][0]-spans.at(-1)[0]) < .01, 'Fingers did not relax');
  assert.ok(spans.every(p => Math.abs(p[1]-spans[0][1]) < .01), 'The other hand moved');
  assert.ok(vertices > 30000 && !outside, 'Moving hand or sleeve escaped its render bounds');
  assert.ok(result.margin>6 && result.restored,'A waving fingertip left the phone viewport or the camera did not return');
  console.log('PASS finger motion and bounds across',vertices,'skinned vertex samples, margin',result.margin);
}

async function verifyShare(page) {
  // Exercise both clipboard paths without touching the user's clipboard.
  await page.evaluate(() => Object.defineProperty(navigator,'clipboard',{configurable:true,
    value:{writeText:async value => { window.copied = value; }}}));
  await page.tap('#more');
  await page.tap('#copyView');
  const url = new URL(await page.evaluate(() => window.copied));
  assert.equal(url.pathname,new URL(page.url()).pathname);
  assert.equal(url.searchParams.get('focus'),'head');
  assert.equal(url.searchParams.get('theme'),'paper');
  assert.equal(url.searchParams.get('outfit'),'swim');
  assert.equal(url.searchParams.get('yaw'),'0');
  assert.equal(url.searchParams.has('spin'),false);
  await page.evaluate(() => { navigator.clipboard.writeText=async()=>{throw Error('Disabled')}; });
  await page.tap('#more');
  await page.tap('#copyView');
  assert.equal(await page.inputValue('#viewLink'),url.href);
  assert.ok(await page.locator('#viewLink').evaluate(el => el.selectionEnd-el.selectionStart === el.value.length));
  await page.keyboard.press('Escape');
  await page.evaluate(() => { delete navigator.clipboard; });
  console.log('PASS copying view and manual fallback');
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
    await verifyHair(page);
    await verifyHands(page);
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
    await verifyShare(page);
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
