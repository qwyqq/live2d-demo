import * as T from 'three';
import {abs, batch, clamp, group, max, PI, sin, smooth} from './geometry.js';
import {landmarks, step} from './form.js';
import {makeTresses} from './hair-motion.js';
import {makeFingers} from './hands.js';

const vector = ([x,y,z]) => new T.Vector3(x, -y, z);
const identity = new T.Matrix4();
const blend = (a,b,k) => [[a,1-k],[b,k]];

// A single rest pose and a single skin palette drive every outfit. Mesh
// coordinates and bone rest positions use the same space before binding.
export function makeRig(root) {
  const bones = [], rest = new Map();
  function bone(name, parent, at) {
    const joint = new T.Bone();
    joint.name = name;
    const center = vector(at);
    joint.position.copy(center);
    if (parent) joint.position.sub(rest.get(parent));
    rest.set(joint, center);
    (parent || root).add(joint);
    bones.push(joint);
    return joint;
  }
  function socket(parent, name) {
    const p = rest.get(parent);
    return group(parent, name, -p.x, p.y, -p.z);
  }
  const hips = bone('Hips', null, landmarks.hips);
  const spine = bone('Spine', hips, landmarks.spine);
  const chest = bone('Chest', spine, landmarks.chest);
  const neck = bone('Neck', chest, landmarks.neck);
  const head = bone('Head', neck, landmarks.head);
  const headArt = socket(head,'Head art');
  const skirt = bone('Skirt pivot', hips, landmarks.hips);
  const limbs = [-1,1].map(s => {
    const label = s > 0 ? 'L' : 'R';
    const side = key => {
      const [x,y,z] = landmarks[key];
      const [dx,dz] = key === 'ankle' || key === 'knee' ? step(s,y) : [0,0];
      return [s*x+dx,y,z+dz];
    };
    const clavicle = bone('Clavicle '+label, chest, side('clavicle'));
    const shoulder = bone('Shoulder '+label, clavicle, side('shoulder'));
    const elbow = bone('Elbow '+label, shoulder, side('elbow'));
    // Intermediate transforms keep the cross-section round when the elbow
    // bends beyond ninety degrees. They are shared by skin and sleeve.
    const near = bone('Elbow flex 1 '+label, shoulder, side('elbow'));
    const far = bone('Elbow flex 2 '+label, shoulder, side('elbow'));
    const wrist = bone('Wrist '+label, elbow, side('wrist'));
    const fingers = makeFingers(bone,wrist,s,label);
    // Distribute the palm reversal over the forearm. With a single
    // intermediate joint, linear skinning pinches the middle by nearly 30%.
    const rolls = ['Quarter roll','Forearm roll','Three-quarter roll','Palm roll']
      .map(name => bone(name+' '+label, elbow, side('wrist')));
    const axisOfRoll = wrist.position.clone().normalize();
    const upperAxis = elbow.position.clone().normalize(), extend = new T.Quaternion();
    const flick = new T.Quaternion(), zAxis = new T.Vector3(0,0,1);
    const thigh = bone('Thigh '+label, hips, side('thigh'));
    const knee = bone('Knee '+label, thigh, side('knee'));
    const ankle = bone('Ankle '+label, knee, side('ankle'));
    bone('Foot '+label, ankle, [side('ankle')[0],1280,side('ankle')[2]+45]);
    const handArt = socket(wrist, 'Hand '+label);
    const footArt = socket(ankle, 'Foot art '+label);

    function armWeights(x,y) {
      const f = 3 * smooth(y,505,622);
      if (f < 1) return blend(shoulder,near,f);
      if (f < 2) return blend(near,far,f-1);
      if (y < 622) return blend(far,elbow,f-2);
      if (y < 693) {
        const t=(y-622)/71*rolls.length;
        const i=Math.min(rolls.length-1,Math.floor(t));
        return blend(i ? rolls[i-1] : elbow,rolls[i],t-i);
      }
      return blend(rolls[rolls.length-1],wrist,smooth(y,693,722));
    }
    function legWeights(x,y) {
      if (y < 842) return blend(hips,thigh,smooth(y,731,842));
      if (y < 1110) return blend(thigh,knee,smooth(y,922,1017));
      return blend(knee,ankle,smooth(y,1196,1245));
    }

    function arm({wave, wavePhase, breathe, sway}) {
      const lift = s > 0 ? wave : 0;
      clavicle.rotation.z = s * (.078 * lift + .005 * breathe);
      // Lead with a bent elbow. The forearm comes forward, then the upper
      // arm swivels out as the palm reaches its greeting position.
      const swing = lift * smooth(lift,0,1), reach = 5*lift*(1-lift)**1.5;
      shoulder.rotation.set(.01*reach - .043*lift - .016*breathe, -.41*s*lift,
        s*(-.048 + .816*swing - .092*reach + .008*breathe) - .013*sway);
      shoulder.quaternion.multiply(extend.setFromAxisAngle(upperAxis,s*1.17*reach));
      const flex = (1-(1-lift)**2.1) * (1.95 + .076 * sin(wavePhase - .26));
      elbow.rotation.set(-.052 * lift - .017 * breathe, -.13 * s * lift, s * flex);
      near.quaternion.identity().slerp(elbow.quaternion,1/3);
      far.quaternion.identity().slerp(elbow.quaternion,2/3);
      const roll = -s * (.51 + (PI - .67) * lift);
      for(let i=0;i<rolls.length;i++)
        rolls[i].quaternion.setFromAxisAngle(axisOfRoll,roll*(i+1)/rolls.length);
      wrist.quaternion.setFromAxisAngle(axisOfRoll,roll);
      flick.setFromAxisAngle(zAxis,s*(-.12 + lift * (.28*sin(wavePhase)+.16)));
      wrist.quaternion.multiply(flick);
      fingers.pose(lift,wavePhase,breathe,sway);
    }

    // Two-segment inverse kinematics. Keep the ankle fixed as the pelvis
    // shifts, and bend the knee in the reference leg's sagittal plane.
    const hip = new T.Vector3(), axis = new T.Vector3(), bend = new T.Vector3();
    const upper = new T.Vector3(), lower = new T.Vector3();
    const upperRest = knee.position.clone().normalize();
    const lowerRest = ankle.position.clone().normalize();
    const a = knee.position.length(), b = ankle.position.length();
    const kneePole = new T.Vector3(-s*.16,0,1);
    const upperRotation = new T.Quaternion(), lowerRotation = new T.Quaternion();
    function plant() {
      hip.copy(thigh.position).applyQuaternion(hips.quaternion).add(hips.position);
      axis.copy(rest.get(ankle)).sub(hip);
      const length = clamp(axis.length(), abs(a-b)+.001, a+b-.001);
      axis.normalize();
      bend.copy(kneePole).addScaledVector(axis, -kneePole.dot(axis)).normalize();
      const along = (length*length + a*a - b*b) / (2*length);
      const rise = Math.sqrt(max(0,a*a - along*along));
      upper.copy(axis).multiplyScalar(along).addScaledVector(bend,rise);
      lower.copy(axis).multiplyScalar(length).sub(upper);
      upperRotation.setFromUnitVectors(upperRest, upper.normalize());
      lowerRotation.setFromUnitVectors(lowerRest, lower.normalize());
      thigh.quaternion.copy(hips.quaternion).invert().multiply(upperRotation);
      knee.quaternion.copy(upperRotation).invert().multiply(lowerRotation);
      ankle.quaternion.copy(lowerRotation).invert();
    }
    return {s,label,handArt,footArt,arm,plant,armWeights,legWeights,clavicle,shoulder,elbow,wrist,fingers};
  });

  const tresses=makeTresses({bone,rest,chest,neck,head,limbs});
  root.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  const ids = new Map(bones.map((b,i)=>[b,i]));
  const torsoWeights = (x,y) => {
    if (y < 345) return blend(head,neck,smooth(y,302,344));
    if (y < 409) return blend(neck,chest,smooth(y,342,384));
    if (y < 563) return blend(chest,spine,smooth(y,481,563));
    return blend(spine,hips,smooth(y,602,683));
  };
  const skirtWeights = (x,y) => blend(hips,skirt,smooth(y,715,821));

  // Each vertex is a convex combination of the bones it follows. A sphere
  // containing all their transformed bounds therefore contains the entire
  // moving mesh, including the space between a sleeve and its lifted cuff.
  const bounds = [];
  const vertex = new T.Vector3(), transformed = new T.Sphere();
  function measure(mesh) {
    const {position,skinIndex,skinWeight} = mesh.geometry.attributes;
    const boxes = new Map();
    for (let i=0; i<position.count; i++) {
      vertex.fromBufferAttribute(position,i);
      for (let k=0;k<4;k++) {
        if (!skinWeight.getComponent(i,k)) continue;
        const joint = bones[skinIndex.getComponent(i,k)];
        if (!boxes.has(joint)) boxes.set(joint,new T.Box3());
        boxes.get(joint).expandByPoint(vertex);
      }
    }
    const parts = [];
    for (const [joint,box] of boxes) {
      const sphere = box.getBoundingSphere(new T.Sphere());
      sphere.center.sub(rest.get(joint));
      parts.push({joint,sphere});
    }
    bounds.push({mesh,parts});
    mesh.boundingSphere = new T.Sphere();
    mesh.frustumCulled = false;
  }

  // Three updates the world matrices before the scene's onBeforeRender.
  // Only the small per-bone bounds move here. Vertex skinning stays on GPU.
  function updateBounds() {
    for (const {mesh,parts} of bounds) {
      const sphere = mesh.boundingSphere.makeEmpty();
      for (const part of parts) {
        sphere.union(transformed.copy(part.sphere).applyMatrix4(part.joint.matrixWorld));
      }
      sphere.applyMatrix4(mesh.bindMatrixInverse);
      sphere.radius += 1;
      mesh.frustumCulled = true;
    }
  }

  // Adjacent fingers share a material and can overlap in the rest pose.
  // Assign their weights before batching. Other layers share one field
  // across all pieces and can be weighted after batching as usual.
  function bind(layer, weights) {
    const separate = weights instanceof Map;
    if (!separate) batch(layer);
    for (const part of layer.children) {
      if (!part.isMesh || part.isSkinnedMesh) continue;
      const sample = separate ? weights.get(part) : weights;
      const geometry = part.geometry;
      const pos = geometry.attributes.position;
      const index = new Uint16Array(pos.count * 4);
      const weight = new Float32Array(pos.count * 4);
      for (let i=0; i<pos.count; i++) {
        const influences = sample(pos.getX(i), -pos.getY(i), pos.getZ(i));
        for (let j=0; j<influences.length; j++) {
          const [joint,factor] = influences[j];
          index[i*4+j] = ids.get(joint);
          weight[i*4+j] = factor;
        }
      }
      geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(index,4));
      geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weight,4));
    }
    if (separate) batch(layer);
    for (const part of [...layer.children]) {
      if (!part.isMesh || part.isSkinnedMesh) continue;
      const mesh = new T.SkinnedMesh(part.geometry,part.material);
      mesh.name = part.name;
      mesh.bind(skeleton,identity);
      measure(mesh);
      layer.remove(part);
      layer.add(mesh);
    }
  }

  function pose({wave, wavePhase, breathe, tilt, yaw, nod, sway, wind, lag, dt}) {
    hips.position.copy(rest.get(hips));
    hips.position.x += 3.7 + 2.75 * sway;
    hips.position.y -= .55 + .7 * abs(sway);
    hips.rotation.set(0,.013*sway,.016-.005*sway);
    spine.rotation.set(.004*breathe,.016*sway,-.013+.010*sway);
    chest.rotation.set(.003*breathe,.018*sway,-.011+.007*sway);
    chest.scale.y = 1 + .002 * breathe;
    skirt.rotation.set(.004*wind,.013*sway,.009*wind);
    neck.rotation.set(.19*nod,.20*yaw,.24*tilt);
    head.rotation.set(.81*nod,.80*yaw,.76*tilt);
    for (const limb of limbs) {
      limb.plant();
      limb.arm({wave,wavePhase,breathe,sway});
    }
    tresses.pose({wind,lag,sway,dt});
  }
  return {bones, skeleton, limbs, tresses:tresses.chains, headArt, bind, updateBounds,
    torsoWeights, skirtWeights, pose};
}
