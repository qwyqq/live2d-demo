import * as T from 'three';
import {abs, bell, canvas, clamp, cos, joint, lathe, lerp, line, max, min, mix,
  paint, PI, rgb, sin, smooth, spline, sweep, tau, texture} from './geometry.js';

const deg = PI / 180;
const ink = 0x1f1a35;
const capGain = 1.08, lockGain = 1.29;

// Longitudinal fibre paint follows each lock around both sides. Keep the
// glints in illustration space on the cap so they line up across the fringe.
function hairMap(type) {
  const tail = type === 'tail', side = type === 'side';
  const image = canvas(256, 768), ctx = image.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 768);
  const tones = tail ? [
    [0, '#514d7c'], [.14, '#706ba1'], [.32, '#514e83'], [.52, '#6464a2'],
    [.67, '#797bbc'], [.81, '#9285c0'], [.925, '#ae94c5'], [1, '#b5b1e5']
  ] : side ? [
    [0, '#373451'], [.2, '#555274'], [.37, '#393751'], [.61, '#4a4869'],
    [.8, '#4f4d72'], [1, '#797590']
  ] : [
    [0, '#454564'], [.21, '#525175'], [.43, '#49476b'], [.6, '#343450'],
    [.76, '#4e455d'], [.91, '#70586c'], [1, '#9e7880']
  ];
  for (const [at, color] of tones) gradient.addColorStop(at, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 768);
  function shape(color, path) {
    ctx.fillStyle = color;
    ctx.fill(new Path2D(path));
  }
  shape('#10112a47', 'M0 0H40 Q2 320 47 768H0Z M256 0H222Q263 358 212 768H256Z');
  shape('#19182d42', 'M72 0Q43 232 86 532Q57 196 99 0Z M192 152Q234 520 181 768H207Q235 487 192 152Z');
  shape('#b0aaf31c', 'M144 0Q183 194 159 438Q158 190 112 0Z M62 358Q90 574 89 768H108Q96 535 62 358Z');
  const shine = (y, h, colour) => {
    ctx.save();
    ctx.translate(0, y);
    ctx.scale(1, h);
    shape(colour, 'M5 -28L40 -12L49 -38Q67 -5 85 -21L92 1L102 -14Q157 4 181 -30L184 -2L202 -24L210 -8Q233 -6 250 -42L226 30L220 12Q202 40 178 23L180 56L162 28Q140 53 102 30L90 62L80 21L59 36L44 12L33 38Z');
    shape('#ece0ff54', 'M51 -16L71 -9L64 21Z M188 -2Q217 -7 218 -14L201 12L191 19Z M99 0L111 4L107 13L95 6Z');
    ctx.restore();
  };
  if (tail) {
    shine(117, .98, '#ddd2ff83');
    shine(567, .76, '#ddd4ff79');
    shape('#cbc9ff35', 'M112 320Q135 514 113 736L152 699Q169 531 112 320Z');
    shape('#bcf0ff61', 'M54 277Q94 459 72 660L82 640Q106 419 54 277Z');
    shape('#41407e65', 'M144 126Q194 283 152 568Q215 235 144 126Z');
    shape('#d8c3f644', 'M198 368Q228 590 156 768L184 768Q237 568 198 368Z');
  } else if (side) {
    shine(157, .88, '#cdc0f561');
    shine(500, .44, '#cec9ff3a');
  } else {
    shine(286, 1.37, '#cdb7e46b');
    shine(130, .34, '#ceccff18');
  }
  for (let i = 1; i < 17; i++) {
    const x = 4 + i * 14.6, y = (i * 113) % 396;
    ctx.strokeStyle = i % 3 === 0 ? '#ede9ff20' : '#211a3828';
    ctx.lineWidth = .85 + i % 3;
    ctx.beginPath();
    ctx.moveTo(x - 4, y);
    ctx.quadraticCurveTo(x + 19 * sin(i), y + 135, x, y + 317);
    ctx.stroke();
  }
  // Store the extra luminance in the painted map, not in COLOR_0. glTF
  // requires vertex colours in [0,1]. The lower half of the tail atlas
  // carries the cooler, light-catching underside, with the same UV seams.
  const atlas = canvas(256, 1024);
  const dest = atlas.getContext('2d');
  dest.drawImage(image, 0, 0, 256, tail ? 512 : 1024);
  if (tail) dest.drawImage(image, 0, 512, 256, 512);
  const pixels = dest.getImageData(0, 0, 256, 1024);
  const boost = type === 'cap' ? capGain : lockGain;
  const linear = Array.from({length:256}, (_,i) => T.ColorManagement.colorSpaceToWorking(
    new T.Color(i / 255, 0, 0), T.SRGBColorSpace).r);
  const c = rgb(0);
  for (let row = 0; row < 1024; row++) {
    const t = (row - 512) / 512;
    const dye = mix(0xffffff, 0xaddaff, tail ? smooth(t, .17, .71) : 0);
    dye.multiplyScalar(boost * (tail ? 1 + 1.34 * smooth(t, .13, .74) : 1));
    for (let i = row * 1024; i < (row + 1) * 1024; i += 4) {
      const data = pixels.data;
      c.setRGB(linear[data[i]], linear[data[i+1]], linear[data[i+2]]).multiply(dye).convertLinearToSRGB();
      data[i] = c.r * 255;
      data[i+1] = c.g * 255;
      data[i+2] = c.b * 255;
    }
  }
  dest.putImageData(pixels, 0, 0);
  const map = texture(atlas);
  map.wrapS = T.RepeatWrapping;
  return map;
}

