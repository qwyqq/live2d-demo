import * as T from 'three';
import {bell, canvas, cos, group, joint, max, min, mix, paint, PI, sin,
  smooth, sweep, tau, texture} from './geometry.js';

const ink = 0x1e1a30;
const elbowY = 563;

function hand(parent, mats, s) {
  const stroke = {ink: .59, line: 0x8d4751};
  const local = points => points.map(([x, ...rest]) => [s * x, ...rest]);
  sweep(parent, 'Palm', mats.skin, local([
    [177,708,10,9,8],[182,723,12,15,12.1],[188,741,13,15.2,10.3],
    [194,753,14,17.1,9.3],[197,763,14,16,7.6],[199,769,14,11.7,5.5],[199,772,14,1,1]
  ]), (a, t) => mix(0xffe5d6, 0xdb7c76, .5 * (1 - smooth(t, .26, .46)) + .28 * smooth(t, .53, 1)),
  {...stroke, cols: 16, rows: 15});
  const lengths = [29,33,30,23];
  for (let i = 0; i < 4; i++) {
    const x = 185.4 + 7.76 * i, y = 764 - (i === 3 ? 3 : 0);
    const spread = 3 + i * 3.4, length = lengths[i], w = i === 3 ? 3.52 : 4.05;
    sweep(parent, 'Finger', mats.skin, local([
      [x-1,754,14,2.8,3.8],[x,y,15,w + .46,5.1],
      [x + spread * .53, y + .43 * length,16,w,4.3],
      [x + spread * .87, y + .78 * length,14,w * .84,3.7],
      [x + spread, y + length,11.1,w * .66,3],[x + spread,y + length + 1.6,9.6,.08,.08]
    ]), (a, t) => mix(0xffe4d5, 0xf49e90, .22 + .38 * smooth(t, .56, 1) - .14 * cos(a)),
    {ink: .42, line: 0xb35f62, cols: 8, rows: 11});
  }
  sweep(parent, 'Thumb', mats.skin, local([
    [187,740,11,1.2,1.6],[182,746,10,6.6,6.2],[177,753,10,5.6,5.7],
    [174,763,9,5,5.2],[174,772,10,4.5,4.2],[176,776,10,.1,.1]
  ]), (a,t) => mix(0xffe4d4, 0xf19b8a, .45 * t * t), {...stroke, cols: 10, rows: 12});
}

// Shadow shapes are drawn in the sleeve's own UV space. The wide arcs fold
// at the elbow and taper as they approach the gathered ribbing.
function knittedSleeve() {
  const map = canvas(512, 512);
  const ctx = map.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 512, 512);
  const paintFold = (color, path) => {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  };
  paintFold('#3b315241', 'M74 64Q187 79 166 223Q135 224 99 205Q157 192 74 64Z');
  paintFold('#29224432', 'M175 95Q165 196 241 237L199 204L219 239Q139 200 175 95Z');
  paintFold('#3630542d', 'M371 111Q343 176 306 202Q361 178 371 111Z');
  paintFold('#39325439', 'M90 241Q147 232 224 273Q160 260 123 320Q126 272 90 241Z');
  paintFold('#3c35502e', 'M149 202Q273 287 347 235L310 265L342 257Q283 305 235 263Q173 231 149 202Z');
  paintFold('#453b593d', 'M202 292Q288 327 365 246Q331 313 280 315L296 300Q251 322 202 292Z');
  paintFold('#251e394d', 'M375 315Q386 394 329 430L312 460L352 442L366 410Q400 347 375 315Z');
  paintFold('#2b224748', 'M163 331Q151 394 248 449L175 437L155 414L174 420Q133 383 163 331Z');
  paintFold('#4a3d6542', 'M227 366Q235 401 276 417L282 455Q247 423 227 366Z');
  paintFold('#44365d35', 'M423 186Q459 209 504 209Q444 226 421 261Q430 220 423 186Z');
  return paint('Sleeve creases', texture(map));
}

