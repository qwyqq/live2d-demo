// All dimensions share the reference artwork's coordinate system. These
// landmarks and body sections are independent of any particular outfit.
import {abs, bell, cos, lerp, max, PI, pow, profile, sin, smooth} from './geometry.js';

export const landmarks = {
  hips:[0,700,-14], spine:[0,594,1], chest:[0,479,-3],
  neck:[0,360,0], head:[0,311,0],
  clavicle:[26,386,0], shoulder:[94,423,-3], elbow:[134,563,0], wrist:[186,727,12],
  thigh:[51,739,-18], knee:[43,969,7], ankle:[43,1217,-6]
};

// Height, half width, lateral plane, front and back. The shoulder girdle
// tapers into the rib cage. The lumbar spine moves forward above the pelvis.
export const trunk = profile([
  [296,15,-2,14,-18], [311,22.7,-1,21,-23], [336,23,0,22,-22],
  [355,23.8,0,22.8,-24.7], [363,29,0,25,-27.2], [370,47,0,28.8,-31],
  [382,76,-.8,35.4,-38], [394,93,-2,40.7,-45.2],
  [413,101.5,-2.4,49.7,-52.5], [438,96,-2.1,62.6,-56.8],
  [458,97.1,-1.8,72,-58.2], [474,99.2,-1.5,77.2,-57.9],
  [489,99.5,-1.4,79.1,-56.7], [504,96.9,-1.6,77.9,-53.4],
  [518,89.2,-1.6,73.2,-49.5], [539,76.4,.4,61.6,-42.2],
  [555,70,1.6,52,-37], [571,67.5,2.4,46.2,-33.8],
  [590,68.7,2.8,45,-33.7], [611,74.1,1,48.3,-40.3],
  [636,85.5,-2,52.4,-50.9], [660,96.9,-6.7,55.9,-65.3],
  [681,102.3,-10,56,-78], [696,104.5,-12.8,55.6,-85.2],
  [708,105.6,-14.3,54.5,-88.1], [723,107.8,-15.8,56,-91.8],
  [748,110.0,-16.7,58.5,-93.5], [764,109.0,-17.5,57,-92.3],
  [779,104.3,-18,52,-85], [792,95.7,-18,43,-69], [803,71,-17,29,-51],
  [811,42,-14,13,-34], [814,1,-12,-11,-13]
]);

// The surface normal changes gradually from the clavicle through the
// anterior and side planes of the rib cage.
const drape = profile([
  // height, lateral centre, breadth, forward arc, side arc
  [381, 56, 38, 0, 0], [405, 55, 37, 1.45, .6],
  [422, 54, 38, 4.7, 1.9], [444, 51, 37, 10.3, 4.5],
  [464, 48, 36, 15.6, 6.9], [488, 47, 35.2, 18.1, 8.2],
  [505, 46, 35, 16.6, 7.3], [518, 45, 35, 12.7, 5.2],
  [534, 44, 35, 5.2, 1.6], [547, 43, 35, 1.2, .38], [555, 42, 36, 0, 0]
]);

export function section(y, ease) {
  const values = trunk(y);
  if (ease) {
    const [width, front, back] = ease(y);
    values[0] += width;
    values[2] += front;
    values[3] -= back;
  }
  return values;
}

export function torsoPoint(a, y, ease, offset = 0) {
  const [half, side, front, back] = section(y, ease);
  const c = cos(a), s = sin(a);
  const x = half * s;
  const round = pow(abs(c), .98 - .2 * smooth(y,385,445)
    + (c < 0 ? .13 * smooth(y,588,712) : 0));
  let z = lerp(side, c > 0 ? front : back, round);
  if (c > 0 && y > 381 && y < 555) {
    const [reach, width, lift, armhole] = drape(y);
    const panel = bell(x, reach, width) + bell(x, -reach, width);
    const sidePanel = bell(abs(a), .94 + .0007 * (y - 469), .31);
    z += (lift * panel + armhole * sidePanel) * smooth(c, .01, .56);
  }
  if (c < 0) z += 2 * bell(abs(a), PI, .25) * bell(y,518,90);
  return [x + s * offset, y, z + c * offset];
}

// A centre line and elliptical cross-sections pass through the deltoid,
// upper arm, elbow, forearm and wrist. A sleeve adds its own ease and folds.
const armSections = [
  [87,394,-2,.3,.3], [91,399,-2.8,11,10], [94,410,-3,19.5,21],
  [97,427,-3.8,24,26], [107,459,-4,24.3,25.9], [116,499,-4,22.7,24.6],
  [127,535,-3,18.6,20.5], [130,555,-2,17.7,19.4], [134,566,0,17.2,18.2],
  [138,579,2,18.1,19.6], [147,611,5,19.4,20.4], [160,643,8,17.3,18.8],
  [169,671,10,14.5,15.8], [171,685,11,13.1,14.3], [174,697,11,12.2,13],
  [179,706,11.6,11.8,12.1], [182,714,12,11.5,11.3], [185,724,12,11.7,10.2]
];
export function armPath(side, allowance) {
  return armSections.slice(0, allowance?.length).map(([x,y,z,w,d], i) => {
    const [dw,dd,dy=0] = allowance ? allowance[i] : [0,0];
    return [side*x, y + dy, z, max(.1,w+dw), max(.1,d+dd)];
  });
}

export const leg = profile([
  // height, distance from centre, fore/aft, width, depth
  [755,53.6,-20,53.1,73.7], [776,54.7,-19.2,52.1,70.8],
  [803,55.4,-16,50.7,62.4], [831,54.6,-9.6,47.8,53.1],
  [855,52.7,-5.3,43.9,47.3], [887,50.3,1.1,37.5,39.2],
  [920,47,6.1,33.6,35.4], [950,43,7.2,31.1,32.8],
  [972,43.3,6.9,30.1,31.3], [992,46,1.4,29,29.3],
  [1028,50,-5.8,30.8,32.7], [1061,51,-11.6,30.4,32.1],
  [1112,49,-12.6,25,26.5], [1162,46,-10.3,19.6,21.6],
  [1205,43.5,-6.8,16.5,18.8], [1223,43,-5.7,18.6,21],
  [1243,42.3,-.4,18.8,22.4], [1268,42,10.4,21.3,30.8], [1282,42,16,19,28]
]);

export function step(s, y) {
  // A small weight shift and stagger keep the feet from looking cloned.
  const t = smooth(y, 824, 1244);
  return s > 0 ? [4.4 * t, -14 * t] : [-1.6 * t, 6 * t];
}

export function legPoint(s, a, y, expand = 0) {
  const [x,z,w,d] = leg(y);
  const [dx,dz] = step(s,y);
  expand -= 5.3 * smooth(y, 1216, 1240);
  const knee = bell(y, 962, 17) * max(0, cos(a)) ** 5;
  return [s * x + dx + (w + expand) * sin(a), y, z + dz + (d + expand) * cos(a) + 2.1 * knee];
}
