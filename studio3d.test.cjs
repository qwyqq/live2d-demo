const launch=require('./test-browser.cjs'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
const b=await launch();
try{
const p=await b.newPage({viewport:{width:800,height:830}});
const errors=[];p.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,250))});
fs.mkdirSync('debug',{recursive:true});
await p.route('http://localhost/3d/**',route=>{
 const file=new URL(route.request().url()).pathname.slice(4)||'index.html';
 return route.fulfill({path:'studio3d/'+file,contentType:file.endsWith('.js')?'application/javascript':'text/html; charset=utf-8'});
});
await p.goto('http://localhost/3d/');
await p.waitForSelector('#error',{state:'hidden',timeout:12000});
async function snap(name){await p.waitForTimeout(850);await p.screenshot({path:'debug/'+name+'.png'})}
await p.dispatchEvent('#reset','click');await snap('front');
const download=p.waitForEvent('download');await p.dispatchEvent('#save','click');
await (await download).saveAs('debug/Mio.glb');
const data=fs.readFileSync('debug/Mio.glb');assert.equal(data.toString('ascii',0,4),'glTF');assert.equal(data.readUInt32LE(8),data.length);
const json=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)));assert.ok(json.meshes.length>50);
console.log(json.meshes.length,'meshes',data.length,'bytes');
for(const [x,name] of [[375,'profile'],[549,'back']]){
 await p.dispatchEvent('#reset','click');await p.mouse.move(200,400);await p.mouse.down();await p.mouse.move(x,400);await p.mouse.up();await snap(name);
}
await p.dispatchEvent('#reset','click');await p.dispatchEvent('#close','click');await snap('portrait');
await p.setViewportSize({width:390,height:844});await p.dispatchEvent('#reset','click');await p.dispatchEvent('#style','click');await p.dispatchEvent('#smile','click');await p.dispatchEvent('#hair','click');await p.dispatchEvent('#wave','click');await snap('phone3d');
assert.deepEqual(errors,[]);
}finally{await b.close()}
})();
