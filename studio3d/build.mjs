import {mkdirSync,copyFileSync} from 'node:fs';
const dir='studio3d/vendor/';
mkdirSync(dir,{recursive:true});
for(const f of ['three.module.min.js','three.core.min.js']) copyFileSync('node_modules/three/build/'+f,dir+f);
copyFileSync('node_modules/three/LICENSE',dir+'LICENSE.txt');
copyFileSync('node_modules/three/examples/jsm/exporters/GLTFExporter.js',dir+'GLTFExporter.js');
