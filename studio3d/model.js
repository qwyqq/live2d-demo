import * as T from 'three';
const pi=Math.PI, V=T.Vector3;
const ink=0x242035, skin=0xffdbcb, white=0xfff8ef, pink=0xb73257, gold=0xffce87;
const hair=new T.MeshStandardMaterial({color:0x393553,roughness:.43});
const gloss=new T.MeshStandardMaterial({color:0x5e557f,roughness:.36});
const suit=new T.MeshStandardMaterial({color:0x39374e});
const skirt=new T.MeshStandardMaterial({color:0x292a43,side:T.DoubleSide});
const mats=new Map();
function material(c){
  if(c.isMaterial)return c;
  if(!mats.has(c))mats.set(c,new T.MeshStandardMaterial({color:c,side:T.DoubleSide,roughness:.72}));
  return mats.get(c);
}
function put(parent,obj,x=0,y=0,z=0){parent.add(obj);obj.position.set(x,y,z);return obj}
function group(p,...xyz){return put(p,new T.Group(),...xyz)}
function mesh(p,g,c,...xyz){return put(p,new T.Mesh(g,material(c)),...xyz)}
function oval(p,c,x,y,z,w,h,d){
  const o=mesh(p,new T.SphereGeometry(1,32,22),c,x,y,z);o.scale.set(w,h,d);return o;
}
// Rings advance from bottom to top. The seam is on the back.
function loft(p,c,rows,warp=()=>{},n=64){
  const pos=[],uv=[],idx=[];
  rows.forEach(([y,w,d,z=0,x=0],j)=>{
    for(let i=0;i<=n;i++){
      const a=(2*i/n-1)*pi,v=new V(x+w*Math.sin(a),y,z+d*Math.cos(a));
      warp(v,a,j);
      pos.push(...v.toArray());uv.push(i/n,(y-rows[0][0])/(rows.at(-1)[0]-rows[0][0]||1));
      const k=j*(n+1)+i;
      if(j&&i)idx.push(k-n-2,k-n-1,k,k-n-2,k,k-1);
    }
  });
  const g=new T.BufferGeometry();
  g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
  return mesh(p,g,c);
}
function line(p,c,pts,r){
  const path=new T.CatmullRomCurve3(pts.map(v=>new V(...v)));
  return mesh(p,new T.TubeGeometry(path,20,r,8,false),c);
}
// Tapered locks use interpolated sections so the ends curve to a point.
function lock(p,c,points){
  const curve=new T.CatmullRomCurve3(points.map(([x,y,z])=>new V(x,y,z)));
  const rows=[];
  for(let j=0;j<=24;j++){
    const t=j/24,i=Math.min(points.length-2,Math.floor(t*(points.length-1)));
    const v=curve.getPoint(t),radius=k=>T.MathUtils.lerp(points[i][k],points[i+1][k],t*(points.length-1)-i);
    rows.push([v.y,radius(3),radius(4),v.z,v.x]);
  }
  return loft(p,c,rows.reverse(),undefined,18);
}
function faceMap(blink,smile){
  const canvas=document.createElement('canvas');canvas.width=2048;canvas.height=1024;
  const g=canvas.getContext('2d');
  g.fillStyle='#ffe0cf';g.fillRect(0,0,2048,1024);g.translate(1024,512);
  function path(s,color,w=0){
    const a=new Path2D(s);g.fillStyle=g.strokeStyle=color;g.lineWidth=w;g.lineCap='round';w?g.stroke(a):g.fill(a);
  }
  function dot(x,y,w,h,color){g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,2*pi);g.fill()}
  for(const side of [-1,1]){
    g.save();g.scale(side,1);
    const blush=g.createRadialGradient(183,185,0,183,185,91);
    blush.addColorStop(0,'#ff75867a');blush.addColorStop(1,'#ff839200');dot(183,185,91,91,blush);
    path('M64 -54 Q146 -94 218 -58','#543248',9);
    if(blink)path('M66 97 Q138 26 221 83','#381c34',13);
    else{
      const shape='M65 85 Q100 -5 216 30 Q231 128 159 143 Q92 145 65 85';
      path(shape,'#fffafa');g.save();g.clip(new Path2D(shape));
      const iris=g.createLinearGradient(0,20,0,140);
      iris.addColorStop(0,'#1c1338');iris.addColorStop(.54,'#674196');iris.addColorStop(1,'#e4adff');
      dot(139,74,57,74,'#34234b');dot(139,74,52,69,iris);dot(139,71,26,43,'#291735');
      dot(139-side*26,44,15,18,'white');dot(139+side*32,98,8,9,'#fcdbff');
      path('M113 118 Q137 136 166 116','#ffcbfa',6);g.restore();
      path('M60 91 Q79 -4 209 14 L240 0 L225 28 L246 24 L218 58 Q216 37 191 33 Q101 14 60 91','#321c32');
      path('M168 143 Q199 141 214 119','#713e46',4);
    }
    g.restore();
  }
  path('M0 182 l-4 10 l7 3','#bf7968',3);
  if(smile){path('M-55 263 Q0 283 55 263 Q0 370 -55 263','#872f4b');path('M-30 296 Q0 278 30 296 Q0 334 -30 296','#ff8998')}
  else path('M-40 268 Q0 293 40 268','#994e53',5);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;return map;
}
export function createMio(){
  const root=new T.Group();root.name='Mio';
  const torso=group(root,0,3.2,0),head=group(torso,0,2.55,0);
  const maps=[faceMap(false,false),faceMap(true,false),faceMap(false,true),faceMap(true,true)];
  const faceMat=new T.MeshStandardMaterial({map:maps[0],roughness:1});
  loft(head,faceMat,[[-.79,.015,.01,.35],[-.74,.22,.23,.25],[-.61,.43,.455,.13],[-.45,.58,.57,.07],[-.34,.64,.62,.04],[-.285,.66,.64,.028],[-.23,.68,.655,.02],[0,.72,.69],[.32,.69,.65],[.57,.53,.53],[.75,.24,.24],[.8,.001,.001]],
    (v,a)=>{v.z+=.046*Math.exp(-a*a*52-((v.y+.28)**2)*190)},96);
  oval(torso,skin,0,1.79,0,.19,.47,.19);
  // Hair cap with an open forehead and a lower nape.
  const cap=Array.from({length:27},(_,i)=>{
    const t=i/26;return [t,1,1];
  });
  loft(head,hair,cap,(v,a,i)=>{
    const t=i/26,theta=(1-t)*(2.5-1.26*T.MathUtils.smoothstep(Math.cos(a),.15,.82));
    v.set(.81*Math.sin(a)*Math.sin(theta),.94*Math.cos(theta)+.04,.795*Math.cos(a)*Math.sin(theta)-.05);
  },96);
  const tails=[],arms=[],elbows=[];
  // A small enamel star on the left fringe.
  const star=new T.Shape();
  for(let i=0;i<10;i++){
    const r=i%2?.044:.097,a=pi/2+i*pi/5;
    star[i?'lineTo':'moveTo'](r*Math.cos(a),r*Math.sin(a));
  }
  star.closePath();
  mesh(head,new T.ExtrudeGeometry(star,{depth:.018,bevelThickness:.007,bevelSize:.007,bevelSegments:2}),white,-.572,.237,.658).rotation.y=-.52;
  for(const s of [-1,1]){
    oval(head,skin,s*.678,-.22,0,.105,.16,.086);
    oval(head,gold,s*.742,-.34,.048,.038,.047,.038);
    const tail=group(head,s*.74,.34,-.28);tails.push(tail);
    oval(tail,pink,0,0,0,.18,.19,.2);
    for(let j=-1;j<=1;j++)lock(tail,j===0?gloss:hair,[
      [0,.12,0,.07,.08],[s*.21,-.14,j*.115,.16,.15],[s*.29,-.83,j*.16,.155,.15],
      [s*(.36+j*.08),-1.77,.15*j-.13,.155,.125],[s*(.6+j*.14),-2.51-j*.14,-.34+j*.18,.105,.1],
      [s*(.45+j*.23),-2.97-j*.17,-.51+j*.21,.002,.002]]);
    lock(head,hair,[[s*.4,.72,.19,.14,.14],[s*.655,.32,.30,.135,.22],[s*.68,-.23,.33,.095,.15],[s*.63,-.71,.43,.066,.09],[s*.47,-1.01,.52,.002,.002]]);
    for(let j=0;j<3;j++){
      const a=.09+j*.205;
      lock(head,hair,[[s*a*.4,.89,.11,.07,.09],[s*a*.73,.68,.48-.09*j,.155,.11],[s*a,.36,.68-j*j*.046,.154,.089],[s*(a+.055),.15,.726-j*j*.048,.105,.065],[s*(a+.13),.015-.09*j,.73-j*j*.045,.002,.002]]);
    }
    for(let k=0;k<2;k++)line(head,white,[[s*.492,.17+k*.071,.661],[s*.68,.24+k*.071,.515]],.018);
  }
  // Pleated uniform, sailor collar, piping and ribbon.
  const hem=(v,a,j)=>{const k=1+.047*Math.cos(22*a);v.x*=k;v.z*=k};
  loft(root,skirt,[[2.39,.856,.566],[2.46,.85,.564],[2.91,.674,.441],[3.32,.49,.34]],hem,176);
  loft(root,white,[[2.46,.856,.567],[2.49,.845,.561]],hem,176);
  oval(root,ink,0,2.42,0,.84,.035,.55);
  loft(torso,suit,[[-.1,.55,.37],[0,.57,.39],[.44,.46,.31],[.78,.54,.38],[1.12,.63,.408],[1.38,.65,.32],[1.5,.49,.24],[1.56,.19,.18]]);
  loft(torso,ink,[[-.1,.56,.38],[.028,.58,.401]]);
  loft(torso,white,[[1.06,.661,.445],[1.29,.681,.455],[1.42,.68,.366],[1.53,.53,.29],[1.61,.21,.206]],
    (v,a,j)=>{v.y-=Math.pow(Math.max(0,Math.cos(a)),5)*[.24,.155,.09,0,0][j]});
  loft(torso,ink,[[1.12,.675,.458],[1.151,.677,.461]],(v,a)=>{v.y-=Math.pow(Math.max(0,Math.cos(a)),5)*.22});
  const bow=group(torso,0,.92,.47);
  for(const s of [-1,1]){
    oval(bow,pink,.165*s,.02,0,.19,.125,.078).rotation.z=s*.31;
    oval(bow,pink,.088*s,-.16,-.008,.074,.214,.046).rotation.z=s*.36;
    line(bow,0xe36582,[[s*.04,0,.068],[s*.23,.06,.076]],.009);
    const arm=group(torso,s*.58,1.24,0);arms.push(arm);
    oval(arm,suit,0,0,0,.226,.227,.221);
    loft(arm,suit,[[-.83,.174,.17],[-.5,.204,.206],[0,.225,.22]]);
    const elbow=group(arm,0,-.79,0);elbows.push(elbow);
    oval(elbow,suit,0,0,0,.182,.19,.18);
    loft(elbow,suit,[[-.8,.127,.125],[-.65,.19,.184],[-.54,.19,.186],[0,.172,.168]]);
    loft(elbow,ink,[[-.84,.13,.129],[-.686,.155,.151]]);
    loft(elbow,white,[[-.762,.15,.148],[-.736,.154,.15]]);
    oval(elbow,skin,0,-.926,0,.104,.174,.083);
    for(let j=0;j<4;j++)oval(elbow,skin,(j-1.5)*.046,-1.063,0,.028,.118-.019*Math.abs(j-1),.036);
    oval(elbow,skin,-s*.098,-.97,.044,.038,.1,.04).rotation.z=-s*.4;
    const leg=group(root,s*.303,0,0);
    loft(leg,skin,[[1.48,.162,.16],[1.76,.176,.17],[2.45,.248,.24],[2.79,.234,.24]]);
    loft(leg,0x302e43,[[.16,.126,.13],[.49,.118,.125],[1.11,.171,.176],[1.49,.171,.17],[1.82,.19,.189]]);
    loft(leg,ink,[[1.77,.194,.195],[1.84,.194,.195]]);
    oval(leg,0x251f32,0,.188,.093,.19,.16,.338);
    oval(leg,0x151223,0,.077,.096,.196,.076,.347);
    line(leg,0x785769,[[-.158,.229,.194],[0,.316,.198],[.158,.229,.194]],.028);
    oval(leg,gold,0,.316,.207,.045,.021,.032);
  }
  oval(bow,0xe34a6a,0,0,.058,.085,.101,.062);
  for(let j=0;j<3;j++)oval(torso,gold,0,.135+j*.2,[.373,.335,.333][j],.034,.034,.023);
  const outfits=[[0x39374e,0x292a43],[0x4d263e,0x28172e],[0x27616e,0x173043]];
  const dyes=[[0x393553,0x5e557f],[0xa24f77,0xd487ab],[0x456290,0x819cc9],[0x89849c,0xbab6ce]];
  function paint(palette,i,a,b){const [x,y]=palette[i%palette.length];a.color.setHex(x);b.color.setHex(y)}
  return {root,dye:i=>paint(dyes,i,hair,gloss),dress:i=>paint(outfits,i,suit,skirt),
    update(t,mood,wave){
      torso.scale.y=1+.004*Math.sin(2*t);
      head.rotation.set(.028*Math.sin(1.3*t),.095*Math.sin(.87*t),.04*Math.sin(1.5*t));
      faceMat.map=maps[(mood?2:0)+(t%4.3>4.14?1:0)];
      arms.forEach((arm,i)=>{
        const s=i*2-1,f=i?wave:0;
        arm.rotation.z=s*(.245+.028*Math.sin(2*t)+f*1.25);
        elbows[i].rotation.z=s*f*(1.37+.26*Math.sin(t*10));
        elbows[i].rotation.x=-.16-.2*f;
        const tail=tails[i];
        tail.rotation.z=s*(.05+.048*Math.sin(1.7*t+i));
        tail.rotation.x=.15+.041*Math.sin(t*1.4);
      });
    }};
}