const scalp = (azimuth, polar, lift = 0) => [
  (85.2 + lift) * sin(polar) * sin(azimuth),
  243.5 - (96.6 + lift) * cos(polar),
  -5.5 + (88.7 + lift) * sin(polar) * cos(azimuth)
];
const hairT = (x, y, z) => clamp((y - 146 + .0037 * x * x) / 152, 0, z > 30 ? .93 : .63);

function cap(parent, mat, plain) {
  lathe(parent, 'Crown', mat, 112, 47, (a, t) => {
    const angle = abs(a);
    const end = 76 + 7 * smooth(angle, .2, .69) + 26 * smooth(angle, .56, 1.23)
      - 8 * bell(angle, 1.52, .25) + 45 * smooth(angle, 1.42, 2.22)
      + 18 * smooth(angle, 2.19, PI);
    const b = end * deg * min(t / .93, 1);
    const fold = smooth(t, .93, 1);
    // Behind the temples the flow bends into the ties. Sample fibres
    // tangentially to this flow, and feather out the radial crown part.
    const sweep = clamp((PI - angle) / 1.22, 0, 1);
    const gather = .67 * sweep ** 1.28;
    const comb = (b - 1.23 * gather - .09 * sin(sweep * PI)) / (1 - gather);
    const blend = smooth(angle, 1.74, 2.11) * smooth(b, .18, .48);
    const strand = lerp(14 * a, 12 * comb, blend);
    const channel = lerp(.5 * sin(14 * a) ** 2, 1.1 * sin(12 * comb) ** 2, blend);
    const [x, y, z] = scalp(a, b, channel * sin(b) - .7 - 22 * fold);
    const groove = .21 * (1 - smooth(abs(sin(strand)), 0, .47));
    const tint = 1 - .3 * smooth(b, 1.5, 2.8) - .32 * fold - groove * sin(b);
    const side = .5 + 16 * a / tau;
    const fibre = angle < 1.89 ? side : .5 + 12 * comb / PI;
    return [x, y, z, rgb(0xffffff).multiplyScalar(tint / capGain), fibre, min(.62, hairT(x, y, z))];
  }, {ink: .74, line: ink});

  // Fine, tapered strokes at the roots break up the centre part without
  // drawing hard lines over the entire back of the head.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) {
      const points = [];
      for (let i = 0; i <= 9; i++) {
        const t = i / 9;
        const a = s * (PI - .1 * t - (.77 + .09 * k) * t);
        const b = .18 + .19 * k + .22 * t ** .7;
        points.push([...scalp(a, b, .23 + .57 * sin(t * PI)), max(.02, sin(t * PI))]);
      }
      line(parent, 'Parting', plain, points, .46 + .09 * (k % 3), 0x29253e, {rows: 15, cols: 5});
    }
  }
}

