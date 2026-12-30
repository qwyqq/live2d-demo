// Both pieces follow the same sections as the cardigan and skirt. Hem
// heights vary around the body, so the bindings follow the seams in 3D.
import {abs, bell, canvas, cos, grid, group, lathe, lerp, line, max, min, mix,
  paint, PI, profile, rgb, sin, smooth, tau, texture} from './geometry.js';
import {legPoint, torsoPoint, trunk} from './form.js';

const navy = 0x34305d;
const topEase = profile([[354,1.2,1.1,1],[385,1.9,2.3,2],[440,2.6,3.1,2.4],
  [494,2.5,3.8,2.3],[530,2.2,3.3,2.4],[561,2.45,2.9,2.4],[620,2.2,2.4,2]]);
const neckline = a => 366 + 36 * max(0,cos(a)) ** 4 + 10 * max(0,-cos(a)) ** 5;
const hem = a => 573 + 9*cos(a)**2 + 2.1*cos(a);
const waist = a => 633 + 13 * max(0,cos(a))**4 - 4*sin(a)**2;
const thigh = a => 857 - 10 * sin(a) - 4 * sin(a)**4;
const box = [351,590];

function gradient(ctx,height,stops) {
  const grad=ctx.createLinearGradient(0,0,0,height);
  for (const [p,c] of stops) grad.addColorStop(p,c);
  return grad;
}

function fabric(width,height,stops) {
  const img=canvas(width,height), ctx=img.getContext('2d');
  ctx.fillStyle=gradient(ctx,height,stops);
  ctx.fillRect(0,0,width,height);
  const fill=(c,path) => {
    ctx.fillStyle=c;
    ctx.fill(new Path2D(path));
  };
  return {img,ctx,fill};
}

// The little orbit and its two stars are stitched into the fabric, with
// the same colours as the two clips at the temples.
function emblem(ctx,fill,x,y,w,h,light) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(w,h);
  const spark='M0 -16L4 -4L15 0L4 3L0 16L-4 3L-15 0L-4 -4Z';
  fill(light?'#e1faff':'#574d96',spark);
  fill(light?'#cac2ff':'#8174c8','M-24 10Q-21 18 17 1Q-22 26 -24 10Z M16 -17L18 -12L23 -11L18 -10L16 -5L15 -10L10 -11L15 -12Z');
  ctx.scale(.46,.46);
  fill(light?'#fffaf3':'#aeebfd',spark);
  ctx.restore();
}

function panels() {
  const {img,ctx,fill}=fabric(1024,768,[[0,'#9aa5ec'],[.24,'#d7eeff'],
    [.42,'#fcfaff'],[.62,'#f5f5ff'],[.83,'#b9c5f6'],[1,'#e9edff']]);
  const side=gradient(ctx,768,[[0,'#8278cf'],[.4,'#9391df'],[.7,'#625fa6'],[1,'#38375f']]);
  const inset=gradient(ctx,768,[[0,'#e1d8ff'],[.6,'#9ee6fa'],[1,'#88a4ec']]);
  ctx.translate(512,0);
  for (const s of [-1,1]) {
    ctx.save();
    ctx.scale(s,1);
    // A single curved seam sweeps around the armhole and continues down
    // the side. The light centre narrows gradually into the waistband.
    fill(side,'M118 0C93 180 173 261 160 395S71 557 82 768H405Q379 543 367 393Q365 208 412 0Z');
    fill('#48477e','M175 310C220 514 121 514 121 768H290Q316 466 307 352Q293 581 245 701Q184 610 175 310Z');
    fill(inset,'M132 53Q91 169 161 332Q201 392 106 660Q196 531 178 353Q132 176 132 53Z');
    fill('#fcfaff','M178 395Q151 477 120 520Q141 477 178 395Z');
    fill('#b0adeb','M136 348Q126 453 72 549Q119 497 136 348Z');
    fill('#f6fbff','M380 181Q309 336 360 558Q346 390 380 181Z');
    fill(inset,'M409 76Q377 263 391 404Q400 480 472 615Q394 399 409 76Z');
    fill('#bbb9f4','M493 0Q442 120 410 315Q473 186 512 170V0Z');
    ctx.restore();
  }
  emblem(ctx,fill,65,291,1.3,2.17,false);
  return texture(img);
}

