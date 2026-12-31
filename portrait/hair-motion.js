import * as T from 'three';
import {clamp, exp, lerp, max, min, smooth, sqrt} from './geometry.js';

// The spine of each bundle passes through its tie, the back of the
// shoulder, and the curl. Dimensions are in the artist's Y-down space.
const guide = [
  [83,211,-36], [109,265,-45], [116,332,-57], [134,397,-71],
  [151,457,-75], [144,504,-57], [119,531,-29]
];
const vector = () => new T.Vector3();
const rotation = () => new T.Quaternion();

// Evaluate in the chest frame. Head turns can move the roots, but orbiting
// the *camera* never injects acceleration into the physics.
export function makeTresses({bone,rest,chest,neck,head,limbs}) {
  const origin = rest.get(chest);
  const headMatrix = new T.Matrix4();
  const headRotation = rotation();
  const toHead = new T.Matrix4().setPosition(rest.get(head).clone().negate());
  const chains = limbs.map(limb => {
    const {s, label, clavicle, shoulder, elbow} = limb;
    let parent = head;
    const nodes = guide.map(([x,y,z], i) => {
      const point = vector().set(s*x,-y,z);
      if (i < guide.length-1) parent=bone('Ponytail '+label+' '+(i+1),parent,[s*x,y,z]);
      return {point, joint:parent, pos:point.clone(), goal:point.clone(), velocity:vector(),
        length:0};
    });
    const last = nodes.length-1;
    for(let i=0;i<last;i++) {
      const axis=vector().subVectors(nodes[i+1].point,nodes[i].point);
      nodes[i+1].length=axis.length();
      nodes[i].axis=axis.normalize();
    }
    const pin = nodes[0];
    const upper = vector(), arm = vector(), delta = vector(), old = vector(), target = vector();
    const prevPin = vector(), frame = rotation(), basis = rotation(), turn = rotation();

    function weights(x,y) {
      if (y <= guide[0][1]+4) return [[head,1]];
      let index=0;
      while(index<last-1 && y>guide[index+1][1]) index++;
      const from=index ? nodes[index-1].joint : head;
      const t=smooth(y,guide[index][1]+(index ? 0:4),guide[index+1][1]);
      return [[from,1-t],[nodes[index].joint,t]];
    }

    // Constrain the bundle to the back of the moving upper arm. Use the
    // segment through the shoulder and elbow, not a camera-space cutout.
    function clearArm(p, radius) {
      const t=clamp(((p.x-upper.x)*arm.x+(p.y-upper.y)*arm.y) /
        max(1,arm.x*arm.x+arm.y*arm.y),0,1);
      const x=p.x-upper.x-arm.x*t, y=p.y-upper.y-arm.y*t;
      const d=radius*radius-x*x-y*y;
      // Round off the capsule silhouette so the contact normal stays
      // continuous when a strand first passes behind the arm.
      const clearance=sqrt(.5*(d+sqrt(d*d+560*560)));
      p.z=min(p.z,upper.z+t*arm.z-clearance);
    }

    function update({wind,lag,sway,dt}) {
      upper.copy(shoulder.position).applyQuaternion(clavicle.quaternion)
        .add(clavicle.position).add(origin);
      arm.copy(elbow.position).applyQuaternion(shoulder.quaternion).applyQuaternion(clavicle.quaternion);
      prevPin.copy(pin.pos);
      pin.goal.copy(pin.point).applyMatrix4(headMatrix);
      for(let i=1;i<=last;i++){
        const {point,goal}=nodes[i], t=i/last;
        const follow=1-smooth(i,0,4);
        // A loose tip hangs under its attachment. The first span inherits
        // most of the head's orientation, the last span keeps its curl.
        basis.identity().slerp(headRotation,.62*follow);
        goal.subVectors(point,pin.point).applyQuaternion(basis).add(pin.goal);
        const flex=t*(.4+.6*t);
        // Depth follows the shoulder as the free end settles. Without
        // this, a turned head would pull the tip all the way through it.
        goal.z-=.86*(pin.goal.z-pin.point.z)*smooth(t,.14,.79);
        goal.x-=.27*(pin.goal.x-pin.point.x)*smooth(t,.18,.94);
        goal.x+=(s*7.3*wind + 4.2*sway + 250*lag)*flex;
        goal.z-=flex*(2.6*wind+2.3*s*sway);
        if(i>=2 && i<last) clearArm(goal,62);
      }
      const steps=dt>0 ? Math.ceil(min(dt,.18)*120) : 1;
      const h=dt>0 ? min(dt,.18)/steps : 0;
      for(let step=1;step<=steps;step++){
        pin.pos.lerpVectors(prevPin,pin.goal,step/steps);
        for(let i=1;i<=last;i++){
          const {pos,velocity,goal,length}=nodes[i];
          const anchor=nodes[i-1].pos;
          old.copy(pos);
          if(h){
            const frequency=lerp(24,9,i/last);
            velocity.addScaledVector(delta.subVectors(goal,pos),h*frequency*frequency);
            velocity.multiplyScalar(exp(-1.12*frequency*h));
            pos.addScaledVector(velocity,h);
          } else pos.copy(goal);
          // Project back onto the rest-length sphere every substep. This
          // keeps the silhouette stable even at low mobile frame rates.
          if(i>=2 && i<last) clearArm(pos,49);
          pos.sub(anchor).setLength(length).add(anchor);
          if(h) velocity.subVectors(pos,old).multiplyScalar(1/h).clampLength(0,500);
          else velocity.setScalar(0);
        }
      }
      frame.copy(headRotation);
      for(let i=0;i<last;i++){
        const {pos,axis,joint}=nodes[i];
        basis.identity().slerp(headRotation,1-smooth(i,0,4));
        target.subVectors(nodes[i+1].pos,pos).normalize();
        delta.copy(axis).applyQuaternion(basis);
        turn.setFromUnitVectors(delta,target).multiply(basis);
        joint.quaternion.copy(frame).invert().multiply(turn);
        frame.copy(turn);
      }
    }
    return {weights,update};
  });
  function pose(state) {
    neck.updateMatrix();
    head.updateMatrix();
    headMatrix.makeTranslation(origin.x,origin.y,origin.z)
      .multiply(neck.matrix).multiply(head.matrix);
    headRotation.setFromRotationMatrix(headMatrix);
    headMatrix.multiply(toHead);
    for(const chain of chains) chain.update(state);
  }
  return {chains,pose};
}
