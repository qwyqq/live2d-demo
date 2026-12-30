import * as T from 'three';
import {build} from './mesh.js?v=atelier1';
import {clamp, lerp, max, min, sin, cos, PI, tau} from './geometry.js';
import {motion} from './motion.js';

const $ = id => document.getElementById(id);
const scene = new T.Scene();
const camera = new T.OrthographicCamera(-200, 200, 200, -200, 1, 6000);
const renderer = new T.WebGLRenderer({antialias: true, alpha: true, powerPreference: 'low-power'});
const canvas = renderer.domElement;
canvas.tabIndex = 0;
canvas.setAttribute('aria-label', '拖动旋转，双指或滚轮缩放。键盘可用方向键和加减键。');
$('stage').append(canvas);
const model = await build();
scene.add(model.root);
const animate = motion(model);
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
const state = {
  time: 0, yaw: 0, pitch: 0, zoom: 1, full: false, spin: false, smile: false, talk: false,
  lookX: 0, lookY: 0, turn: -10, tap: -10, wave: -10, focus: -10, talkStart: 0,
  reduced: reduce.matches
};
const points = new Map();
let width, height, topSpace, bottomSpace, portraitSpan, fullSpan;
let targetYaw = 0, targetPitch = 0, targetZoom = 1, blend = 0, speed = 0;
let dirty = true, lost = false, exporting = false, activeUntil = .3;
let needsResize = true;
let nativeRatio = 1, renderRatio = 1, slowFrames = 0, fastFrames = 0;
let waveCamera = false, priorZoom = 1;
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
  targetZoom = 1;
  waveCamera = false;
}

function menu(open) {
  $('more').setAttribute('aria-expanded', String(open));
  $('options').hidden = !open;
}

function reset() {
  cancelOrbit();
  frameFull(false);
  setFlag('smile', 'smile', false);
  setFlag('talk', 'talk', false);
  state.focus = state.wave = state.turn = state.tap = -10;
  targetYaw = state.yaw - Math.atan2(sin(state.yaw), cos(state.yaw));
  targetPitch = 0;
  menu(false);
}

function cancelOrbit() {
  if (state.spin) setFlag('spin', 'spin', false);
  speed = 0;
  targetYaw = state.yaw;
}

function angle(degrees) {
  cancelOrbit();
  const delta = degrees * PI / 180 - state.yaw;
  targetYaw = state.yaw + Math.atan2(sin(delta), cos(delta));
  targetPitch = 0;
  state.turn = state.focus = -10;
  activity(1.3);
}

function scale(factor) {
  targetZoom = clamp(targetZoom * factor, .69, 2.35);
  waveCamera = false;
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
  // browsers. The camera is always centred on the vertical axis of the body.
  const top = document.querySelector('aside').getBoundingClientRect().bottom;
  const bottom = height - document.querySelector('footer').getBoundingClientRect().top;
  topSpace = landscape ? height * .06 : width < 820 ? top + 16 : height * .071;
  bottomSpace = landscape ? height * .061 : bottom + 19;
  const aspect = width / height;
  const usable = max(.48, 1 - (topSpace + bottomSpace) / height);
  // On a tall phone the hands are visible. Allow room down to the fingertips
  // even if a browser bar has made the viewport a little shorter. Wider
  // displays use a deliberate crop above the hands for the portrait.
  const hands = 667 / usable;
  const phone = 1 - T.MathUtils.smoothstep(aspect, .61, .72);
  const close = max(506, 409 / aspect);
  portraitSpan = lerp(close, max(close, hands), phone);
  fullSpan = max(1186 / usable, 558 / aspect);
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
  const ease = rate => state.reduced ? 1 : 1 - Math.exp(-dt * rate);
  if (state.spin) targetYaw += dt * .47;
  if (!points.size && speed !== 0) {
    targetYaw += speed * dt;
    speed *= Math.exp(-dt * 6.9);
    if (Math.abs(speed) < .008) speed = 0;
  }
  state.yaw += (targetYaw - state.yaw) * ease(points.size ? 28 : 9.5);
  state.pitch += (targetPitch - state.pitch) * ease(12);
  state.zoom += (targetZoom - state.zoom) * ease(14);
  blend += ((state.full ? 1 : 0) - blend) * ease(8.6);

  const margin = topSpace / height;
  const portraitCenter = 142 + (.5 - margin) * portraitSpan;
  const fullCenter = 727.5 + (bottomSpace - topSpace) / (2 * height) * fullSpan;
  const zoomAnchor = lerp(271, 472, blend);
  const center = lerp(portraitCenter, fullCenter, blend);
  const span = lerp(portraitSpan, fullSpan, blend) / state.zoom;
  const y = zoomAnchor + (center - zoomAnchor) / state.zoom;
  const pitch = state.pitch + blend * .045;
  camera.left = -span * width / height / 2;
  camera.right = -camera.left;
  camera.top = span / 2;
  camera.bottom = -camera.top;
  camera.updateProjectionMatrix();
  camera.position.set(0, -y + 2000 * sin(pitch), 2000 * cos(pitch));
  camera.lookAt(0, -y, 0);
  model.root.rotation.y = state.yaw;

  const floor = $('shadow');
  floor.hidden = y + span / 2 < 1260;
  if (!floor.hidden) {
    floor.style.left = '50%';
    floor.style.top = (height * (.5 + (1311 - y) * cos(pitch) / span)) + 'px';
    floor.style.width = 361 * height / span + 'px';
    floor.style.height = (38 + 115 * Math.abs(pitch)) * height / span + 'px';
  }
}

