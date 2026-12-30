import * as T from 'three';
import {GLTFExporter} from '../studio3d/vendor/GLTFExporter.js';

const unit = 1.62 / (1311 - 144);
const save = async scene => {
  const binary = await new GLTFExporter().parseAsync(scene,{binary:true,onlyVisible:true});
  return new Blob([binary],{type:'model/gltf-binary'});
};

// Bake the same joint transforms the vertex shader applies. A simple clone
// of a SkinnedMesh retains references to the live skeleton, which would
// put the sleeve back into its rest pose in a static GLB.
function freeze(mesh) {
  const geo=mesh.geometry.clone();
  const {position,normal,skinIndex,skinWeight}=geo.attributes;
  const transforms=mesh.skeleton.bones.map((bone,i) =>
    new T.Matrix4().copy(mesh.bindMatrixInverse).multiply(bone.matrixWorld)
      .multiply(mesh.skeleton.boneInverses[i]).multiply(mesh.bindMatrix));
  const p=new T.Vector3(),n=new T.Vector3(),q=new T.Vector3();
  const result=new T.Vector3(),direction=new T.Vector3();
  for (let i=0;i<position.count;i++) {
    p.fromBufferAttribute(position,i);
    n.fromBufferAttribute(normal,i);
    result.setScalar(0);
    direction.setScalar(0);
    for (let j=0;j<4;j++) {
      const weight=skinWeight.getComponent(i,j);
      if (!weight) continue;
      const matrix=transforms[skinIndex.getComponent(i,j)];
      result.addScaledVector(q.copy(p).applyMatrix4(matrix),weight);
      direction.addScaledVector(q.copy(n).transformDirection(matrix),weight);
    }
    direction.normalize();
    position.setXYZ(i,result.x,result.y,result.z);
    normal.setXYZ(i,direction.x,direction.y,direction.z);
  }
  geo.deleteAttribute('skinIndex');
  geo.deleteAttribute('skinWeight');
  geo.boundingBox=geo.boundingSphere=null;
  return new T.Mesh(geo,mesh.material);
}

function snapshotOf(node) {
  const copy=node.isSkinnedMesh ? freeze(node) : node.isBone ? new T.Group() : node.clone(false);
  copy.name=node.name;
  copy.position.copy(node.position);
  copy.quaternion.copy(node.quaternion);
  copy.scale.copy(node.scale);
  for (const child of node.children) if (child.visible) copy.add(snapshotOf(child));
  return copy;
}

export async function poseFile(root) {
  root.updateMatrixWorld(true);
  const snapshot=snapshotOf(root);
  snapshot.scale.setScalar(unit);
  snapshot.position.y=-new T.Box3().setFromObject(snapshot,true).min.y;
  snapshot.updateMatrixWorld(true);
  return save(snapshot);
}
