import {abs, bell, canvas, clamp, cos, grid, lathe, lerp, line, max, mix, oval, paint,
  PI, pow, profile, rgb, sin, smooth, sweep, tau, texture} from './geometry.js';

const ink = 0x211d31;
const redInk = 0x501a31;
const suit = profile([
  // Height, half width, side seam, front and rear. The high point of the
  // drape, the rib cage and the waist have independent curves.
  [296, 15, -2, 14, -18], [311, 22.7, -1, 21, -23],
  [336, 23, 0, 22, -22], [355, 23.8, 0, 22.8, -24.7],
  [363, 29, 0, 25, -27.2], [370, 47, 0, 28.8, -31],
  [382, 78, -.8, 36.4, -39], [394, 97, -2, 42.7, -47.2],
  [413, 104, -3, 49.8, -55.5], [440, 97.2, -4, 61, -61],
  [466, 94.5, -5, 74, -62.2], [490, 93, -5, 79, -60],
  [510, 91, -4, 75.4, -56.5], [539, 85.6, -1, 64.5, -47.2],
  [571, 83.8, 2.4, 56.2, -40.8], [590, 87.2, 2.8, 54.9, -41.1],
  // The lumbar curve turns into the pelvis, behind the rib cage. Carry
  // that shift through the side seams and the ribbed band to the pleats.
  [611, 93.5, 1, 56.3, -46.3], [636, 101.8, -2, 60.4, -56.9],
  [660, 109.4, -6.7, 63.9, -72.3], [681, 113.5, -10, 65, -85],
  [696, 111.3, -12.8, 63.6, -92.2], [708, 108.5, -14.3, 62.5, -95.1],
  [723, 111.8, -15.8, 65, -98.8], [748, 115.4, -16.7, 68.5, -101.5]
]);

function fabric(a, y, raise = 0) {
  const [half, side, front, back] = suit(y);
  const c = cos(a), s = sin(a);
  const x = half * s;
  const f = smooth(y, 385, 445);
  const round = pow(abs(c), .98 - .2 * f + (c < 0 ? .13 * smooth(y, 588, 712) : 0));
  const aa = abs(a);
  let z = lerp(side, c > 0 ? front : back, round);
  if (c > 0) {
    // One continuous outer fabric layer. It bridges the centre and falls
    // loosely underneath, with folds towards the side seams.
    z += 7.6 * bell(abs(x), 36, 23) * bell(y, 487, 44) * smooth(c, 0, .52);
    z += 2.7 * bell(aa, .78, .27) * bell(y, 462, 52);
    z -= 2.1 * bell(abs(x), 78, 8) * bell(y, 515, 48) * smooth(c, 0, .32);
    z -= 1.75 * bell(aa, .7 + (y - 544) * .0041, .11) * bell(y, 575, 51);
    z += 2.9 * sin(3 * aa + y * .08) * bell(y, 665, 30) * smooth(aa, 0, .5);
  } else {
    z += 2 * bell(aa, PI, .25) * bell(y, 518, 90);
    z += 1.5 * sin(aa * 7 - y * .065) * bell(y, 625, 45) * smooth(-c, 0, .45);
  }
  return [x + s * raise, y, z + c * raise];
}

const frontAt = (x, y, d = 0) => {
  const a = Math.asin(clamp(x / suit(y)[0], -.9999, .9999));
  return [x, y, fabric(a, y)[2] + d];
};
const neckline = a => 365.5 + 38.5 * pow(max(cos(a), 0), 6);
const hem = a => 722.8 + 21.7 * cos(a) ** 2;
const collar = profile([
  // Azimuth, inner seam height, outer edge height.
  [0, 455, 465], [.12, 436, 458], [.25, 410, 454], [.32, 392, 451.5],
  [.45, 379, 446], [.72, 370, 435], [.94, 366.6, 421], [1.22, 363, 399],
  [1.54, 360.2, 387], [1.68, 359.7, 390.5], [1.83, 359, 407],
  [1.97, 358.5, 426], [2.17, 358, 454.6], [2.36, 357.2, 460.5], [PI, 356, 465]
]);

