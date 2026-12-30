import {bell, canvas, cos, group, joint, lathe, lerp, line, max, min, mix,
  oval, paint, PI, profile, rgb, sin, smooth, texture} from './geometry.js';

const ink = 0x16152b;
const pleats = 20;

function braid() {
  const image = canvas(16, 512), ctx = image.getContext('2d');
  const tone = ctx.createLinearGradient(0, 0, 0, 512);
  tone.addColorStop(0, '#1d2039');
  tone.addColorStop(.6, '#39405f');
  tone.addColorStop(1, '#414863');
  ctx.fillStyle = tone;
  ctx.fillRect(0, 0, 16, 512);
  ctx.fillStyle = '#eeebf7';
  ctx.fillRect(0, 384, 16, 17);
  ctx.fillRect(0, 414, 16, 17);
  return texture(image);
}

function skirt(parent) {
  // Each pleat has a narrow return and a wide face. Keep the two stripes
  // continuous through every return, including the one at the centre back.
  const trim = paint('Skirt braid', braid());
  const shape = profile([[0, 94, 51], [.28, 106, 60], [.66, 121.8, 78], [1, 133.5, 88]]);
  // A high-waisted skirt follows the back of the cardigan before hanging
  // vertically. The front has more flare and can swing clear of the knees.
  const back = profile([[694, 74], [720, 87], [738, 93.2], [745, 96.6],
    [758, 99.7], [769, 100.4], [788, 99.1], [813, 96.9], [840, 96.6]]);
  const rows = [0,.12,.21,.26,.32,.36,.4,.46,.53,.68,.79,.9,1,1.08,1.15];
  lathe(parent, 'Box pleats', trim, pleats * 10, rows.length - 1, (a,t,i,j) => {
    const v = min(1, rows[j]), f = (i + 5) % 10;
    const fold = [-.93,-.29,.32,.51,.64,.72,.81,.89,1,.87][f];
    const depth = (2.6 + 2.3 * v) * fold;
    const [w,d] = shape(v);
    const underside = rows[j] > 1;
    const k = j === rows.length - 1 ? .02 : underside ? .934 : 1;
    const x = k * (w + depth) * sin(a);
    const y = 694 + v * (119 + 21 * cos(a) ** 2 + 3.3 * sin(3 * a + .42)
      + fold * 1.5 + 2.5 * sin(a)) - (k < .1 ? 52 : underside ? 3.2 : 0);
    const ease = smooth(-cos(a), -.4, .94);
    const z = k * ((d + depth) * cos(a) - 3.6 - ease * (back(y)[0] - d - 3.6));
    const c = rgb(0xffffff);
    const shade = [.51,.68,.87,.99,1,1,1,1,.99,.8][f];
    c.multiplyScalar(underside ? .18 : shade * (.57 + .43 * smooth(v, .21, .48)));
    return [x, y, z, c, .5, v];
  }, {ink: .77, line: ink});
}

const leg = profile([
  // height, distance from centre, fore/aft, width, depth
  [755,52,-17,36,37], [805,53,-13.6,44.5,46.4], [830,52.6,-9.7,44,45.8],
  [855,51.5,-5.1,41,42.7], [887,49.5,1.6,36.8,38.6],
  [920,47,6.1,33.6,35.4], [950,43,7.2,31.1,32.8],
  [972,43.3,6.9,30.1,31.3], [992,46,1.4,29,29.3],
  [1028,50,-5.8,30.8,32.7], [1061,51,-11.6,30.4,32.1],
  [1112,49,-12.6,25,26.5], [1162,46,-10.3,19.6,21.6],
  [1205,43.5,-6.8,16.5,18.8], [1223,43,-5.7,18.6,21],
  [1243,42.3,-.4,18.8,22.4], [1268,42,10.4,21.3,30.8], [1282,42,16,19,28]
]);

function step(s, y) {
  // A small weight shift and stagger keep the feet from looking cloned.
  const t = smooth(y, 824, 1244);
  return s > 0 ? [4.4 * t, -14 * t] : [-1.6 * t, 6 * t];
}

function legPoint(s, a, y, expand = 0) {
  const [x,z,w,d] = leg(y);
  const [dx,dz] = step(s,y);
  expand -= 5.3 * smooth(y, 1216, 1240);
  const knee = bell(y, 962, 17) * max(0, cos(a)) ** 5;
  return [s * x + dx + (w + expand) * sin(a), y, z + dz + (d + expand) * cos(a) + 2.1 * knee];
}

