import {bell, canvas, cos, group, lathe, max, min, mix, paint, sin,
  smooth, sweep, tau, texture} from './geometry.js';
import {armPath} from './form.js';
const ink = 0x1e1a30;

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

function sleeve(parent, mats, s) {
  const path = armPath(s, [
    [-.2,-.2,-2],[3,3,-2],[4,4.6,-2],[4,5.5],[6.1,7.1],[7.1,8.2],
    [10.6,10.5],[13.5,12.6],[14.8,15.3],[11.9,12.4],[12.9,12.6],
    [18.2,16.2],[21,18.8],[17.9,16.7],[10.8,11],[7.2,5.9],[-10.5,-10.3]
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
}

function cuff(parent,mats,s) {
  // The cuff folds back over its lining. Keep the section perpendicular
  // to the wrist even where the inner rows reverse direction.
  const rings=[
    [688,18.9,17,.1],[690.5,22.5,21,.6],[694,24.6,23.6,.86],
    [705,24.1,23.6,1],[716,24.2,23.5,.91],[719.8,24.4,23.3,.82],
    [721.9,23.1,22.1,.66],[722.5,20,19,.51],[722,17.3,16,.26],
    [720,15.4,14.3,.09],[715,13.9,12.8,.01],[710,5,4.8,0]
  ];
  lathe(parent,'Ribbed cuff',mats.cloth,64,rings.length-1,(a,t,i,j)=>{
    const [y,w,d,gain]=rings[j];
    const rib=cos(32*a);
    const r=1+.016*gain*rib;
    const u=w*r*sin(a);
    return [s*(186+.325*(y-727))+.951*u,y-s*.309*u,12+d*r*cos(a),
      mix(0x231f36,0x504a66,gain*(.52+.17*rib))];
  },{ink:.63,line:ink});
}

export function buildSleeves(parent,rig,mats) {
  for (const limb of rig.limbs) {
    const layer = group(parent,'Sleeve '+limb.label);
    sleeve(layer,mats,limb.s);
    const weights = new Map(layer.children.map(part=>[part,limb.armWeights]));
    const start=layer.children.length;
    cuff(layer,mats,limb.s);
    for (const part of layer.children.slice(start)) weights.set(part,()=>[[limb.wrist,1]]);
    rig.bind(layer,weights);
  }
}
