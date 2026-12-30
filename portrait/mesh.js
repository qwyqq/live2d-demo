import * as T from 'three';
import {batch, paint} from './geometry.js';
import {artwork, buildFace} from './face.js';
import {buildHair} from './hair.js';
import {makeRig} from './rig.js';
import {buildBody} from './body.js';
import {wardrobe} from './wardrobe.js';

export async function build(outfit='swim') {
  const layers = await artwork();
  const root = new T.Group();
  root.name = 'Mio Hoshino';
  const mats = {
    skin: paint('Skin', null, 'skin'),
    metal: paint('Jewellery', null, 'metal'),
    cloth: paint('Tailoring')
  };
  const rig = makeRig(root);
  const body = buildBody(root,rig,mats);
  const expression = buildFace(rig.headArt,layers,mats);
  const ties = buildHair(rig.headArt,mats);
  batch(rig.headArt);
  const closet = wardrobe(root,rig,mats,body);
  closet.wear(outfit);
  function pose({wave=0, wavePhase=0, breathe=0, tilt=0, yaw=0, nod=0, sway=0, wind=0, lag=0}={}) {
    rig.pose({wave,wavePhase,breathe,tilt,yaw,nod,sway,wind});
    ties.forEach((tail,i)=>{
      const sign=i*2-1;
      tail.rotation.set(-nod+.023*wind+.09*Math.abs(yaw),
        -.63*yaw,-.81*tilt+.026*sign*wind+lag);
    });
  }
  pose();
  return {root,pose,expression,closet,rig};
}
