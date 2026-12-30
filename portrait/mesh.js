import * as T from 'three';
import {batch, joint, paint} from './geometry.js';
import {artwork, buildFace} from './face.js';
import {buildHair} from './hair.js';
import {buildUniform} from './uniform.js?v=studio3';
import {buildArm} from './arms.js';
import {buildSkirt} from './skirt.js';

export async function build() {
  const layers = await artwork();
  const root = new T.Group();
  root.name = 'Mio Hoshino';
  const mats = {
    skin: paint('Skin', null, 'skin'),
    metal: paint('Jewellery', null, 'metal'),
    cloth: paint('Tailoring')
  };
  const body = joint(root, 'Upper body', 0, 690, 0);
  const neck = joint(body.art, 'Head', 0, 311, 0);
  const expression = buildFace(neck.art, layers, mats);
  const ties = buildHair(neck.art, mats);
  buildUniform(body.art, mats);
  const arms = [-1, 1].map(s => buildArm(body.art, mats, s));
  const waist = buildSkirt(root, mats);
  batch(root);
  function pose({wave = 0, wavePhase = 0, breathe = 0, tilt = 0, yaw = 0, nod = 0,
    sway = 0, wind = 0, lag = 0}) {
    waist.rotation.set(0, .022 * sway, .01 * wind);
    body.pivot.rotation.set(.004 * breathe, .047 * sway, .012 * sway);
    body.pivot.position.y = -690 + .84 * breathe;
    neck.pivot.rotation.set(nod, yaw, tilt);
    ties.forEach((tail, i) => {
      const sign = i * 2 - 1;
      tail.rotation.set(-nod + .023 * wind + .09 * Math.abs(yaw),
        -.63 * yaw, -.81 * tilt + .026 * sign * wind + lag);
    });
    for (const arm of arms) arm({wave, wavePhase, breathe});
  }
  return {root, pose, expression};
}
