import {abs, bell, canvas, clamp, cos, group, lathe, lerp, line, max, min, mix,
  paint, PI, sin, smooth, spline, sweep, tau, texture} from './geometry.js';

const deg = PI / 180;
const ink = 0x1f1a35;
// Pigment belongs to the vertices. Browser canvases are used only for
// subtle variations of brightness. No canvas pixel readback or dye pass
// is needed, and every texture coordinate is inside its own tile.
const colours = {
  crown:[[0,0x444465],[.23,0x515074],[.43,0x504d72],[.62,0x363451],[.79,0x4b405f],[1,0x765b70]],
  side:[[0,0x434264],[.21,0x575278],[.4,0x433f61],[.59,0x5a485e],[.74,0x494869],[1,0x797895]],
  tail:[[0,0x46446a],[.13,0x5e5b88],[.33,0x48476d],[.56,0x595987],
    [.73,0x7777ac],[.9,0xa290c9],[1,0xbdb1e2]],
  inner:[[0,0x494875],[.28,0x5e619c],[.52,0x777fc2],[.7,0x8aa6ec],
    [.85,0xa4b2f4],[1,0xc5cafe]]
};
function pigment(type,t,light=1) {
  const keys=colours[type];
  let j=1;
  while (j<keys.length-1 && t>keys[j][0]) j++;
  const [l,a]=keys[j-1], [r,b]=keys[j];
  const c=mix(a,b,clamp((t-l)/(r-l),0,1));
  // Allow headroom for bright tips without exceeding glTF COLOR_0.
  return c.multiplyScalar(min(1.86*light,1/max(c.r,c.g,c.b)));
}

function hairMap(type) {
  const tail=type==='tail', side=type==='side';
  const image=canvas(256,512), ctx=image.getContext('2d');
  ctx.scale(1,2/3);
  ctx.fillStyle='#c1c1c1';
  ctx.fillRect(0,0,256,768);
  function shape(color,path) {
    ctx.fillStyle=color;
    ctx.fill(new Path2D(path));
  }
  // The broad lock turns first. Finer lines sit above it and taper out.
  shape('#41414159','M0 0H35Q4 323 41 768H0Z M256 0H208Q259 386 221 768H256Z');
  shape('#29292939','M72 0Q43 232 86 532Q57 196 99 0Z M192 152Q234 520 181 768H207Q235 487 192 152Z');
  shape('#ffffff47','M144 0Q183 194 159 438Q158 190 112 0Z M62 358Q90 574 89 768H108Q96 535 62 358Z');
  const shine=(y,h)=>{
    ctx.save();
    ctx.translate(0,y);
    ctx.scale(1,h);
    shape('#ffffffa0','M5 -28L40 -12L49 -38Q67 -5 85 -21L92 1L102 -14Q157 4 181 -30L184 -2L202 -24L210 -8Q233 -6 250 -42L226 30L220 12Q202 40 178 23L180 56L162 28Q140 53 102 30L90 62L80 21L59 36L44 12L33 38Z');
    shape('#ffffffd0','M51 -16L71 -9L64 21Z M188 -2Q217 -7 218 -14L201 12L191 19Z M99 0L111 4L107 13L95 6Z');
    ctx.restore();
  };
  if (tail) {
    shine(112,1.19);
    shine(568,.81);
    shape('#ffffff60','M112 320Q135 514 113 736L152 699Q169 531 112 320Z');
    shape('#ffffff89','M54 277Q94 459 72 660L82 640Q106 419 54 277Z');
    shape('#49494958','M144 126Q194 283 152 568Q215 235 144 126Z');
  } else if (side) {
    shine(157,.87);
    shine(499,.41);
  } else {
    shine(292,1.27);
  }
  for (let i=1;i<23;i++) {
    const x=4+i*10.7, y=(i*113)%408;
    ctx.strokeStyle=i%3===0?'#ffffff51':'#22222226';
    ctx.lineWidth=.72+i%3;
    ctx.beginPath();
    ctx.moveTo(x-4,y);
    ctx.quadraticCurveTo(x+19*sin(i),y+133,x,y+321);
    ctx.stroke();
  }
  return texture(image);
}