function clothMap() {
  // UV is azimuth × jacket height. Broad painted planes underneath the bow
  // and the sleeves provide contact shadows without a mobile shadow buffer.
  const image = canvas(1024, 1024), ctx = image.getContext('2d');
  ctx.scale(1, 1024 / 768);
  const grad = ctx.createLinearGradient(0, 0, 0, 768);
  const stops = [[0,'#333142'],[.14,'#403d4e'],[.29,'#484453'],[.45,'#302e41'],
    [.61,'#343244'],[.79,'#393748'],[.9,'#3a3848'],[1,'#333144']];
  for (const [at, color] of stops) grad.addColorStop(at, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 768);
  ctx.translate(512, 0);
  for (const s of [-1,1]) {
    ctx.save();
    ctx.scale(s, 1);
    const shape = (c, path) => {ctx.fillStyle = c; ctx.fill(new Path2D(path))};
    shape('#15132952', 'M144 24 Q202 157 143 288 Q203 245 183 458 Q263 389 241 110Z');
    shape('#17142929', 'M50 249 Q99 296 148 262 Q108 339 90 320 Q94 350 112 377 Q72 331 50 249Z');
    shape('#b2a7ce0d', 'M0 292 Q18 418 61 445 Q5 423 0 292Z M15 507 Q76 598 146 554 Q86 642 15 507Z');
    shape('#16152c36', 'M27 566 Q114 705 191 550 L209 599 Q156 681 109 656Z');
    shape('#13132a2d', 'M230 45 Q262 325 218 460 Q213 512 241 656 L265 705 Q245 543 306 464 Q269 377 297 329Z');
    shape('#23223955', 'M472 129 Q433 274 341 327 L389 299 Q441 266 472 129Z');
    shape('#c2bbe60c', 'M311 317 Q398 432 484 401 Q367 418 311 317Z');
    ctx.restore();
  }
  return texture(image);
}

function torso(parent, mats) {
  const material = paint('Midnight cardigan', clothMap());
  lathe(parent, 'Neck and shoulders', mats.skin, 64, 32, (a, t) => {
    // Keep each ring level around the neck. Shearing rings towards the V
    // collar inverts tiny triangles where the slope changes at the clavicle.
    const y = lerp(296, 409, t);
    const tuck = smooth(y, neckline(a) - 5.4, neckline(a) + 4.5);
    const shade = .83 * (1 - smooth(y - 6 * cos(4 * a), 335, 387)) + .1 * sin(a) ** 2;
    return [...fabric(a, y, -4 * tuck), mix(0xffe5d6, 0xe18a86, shade)];
  }, {ink: .62, line: 0x854655});
  lathe(parent, 'Jacket', material, 64, 52, (a, t) => {
    const y = lerp(neckline(a), hem(a), t);
    const end = collar(abs(a))[1];
    const under = 1 - smooth(y, end - 4, end + 17);
    const ribbon = bell(a, 0, .57) * bell(y, 480, 22) +
      .72 * bell(abs(a), .34, .18) * bell(y, 514, 26);
    const hemShadow = bell(y, hem(a) - 33, 7);
    const c = rgb(0xffffff).multiplyScalar(1 - .48 * under - .37 * ribbon - .26 * hemShadow);
    return [...fabric(a, y), c, .5 + a / tau, (y - 357) / 391];
  }, {ink: .85, line: ink});
  for (const s of [-1, 1]) {
    const clavicle = [[3,400,.04],[11,394.5,1],[19,393.3,.83],[29,390,.01]];
    line(parent, 'Clavicle', mats.skin,
      clavicle.map(([x,y,k]) => [...frontAt(s * x, y, .4), k]), .63, 0xcc847b);
  }
  // Neckline and contrast tape visible in the V of the sailor collar.
  grid(parent, 'Insert', mats.cloth, 32, 7, (u, v) => {
    const a = lerp(-.39, .39, u);
    const y = lerp(404 + 2.6 * (a / .39) ** 2, 457, v);
    return [...fabric(a, y, 1.05), mix(0x403c50, 0x2d2a42, v)];
  });
  grid(parent, 'Insert trim', mats.cloth, 32, 1, (u, v) => {
    const a = lerp(-.31, .31, u);
    return [...fabric(a, 411.2 + 4 * (a / .31) ** 2 + v * 3.3, 1.85), 0xe3dfe9];
  });
}

