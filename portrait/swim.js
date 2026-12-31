// Both pieces follow the same sections as the cardigan and skirt. Hem
// heights vary around the body, so the bindings follow the seams in 3D.
import {abs, bell, canvas, cos, grid, group, lathe, lerp, line, max, min, mix,
  paint, PI, profile, rgb, sin, smooth, tau, texture} from './geometry.js';
import {leg, step, torsoPoint, trunk} from './form.js';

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

// The upper panels meet along the centreline and divide at the inseam.
// Interpolate the section radii independently of the angle. Keeping the
// panel rows level avoids dragging a seam diagonally across a moving leg.
function shortPoint(s,u,y,front,offset) {
  const a=u*PI/2;
  const upper=min(y,753), end=front?0:PI;
  const [w,plane]=trunk(upper);
  const ease=2.3+offset;
  const depth=torsoPoint(end,upper,null,ease)[2]-plane;
  const [cx,cz,rx,rz]=leg(y);
  const [dx,dz]=step(s,y);
  const easeLeg=1.9+offset;
  const f=smooth(y,721,814);
  const split=smooth(y,814,851);
  const inner=(cx-rx-easeLeg)*split;
  const legX=inner+(cx+rx+easeLeg-inner)*sin(a)**2;
  const x=s*lerp((w+ease)*sin(a),legX,f)+dx;
  const drop=smooth(y,front ? 742:725,814);
  const angle=lerp(a,PI*u-PI/2,lerp(f,drop,(1-u)**2));
  const centre=-PI/2*drop;
  const phi=lerp(centre,angle,max(smooth(u,0,.24),smooth(y,783,814)));
  const round=lerp(front ? .78:.91,1,f);
  const radius=lerp(depth,(front?1:-1)*(rz+easeLeg),f);
  const side=lerp(plane,cz,f)+dz;
  // Let the fabric span the centre until it meets the two leg openings.
  const arc=max(0,cos(phi))**round;
  const seam=front?0:bell(x,0,13)*smooth(y,671,711)*(1-smooth(y,757,798));
  return [x,y,side+radius*arc+2.3*seam];
}

function shortsFabric() {
  // The back has a curved yoke, a matching flatlock seam and different
  // grain from the plain front. The two halves meet at the same side seam.
  const {img,ctx,fill}=fabric(1024,512,[[0,'#404271'],[.28,'#6269a9'],
    [.55,'#6a6dae'],[.87,'#515591'],[1,'#40447a']]);
  const side=gradient(ctx,512,[[0,'#d2d4ff'],[.45,'#92b4f2'],[1,'#ada2ec']]);
  ctx.save();
  ctx.translate(1024,0);
  ctx.scale(-1,1);
  fill('#4145789c','M0 0H466L417 72Q188 81 0 139Z');
  fill('#b4b9ee9f','M0 138Q188 80 415 71L414 74Q186 84 0 141Z');
  fill('#3a3c718c','M0 141Q188 84 414 74L414 76Q188 86 0 144Z');
  fill('#434776bb','M0 138L3 138V394L0 438Z');
  fill('#a8b5df66','M4 139L6 139V394L4 421Z');
  ctx.restore();
  for(const rear of [false,true]) {
    ctx.save();
    if(rear) { ctx.translate(1024,0);ctx.scale(-1,1); }
    fill(side,'M334 0C385 133 423 316 343 512H512V0Z');
    fill('#d8edff','M322 0C373 133 411 316 331 512H346C426 316 388 133 337 0Z');
    fill('#fafaff','M347 0C412 208 410 366 363 512H381C427 360 419 203 347 0Z');
    fill('#767bc4','M512 44Q505 356 420 512H512Z');
    fill('#a6e4fc','M498 150Q483 351 441 447Q494 363 498 150Z');
    ctx.restore();
  }
  for (const [y,c] of [[481,'#373667'],[486,'#eeefff'],[493,'#9594e1'],[505,'#464881']]) {
    ctx.fillStyle=c;
    ctx.fillRect(0,y,1024,512-y);
  }
  return paint('Iris shorts',texture(img),'stretch');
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
        const y=lerp(635,857,t)+(waist(a)-633)*(1-smooth(t,0,.21))+(end-857)*smooth(t,.83,1);
        const shade=.99-.14*bell(t,.124,.04)-.1*bell(t,.93,.026);
        const point=shortPoint(s,u,y,front,.7*bell(t,.97,.04));
        return [...point,rgb(0xffffff).multiplyScalar(shade),front ? u/2 : 1-u/2,t];
      };
      grid(leg,'Swim panel',fabric,32,39,sample,{flip:front ? s<0 : s>0,ink:.4,line:navy});
    }
    // Central vertices still belong to a single waistband. Both legs
    // must give these vertices the same weights while walking or swaying.
    rig.bind(leg,(x,y) => {
      const separation = max(smooth(abs(x),0,40),smooth(y,814,844));
      return limb.legWeights(x,lerp(min(730,y),y,separation));
    });
  }
}

export function buildSwim(layer,rig,mats) {
  const top=group(layer,'Sports swim top');
  swimTop(top,mats);
  rig.bind(top,rig.torsoWeights);
  swimShorts(layer,rig,mats);
}
