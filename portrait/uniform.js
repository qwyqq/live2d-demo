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
  [413, 104, -3, 49.8, -55.5], [438, 97.6, -4, 58.4, -60.8],
  [458, 97.1, -4.6, 68.4, -62.2], [481, 98.3, -4.2, 75, -61.4],
  [494, 98, -3.6, 76.7, -59.9], [512, 94.5, -3, 73.3, -55.9],
  [539, 85.6, -1, 64.5, -47.2],
  [571, 83.8, 2.4, 56.2, -40.8], [590, 87.2, 2.8, 54.9, -41.1],
  // The lumbar curve turns into the pelvis, behind the rib cage. Carry
  // that shift through the side seams and the ribbed band to the pleats.
  [611, 93.5, 1, 56.3, -46.3], [636, 101.8, -2, 60.4, -56.9],
  [660, 109.4, -6.7, 63.9, -72.3], [681, 113.5, -10, 65, -85],
  [696, 111.3, -12.8, 63.6, -92.2], [708, 108.5, -14.3, 62.5, -95.1],
  [723, 111.8, -15.8, 65, -98.8], [748, 115.4, -16.7, 68.5, -101.5]
]);

// The sweater hangs from the shoulder yoke, wraps around the rib cage,
// then relaxes towards the waist. Each horizontal section separately sets
// the fabric span, front arc and transition into the sleeve at the armhole.
const drape = profile([
  // height, lateral centre, breadth, forward arc, side arc
  [381, 56, 38, 0, 0], [405, 55, 37, 1.45, .6],
  [422, 54, 36, 4.4, 1.9], [444, 51, 35, 8.3, 3.7],
  [464, 48, 33.8, 13.5, 5.8], [483, 46.9, 32, 15.7, 7.5],
  [496, 46.1, 32.2, 15.1, 6.8], [512, 45, 32, 10.7, 4.5],
  [532, 44, 34, 4.2, 1.2], [555, 42, 36, 0, 0]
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
    // Let the knit span the front as one rounded panel. The tension
    // lines below it travel obliquely from the side seams and the buttons.
    const [reach, width, lift, armhole] = drape(y);
    const panel = bell(x, reach, width) + bell(x, -reach, width);
    const sidePanel = bell(aa, .94 + .0007 * (y - 469), .31);
    z += (lift * panel + armhole * sidePanel) * smooth(c, .01, .56);
    z -= 1.56 * bell(aa, 1.21 + .0011 * (y - 475), .151) * bell(y, 489, 55);
    z -= 1.95 * bell(aa, .83 + (y - 548) * .0043, .15) * bell(y, 575, 50);
    z -= 1.76 * bell(x, 13 + .44 * (y - 529), 10.2) * bell(y, 555, 28);
    z -= 1.25 * bell(x, -47 + .43 * (y - 589), 13.9) * bell(y, 603, 28);
    z += 2.45 * sin(3 * a + y * .08 + .35) * bell(y, 667, 30) * smooth(aa, 0, .46);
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
  [.45, 379, 446], [.72, 370, 435], [.94, 366.6, 418.6], [1.10, 364.5, 398.7],
  [1.22, 363, 391.88], [1.39, 361, 388.5], [1.56, 360.2, 387.55],
  [1.72, 359.7, 388.2], [1.90, 359, 390.68], [2.03, 358.5, 395.5],
  [2.14, 358.3, 404], [2.23, 358, 436.4], [2.31, 357.3, 454.6],
  [2.42, 357.1, 460.5], [PI, 356, 465]
]);