function collarPoint(a, v) {
  const [start, end] = collar(abs(a));
  const y = lerp(start, end, v);
  const offset = 3.5 + 2.25 * sin(v * PI) + 1.9 * smooth(abs(a), 1.8, 2.7) * v;
  const [x, , z] = fabric(a, y, offset);
  return [x, y - (1 - v) * 1.1 - 2.7 * bell(abs(a), PI / 2, .65) * (1 - v), z];
}

function sailor(parent, mats) {
  const image = canvas(16, 512), ctx = image.getContext('2d');
  const bands = [[0,'#706278'],[7,'#c6bfd4'],[19,'#e2deea'],[38,'#fffdfb'],
    [403,'#504a63'],[442,'#fdfbff'],[495,'#e7e2f1'],[505,'#28213b']];
  for (const [y, c] of bands) {
    ctx.fillStyle = c;
    ctx.fillRect(0, y, 16, 512 - y);
  }
  const material = paint('Sailor collar', texture(image));
  // Both edges turn into the jacket. The wide back flap and striping are
  // continuous across the shoulders and cannot float free in a side view.
  const sections = [-1, 0, .03, .09, .16, .24, .32, .4, .48, .55, .62, .69,
    .76, .82, .88, .94, 1, 2];
  lathe(parent, 'Sailor collar', material, 116, sections.length - 1, (a, t, i, j) => {
    const v = sections[j], k = clamp(v, 0, 1);
    const point = collarPoint(a, k);
    if (v < 0 || v > 1) {
      point[0] -= 6 * sin(a);
      point[2] -= 7 * cos(a);
      point[1] += .82;
    }
    const shade = .64 * (1 - smooth(k, 0, .66)) * (1 - smooth(point[1], 376, 409));
    const color = mix(0xfffdff, 0xaba8cc, shade);
    return [...point, color, .5, k];
  }, {ink: .56, line: 0x382944});
  for (const s of [-1,1]) {
    // Folded neckerchief behind the white collar.
    grid(parent, 'Neckerchief', mats.cloth, 16, 6, (u, v) => {
      const a = s * lerp(.015, .63, u);
      const y = collar(abs(a))[1] - 5.3 + (14 * (1 - u) + 2) * v;
      return [...fabric(a, y, 2.15), mix(0xb8354a, 0x641931, u * .6 + .32 * (1 - v))];
    }, {flip: s < 0});
  }
}

function ribbon(parent, mats) {
  const material = mats.cloth;
  for (const s of [-1, 1]) {
    // Each hanging ribbon has a pressed centre, rolled edges and a biased cut.
    grid(parent, 'Tie end', material, 14, 14, (u, v) => {
      const f = u * 2 - 1;
      const w = 6 + 6.8 * smooth(v, 0, .76);
      const x = s * (6 + 25 * v + w * f + 1.6 * sin(PI * v));
      const y = 468 + (63 - f * 6.5 + 2.2 * sin(4.4 * f)) * v;
      const z = -1 + 5.8 * smooth(v, 0, .22) + 1.75 * cos(f * PI - v * 2) + 2.1 * sin(v * PI) + 3.2 * v ** 4;
      const shade = .82 * (1 - smooth(v + f * .05, .12, .62)) + .14 * sin(3.4 * f - 1.2 * v);
      return [...frontAt(x, y, z), mix(0xc53f56, 0x631b34, shade)];
    }, {flip: s < 0, ink: .64, line: redInk});
    // Loop parameter moves out from the knot, around the fold and back.
    grid(parent, 'Bow loop', material, 32, 16, (u, v) => {
      const a = u * PI, f = v * 2 - 1;
      const distance = sin(a) ** .84;
      const x = s * (4 + (44 - 3.1 * f * f - 3 * f) * distance);
      const y = 466 + 10.6 * distance ** 2 + f * (5.4 + 13.3 * (1 - (1 - distance) ** 2));
      const crease = bell(f, -.05 + distance * .29, .29) * bell(distance, .41, .39);
      const e = 1.3 * sin(5 * f + distance * 2) - 4 * crease;
      const relief = 12.4 + 7.8 * distance + cos(a) * (9 + 5.6 * distance + e - 3 * f * f);
      const bright = .53 + .32 * cos(a) + .1 * sin(5 * f + distance) - .56 * crease - .2 * f;
      return [...frontAt(x, y, relief), mix(0x681c36, 0xcf4258, clamp(bright, .04, 1))];
    }, {flip: s < 0, ink: .84, line: redInk});
  }
  oval(parent, 'Ribbon tie', material, [0,466.8,79.4], [9.4,8.5,15.2], 0x942842,
    {cols: 16, rows: 10, ink: .54, line: redInk});
  const knot = [
    [0,457,92,.2,.2],[0,459.6,92,7.2,6.1],[0,467.1,96,7.8,7.9],
    [0,472.4,98.2,6.35,6],[0,474,98.3,.4,.4]
  ];
  sweep(parent, 'Knot', material, knot, (a, t) =>
    mix(0x902542, 0xde5465, (.64 + .36 * cos(a)) * bell(t, .33, .37)),
    {ink: .71, line: redInk, cols: 18, rows: 11});
  grid(parent, 'Tie backing', material, 6, 5, (u, v) => {
    const x = (u - .5) * (17 - 4 * v);
    return [...frontAt(x, 472 + v * (27 - 9 * abs(2 * u - 1)), 1.25), 0xece8f4];
  }, {ink: .63});
}