function swimTop(parent, mats) {
  const fabric = paint('Pearl and periwinkle',panels(),'knit');
  const at = (a,y,d=0) => torsoPoint(a,y,topEase,d);
  // A connected shoulder yoke runs across the top and around both arms.
  // The upper and lower edges of each opening use the same samples as its
  // rolled binding, even at the narrowest part of the strap.
  const cols=96, yoke=11, half=10;
  function opening(i) {
    const u=(abs(i-cols/2)-cols/4)/half;
    const r=Math.sqrt(max(0,1-u*u));
    return [411-31*r,411+42*r+3*smooth(abs(u),1,1.22)];
  }
  lathe(parent,'Swim top',fabric,cols,46,(a,t,i,j)=>{
    const [upper,lower]=opening(i);
    const y=j<=yoke ? lerp(neckline(a),upper,j/yoke)
      : lerp(lower,hem(a),(j-yoke-1)/(45-yoke));
    const shadow = .17*bell(y,neckline(a)+6,5)+.18*bell(y,hem(a)-18,5)+.13*bell(y,540,35);
    return [...at(a,y),rgb(0xffffff).multiplyScalar(1-shadow),.5+a/tau,(y-box[0])/(box[1]-box[0])];
  },{ink:.6,line:navy,omit:(i,j)=>j===yoke && abs(abs(i+.5-cols/2)-cols/4)<half});
  lathe(parent,'Swim binding',mats.cloth,cols,7,(a,t) => {
    const y=neckline(a)-.94 + (5.9 - 2.4*sin(a)**4)*t;
    return [...at(a,y,.5 + .89*sin(t*PI)),mix(0x373969,0xb3d7ff,.12+.81*bell(t,.71,.14))];
  },{ink:.43,line:navy});
  for (const centre of [cols/4,3*cols/4]) {
    const edge=Array.from({length:4*half+1},(_,k)=>{
      const i=centre+half-abs(2*half-k);
      return at(tau*(i/cols-.5),opening(i)[k>2*half ? 1 : 0],.8);
    });
    line(parent,'Armhole piping',mats.cloth,edge,2.17,0x605f9f,{rows:68,cols:7});
  }
  lathe(parent,'Swim top band',mats.cloth,88,10,(a,t) => {
    const y=hem(a)-18+18.7*t;
    const c=mix(0x4e508c,0xb8b3ff,.18+.49*bell(t,.43,.24));
    c.lerp(rgb(0xd7f9ff),.88*bell(t,.8,.067));
    return [...at(a,y,.55 + .75*sin(PI*t)),c];
  },{ink:.52,line:navy});
  lathe(parent,'Top lining',mats.cloth,72,1,(a,t) => {
    const [x,y,z]=at(a,hem(a)+.14,.4);
    return [x*(1-.11*t),y-.58*t,z*(1-.13*t),navy];
  });
}

// Map both halves of the pelvis into two independent thigh tubes. The two
// surfaces share their inner vertices until the legs actually diverge.
function shortPoint(s,u,y,front,offset=0) {
  const angle = PI/2 * u;
  const a = s * (front ? angle : PI - angle);
  const b = s * (front ? 2*angle-PI/2 : 1.5*PI-2*angle);
  const hipY=min(763,y), legY=max(755,y);
  const [x,,z] = torsoPoint(a,hipY,null,2.3+offset);
  if (y<=721) return [x,y,z];
  const [lx,,lz]=legPoint(s,b,legY,1.7+offset);
  if (y>860) return [lx,y,lz];
  const [inner,,legSide]=legPoint(s,-s*PI/2,legY,1.7+offset);
  const close = (1-smooth(y,819,860))*(1-u)**3;
  const t=smooth(y,721,821);
  // Interpolate the angular coordinate before projecting the depth. A
  // direct blend of dissimilar ellipses would lose volume halfway down.
  const phi=lerp(angle,2*angle-PI/2,t);
  const hipSide=trunk(hipY)[1];
  const pole=front ? 0 : PI;
  const hipDepth=torsoPoint(pole,hipY,null,2.3+offset)[2]-hipSide;
  const legDepth=legPoint(s,pole,legY,1.7+offset)[2]-legSide;
  // Keep the cloth taut across the centre until the legs separate. A
  // concave angular interpolation alone makes a sharp vertical crease.
  const bridge = (1-smooth(y,776,820))*(1-smooth(u,0,.47));
  const arc = lerp(max(0,cos(phi)),cos(angle),bridge);
  const depth = lerp(hipDepth,legDepth,t)*arc**lerp(front ? .78 : .91,1,t);
  return [lerp(x,lx-inner*close,t),y,lerp(hipSide,legSide,t)+depth];
}

