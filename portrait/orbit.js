import {abs, clamp, cos, lerp, max, min, PI, sin, smooth, tau} from './geometry.js';

// All targets are in the same coordinates as the illustration. The camera
// rotates around the chosen detail, not the centre of the whole character.
const regions = {
  head:    {center: 269, width: 223, height: 269},
  jacket:  {center: 507, width: 259, height: 362},
  outfit:  {center: 733, width: 300, height: 365},
  shoes:   {center: 1212, width: 190, height: 241}
};
const shortest = (from, to) => from + Math.atan2(sin(to - from), cos(to - from));
const rad = PI / 180;
const fields = ['x', 'y', 'z', 'span', 'yaw', 'pitch'];
const decimal = value => /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : NaN;
const tenth = value => Math.round(value * 10) / 10;

export class Orbit {
  constructor() {
    this.preset = 'portrait';
    this.waving = false;
    this.goal = {x:0, y:450, z:0, span:800, yaw:0, pitch:0};
    this.view = {...this.goal};
    this.speed = 0;
  }

  fit(width, height, top, bottom) {
    const first = !this.width;
    this.width = width;
    this.height = height;
    this.aspect = width / height;
    this.usable = max(.48, 1 - (top + bottom) / height);
    this.offset = (bottom - top) / (2 * height);
    const hands = 667 / this.usable;
    const phone = 1 - smooth(this.aspect, .61, .72);
    const close = max(506, 435 / this.aspect);
    this.portrait = lerp(close, max(close, hands), phone);
    this.portraitY = 142 + (.5 - top / height) * this.portrait;
    this.full = max(1186 / this.usable, 558 / this.aspect);
    this.minimum = max(112, 105 / this.aspect);
    if (this.preset) this.frame(this.preset);
    else this.goal.span = clamp(this.goal.span, this.minimum, 1.45 * this.full);
    // Apply new framing on the same draw as the new buffer dimensions.
    for (const key of first ? fields : ['x','y','z','span']) this.view[key] = this.goal[key];
  }

  frame(name) {
    this.preset = name;
    if (!this.width) return;
    let span = this.portrait, y = this.portraitY;
    if (name === 'full') {
      // A raised hand sweeps forward as well as sideways. Reserve the
      // horizontal reach even on a narrow display viewed at an oblique angle.
      span = this.waving ? max(this.full,736 / this.aspect) : this.full;
      y = 727.5 + this.offset * span;
    } else if (Object.hasOwn(regions, name)) {
      const region = regions[name];
      span = max(region.height / this.usable, region.width / this.aspect);
      y = region.center + this.offset * span;
    }
    Object.assign(this.goal, {x:0, y, z:0, span});
  }

  // Restore once, after the first fit gives us this screen's zoom limits.
  // Named framing stays responsive. A hand-adjusted crop uses model units.
  restore(params) {
    let restored = false;
    for (const key of ['yaw','pitch']) {
      const value = decimal(params.get(key));
      if (!Number.isFinite(value)) continue;
      this.goal[key] = value % 360 * rad;
      restored = true;
    }
    const crop = params.get('camera')?.split(',').map(decimal);
    if (crop?.length === 4 && crop.every(Number.isFinite) && crop[3] > 0) {
      this.crop(...crop);
      restored = true;
    }
    if (restored) Object.assign(this.view, this.goal);
    return restored;
  }

  share(params) {
    const {yaw,pitch,x,y,z,span} = this.view;
    params.set('yaw', tenth((yaw / rad % 360 + 360) % 360) % 360);
    params.set('pitch', tenth(Math.atan2(sin(pitch), cos(pitch)) / rad));
    if (!this.preset) params.set('camera', [x,y,z,span].map(tenth).join(','));
    else if (Object.hasOwn(regions, this.preset)) params.set('focus', this.preset);
    else if (this.preset === 'full') params.set('full', '1');
  }

  crop(x, y, z, span) {
    this.preset = null;
    this.goal.span = clamp(span, this.minimum, 1.45 * this.full);
    this.goal.x = clamp(x, -195, 195);
    this.goal.y = clamp(y, 145, 1310);
    this.goal.z = clamp(z, -111, 111);
  }

  level() {
    this.goal.pitch = shortest(this.view.pitch, 0);
    this.goal.x = this.goal.z = 0;
  }

  angle(degrees) {
    this.speed = 0;
    this.goal.yaw = shortest(this.view.yaw, degrees * rad);
    this.level();
  }

  // A single gesture can translate and scale. After it, the point under
  // the previous two-finger midpoint sits under the new one. Orthographic
  // projection makes this exact even when the camera crosses a pole.
  move(scale, x, y, nextX = x, nextY = y) {
    const g = this.goal;
    const span = clamp(g.span / scale, this.minimum, 1.45 * this.full);
    const dx = ((x - this.width / 2) * g.span - (nextX - this.width / 2) * span) / this.height;
    const dy = ((y - this.height / 2) * g.span - (nextY - this.height / 2) * span) / this.height;
    this.crop(g.x + dx, g.y + dy * cos(g.pitch), g.z + dy * sin(g.pitch), span);
  }

  drag(dx, dy, elapsed, inertia) {
    const delta = PI * dx / clamp(this.width * .86, 290, 505);
    this.goal.yaw += delta;
    this.goal.pitch += PI * dy / clamp(this.height * .86, 295, 530);
    this.speed = inertia ? lerp(this.speed, clamp(delta * 1000 / elapsed, -3.7, 3.7), .45) : 0;
  }

  update(camera, dt, fast, reduced, held, spin, waving = false) {
    if (this.waving !== waving) {
      this.waving = waving;
      if (this.preset === 'full') this.frame('full');
    }
    const g = this.goal, v = this.view;
    if (spin) g.yaw += dt * tau / 15;
    if (!held && this.speed) {
      g.yaw += this.speed * dt;
      this.speed *= Math.exp(-dt * 6.9);
      if (abs(this.speed) < .008) this.speed = 0;
    }
    const easing = reduced ? 1 : 1 - Math.exp(-dt * (held ? 32 : fast ? 15 : 10));
    for (const key of fields) v[key] = lerp(v[key], g[key], easing);
    // An explicit camera basis passes smoothly through both vertical views.
    // lookAt with a fixed world-up vector flips the picture at those poles.
    camera.rotation.x = -v.pitch;
    camera.position.set(v.x, -v.y + 2000 * sin(v.pitch), v.z + 2000 * cos(v.pitch));
    camera.left = -.5 * v.span * this.aspect;
    camera.right = -camera.left;
    camera.top = .5 * v.span;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    return v;
  }

  reading() {
    const {yaw,pitch} = this.view;
    const heading = (Math.round(yaw / rad) % 360 + 360) % 360;
    const elevation = Math.round(Math.atan2(sin(pitch), cos(pitch)) / rad);
    const pole = abs(abs(elevation) - 90) < 15;
    const rear = abs(elevation) > 90 ? 4 : 0;
    const side = pole ? (elevation > 0 ? '俯视' : '仰视') :
      ['正面','右前','右侧','右后','背面','左后','左侧','左前'][(Math.round(heading / 45) + rear) % 8];
    return side + ' ' + heading + '°' + (elevation ? ' · 俯仰 ' + elevation + '°' : '');
  }
}