const scalp = (azimuth, polar, lift = 0) => [
  (85.2 + lift) * sin(polar) * sin(azimuth),
  243.5 - (96.6 + lift) * cos(polar),
  -5.5 + (88.7 + lift) * sin(polar) * cos(azimuth)
];
const hairT = (x, y, z) => clamp((y - 146 + .0037 * x * x) / 152, 0, z > 30 ? .93 : .63);

// Unwrap the crown at the forehead, under the fringe. Stroke each side
// separately from the natural part into the corresponding ponytail tie.
function crownMap() {
  const image=canvas(1024,512), ctx=image.getContext('2d');
  ctx.fillStyle='#bcbcbc';
  ctx.fillRect(0,0,1024,512);
  ctx.translate(512,0);
  ctx.scale(512/PI,512/PI);
  function brush(x,y,ax,ay,bx,by,tx,ty,width,colour) {
    ctx.beginPath();
    ctx.moveTo(x,y);
    ctx.bezierCurveTo(ax,ay,bx,by,tx,ty);
    ctx.bezierCurveTo(bx,by+width*.7,ax,ay+width,x,y);
    ctx.fillStyle=colour;
    ctx.fill();
  }
  for (const s of [-1,1]) {
    ctx.save();
    ctx.scale(s,1);
    // Swept locks meet at staggered heights rather than mirroring each
    // other at the centre part. The width tapers into each elastic.
    for (let i=0;i<23;i++) {
      const phase=i*4.72+s*1.3;
      const y=.04+i*.135+.021*sin(phase)+.023*s;
      const x=s*(.039*sin(y*5.5)-.022*cos(y*11))-.032+.034*cos(phase);
      const tx=1.24+.047*cos(phase);
      const ty=1.197+.123*(y-1.2);
      const ax=.38+.13*sin(phase), bx=.96+.12*cos(phase);
      const ay=y+.13*sin(3.2*y)+.047*cos(phase);
      const by=lerp(y,ty,.62)+.072*sin(phase*.72);
      const path=(dy,w,c) => brush(x,y+dy,ax,ay+dy,bx,by+dy*.46,tx,ty,w,c);
      path(0,.077+.047*cos(phase),'#3a3a3a3a');
      path(-.008,.017,'#14141461');
      path(-.029,-.052-.028*sin(phase),'#ffffff44');
      path(.043,.005,'#30303042');
      if (i%3===0) path(-.046,-.012,'#ffffff60');
    }
    // Individual locks turn towards the temple rather than ending in a
    // horizontal band. A few broken highlights bridge the two directions.
    for (let i=0;i<29;i++) {
      const a=1.13+.081*i;
      const x=lerp(1.067,a,.5);
      const b=1.36+.58*bell(a,1.21,.48);
      const path=(d,w,c)=>brush(x,.014,a-.34+d,.26,a+.29+d,1.04,a,b,w,c);
      path(0,.114,'#38383832');
      path(.038,-.077,'#ffffff46');
      path(.061,.019,'#2727273e');
    }
    for(let i=0;i<21;i++){
      const x=.02+.082*i, y=.96+.082*sin(x*4.7)+.02*sin(7*i+s);
      const h=.058+.048*cos(i*4.4);
      brush(x-.02,y,x+.042,y-.057,x+.16,y+.08,x+.21,y+.067,h,'#ffffff99');
      brush(x+.015,y+.075,x+.065,y+.045,x+.18,y+.092,x+.19,y+.11,h*.34,'#ffffff75');
    }
    ctx.restore();
  }
  return texture(image);
}