function shortsFabric() {
  const {img,ctx,fill}=fabric(512,512,[[0,'#404271'],[.31,'#6469a9'],
    [.6,'#6468a5'],[.84,'#4e508e'],[1,'#3b3d73']]);
  const side=gradient(ctx,512,[[0,'#d2d4ff'],[.45,'#92b4f2'],[1,'#ada2ec']]);
  fill(side,'M291 0C437 184 404 304 278 512H512V0Z');
  fill('#daeefe','M261 0C408 204 383 320 243 512H257C396 329 422 196 277 0Z');
  fill('#fbf8ff','M311 0C443 184 413 346 289 512H342C473 244 422 153 311 0Z');
  fill('#7a75c7','M512 120Q481 404 379 510H512Z');
  fill('#a6e4fc','M500 165Q478 311 418 421Q470 363 500 165Z');
  for (const [y,c] of [[481,'#373667'],[486,'#eeefff'],[493,'#9594e1'],[505,'#464881']]) {
    ctx.fillStyle=c;
    ctx.fillRect(0,y,512,512-y);
  }
  return paint('Iris shorts',texture(img));
}

function swimShorts(layer, rig, mats) {
  const fabric=shortsFabric();
  const belt=group(layer,'Waistband');
  // Two curved elastic layers cross in the front. The lower sweep continues
  // into the broad side panel, leaving a slim profile at the natural waist.
  lathe(belt,'Swim waistband',mats.cloth,92,14,(a,t) => {
    const cross=.54 - .36*sin(a*2)*max(0,cos(a));
    // A vertex ring on the colour boundary keeps the piping continuous.
    const v=t<.5 ? 2*t*cross : lerp(cross,1,2*t-1);
    const y=waist(a)-1+(23.5+4.5*sin(a)**2)*v;
    const tint=.13*sin(PI*v)+.21*bell(t,.22,.059)+.6*smooth(t,.44,.56);
    const c=mix(0x454885,0x948ede,tint);
    c.lerp(rgb(0xc9f2ff),.94*bell(t,.5,.05));
    return [...torsoPoint(a,y,null,3.18+.78*sin(v*PI)+.46*bell(t,.5,.07)),c];
  },{ink:.56,line:navy});
  rig.bind(belt,rig.torsoWeights);
  for (const limb of rig.limbs) {
    const {s,label}=limb;
    const leg=group(layer,'Swim shorts '+label);
    for(const front of [true,false]) {
      const angle=u => s * (front ? u * PI/2 : PI - u * PI/2);
      const sample = (u,t) => {
        const a=angle(u),end=thigh(PI*(u-.5));
        const y=lerp(waist(a)+2,end,t);
        const shade=.99-.14*bell(t,.124,.04)-.1*bell(t,.93,.026);
        return [...shortPoint(s,u,y,front,.7*bell(t,.97,.04)),rgb(0xffffff).multiplyScalar(shade),u,t];
      };
      grid(leg,'Swim panel',fabric,28,36,sample,{flip:front ? s<0 : s>0,ink:.54,line:navy});
    }
    rig.bind(leg,limb.legWeights);
  }
}

export function buildSwim(layer,rig,mats) {
  const top=group(layer,'Sports swim top');
  swimTop(top,mats);
  rig.bind(top,rig.torsoWeights);
  swimShorts(layer,rig,mats);
}