// Bangs are sections on the scalp, not billboards. Control points are
// [polar angle, azimuth, angular half width, elevation, thickness].
function bangs(parent, mat) {
  const locks = [
    [[8,-50,11,-1,.2],[36,-51,16,2,2.1],[66,-57,15,2,3],[85,-56,12,1,3],[98,-52,9,.5,2],[109,-43,.05,-3,.1]],
    [[8,50,11,-1,.2],[36,51,16,2,2.1],[66,57,15,2,3],[86,57,12,1,3],[100,53,9,.5,2],[109,44,.05,-3,.1]],
    [[7,-34,9,-.5,1],[32,-33,16,2.4,3],[58,-34,13,1.5,2.9],[77,-39,11,2,3],[94,-36,5.8,1,2],[104,-31,.02,-3,.08]],
    [[6,28,7,-.1,1],[31,32,19,2.4,3],[57,34,15,1.5,3],[76,35,13,1.4,3],[94,39,5.2,1,2],[102,43,.02,-3,.08]],
    [[8,-4,8,-1,1],[30,-16,18,2.3,3],[59,-18,14,1.7,3.7],[81,-15,11,1,3],[96,-11,6,0,2],[105,-4,.04,-4,.1]],
    [[7,6,9,-1,.5],[29,15,16,3.5,3.3],[55,23,14,4,3.4],[79,26,9.5,3,3],[96,30,4.4,1,1.8],[104,34,.03,-2,.1]],
    [[9,-9,9,-1,.4],[31,-5,19,4.4,3.8],[61,-4,15,4.6,3.5],[82,0,12,3.8,2.8],[99,3,6.9,1,1.8],[106,9,.01,-3,.08]],
    [[8,5,7,-1,.5],[35,10,11,4.5,4],[55,11,10,4.6,4],[77,11.4,8,5,3.1],[96,12,3.6,2,1.8],[105,12.5,.05,-2,.08]],
    [[22,-11,3,6,.1],[53,-7,4,8,1.6],[76,-3,2.8,8,1.2],[90,5,1.3,6,1],[95,8,.08,4,.04]],
    [[46,-27,1,4,.1],[74,-28,2.1,5,1],[90,-30,1.3,4,.8],[100,-28,.04,-.6,.07]]
  ];
  locks.forEach((path, k) => {
    const at = spline(path);
    const wispy = k >= 8;
    lathe(parent, 'Fringe ' + k, mat, wispy ? 8 : 14, wispy ? 15 : 23, (a, t) => {
      const [b, angle, width, lift, thickness] = at(t);
      const [x, y, z] = scalp((angle + sin(a) * max(0, width)) * deg,
        b * deg, lift + max(.01, thickness) * cos(a) - 1.4 * (1 - smooth(t, .07, .39)));
      const tint = 1.04 - .25 * smooth(t, .76, 1) - .26 * abs(sin(a)) ** 4 + .025 * cos(k);
      return [x, y, z, rgb(0xffffff).multiplyScalar(tint / capGain), .5 + a / PI, hairT(x, y, z) + .015 * sin(k * 11.2)];
    }, {ink: wispy ? .24 : .54, line: ink});
  });
}

