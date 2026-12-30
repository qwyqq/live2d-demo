import {group} from './geometry.js';
import {buildUniform} from './uniform.js';
import {buildSleeves} from './arms.js';
import {buildSkirt} from './skirt.js';
import {buildSwim} from './swim.js';
import {shoe} from './shoes.js';

function sailor(layer,rig,mats) {
  const jacket=group(layer,'Cardigan');
  buildUniform(jacket,mats);
  rig.bind(jacket,rig.torsoWeights);
  buildSleeves(layer,rig,mats);
  buildSkirt(layer,rig,mats);
}

// Every outfit declares the body regions fully covered by its meshes.
// Selecting an outfit does not rebuild the head, skeleton, or pose.
export const outfits = [
  {id:'swim', name:'运动泳装', build:buildSwim, covered:[], sport:true},
  {id:'sailor', name:'水手服', build:sailor, covered:['arms','legs'], sport:false}
];

export function wardrobe(parent,rig,mats,body) {
  const cache = new Map();
  let current;
  function wear(id) {
    const item = outfits.find(o=>o.id===id) || outfits[0];
    if (current===item) return current;
    if (!cache.has(item)) {
      const layer=group(parent,item.id);
      item.build(layer,rig,mats);
      const shoes=rig.limbs.map(({footArt,s})=>{
        const holder=group(footArt,item.id+' footwear');
        shoe(holder,mats,s,item.sport);
        return holder;
      });
      cache.set(item,[layer,...shoes]);
    }
    for (const [other,parts] of cache)
      for (const part of parts) part.visible = other===item;
    for (const [name,part] of Object.entries(body)) part.visible=!item.covered.includes(name);
    current=item;
    return current;
  }
  return {wear, get current(){return current}, outfits};
}
