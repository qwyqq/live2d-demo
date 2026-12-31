import * as T from 'three';
import {build} from './mesh.js?v=pose8';
import {clamp, lerp, max, min, sin, cos, PI, tau} from './geometry.js';
import {motion} from './motion.js';
import {Orbit} from './orbit.js?v=pose8';

const $ = id => document.getElementById(id);
const scene = new T.Scene();
const camera = new T.OrthographicCamera(-200, 200, 200, -200, 1, 6000);
const renderer = new T.WebGLRenderer({antialias: true, alpha: true, powerPreference: 'low-power'});
const canvas = renderer.domElement;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', '拖动自由旋转，双指缩放和平移，双击查看细节。方向键旋转，按住 Shift 平移，加减键缩放，空格键自动环绕。');
$('stage').append(canvas);
const query = new URLSearchParams(location.search);
const model = await build(query.get('outfit') || (query.get('focus') === 'jacket' ? 'sailor' : 'swim'));
scene.add(model.root);
scene.onBeforeRender = model.rig.updateBounds;
const animate = motion(model);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const state = {
  time: 0, yaw: 0, full: false, spin: false, smile: false, talk: false,
  lookX: 0, lookY: 0, turn: -10, tap: -10, wave: -10, focus: -10, talkStart: 0,
  reduced: reduce.matches
};
const points = new Map();
const orbit = new Orbit();
let width, height;
let lastTap, tapReturn, showReadingUntil = -1, waveCamera = null;
let dirty = true, lost = false, exporting = false, activeUntil = .3;
let needsResize = true;
let nativeRatio = 1, renderRatio = 1, slowFrames = 0, fastFrames = 0;
let noticeTimer;

function activity(seconds = .9) {
  dirty = true;
  activeUntil = max(activeUntil, state.time + seconds);
}

function feedback(text) {
  clearTimeout(noticeTimer);
  $('status').textContent = text;
  noticeTimer = setTimeout(() => { $('status').textContent = ''; }, 2350);
}

function setFlag(id, key, enabled) {
  state[key] = enabled;
  $(id).setAttribute('aria-pressed', String(enabled));
  activity();
}

function frameFull(enabled) {
  setFlag('close', 'full', enabled);
  $('close').title = enabled ? '切回半身' : '显示全身';
  $('close').querySelector('span').textContent = enabled ? '半身' : '全身';
  orbit.frame(enabled ? 'full' : 'portrait');
  tapReturn = null;
  waveCamera = null;
}

function spinning(enabled) {
  if (!enabled && state.spin) orbit.goal.yaw = orbit.view.yaw;
  orbit.speed = 0;
  setFlag('spin', 'spin', enabled);
  $('spin').title = enabled ? '暂停自动旋转' : '自动旋转 360°';
  $('spin').querySelector('span').textContent = enabled ? '暂停' : '360°';
  showReadingUntil = state.time + 1.35;
}

function menu(open) {
  $('more').setAttribute('aria-expanded', String(open));
  $('options').hidden = !open;
  if (!open) $('viewLink').hidden = true;
}

function reset() {
  cancelOrbit();
  frameFull(false);
  setFlag('smile', 'smile', false);
  setFlag('talk', 'talk', false);
  state.focus = state.wave = state.turn = state.tap = -10;
  orbit.angle(0);
  showReadingUntil = -1;
  lastTap = null;
  menu(false);
}

function cancelOrbit() {
  if (state.spin) spinning(false);
  orbit.speed = 0;
}

function angle(degrees) {
  cancelOrbit();
  orbit.angle(degrees);
  state.turn = state.focus = -10;
  showReadingUntil = state.time + 1.5;
  activity(1.6);
}

function focusRegion(name) {
  frameFull(false);
  orbit.frame(name);
  orbit.level();
  menu(false);
  activity(1.5);
}

function move(factor, x = width / 2, y = height / 2, nextX = x, nextY = y) {
  orbit.move(factor, x, y, nextX, nextY);
  tapReturn = null;
  waveCamera = null;
  activity();
}