function lock(parent, name, material, s, path, gain = 1, opts = {}) {
  const points = path.map(([x, y, z, w, d, twist = 0]) => [s * x, y, z, w, d, s * twist]);
  const colour = (a, t) => {
    const shade = gain * (.96 + .085 * cos(3 * a + t * 3) - .16 * sin(a) ** 8);
    return rgb(0xffffff).multiplyScalar(shade / lockGain);
  };
  sweep(parent, name, material, points, colour, {
    cols: 12, rows: (path.length - 1) * 3, ink: .61, line: ink,
    uv: (a, t) => [.5 + a / PI, material.userData.tail ? .004 + (opts.cool ? .5 : 0) + .492 * t : t], ...opts
  });
}

function temple(parent, mat, s) {
  lock(parent, 'Temple', mat, s, [
    [45,174,16,1,1,.66],[65,193,27,11,10,.8],[78,219,28,15,11,1],
    [76,255,28,15.3,10.5,1.06],[72,292,28,11.4,8,.9],[64,332,30,8,6,.8],
    [54,356,32,5.1,3,.71],[36,376,36,.08,.03,.6]
  ], 1.02);
  lock(parent, 'Cheek lock', mat, s, [
    [53,187,38,1,1,.74],[66,217,47,12,8,.68],[67,247,51,11,7,.72],
    [61,275,48,7.6,6,.6],[56,297,49,4.7,3,.62],[43,311,53,.07,.06,.46]
  ], 1.09);
  lock(parent, 'Silk', mat, s, [
    [72,204,26,.1,.1],[82,242,28,6.1,5.8],[82,286,23,4.6,4.6],
    [77,324,20,3,3.3],[70,345,22,1.7,1.9],[58,366,26,.09,.06]
  ], .92, {cols: 10, ink: .42});
  lock(parent, 'Fine strand', mat, s, [
    [68,240,51,.18,.16],[67,269,50,2.5,1.6],[65,299,42,1.8,1.4],
    [58,331,41,1.2,1],[45,354,43,.05,.05]
  ], 1.22, {cols: 8, ink: .35});
}

function clips(parent, mat, s) {
  // A curved pair of silver barrettes follows the temple. The star has a
  // raised centre and bevelled edges, including on the reverse.
  const metal = 0xe3dcef;
  for (let k = 0; k < 2; k++) {
    const pts = [[56,239,68.8],[64,236,63.6],[71,233.2,56.2],[76,231,48.6]];
    const path = pts.map(([x,y,z]) => [s * x, y + 8 * k, z + 1.25 * k]);
    line(parent, 'Pin shade', mat, path.map(([x,y,z]) => [x, y + .8, z - .35]), 1.7, 0x2f2545, {cols: 8});
    line(parent, 'Silver pin', mat, path, 1.18, metal, {cols: 8});
  }
  const angle = s * .68;
  const scale = [0, .94, 1, .97, .68, .01], depth = [-1.2, -.75, 0, 1.3, 2.1, 3.15];
  lathe(parent, 'Star hairpin', mat, 10, 5, (a, t, i, j) => {
    const theta = (i - .2 * s) * PI / 5;
    const r = (i % 2 === 0 ? 8.9 : 4.35) * scale[j];
    const x = r * sin(theta), z = depth[j];
    return [s * 71 + x * cos(angle) + z * sin(angle), 232 - r * cos(theta),
      58.4 + z * cos(angle) - x * sin(angle), j < 2 ? 0x9587ae : j < 4 ? 0xcdc8df : 0xfff3df];
  }, {ink: .66, line: ink});
}

