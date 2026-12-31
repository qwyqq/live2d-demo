// The same landmarks define each finger's surface and its three pivots.
// Coordinates are measured in the right half of the frontal illustration.
import {abs, bell, cos, grid, lathe, lerp, max, mix, profile, sin, smooth, sweep} from './geometry.js';

// Base centre, angle from vertical, length, radius, relaxed curl, open spread.
const digits = [
  ['Thumb',184.1,744,11.8,-.385,32.5,5.04,.35,-.34],
  ['Index',185.4,761.1,14.7,.21,34.8,4.13,.43,-.22],
  ['Middle',193.8,762,15.1,.23,38.3,4.28,.56,-.063],
  ['Ring',202.1,760.7,14.5,.26,35.5,4.05,.71,.067],
  ['Little',209.6,757.4,13.6,.32,28.4,3.53,.82,.21]
];

export function makeFingers(bone,wrist,s,label) {
  const fingers = digits.map(([name,x,y,z,a,length,r,curl,spread],i) => {
    const thumb = i === 0, dx = sin(a), dy = cos(a);
    const along = d => [s*(x+dx*d),y+dy*d,z];
    const cuts = thumb ? [0,.43,.72] : [0,.44,.74];
    let parent = wrist;
    const joints = cuts.map((t,k) => {
      parent = bone(name+' '+label+' '+(k+1),parent,along(t*length));
      return parent;
    });
    // Blend across a knuckle along the local length of this digit, never
    // by screen height. This works for the oblique thumb as well.
    function weights(px,py) {
      const d = (s*px-x)*dx+(py-y)*dy;
      const index = d < length*.22 ? 0 : d < length*.58 ? 1 : 2;
      const w = r*(index===0 ? 1.36 : .94);
      const t = smooth(d-cuts[index]*length,-w,w);
      return [[index ? joints[index-1] : wrist,1-t],[joints[index],t]];
    }
    function pose(lift,phase,breathe,sway) {
      const spreadOut = smooth(lift,.13+i*.02,.87+i*.022);
      const follow = sin(phase-.18*i)*spreadOut;
      const bend = lerp(curl+.025*breathe+.022*sway,thumb ? .18 : .075+.03*i,spreadOut)
        + .038*follow;
      const fan = lerp(thumb ? .03 : (i-2.15)*.017,spread,spreadOut) + .012*follow;
      // The middle knuckle takes most of the resting curl. The thumb
      // rotates towards the palm and moves out ahead of the other fingers.
      for (let k=0;k<3;k++) {
        const rotation = bend*(k===0 ? .26 : k===1 ? .49 : .25);
        const away = k===0 ? fan : thumb ? .087*(1-spreadOut) : 0;
        joints[k].rotation.set(rotation*dy,s*rotation*dx,s*away,'ZXY');
      }
    }
    return {name,thumb,r,length,dx,dy,along,weights,pose};
  });
  function pose(lift,phase,breathe,sway) {
    for(const finger of fingers) finger.pose(lift,phase,breathe,sway);
  }
  return {digits:fingers,pose};
}

// A shallow taper between knuckles keeps the fingertips round in profile.
const fingerShape = profile([
  [-.21,.18,.21],[-.08,1,1.21],[.02,1.05,1.17],[.22,.97,1.02],
  [.36,.92,.93],[.44,.96,.98],[.54,.90,.91],[.68,.84,.84],[.745,.86,.87],
  [.81,.81,.83],[.88,.79,.8],[.927,.76,.73],[.968,.57,.54],[.99,.32,.31],[1,.014,.014]
]);
const rings = [-.21,-.08,.02,.18,.33,.44,.53,.65,.74,.8,.87,.927,.968,.99,1];

function finger(parent,mat,s,digit) {
  const {name,thumb,r,length,dx,dy,along} = digit;
  function at(a,t,offset=0) {
    const [x,y,z] = along(length*t);
    const [w,d] = fingerShape(t);
    const pad = thumb ? 1+.19*(1-smooth(t,.08,.46)) : 1;
    const width = (r*w*pad+offset)*sin(a);
    const depth = (r*d*pad+offset)*cos(a);
    return [x+width*dy,y-s*width*dx,z+depth];
  }
  lathe(parent,name,mat,10,rings.length-1,(a,v,i,j) => {
    const t=rings[j];
    const blush=.13+.15*bell(t,.44,.094)+.09*bell(t,.74,.061)
      +.33*smooth(t,.77,1)+.16*abs(sin(a))**4+.13*max(0,-cos(a));
    return [...at(a,t),mix(0xffe8da,0xef9488,blush)];
  },{ink:y=>.34*smooth(y,thumb ? 746:758,thumb ? 756:767),line:0xa85d65});

  // A short nail follows the same section as the pad. Its soft edge and
  // highlight stay on the finger as the distal phalanx bends.
  grid(parent,name+' nail',mat,6,5,(u,v) => {
    const k=u*2-1;
    const theta=.74*k-(thumb ? .94*s : 0);
    const t=lerp(.796+.036*k*k,.954-.024*k*k,v);
    const nail=mix(0xffc6c1,0xffeee0,.2+.74*smooth(v,.74,1));
    nail.lerp(mix(0xffebde,0xfff9e8,.8),.81*bell(k,-.33,.25)*bell(v,.39,.23));
    return [...at(theta,t,.095),nail];
  });
}

export function buildHand(limb,rig,mats) {
  const {s,wrist,handArt,fingers} = limb;
  const weights = new Map();
  const palm = [
    [183,716,12,8.2,8],[185.5,724,12,11.9,10.32],[187.4,734,12.4,12.8,10.2],
    [190.2,744,13,15.3,10.2],[193.4,753,14,17.6,9.5],[196.4,760,14,17.4,8.2],
    [197.6,764.7,14,15.9,6.8],[197.8,768.3,14.5,12.8,4.6],[198,770,14.6,2,.5]
  ];
  sweep(handArt,'Palm',mats.skin,palm.map(([x,...rest])=>[s*x,...rest]),(a,t,x,y) => {
    const inner=max(0,-sin(s*a));
    const arm=.12+.22*inner+.09*bell(y,704,24);
    const shade=.1+.13*inner+.075*bell(y,760,6)+.13*max(0,-cos(a));
    return mix(0xffe8da,0xe8958d,lerp(arm,shade,smooth(y,727,744)));
  },{ink:.55,line:0x8d4751,cols:20,rows:18,scale:(a,t)=>
    1+bell(t,.49,.18)*max(0,-cos(a))*(.13-.21*bell(s*sin(a),.14,.48))});
  for (const part of handArt.children) weights.set(part,()=>[[wrist,1]]);
  for(const digit of fingers.digits) {
    const start=handArt.children.length;
    finger(handArt,mats.skin,s,digit);
    for(const part of handArt.children.slice(start)) weights.set(part,digit.weights);
  }
  rig.bind(handArt,weights);
}