function cap(parent) {
  const material=paint('Swept crown',crownMap(),'hair');
  lathe(parent,'Crown',material,112,47,(r,t)=>{
    const a=r+(r<0 ? PI:-PI);
    const angle=abs(a);
    const end=76+7*smooth(angle,.2,.69)+26*smooth(angle,.56,1.23)
      -8*bell(angle,1.52,.25)+45*smooth(angle,1.42,2.22)+18*smooth(angle,2.19,PI);
    const b=end*deg*min(t/.93,1);
    const fold=smooth(t,.93,1);
    const sweep=sin(7*a+1.56*b+.8*sin(3*a));
    const channel=(.56*sweep*sweep+.21*sin(13*b+3*a))*sin(b);
    const [x,y,z]=scalp(a,b,channel-.68-22*fold);
    const tint=1-.18*smooth(b,1.5,2.84)-.3*fold-.07*sweep*sweep;
    const v=lerp(min(.65,hairT(x,y,z)),min(.71,b*.346),smooth(angle,1.45,2.1));
    return [x,y,z,pigment('crown',v,tint),.5-r/tau,b/PI];
  },{ink:.74,line:ink});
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
      const tint = 1.02 - .07 * smooth(t, .76, 1) - .27 * abs(sin(a)) ** 4 + .025 * cos(k);
      const v=clamp(hairT(x,y,z) + .02*sin(k*11.2),0,1);
      return [x,y,z,pigment('crown',v,tint),.5+.5*sin(a),v];
    }, {ink: wispy ? .24 : .54, line: ink});
  });
}

function lock(parent, name, material, s, path, gain = 1, opts = {}) {
  const points = path.map(([x,y,z,w,d,twist=0]) => {
    // Keep the elastic fixed. The two bundles part into slightly
    // different arcs as they reach the shoulder and turn in at the tip.
    const spread = material.userData.tail ? smooth(y,286,502) : 0;
    return [s*x + 4.4*spread*sin(y*.023), y+s*3.1*spread,
      z+s*5.6*spread, w, d, s*twist+.17*spread];
  });
  const colour = (a, t) => {
    const shade = gain * (.96 + .085 * cos(3 * a + t * 3) - .16 * sin(a) ** 8);
    return pigment(material.userData.tail ? (opts.cool ? 'inner' : 'tail') : 'side',t,shade);
  };
  sweep(parent, name, material, points, colour, {
    cols: 12, rows: (path.length - 1) * 3, ink: .61, line: ink,
    uv: (a, t) => [.5 + .5*sin(a),t], ...opts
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
  const art = group(parent, 'Tail ' + (s < 0 ? 'R' : 'L'));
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
    [94,238,-28,1,1],[99,290,-29,4,3],[107,349,-44,6.3,5],
    [121,404,-56,8.9,6],[131,436,-55,7,5],[137,469,-51,4.3,3],
    [130,494,-39,2.2,1.4],[119,514,-31,.09,.05]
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
  // Two tapering, loosely swept fibres leave the outer silhouette at
  // different heights. They share their bundle's skin weights.
  lock(art, 'Loose curl', mats.tail, s, [
    [132,371,-74,.2,.15],[151,400,-67,2.5,2.2],[166,430,-58,2.9,2.3],
    [174,467,-44,2.1,1.5],[169,496,-37,1.4,1],[155,514,-30,.07,.04]
  ],1.1,{cols:8,rows:18,ink:.34});
  lock(art, 'Taper',mats.tail,s,[
    [94,273,-37,.2,.16],[95,320,-47,2,1.3],[107,374,-65,2.4,1.4],
    [116,402,-77,1.5,.9],[121,439,-80,.08,.06]
  ],1.03,{cols:8,rows:16,ink:.28});
  // Thin velvet bands sit around the root, with a silver thread inlay.
  const band = (x, k) => [x * s, 207 - (x - 80) * .14, -37 - (x - 80) * .2, k, k + 1.8];
  sweep(art, 'Hair tie', mats.metal, [band(71, 10), band(74, 16.8), band(79, 18.25),
    band(84, 18.1), band(86, 13)], 0x37304f, {cols: 22, rows: 10, ink: .46});
  sweep(art, 'Silver thread', mats.metal, [band(79, 17.9),band(80.1, 18.9),band(81, 17.9)],
    0xb6a5ce, {rows: 5, cols: 22});
  return art;
}

export function buildHair(parent, mats) {
  const crown = paint('Midnight hair', hairMap('cap'), 'hair');
  const side = paint('Temple hair', hairMap('side'), 'hair');
  const tail = paint('Violet gradient', hairMap('tail'), 'hair');
  tail.userData.tail = true;
  cap(parent);
  bangs(parent, crown);
  const ties = [];
  for (const s of [-1, 1]) {
    temple(parent, side, s);
    clips(parent, mats.metal, s);
    ties.push(pony(parent, {tail, metal: mats.metal}, s));
  }
  return ties;
}