function pony(parent, mats, s) {
  const tail = joint(parent, 'Tail ' + (s < 0 ? 'L' : 'R'), s * 83, 211, -36);
  const {art} = tail;
  // The three-dimensional arc lets the hair clear the shoulders and shirt
  // as the head rotates, with a cooler layer visible along the inner edge.
  lock(art, 'High ponytail', mats.tail, s, [
    [68,216,-34,8,10],[86,205,-38,13.5,16],[99,213,-41,18,19],
    [110,253,-43,20,21],[113,309,-50,18.5,20],[124,369,-65,20,20],
    [145,423,-76,22.5,19],[154,472,-71,17,15],[146,506,-56,11,9],
    [130,525,-38,5.1,4.5],[117,532,-27,.06,.05]
  ], 1.03, {cols: 18, rows: 35, ink: .83});
  lock(art, 'Outer wave', mats.tail, s, [
    [85,205,-47,1,1],[110,231,-50,9,8],[122,284,-54,10,8],
    [128,350,-66,8,7],[148,404,-79,9,8],[174,460,-74,8,6],
    [180,495,-60,4.4,3.4],[174,514,-46,2,1.8],[165,523,-38,.05,.04]
  ], .97, {ink: .52});
  lock(art, 'Periwinkle underlayer', mats.tail, s, [
    [81,212,-31,.4,.4],[94,238,-32,10,7],[97,302,-39,9.8,8],
    [102,362,-59,10.1,7],[123,423,-68,11,7],[131,460,-61,7.7,6],
    [128,482,-52,4.4,4],[118,499,-40,.04,.04]
  ], 1, {cool: true, ink: .55});
  lock(art, 'Ribbon highlight', mats.tail, s, [
    [94,238,-28,1,1],[99,290,-29,4,3],[106,349,-42,6.3,5],
    [121,404,-56,8.9,6],[131,436,-55,7,5],[136,469,-51,4.3,3],
    [134,505,-42,.09,.05]
  ], 1.22, {cool: true, cols: 10, ink: .32});
  lock(art, 'Face strand', mats.tail, s, [
    [89,206,-27,1,1],[105,231,-22,7,4],[112,287,-26,8,4],[119,339,-34,6,4],
    [134,381,-49,5.6,5],[153,425,-56,4.4,4],[160,455,-53,3.2,3],[152,489,-41,.03,.04]
  ], 1.11, {cols: 10, ink: .38});
  lock(art, 'Flyaway', mats.tail, s, [
    [115,242,-47,.1,.1],[126,294,-43,1.3,1.3],[149,354,-55,2.3,2.1],
    [167,400,-58,3.3,2.7],[171,428,-55,2.55,2.6],[163,465,-47,.08,.08]
  ], .95, {cols: 8, ink: .39});
  lock(art, 'Inner wisp', mats.tail, s, [
    [94,252,-41,.5,.5],[88,318,-48,2.3,2.4],[90,364,-56,2.1,2.1],
    [99,399,-62,1.5,1.5],[113,423,-63,.08,.08]
  ], 1.23, {cols: 8, ink: .36});
  // Thin velvet bands sit around the root, with a silver thread inlay.
  const band = (x, k) => [x * s, 207 - (x - 80) * .14, -37 - (x - 80) * .2, k, k + 1.8];
  sweep(art, 'Hair tie', mats.metal, [band(71, 10), band(74, 16.8), band(79, 18.25),
    band(84, 18.1), band(86, 13)], 0x37304f, {cols: 22, rows: 10, ink: .46});
  sweep(art, 'Silver thread', mats.metal, [band(79, 17.9),band(80.1, 18.9),band(81, 17.9)],
    0xb6a5ce, {rows: 5, cols: 22});
  return tail.pivot;
}

export function buildHair(parent, mats) {
  const crown = paint('Midnight hair', hairMap('cap'), 'hair');
  const side = paint('Temple hair', hairMap('side'), 'hair');
  const tail = paint('Violet gradient', hairMap('tail'), 'hair');
  tail.userData.tail = true;
  const plain = paint('Hair filaments', null, 'hair');
  cap(parent, crown, plain);
  bangs(parent, crown);
  const ties = [];
  for (const s of [-1, 1]) {
    temple(parent, side, s);
    clips(parent, mats.metal, s);
    ties.push(pony(parent, {tail, metal: mats.metal}, s));
  }
  return ties;
}
