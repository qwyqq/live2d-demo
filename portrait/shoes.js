import {batch, bell, canvas, cos, group, lathe, lerp, line, max, min, mix, oval, PI,
  paint, profile, sin, smooth, texture} from './geometry.js';
import {step} from './form.js';

const ink = 0x16152b;
const shoeProfile = profile([
  // height, width, back, toe
  [1230,20.1,-27,25], [1234.4,22,-28.4,28.6], [1248,23.7,-28.8,33],
  [1261,25,-30,47], [1271,27.7,-30,67.2], [1275,28.5,-30,79.9],
  [1283,29,-30.6,90.7], [1294,29,-30.7,94],
  [1298,30.7,-32.1,95.3], [1307,30,-31.8,95.2], [1312,27,-31.2,92.2]
]);

const trainerProfile = profile([
  [1240,19.3,-24.8,24.7], [1246,20.4,-25,26.6], [1257,21.9,-26.5,36.2],
  [1269,24.6,-27.5,52.6], [1277,25.6,-27.4,65.8], [1284,26.9,-27.8,80],
  [1291,27,-28,87.5], [1299,27.1,-28,90.5], [1302,28.1,-29.3,91],
  [1309,27.4,-28.7,90.7], [1312,25.9,-27.5,89.2]
]);

function solePaint() {
  const img = canvas(256,512), ctx=img.getContext('2d');
  ctx.fillStyle='#1f1b2e';
  ctx.fillRect(0,0,256,512);
  ctx.lineCap='round';
  for (let i=0;i<23;i++) {
    const y=14+21*i;
    ctx.beginPath();
    ctx.moveTo(14,y-12);
    ctx.lineTo(128,y+11);
    ctx.lineTo(242,y-12);
    ctx.strokeStyle='#121122';
    ctx.lineWidth=12;
    ctx.stroke();
    ctx.strokeStyle='#3d3749';
    ctx.lineWidth=5;
    ctx.stroke();
  }
  ctx.fillStyle='#161527';
  ctx.fillRect(122,0,12,512);
  return paint('Herringbone tread',texture(img));
}

export function shoe(parent, mats, s, sport) {
  const [dx,dz] = step(s, 1300);
  const foot = group(parent, (sport ? 'Aqua shoe ' : 'Loafer ') + (s < 0 ? 'R' : 'L'), s * 42.4 + dx, 0, dz);
  foot.rotation.y = s * (s > 0 ? .16 : .087);
  const profileAt = sport ? trainerProfile : shoeProfile;
  const opening = a => sport ? 1248 + 12.4 * max(0,cos(a)) - 6.3*max(0,-cos(a))**4
    : 1230 + 10.8 * max(0,cos(a));
  const point = (a,y,k = 0) => {
    const [w, back, toe] = profileAt(y);
    const c = cos(a);
    const x = (w + k) * sin(a) * (.97 + .115 * c + .37 * c * c);
    const z = (toe + back) * .5 + ((toe - back) * .5 + k) * c;
    return [x, y, z];
  };
  const leather = mats.cloth;
  lathe(foot, 'Shoe lining', leather, 32, 2, (a, t) => {
    const y = opening(a);
    const [x,,z] = point(a, y);
    return [x * (.46 + .54 * t), y + 4 * (1 - t), z * (.46 + .54 * t), 0x221930];
  });
  lathe(foot, 'Shoe upper', leather, 32, 21, (a,t) => {
    const y = lerp(opening(a), sport ? 1301 : 1296, t);
    const highlight = bell(y, 1280, 5.6) * bell(a, -.36, .44);
    if (sport) {
      const arc= .48+.22*cos(a)-.14*sin(a*s*2);
      const shade=.38+.49*bell(t,arc,.28);
      const c=mix(0xafb4ec,0xfaffff,shade);
      c.lerp(mix(0x9383cd,0xb1dcff,smooth(t,arc-.24,arc+.18)),
        smooth(t,arc-.14,arc+.06)*(1-smooth(t,arc+.09,arc+.18)));
      c.lerp(mix(0x5c58a1,0xaba6ff, .29+.36*sin(t*PI)), smooth(-cos(a),.59,.87));
      return [...point(a,y),c];
    }
    return [...point(a, y), mix(0x241b2b, 0x765761, .19 + .16 * sin(PI * t) + .51 * highlight)];
  }, {ink: .76, line: ink});
  const layers = sport ? [[1299,.2],[1300,1.1],[1302,.8],[1304,.6],[1306,.4],[1309,.2],[1311,-.2]]
    : [[1293,.2],[1295,1.6],[1296,1.6],[1298,.6],[1302,.1],[1309,.3],[1311,-.2]];
  lathe(foot, 'Sole', mats.cloth, 32, layers.length-1, (a,t,i,j) => {
    const [y, k] = layers[min(j,layers.length - 1)];
    const [x, , z] = point(a, y, k);
    const arch = smooth(y, 1299, 1310) * (5.2 * bell(z, 22, 16) + 2 * smooth(z, 72, 94));
    return [x, y - arch, z, sport ? (j<5 ? 0xf9f7ff : 0x575c9a) : j === 1 ? 0x543943 : 0x1c1823];
  }, {ink: .8, line: ink});
  mats.tread ??= solePaint();
  lathe(foot, 'Tread', mats.tread, 32, 3, (a,t) => {
    const [x,,z] = point(a,1311,-.2);
    const px=x*(1-t), pz=27+(z-27)*(1-t);
    const y=1311-(5.2*bell(z,22,16)+2*smooth(z,72,94))*(1-t)-2.5*t;
    return [px,y,pz,0xffffff,.5+px/66,(pz+33)/132];
  });
  if (sport) {
    lathe(foot,'Ankle binding',leather,32,5,(a,t) => {
      const y=opening(a)-.8+5.2*t;
      return [...point(a,y,.84),mix(0x494c8a,0xa69fe4,.64*sin(PI*t))];
    });
    // A single, tapered elastic strap crosses the instep.
    for (const sign of [-1,1]) {
      line(foot,'Instep strap',leather,Array.from({length:15},(_,i)=>{
        const a=(i-7)*.145;
        return [...point(a,1272+sign*8.2*sin(1.4*a),.85+(sign>0?.9:0)),.74+.26*cos(a)];
      }),1.75,sign>0?0x827dce:0x9adbf5,{rows:17,cols:6});
    }
    batch(foot);
    return;
  }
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
  batch(foot);
}