function track(e) {
  state.lookX = clamp((e.clientX / width - .5) * 2.4, -1, 1);
  state.lookY = clamp((e.clientY / height - .38) * 2.4, -1, 1);
  state.focus = state.time;
  activity(.55);
}

const separation = () => {
  const [a,b] = points.values();
  return Math.hypot(a.x - b.x, a.y - b.y);
};
canvas.addEventListener('pointerdown', e => {
  if (e.button !== 0 || points.size >= 2) return;
  canvas.setPointerCapture(e.pointerId);
  cancelOrbit();
  const p = {x:e.clientX, y:e.clientY, time:e.timeStamp, distance:0};
  points.set(e.pointerId, p);
  if (points.size === 2) for (const pointer of points.values()) pointer.distance = Infinity;
  activity();
});
canvas.addEventListener('pointermove', e => {
  const p = points.get(e.pointerId);
  if (!p) {
    if (e.pointerType === 'mouse' && !state.reduced && !points.size) track(e);
    return;
  }
  const old = points.size === 2 ? separation() : 0;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  p.distance += Math.hypot(dx, dy);
  const deltaTime = clamp(e.timeStamp - p.time, 8, 90);
  p.x = e.clientX;
  p.y = e.clientY;
  p.time = e.timeStamp;
  if (points.size === 2) {
    const next = separation();
    if (old > 6 && next > 6) scale(next / old);
    speed = 0;
  } else {
    const delta = PI * dx / clamp(width * .86, 290, 505);
    targetYaw += delta;
    targetPitch = clamp(targetPitch + dy * .0038, -.075, .35);
    speed = lerp(speed, clamp(delta * 1000 / deltaTime, -3.7, 3.7), .45);
  }
  activity();
});
function release(e) {
  const p = points.get(e.pointerId);
  if (!p) return;
  points.delete(e.pointerId);
  if (e.type !== 'pointerup' || state.reduced || e.timeStamp - p.time > 68 || p.distance < 8) speed = 0;
  if (e.type === 'pointerup' && p.distance < 7 && !points.size) {
    state.tap = state.time;
    track(e);
  }
  activity(1.65);
}
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(name, release);
canvas.addEventListener('wheel', e => {
  e.preventDefault();
  scale(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -240, 240) * .0015));
  $('hint').classList.add('away');
}, {passive:false});

$('spin').onclick = () => {
  speed = 0;
  setFlag('spin', 'spin', !state.spin);
};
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
  if (!state.full) {
    priorZoom = targetZoom;
    frameFull(true);
    waveCamera = true;
  }
  activity(4.2);
};
$('more').onclick = () => menu($('options').hidden);
$('angles').onclick = e => {
  const button = e.target.closest('[data-angle]');
  if (!button) return;
  angle(Number(button.dataset.angle));
  menu(false);
};
$('themes').onclick = e => {
  const button = e.target.closest('[data-theme]');
  if (!button) return;
  document.body.dataset.sky = button.dataset.theme;
  for (const choice of $('themes').children) choice.setAttribute('aria-pressed', String(choice === button));
  menu(false);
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
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key.startsWith('Arrow') && e.target === canvas) {
    cancelOrbit();
    targetYaw += e.key === 'ArrowLeft' ? -.23 : e.key === 'ArrowRight' ? .23 : 0;
    targetPitch = clamp(targetPitch + (e.key === 'ArrowUp' ? .06 : e.key === 'ArrowDown' ? -.06 : 0), -.075, .35);
  } else if (e.key === '+' || e.key === '=') scale(1.12);
  else if (e.key === '-') scale(1 / 1.12);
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
  if (state.reduced && !dirty && !gesture && !points.size && !state.spin && !state.talk) {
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
    frameFull(false);
    targetZoom = priorZoom;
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
  speed = 0;
  activity();
});
addEventListener('resize', scheduleResize);
window.visualViewport?.addEventListener('resize', scheduleResize);
// Stable links for checking a specific silhouette, including on phones.
const query = new URLSearchParams(location.search);
const views = new Map([['left', -PI / 2], ['right', PI / 2], ['back', PI], ['front', 0]]);
if (views.has(query.get('view'))) state.yaw = targetYaw = views.get(query.get('view'));
if (query.get('full') === '1') {
  frameFull(true);
  blend = 1;
  $('hint').classList.add('away');
}
stars();
setTimeout(() => $('hint').classList.add('away'), 5500);
requestAnimationFrame(frame);