function scheduleResize() {
  // Resizing the WebGL buffer clears its contents. Coalesce resize and
  // visualViewport events and do it just before the next real draw.
  needsResize = true;
  dirty = true;
}

function resize() {
  const viewport = window.visualViewport;
  width = document.documentElement.clientWidth;
  height = viewport?.scale === 1 ? Math.round(viewport.height) : innerHeight;
  if (!height || !width) return;
  needsResize = false;
  const landscape = height <= 530 && width > height;
  // Reserve the *measured* controls, including safe areas in embedded mobile
  // browsers. Pan and zoom use the same available viewport as the presets.
  const top = document.querySelector('aside').getBoundingClientRect().bottom;
  const bottom = height - document.querySelector('footer').getBoundingClientRect().top;
  const topSpace = landscape ? height * .06 : width < 820 ? top + 16 : height * .071;
  const bottomSpace = landscape ? height * .061 : bottom + 19;
  const first = !orbit.width;
  orbit.fit(width, height, topSpace, bottomSpace);
  if (first && orbit.restore(query)) {
    showReadingUntil = state.time + 2.5;
    $('hint').classList.add('away');
    activity(2.6);
  }
  nativeRatio = min(devicePixelRatio, 2.35, Math.sqrt(2450000 / (width * height)));
  renderRatio = nativeRatio;
  slowFrames = fastFrames = 0;
  // CSS controls the layout size. Inline pixel widths from setSize would
  // briefly widen the mobile layout viewport after rotating to portrait.
  if (renderer.getPixelRatio() !== renderRatio ||
      canvas.width !== Math.floor(width * renderRatio) || canvas.height !== Math.floor(height * renderRatio)) {
    renderer.setDrawingBufferSize(width, height, renderRatio);
  }
  activity();
}

// A high-density phone can have several million physical pixels. Use the
// measured frame interval rather than a device or browser allowlist. Ignore
// isolated stalls and recover resolution slowly to prevent oscillation.
function adaptResolution(elapsed, active) {
  if (state.reduced || nativeRatio <= 1) return;
  slowFrames = elapsed > 60 ? slowFrames + 1 : max(0, slowFrames - 1);
  fastFrames = active && elapsed < 21 ? fastFrames + 1 : 0;
  let next = renderRatio;
  if (slowFrames >= 5) next = max(1, renderRatio * .74);
  if (fastFrames >= 150) next = min(nativeRatio, renderRatio + .15);
  if (next === renderRatio) return;
  slowFrames = fastFrames = 0;
  renderRatio = next;
}

function frameCamera(dt) {
  const v = orbit.update(camera, dt, !orbit.preset, state.reduced, points.size, state.spin,
    state.time - state.wave < 3.1);
  model.root.rotation.y = state.yaw = v.yaw;
  const floor = $('shadow');
  const elevation = cos(v.pitch);
  const footY = .5 + ((1311 - v.y) * elevation - v.z * sin(v.pitch)) / v.span;
  floor.hidden = footY > 1.05 || elevation < .88 || sin(v.pitch) < -.035;
  if (!floor.hidden) {
    floor.style.left = width / 2 - v.x * height / v.span + 'px';
    floor.style.top = height * footY + 'px';
    floor.style.width = 361 * height / v.span + 'px';
    floor.style.height = (38 + 115 * Math.abs(sin(v.pitch))) * height / v.span + 'px';
    floor.style.opacity = T.MathUtils.smoothstep(elevation, .88, .98);
  }
  const readout = $('orientation');
  readout.hidden = !state.spin && !points.size && state.time >= showReadingUntil;
  if (!readout.hidden) {
    const label = orbit.reading();
    if (readout.textContent !== label) readout.textContent = label;
  }
}

function track(e) {
  state.lookX = clamp((e.clientX / width - .5) * 2.4, -1, 1);
  state.lookY = clamp((e.clientY / height - .38) * 2.4, -1, 1);
  state.focus = state.time;
  activity(.55);
}