function tailoring(parent, mats) {
  const mat = mats.cloth;
  // A separate ribbed waistband and front placket follow the same measured
  // section as the cardigan. No projected buttons on the back or side.
  lathe(parent, 'Ribbed hem', mat, 216, 6, (a, v) => {
    const y = hem(a) - 34 + v * 35;
    const rib = .5 + .5 * sin(72 * a);
    const depth = 1.1 + 1.4 * sin(v * PI) + rib * .39;
    return [...fabric(a, y, depth), mix(0x2b283b, 0x48455b, .29 * sin(v * PI) + .35 * rib)];
  }, {ink: .74, line: ink});
  // Return into the skirt under the bottom edge rather than leaving a hole.
  lathe(parent, 'Hem lining', mat, 88, 3, (a, t) => {
    const [x, y, z] = fabric(a, hem(a) + 1 - t * .5, 1.7);
    return [x * (1 - .44 * t), y, z * (1 - .42 * t), ink];
  });
  grid(parent, 'Button placket', mat, 8, 43, (u, v) => {
    const x = (u - .5) * 18.6;
    const y = lerp(489 + 8 * (1 - u), 745.1, v);
    const f = sin(u * PI);
    const depth = (2.05 + .65 * f + smooth(v, .81, .9)) * smooth(f, 0, .34);
    return [...frontAt(x, y, depth), mix(0x171425, 0x413d50, .29 + .71 * smooth(f, 0, .64))];
  }, {ink: .79, line: ink});
  for (const y of [520,575,628,680,727]) {
    const [x, , z] = frontAt(0, y, 3.95);
    oval(parent, 'Button', mat, [x, y, z], [5.2, 5.3, 2.7],
      (a, t) => mix(0x232033, 0x575367, .2 + .76 * bell(t, .32, .18)),
      {ink: .75, line: 0x161325, cols: 12, rows: 8});
    for (const s of [-1,1])
      oval(parent, 'Stitch', mat, [s * 1.55, y, z + 2.67], [.58, .53, .28], 0x1e1a2b, {cols: 6, rows: 4});
  }
  for (const s of [-1, 1]) {
    grid(parent, 'Pocket welt', mat, 13, 4, (u,v) => {
      const x = s * (52.5 + 36 * u);
      const y = 632.4 - u * 6.4 + v * 10;
      const depth = 2.4 * smooth(sin(v * PI), 0, .75) * smooth(sin(u * PI), 0, .2);
      return [...frontAt(x, y, depth), mix(0x282434, 0x444052, v)];
    }, {ink: .55, line: ink, flip: s < 0});
    line(parent, 'Pocket seam', mat, Array.from({length: 11}, (_,j) =>
      frontAt(s * (52.5 + 3.6 * j), 633 - .64 * j, .96)), .72, 0x201c31);
  }
}

export function buildUniform(parent, mats) {
  torso(parent, mats);
  sailor(parent, mats);
  ribbon(parent, mats);
  tailoring(parent, mats);
}
