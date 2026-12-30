const launch = require('./test-browser.cjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const browser = await launch();
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
    const errors=[];
    page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
    if (!process.env.ART_URL) {
      await page.route('http://localhost/**',route=>{
        const url=new URL(route.request().url());
        const file=url.pathname.slice(1)+(url.pathname.endsWith('/')?'index.html':'');
        return route.fulfill({path:file,contentType:file.endsWith('.js')?'application/javascript':'text/html; charset=utf-8'});
      });
    }
    await page.goto(process.env.ART_URL || 'http://localhost/');
    await page.waitForURL('**/portrait/**');
    await page.waitForSelector('canvas');
    await page.waitForSelector('#error',{state:'hidden'});
    fs.mkdirSync('debug',{recursive:true});
    const layout=await page.evaluate(()=>['canvas','aside','footer','nav'].map(sel=>{
      const b=document.querySelector(sel).getBoundingClientRect();
      return b.left>=-1 && b.right<=innerWidth+1 && b.top>=-1 && b.bottom<=innerHeight+1;
    }));
    assert.ok(layout.every(Boolean),'mobile controls or canvas outside viewport');
    await page.screenshot({path:'debug/mio-phone.png'});
    const dl=page.waitForEvent('download',{timeout:60000});
    await page.dispatchEvent('#save','click');
    await (await dl).saveAs('debug/portrait.glb');
    const data=fs.readFileSync('debug/portrait.glb');
    assert.equal(data.toString('ascii',0,4),'glTF');
    assert.equal(data.readUInt32LE(8),data.length);
    const gltf=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));
    assert.ok(gltf.images.length>=5 && gltf.meshes.length>=16);
    assert.ok(gltf.nodes.some(n=>n.name==='Face_front'));
    console.log('GLB',gltf.meshes.length,'meshes',gltf.images.length,'textures');
    await page.tap('#turn');
    await page.evaluate(()=>['smile','talk','wave','spin'].forEach(id=>document.getElementById(id).click()));
    for(const id of ['smile','talk','close','spin']) assert.equal(await page.getAttribute('#'+id,'aria-pressed'),'true');
    await page.waitForTimeout(900);
    assert.deepEqual(errors,[]);
    console.log('PASS',page.url());
  } finally {await browser.close()}
})();