function pinch() {
  const [a,b] = points.values();
  return {x:(a.x + b.x) / 2, y:(a.y + b.y) / 2, length:Math.hypot(a.x - b.x, a.y - b.y)};
}

canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  if (e.button > 2 || points.size >= 2 || !width) return;
  canvas.setPointerCapture(e.pointerId);
  const pan = e.button !== 0 || e.shiftKey;
  const stop = state.spin;
  cancelOrbit();
  points.set(e.pointerId, {x:e.clientX, y:e.clientY, time:e.timeStamp, distance:0, pan,
    canTap:!pan && !stop, multi:false});
  if (points.size === 2) for (const p of points.values()) p.multi = true;
  activity();
});
canvas.addEventListener('pointermove', e => {
  const p = points.get(e.pointerId);
  if (!p) {
    if (e.pointerType === 'mouse' && !state.reduced && !points.size) track(e);
    return;
  }
  const old = points.size === 2 ? pinch() : null;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.distance += Math.hypot(dx, dy);
  const deltaTime = clamp(e.timeStamp - p.time, 8, 90);
  p.x = e.clientX;
  p.y = e.clientY;
  p.time = e.timeStamp;
  if (old) {
    const next = pinch();
    const factor = old.length > 6 && next.length > 6 ? next.length / old.length : 1;
    move(factor, old.x, old.y, next.x, next.y);
    orbit.speed = 0;
  } else if (p.pan || p.multi) {
    move(1, p.x - dx, p.y - dy, p.x, p.y);
  } else {
    orbit.drag(dx, dy, deltaTime, !state.reduced);
  }
  activity();
});
function release(e) {
  const p = points.get(e.pointerId);
  if (!p) return;
  points.delete(e.pointerId);
  if (e.type !== 'pointerup' || state.reduced || e.timeStamp - p.time > 68 || p.distance < 8) orbit.speed = 0;
  if (e.type === 'pointerup' && p.canTap && !p.multi && p.distance < 7 && !points.size) {
    if (lastTap && e.timeStamp - lastTap.time < 370 && Math.hypot(p.x - lastTap.x, p.y - lastTap.y) < 28) {
      if (orbit.preset) {
        const from = orbit.preset;
        move(2.35, p.x, p.y, width / 2, height / 2);
        tapReturn = from;
      } else {
        orbit.frame(tapReturn || (state.full ? 'full' : 'portrait'));
        tapReturn = null;
      }
      state.tap = state.focus = -10;
      lastTap = null;
    } else {
      state.tap = state.time;
      lastTap = {x:p.x, y:p.y, time:e.timeStamp};
      track(e);
    }
  } else lastTap = null;
  showReadingUntil = p.distance > 6 ? state.time + 1.15 : -1;
  activity(1.65);
}
for (const name of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(name, release);
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  move(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -240, 240) * .0015), e.clientX, e.clientY);
  $('hint').classList.add('away');
}, {passive:false});

