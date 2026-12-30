import {batch, bell, cos, group, lathe, lerp, line, max, mix,
  sin, smooth, sweep} from './geometry.js';
import {armPath, legPoint, torsoPoint, trunk} from './form.js';

function hand(parent, mats, s) {
  const stroke = {ink: .59, line: 0x8d4751};
  const local = points => points.map(([x, ...rest]) => [s * x, ...rest]);
  sweep(parent, 'Palm', mats.skin, local([
    [183,716,12,7.9,7.8],[185.7,724,12,11.9,10.5],[188,741,13,14.7,10.3],
    [194,753,14,17.1,9.3],[197,763,14,16,7.6],[199,769,14,11.7,5.5],[199,772,14,1,1]
  ]), (a, t) => mix(0xffe8da, 0xe8958d, .18 + .14 * smooth(t, .53, 1)),
  {...stroke, cols: 16, rows: 15});
  const lengths = [29,33,30,23];
  for (let i = 0; i < 4; i++) {
    const x = 185.4 + 7.76 * i, y = 764 - (i === 3 ? 3 : 0);
    const spread = 1.6 + i * 2.36, length = lengths[i], w = i === 3 ? 3.52 : 4.05;
    sweep(parent, 'Finger', mats.skin, local([
      [x-1,754,14,2.8,3.8],[x,y,15,w + .46,5.1],
      [x + spread * .53, y + .43 * length,16,w,4.3],
      [x + spread * .87, y + .78 * length,13 - i * .75,w * .84,3.7],
      [x + spread, y + length,8.1 - i * 1.4,w * .66,3],[x + spread,y + length + 1.6,6.2 - i * 1.4,.08,.08]
    ]), (a, t) => mix(0xffe4d5, 0xf49e90, .22 + .38 * smooth(t, .56, 1) - .14 * cos(a)),
    {ink: .42, line: 0xb35f62, cols: 8, rows: 11});
  }
  sweep(parent, 'Thumb', mats.skin, local([
    [187,740,11,1.2,1.6],[182,746,10,6.6,6.2],[177,753,10,5.6,5.7],
    [174,763,9,5,5.2],[174,772,10,4.5,4.2],[176,776,10,.1,.1]
  ]), (a,t) => mix(0xffe4d4, 0xf19b8a, .45 * t * t), {...stroke, cols: 10, rows: 12});
}


function upperBody(parent, mats) {
  lathe(parent, 'Neck and shoulders', mats.skin, 64, 36, (a,t) => {
    const y = lerp(296,462,t);
    const shade = .80 * (1 - smooth(y - 5 * cos(4*a), 335,387)) + .09 * sin(a)**2;
    return [...torsoPoint(a,y), mix(0xffe5d6,0xe18a86,shade)];
  }, {ink:.62, line:0x854655});
  for (const s of [-1,1]) {
    const path = [[3,400,.04],[11,394.5,1],[19,393.3,.83],[29,390,.01]];
    line(parent, 'Clavicle', mats.skin, path.map(([x,y,k]) => {
      const a = Math.asin(s*x/trunk(y)[0]);
      return [...torsoPoint(a,y,null,.36), k];
    }), .63, 0xcc847b);
  }
}

// The fitted base has opaque sports panels. Outer garments can mask
// covered regions without duplicating the hands, head or skeleton.
function arms(parent,mats,s) {
  sweep(parent, 'Arm', mats.skin, armPath(s), (a,t,x,y) => {
    const inner = max(0,-sin(s*a));
    const shadow = .12 + .22 * inner + .27 * bell(y,555,16) * max(0,cos(a))
      + .15 * bell(y,564,21) + .09 * bell(y,704,24);
    return mix(0xffe8da, 0xe8958d, shadow);
  }, {cols:22,rows:45,ink:y=>.68*smooth(y,426,455),line:0x824555, scale:(a,t) =>
    1 + .019 * cos(2*a) * bell(t,.27,.13) + .031 * cos(a+.6*s) * bell(t,.62,.14)});
}

export function buildBody(parent,rig,mats) {
  const common = group(parent,'Anatomy');
  const collar = group(common,'Neck surface');
  upperBody(collar,mats);
  rig.bind(collar,rig.torsoWeights);
  const armsLayer = group(common,'Arms');
  const legsLayer = group(common,'Legs');
  for (const limb of rig.limbs) {
    const {s, handArt, armWeights, legWeights, label} = limb;
    hand(handArt,mats,s);
    batch(handArt);
    const arm = group(armsLayer,'Arm '+label);
    arms(arm,mats,s);
    rig.bind(arm,armWeights);
    const leg = group(legsLayer,'Leg '+label);
    lathe(leg, 'Calf and knee '+label, mats.skin, 30, 60, (a,t)=>{
      const y = lerp(824,1276,t);
      const k = bell(y,967,25) * (.27 + .20 * cos(a)**2);
      const shadow = .12 + k + .09 * sin(s*a) + .16 * bell(y,1220,23);
      return [...legPoint(s,a,y,4.5*smooth(y,1216,1240)*(1-smooth(y,1241,1256))),mix(0xffebdc,0xed9e98,shadow)];
    }, {ink:.68, line:0x884858});
    rig.bind(leg,legWeights);
  }
  const waist=group(common,"Waist");
  lathe(waist,"Waist",mats.skin,64,19,(a,t)=>{
    const y=lerp(560,660,t);
    return [...torsoPoint(a,y),mix(0xffe7d9,0xd48b87,.13+.42*(1-smooth(y-8*cos(a)**2,571,591))+.13*smooth(y,623,647)+.15*sin(a)**2)];
  },{ink:.61,line:0x884858});
  rig.bind(waist,rig.torsoWeights);
  return {arms:armsLayer,legs:legsLayer};
}