function clothMap() {
  // UV is azimuth × jacket height. Broad painted planes underneath the bow
  // and the sleeves provide contact shadows without a mobile shadow buffer.
  const image = canvas(1024, 1024), ctx = image.getContext('2d');
  ctx.scale(1, 1024 / 768);
  const grad = ctx.createLinearGradient(0, 0, 0, 768);
  const stops = [[0,'#28263a'],[.16,'#403d50'],[.3,'#464252'],[.35,'#423e50'],
    [.42,'#312e42'],[.52,'#302d40'],[.74,'#383649'],[.84,'#3c394a'],[1,'#322e41']];
  for (const [at, color] of stops) grad.addColorStop(at, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 768);
  ctx.translate(512, 0);
  const shape = (c, path) => {ctx.fillStyle = c; ctx.fill(new Path2D(path))};
  const pool = (x,y,rx,ry,colour) => {
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(rx,ry);
    const tint = ctx.createRadialGradient(0,0,0,0,0,1);
    tint.addColorStop(0,colour);
    tint.addColorStop(1,colour.slice(0,7) + '00');
    ctx.fillStyle = tint;
    ctx.fillRect(-1,-1,2,2);
    ctx.restore();
  };
  // Broad window light across the upper fabric, with narrower, softer
  // contact shadows underneath the bow, the placket and each pocket.
  pool(-24,243,206,85,'#edb6bb17');
  pool(8,351,222,79,'#130e2839');
  pool(10,254,134,62,'#180e2475');
  for (const s of [-1,1]) {
    ctx.save();
    ctx.scale(s, 1);
    pool(157,239,43,225,'#09082486');
    pool(51,315,35,61,'#110c2389');
    pool(16,499,11,341,'#100d2378');
    pool(130,551,68,22,'#15132a79');
    // The seam sits just inside the sleeve. The lower folds taper into
    // the ribbing and follow the fabric in three-quarter views as well.
    shape('#0a09275c','M149 94Q151 189 159 202Q163 273 173 300Q154 272 149 208Q143 164 149 94Z');
    shape('#211e353b','M131 69Q160 99 153 215L147 208Q159 149 131 69Z');
    shape('#13112730','M190 132Q158 214 188 346Q170 254 190 132Z');
    shape('#17152d4b','M166 300Q143 397 114 476L139 447Q139 481 132 514Q169 457 166 300Z');
    shape('#1c193125','M133 403Q122 474 75 509Q114 482 119 473Q124 444 133 403Z');
    shape('#19162944','M24 632Q139 742 201 574Q174 705 132 695Q85 695 24 632Z');
    shape('#dfd2f608','M63 632Q140 699 194 574Q176 678 63 632Z');
    shape('#15122724','M219 16Q242 331 290 271Q255 392 335 477Q256 440 241 375Q261 249 219 16Z');
    shape('#17142c32','M472 133Q437 274 352 334L402 284Q456 236 472 133Z');
    shape('#f1d8f90d','M310 321Q385 437 484 401Q381 421 310 321Z');
    pool(374,397,57,176,'#16132e38');
    ctx.restore();
  }
  // The overlapping front of a cardigan does not fold symmetrically.
  shape('#17142e46','M7 334Q27 403 83 481Q52 451 36 425L32 443Q29 401 7 334Z');
  shape('#c8bddd0c','M21 338Q31 397 70 422Q33 404 21 338Z');
  shape('#120e232e','M-149 381Q-126 453 -23 521Q-73 484 -85 457L-92 467Q-128 439 -149 381Z');
  shape('#1310262f','M-117 550Q-67 554 -29 567L-69 564Q-86 555 -117 550Z');
  shape('#1c193336','M9 531Q56 570 85 609L46 578Q36 554 9 531Z');
  shape('#1b162c39','M0 636Q63 615 139 654Q62 631 0 636Z');
  shape('#b8adcc0b','M-40 612Q-78 632 -99 654Q-65 615 -40 612Z');
  return texture(image);
}

function torso(parent, mats) {
  const material = paint('Midnight cardigan', clothMap(), 'knit');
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
    const c = rgb(0xffffff).multiplyScalar(1 - .51 * under - .31 * ribbon - .33 * hemShadow);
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
      const w = 5.1 + 7.4 * smooth(v, 0, .79);
      const x = s * (6 + 26.1 * v + w * f + 2.2 * sin(PI * v));
      const y = 466.2 + (63.6 - f * 7.5 + .82 * sin(4.4 * f)) * v;
      const z = .4 + 4.85 * smooth(v, 0, .22) + 1.36 * cos(f * PI - v * 2) + 1.87 * sin(v * PI) + 1.35 * v ** 4;
      const crease = .44 * bell(f, .13 + .29 * v, .21 + v * .15) * bell(v, .34, .21);
      const shade = .69 * (1 - smooth(v + f * .05, .12, .54)) + .12 * sin(3.4 * f - 1.2 * v)
        + crease + .25 * smooth(abs(f), .76, 1) + .18 * smooth(v, .89, 1);
      return [...frontAt(x, y, z), mix(0xc54053, 0x53132e, clamp(shade,0,1))];
    }, {flip: s < 0, ink: .64, line: redInk});
    // Loop parameter moves out from the knot, around the fold and back.
    grid(parent, 'Bow loop', material, 32, 16, (u, v) => {
      const a = u * PI, f = v * 2 - 1;
      const distance = sin(a) ** .84;
      const x = s * (4 + (44 - 3.1 * f * f - 3 * f) * distance);
      const y = 465.7 + 11.7 * distance ** 2 + f * (5.1 + 11.5 * (1 - (1 - distance) ** 2));
      const crease = bell(f, -.03 - distance * .12, .19 + .29 * distance) * bell(distance, .31, .36);
      const e = 1.3 * sin(5 * f + distance * 2) - 4 * crease;
      const relief = 12.1 + 5.3 * distance + cos(a) * (8.9 + 3.4 * distance + e - 3 * f * f);
      const light = .24 * bell(f, -.61, .23) * bell(distance, .44, .46);
      const bright = .35 + .28 * cos(a) + .09 * sin(5 * f + distance) - .61 * crease
        - .22 * f + light - .13 * smooth(abs(f), .85, 1);
      return [...frontAt(x, y, relief), mix(0x55112b, 0xd7495b, clamp(bright, .04, 1))];
    }, {flip: s < 0, ink: .93, line: redInk});
    // A pressed piping line at each lip of the bow. The loop remains
    // hollow, including at steep viewing angles.
    for (const edge of [-1,1]) {
      const seam = Array.from({length: 21}, (_,i) => {
        const a = i / 20 * PI, d = sin(a) ** .84;
        const x = s * (4 + (40.9 - 3 * edge) * d);
        const y = 465.7 + 11.7 * d ** 2 + edge * (5.1 + 11.5 * (1 - (1 - d) ** 2));
        const e = 1.3 * sin(5 * edge + d * 2);
        return [...frontAt(x, y, 12.1 + 5.3 * d + cos(a) * (5.9 + 3.4 * d + e)), .86];
      });
      line(parent, 'Bow piping', material, seam, .73, edge < 0 ? 0x9b2940 : 0x641f35, {rows:25,cols:5});
    }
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
    const x = (u - .5) * (13.6 - 1.9 * v);
    return [...frontAt(x, 470 + v * (29 - 10.2 * abs(2 * u - 1)), 4.3), 0xece8f4];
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