$('spin').onclick = () => spinning(!state.spin);
$('smile').onclick = () => setFlag('smile', 'smile', !state.smile);
$('talk').onclick = () => {
  state.talkStart = state.time;
  setFlag('talk', 'talk', !state.talk);
};
$('close').onclick = () => frameFull(!state.full);
$('reset').onclick = reset;
$('turn').onclick = () => {
  angle(0);
  state.turn = state.time;
  activity(5.65);
};
$('wave').onclick = () => {
  state.wave = state.time;
  // Give the raised hand room, then restore the framing the user chose.
  if (!state.full || orbit.preset !== 'full') {
    const previous = {preset:orbit.preset, full:state.full, goal:{...orbit.goal}};
    frameFull(true);
    waveCamera = previous;
  }
  activity(4.2);
};
$('regions').onclick = e => {
  const choice = e.target.closest('[data-focus]');
  if (choice) focusRegion(choice.dataset.focus);
};
$('more').onclick = () => menu($('options').hidden);
function dress(item) {
  const {closet} = model;
  const next = closet.outfits[(closet.outfits.indexOf(item) + 1) % closet.outfits.length];
  $('wear').title = '换成' + next.name;
  document.body.dataset.outfit = item.id;
  $('wear').onclick = () => {
    dress(closet.wear(next.id));
    const url = new URL(location.href);
    url.searchParams.set('outfit',next.id);
    history.replaceState(null,'',url);
    feedback(next.name);
    activity();
  };
}
dress(model.closet.current);
$('angles').onclick = e => {
  const button = e.target.closest('[data-angle]');
  if (!button) return;
  angle(Number(button.dataset.angle));
  menu(false);
};
function theme(name) {
  const button = [...$('themes').children].find(b => b.dataset.theme === name);
  if (!button) return;
  document.body.dataset.sky = name;
  for (const choice of $('themes').children) choice.setAttribute('aria-pressed', String(choice === button));
}
$('themes').onclick = e => {
  const button = e.target.closest('[data-theme]');
  if (!button) return;
  theme(button.dataset.theme);
  menu(false);
};
$('copyView').onclick = async () => {
  // Only include viewer settings. An animated link would immediately move
  // away from the angle that the user wanted to share.
  const link = new URL(location.pathname, location.origin);
  const params = link.searchParams;
  if (/^[a-f\d]{7,40}$/i.test(query.get('v'))) params.set('v',query.get('v'));
  params.set('outfit',model.closet.current.id);
  if (document.body.dataset.sky !== 'night') params.set('theme',document.body.dataset.sky);
  if (state.full) params.set('full','1');
  orbit.share(params);
  try {
    await navigator.clipboard.writeText(link.href);
    menu(false);
    feedback('已复制视角链接');
  } catch {
    // Embedded browsers may block clipboard writes. Keep a selectable URL.
    if ($('options').hidden) return;
    const input = $('viewLink');
    input.value = link.href;
    input.hidden = false;
    input.focus();
    input.select();
    input.setSelectionRange(0,input.value.length);
    feedback('请手动复制选中的链接');
  }
};
document.addEventListener('click', () => $('hint').classList.add('away'));
document.addEventListener('pointerdown', e => {
  $('hint').classList.add('away');
  if (!e.target.closest('nav')) menu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('options').hidden) {
    menu(false);
    $('more').focus();
    return;
  }
  if (e.altKey || e.ctrlKey || e.metaKey || e.target === $('viewLink')) return;
  if (e.key.startsWith('Arrow') && e.target === canvas) {
    cancelOrbit();
    const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
    const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
    if (e.shiftKey) move(1, 0, 0, dx * 34, dy * 34);
    else {
      orbit.goal.yaw += dx * PI / 12;
      orbit.goal.pitch -= dy * PI / 12;
      showReadingUntil = state.time + 1.15;
    }
  } else if (e.key === ' ' && e.target === canvas) spinning(!state.spin);
  else if (e.key === '+' || e.key === '=') move(1.16);
  else if (e.key === '-') move(1 / 1.16);
  else if (e.key === 'Home' || e.key === 'Escape') reset();
  else return;
  e.preventDefault();
  activity();
});

