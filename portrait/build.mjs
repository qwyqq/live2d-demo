import {readFileSync, writeFileSync} from 'node:fs';

// Keep the original painted complexion and iris layers in sync with the 2.5D
// model. Clothing and hair now have their own full-circumference surfaces.
const html = readFileSync('live2d.html', 'utf8');
const model = JSON.parse(html.split('window.__MODEL__ = ')[1].split(';</script>')[0]);
const ids = ['head_base', 'iris'];
const parts = ids.map(id => {
  const part = model.parts.find(item => item.id === id);
  if (!part) throw new Error('Missing illustration layer ' + id);
  return {id, src: part.src, crop: part.crop};
});
writeFileSync('portrait/art.js', 'export default ' + JSON.stringify({parts}) + ';\n');