function sleeve(parent, lower, mats, s) {
  const local = points => points.map(([x, ...rest]) => [s * x, ...rest]);
  const path = local([
    [87,392,-2,.1,.1],[91,397,-2.8,14,13],[94,408,-3,23.5,25.6],
    [97,427,-3.8,28,31.5],[104,459,-4,30.4,33],[113,499,-4,29.8,32.8],
    [125,535,-3,29.2,31],[130,555,-2,31.2,32],[134,566,0,32,33.5],
    [138,579,2,30,32],[147,611,5,32.3,33],[160,643,8,35.5,35],
    [169,671,10,35.5,34.6],[171,685,11,31,31],[174,697,11,23,24],
    [179,706,11.6,19,18],[182,714,12,1,1]
  ]);
  // Shaped elbow and two folds at the cuff. The lighting follows the
  // fabric as it bends, including on the inside of a raised arm.
  const folds = (a, t) => {
    const p = s * a;
    const elbow = bell(t, .523 + .029 * cos(p + 1.2), .052);
    const wrinkle = bell(t, .48 + .033 * sin(p), .026) + .6 * bell(t, .58 - .02 * sin(p), .022);
    const cuff = bell(t, .832 + .029 * sin(3 * p + 1.22), .039);
    return elbow * .53 - wrinkle * .89 - cuff * .83 + .3 * sin(4 * p + 7 * t) * bell(t, .75, .34);
  };
  mats.sleeve ??= knittedSleeve();
  sweep(parent, 'Sleeve', mats.sleeve, path, (a,t) => {
    const shade = .62 + .21 * sin(s * 3 * a + 1.2 + t * 4.2)
      + .27 * folds(a,t) - .33 * bell(t, .47, .111) - .13 * smooth(t, .78, .94);
    return mix(0x252337, 0x4b485b, min(1, max(.03, shade)));
  }, {rows: 52, cols: 22, ink: .89, line: ink,
    scale: (a,t) => 1 + .117 * folds(a, t), uv: (a,t) => [.5 + s * a / tau, t]});
  sweep(lower, 'Ribbed cuff', mats.cloth, local([
    [173.5,690.4,10.7,21.4,20],[174.6,694,11,25.7,25],[179.6,707,12,24.4,23.8],
    [184.5,719.5,12.5,24.8,23.7],[185.4,722,12.5,23,22.4],[185,721,12.5,14,13]
  ]), (a,t) => mix(0x27243a, 0x494659, .18 + .18 * sin(t * PI) + .38 * cos(16 * a) ** 2),
  {ink: .68, line: ink, cols: 64, rows: 11, scale: a => 1 + .017 * cos(32 * a)});
}

// The sweater is one continuous shell, including the elbow. Interpolate the
// joint rotation over the sleeve instead of letting two rigid tubes overlap.
// Only a gesture changes its vertex buffer. At rest all motion is rigid.
function bendSleeve(parent, elbow) {
  const pivot = elbow.position;
  const meshes = parent.children.map(mesh => {
    const {position, normal} = mesh.geometry.attributes;
    const weights = Float32Array.from({length: position.count}, (_, i) =>
      smooth(-position.getY(i), elbowY - 59, elbowY + 60));
    return {mesh, position, normal, base: position.clone(), baseNormals: normal.clone(), weights};
  });
  const q = new T.Quaternion(), p = new T.Vector3();
  let previous = 0;
  return amount => {
    if (amount === previous) return;
    previous = amount;
    for (const {mesh, position, normal, base, baseNormals, weights} of meshes) {
      for (let i = 0; i < weights.length; i++) {
        if (!weights[i]) continue;
        q.identity().slerp(elbow.quaternion, weights[i]);
        p.fromBufferAttribute(base, i).sub(pivot).applyQuaternion(q).add(pivot);
        position.setXYZ(i, p.x, p.y, p.z);
        p.fromBufferAttribute(baseNormals, i).applyQuaternion(q);
        normal.setXYZ(i, p.x, p.y, p.z);
      }
      position.needsUpdate = normal.needsUpdate = true;
      mesh.geometry.computeBoundingSphere();
    }
  };
}

export function buildArm(parent, mats, s) {
  const label = s > 0 ? 'L' : 'R';
  const shoulder = joint(parent, 'Shoulder ' + label, s * 94, 423, -3);
  const elbow = joint(shoulder.art, 'Elbow ' + label, s * 134, elbowY, 0);
  const wrist = joint(elbow.art, 'Wrist ' + label, s * 186, 727, 12);
  const fabric = group(shoulder.art, 'Sleeve ' + label);
  sleeve(fabric, elbow.art, mats, s);
  hand(wrist.art, mats, s);
  const bend = bendSleeve(fabric, elbow.pivot);
  return ({wave, wavePhase, breathe}) => {
    const lift = s > 0 ? wave : 0;
    shoulder.pivot.rotation.set(-.044 * lift, -.41 * s * lift,
      s * (-.058 + .908 * lift + .009 * breathe));
    const flex = lift ** .84 * (1.95 + .076 * sin(wavePhase - .26));
    elbow.pivot.rotation.set(-.052 * lift, -.13 * s * lift, s * flex);
    bend(flex);
    wrist.pivot.rotation.set(.1 * lift, lift * PI, s * (-.14 + lift * (.28 * sin(wavePhase) + .12)), 'ZXY');
  };
}
