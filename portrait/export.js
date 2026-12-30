import * as T from 'three';
import {GLTFExporter} from '../studio3d/vendor/GLTFExporter.js';

export async function poseFile(root) {
  // Freeze the visible pose in a detached hierarchy. glTF uses metres and
  // Y-up, with the floor at zero. Never rescale the live scene for export.
  const snapshot = root.clone();
  snapshot.scale.setScalar(1.62 / (1311 - 144));
  snapshot.position.y = -new T.Box3().setFromObject(snapshot, true).min.y;
  snapshot.updateMatrixWorld(true);
  const binary = await new GLTFExporter().parseAsync(snapshot, {binary: true});
  return new Blob([binary], {type: 'model/gltf-binary'});
}