function legs(parent, mats, s) {
  const edge = a => 881 + 8.1 * cos(a) ** 2 - s * sin(a) * 1.5;
  lathe(parent, 'Leg', mats.skin, 28, 16, (a,t) => {
    const y = lerp(755, edge(a), t);
    const shadow = .79 * (1 - smooth(y - 17 * cos(a) ** 2, 819, 846));
    return [...legPoint(s, a, y), mix(0xffe8da, 0xd48080, shadow)];
  }, {ink: .71, line: 0x6d3749});
  lathe(parent, 'Stocking', mats.cloth, 28, 41, (a,t) => {
    const y = lerp(edge(a), 1282, t);
    const shade = .23 + .28 * bell(y, 934, 57) + .22 * bell(y, 1060, 68) -
      .15 * bell(y, 994, 21) + .14 * cos(3 * a + .14) + .08 * sin(a * s);
    return [...legPoint(s, a, y, .27), mix(0x282435, 0x544956, shade)];
  }, {ink: .73, line: ink});
  const h = [-.06,0,1.5,7,10.5,10.8,14,14.5,18,19];
  lathe(parent, 'Stocking trim', mats.cloth, 32, h.length - 1, (a,t,i,j) => {
    const band = j === 5 || j === 6;
    const offset = j === 0 ? -.4 : j === h.length - 1 ? .06 : 1.16;
    return [...legPoint(s, a, edge(a) + h[j], offset), band ? 0xe8dce6 : 0x3c3447];
  });
}

const shoeProfile = profile([
  // height, width, back, toe
  [1230,20.1,-27,25], [1234.4,22,-28.4,28.6], [1248,23.7,-28.8,33],
  [1261,25,-30,47], [1271,27.7,-30,67.2], [1275,28.5,-30,79.9],
  [1283,29,-30.6,90.7], [1294,29,-30.7,94],
  [1298,30.7,-32.1,95.3], [1307,30,-31.8,95.2], [1312,27,-31.2,92.2]
]);

function shoe(parent, mats, s) {
  const [dx,dz] = step(s, 1300);
  const foot = group(parent, 'Loafer ' + (s < 0 ? 'R' : 'L'), s * 42.4 + dx, 0, dz);
  foot.rotation.y = s * (s > 0 ? .16 : .087);
  const point = (a,y,k = 0) => {
    const [w, back, toe] = shoeProfile(y);
    const c = cos(a);
    const x = (w + k) * sin(a) * (.97 + .115 * c + .37 * c * c);
    const z = (toe + back) * .5 + ((toe - back) * .5 + k) * c;
    return [x, y, z];
  };
  const leather = mats.cloth;
  lathe(foot, 'Shoe lining', leather, 32, 2, (a, t) => {
    const y = 1230 + 10.8 * max(0,cos(a));
    const [x,,z] = point(a, y);
    return [x * (.46 + .54 * t), y + 4 * (1 - t), z * (.46 + .54 * t), 0x221930];
  });
  lathe(foot, 'Shoe upper', leather, 32, 21, (a,t) => {
    const y = lerp(1230 + 10.8 * max(0, cos(a)), 1296, t);
    const highlight = bell(y, 1280, 5.6) * bell(a, -.36, .44);
    return [...point(a, y), mix(0x241b2b, 0x765761, .19 + .16 * sin(PI * t) + .51 * highlight)];
  }, {ink: .76, line: ink});
  const layers = [[1293,.2],[1295,1.6],[1296,1.6],[1298,.6],[1302,.1],[1309,.3],[1311,-.2]];
  lathe(foot, 'Sole', mats.cloth, 32, layers.length, (a,t,i,j) => {
    const [y, k] = layers[min(j,layers.length - 1)];
    const [x, , z] = point(a, y, k);
    const arch = smooth(y, 1299, 1310) * (5.2 * bell(z, 22, 16) + 2 * smooth(z, 72, 94));
    const m = j === layers.length ? .001 : 1;
    return [x * m, y - arch, z * m, j === 1 ? 0x543943 : 0x1c1823];
  }, {ink: .8, line: ink});
  for (const [y, k] of [[1231, .5],[1260, 1.5]]) {
    lathe(foot, 'Leather band', mats.cloth, 32, 4, (a,t) => {
      const height = y + (y < 1250 ? 10.6 * max(0,cos(a)) + t * 3.8 : 9.8 * t - 3.6 * cos(a));
      return [...point(a, height, k + .84 * sin(PI * t)), mix(0x271b2b, 0x60444b, .47 + .33 * sin(t * PI))];
    }, {ink: .53, line: ink});
  }
  line(foot, 'Toe seam', mats.cloth, Array.from({length: 19}, (_,i) => {
    const a = (i / 18 - .5) * 2.14;
    return point(a, 1270 + 14.1 * cos(a), 1);
  }), .73, 0x977073);
  oval(foot, 'Buckle', mats.metal, [27 * s, 1262, 17], [3.1, 6, 6], 0xc49569, {cols:10,rows:8});
  oval(foot, 'Buckle inset', mats.cloth, [29 * s, 1262, 17], [1.45, 4.15, 4.05], 0x382637, {cols:8,rows:7});
}

export function buildSkirt(root, mats) {
  const waist = joint(root, 'Waist', 0, 700, 0);
  skirt(waist.art);
  const lower = group(root, 'Legs and shoes');
  for (const s of [-1,1]) {
    legs(lower, mats, s);
    shoe(lower, mats, s);
  }
  return waist.pivot;
}
