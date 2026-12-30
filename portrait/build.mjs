import {readFileSync,writeFileSync} from 'node:fs';
const html=readFileSync('live2d.html','utf8');
const model=JSON.parse(html.split('window.__MODEL__ = ')[1].split(';</script>')[0]);
model.parts=model.parts.filter(p=>!p.hidden);
writeFileSync('portrait/art.js','export default '+JSON.stringify(model)+';\n');
