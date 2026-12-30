import {abs, bell, canvas, cos, group, lathe, lerp, max, min, mix,
  paint, profile, rgb, sin, smooth, sqrt, texture} from './geometry.js';

import {leg,legPoint,trunk} from './form.js';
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
  const [pelvis] = trunk(745);
  // A high-waisted skirt follows the back of the cardigan before hanging
  // vertically. The front has more flare and can swing clear of the knees.
  const back = profile([[694, 74], [720, 87], [738, 93.2], [745, 96.6],
    [758, 99.7], [769, 100.4], [788, 99.1], [813, 96.9], [840, 96.6]]);
  const rows = [0,.12,.21,.26,.32,.36,.4,.46,.53,.68,.79,.9,1,1.08,1.15];
  lathe(parent, 'Box pleats', trim, pleats * 10, rows.length - 1, (a,t,i,j) => {
    const v = min(1, rows[j]), f = (i + 5) % 10;
    const fold = [-.93,-.29,.32,.51,.64,.72,.81,.89,1,.87][f];
    const depth = (2.6 + 2.3 * v) * fold;
    const [width,d] = shape(v);
    const w = width + (pelvis - 104.1) * (1 - .33*v);
    const underside = rows[j] > 1;
    const k = j === rows.length - 1 ? .02 : underside ? .934 : 1;
    const x = k * (w + depth) * sin(a);
    const y = 694 + v * (119 + 21 * cos(a) ** 2 + 3.3 * sin(3 * a + .42)
      + fold * 1.5 + 2.5 * sin(a)) - (k < .1 ? 52 : underside ? 3.2 : 0);
    const ease = smooth(-cos(a), -.4, .94);
    const side=cos(a)>0 ? 1 : -1;
    const rest = d * cos(a) - 3.6 - ease * (back(y)[0] - d - 3.6);
    // Fit the inside return of the pleat outside the moving thigh. A
    // smooth maximum avoids a ridge where the panel becomes free-hanging.
    const [cx,cz,rx,rz]=leg(y);
    const distance=(abs(x)-cx)/(rx+6);
    const needed = side*cz+(rz+8)*sqrt(max(0,1-distance*distance))-side*rest;
    const clearance=.5*(needed+sqrt(needed*needed+14))*
      smooth(y,743,783)*(1-smooth(abs(distance),.83,1));
    const z=k*(rest+depth*cos(a)+side*clearance);
    const c = rgb(0xffffff);
    const shade = [.51,.68,.87,.99,1,1,1,1,.99,.8][f];
    c.multiplyScalar(underside ? .18 : shade * (.57 + .43 * smooth(v, .21, .48)));
    return [x, y, z, c, .5, v];
  }, {ink: .77, line: ink});
}

function legs(parent, mats, s) {
  const edge = a => 881 + 8.1 * cos(a) ** 2 - s * sin(a) * 1.5;
  lathe(parent, 'Leg', mats.skin, 28, 16, (a,t) => {
    // The upper section is fully covered by the opaque lined yoke.
    const y = lerp(789, edge(a), t);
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

export function buildSkirt(parent,rig,mats) {
  const lower = group(parent,'Pleats');
  skirt(lower);
  rig.bind(lower,rig.skirtWeights);
  for (const limb of rig.limbs) {
    const leg = group(parent,'Stocking '+limb.label);
    legs(leg,mats,limb.s);
    rig.bind(leg,limb.legWeights);
  }
}