function download(blob, name) {
  if (!blob) throw new Error('Empty download');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

$('photo').onclick = async () => {
  $('photo').disabled = true;
  try {
    if (renderRatio !== nativeRatio) renderer.setPixelRatio(nativeRatio);
    renderer.render(scene, camera);
    const image = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    download(image, 'Mio.png');
    feedback('已生成透明背景 PNG');
  } catch (error) {
    console.error(error);
    feedback('图片未能保存，请重试');
  } finally {
    $('photo').disabled = false;
    if (renderer.getPixelRatio() !== renderRatio) activity();
  }
};
$('save').onclick = async () => {
  if (exporting) return;
  exporting = true;
  $('save').disabled = true;
  menu(false);
  feedback('正在导出当前姿势…');
  try {
    const {poseFile} = await import('./export.js');
    download(await poseFile(model.root), 'Mio.glb');
    feedback('已生成静态模型 Mio.glb');
  } catch (error) {
    console.error(error);
    feedback('模型未能导出，请重试');
  } finally {
    exporting = false;
    $('save').disabled = false;
    activity();
  }
};

// A deterministic star field stays behind the transparent renderer. It is
// unaffected by camera gestures and never becomes part of a PNG or GLB.
function stars() {
  const tile = document.createElement('canvas');
  tile.width = 1114;
  tile.height = 1202;
  const ctx = tile.getContext('2d');
  let seed = 577;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 146; i++) {
    const x = random() * tile.width, y = random() * tile.height;
    const bright = i % 13 === 0;
    const r = .7 + random() * (bright ? 2.9 : 1.2);
    ctx.fillStyle = i % 3 ? '#fff5fb' : '#d7eeff';
    ctx.globalAlpha = .22 + random() * .58;
    ctx.shadowBlur = bright ? 13 : 0;
    ctx.shadowColor = '#f7d7ff';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, tau);
    ctx.fill();
  }
  document.querySelector('.dust').style.backgroundImage = 'url(' + tile.toDataURL() + ')';
}

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || lost || exporting) { last = now; return; }
  if (needsResize) resize();
  if (needsResize) return;
  const active = state.time < activeUntil || points.size || state.spin || state.talk;
  const gesture = state.time - state.wave < 3.16 || state.time - state.turn < 5.55 || state.time - state.tap < 1.23;
  if (state.reduced && !dirty && !gesture && !points.size && !state.spin && !state.talk && $('orientation').hidden) {
    last = now;
    return;
  }
  const elapsed = now - last;
  if (!dirty && elapsed < (active ? 14 : 31)) return;
  if (!$('photo').disabled) {
    if (!dirty || points.size) adaptResolution(elapsed, active);
    if (renderer.getPixelRatio() !== renderRatio) renderer.setPixelRatio(renderRatio);
  }
  const dt = clamp(elapsed / 1000, 0, .18);
  last = now;
  state.time += dt;
  if (waveCamera && state.time - state.wave > 3.1) {
    const previous = waveCamera;
    frameFull(previous.full);
    if (previous.preset) orbit.frame(previous.preset);
    else {
      orbit.preset = null;
      const {x,y,z,span} = previous.goal;
      Object.assign(orbit.goal, {x,y,z,span});
    }
  }
  $('turn').classList.toggle('playing', state.time - state.turn < 5.45);
  $('wave').classList.toggle('playing', state.time - state.wave < 2.95);

  frameCamera(dt);
  animate(state, dt);
  renderer.render(scene, camera);
  if (!$('error').hidden) $('error').hidden = true;
  dirty = false;
}

canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  lost = true;
  $('error').textContent = '正在恢复 3D 画面…';
  $('error').hidden = false;
});
canvas.addEventListener('webglcontextrestored', () => {
  lost = false;
  scheduleResize();
});
reduce.addEventListener('change', () => { state.reduced = reduce.matches; scheduleResize(); });
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  points.clear();
  orbit.speed = 0;
  activity();
});
addEventListener('resize', scheduleResize);
window.visualViewport?.addEventListener('resize', scheduleResize);
// Stable links for checking a specific silhouette, including on phones.
const views = new Map([['left', -PI / 2], ['right', PI / 2], ['back', PI], ['front', 0]]);
if (views.has(query.get('view'))) orbit.goal.yaw = views.get(query.get('view'));
if (query.has('theme')) theme(query.get('theme'));
if (query.get('full') === '1') frameFull(true);
if ([...$('regions').children].some(b => b.dataset.focus === query.get('focus'))) {
  focusRegion(query.get('focus'));
}
if (query.get('spin') === '1') spinning(true);
if (query.has('focus') || state.full || state.spin) $('hint').classList.add('away');
stars();
setTimeout(() => $('hint').classList.add('away'), 5500);
requestAnimationFrame(frame);
