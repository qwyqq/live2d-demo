import * as T from '../studio3d/vendor/three.module.min.js';
import model from './art.js';
const art=Object.fromEntries(model.parts.map(part=>[part.id,part]));
const mid=377.72;
const clamp=T.MathUtils.clamp;
const smooth=(x,a,b)=>T.MathUtils.smoothstep(x,a,b);
function canvas(w,h){
  const el=document.createElement('canvas');el.width=w;el.height=h;return el;
}
function texture(im){
  const map=new T.Texture(im);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;map.needsUpdate=true;return map;
}
function group(parent,name,x=0,y=0,z=0){
  const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;
}
function material(map,alpha=false){
  return new T.MeshLambertMaterial({map,side:T.DoubleSide,alphaTest:alpha ? .36 : 0});
}
// Sample the painted outline, ignoring detached strands and compression specks.
function scan(part,y0,y1,side=0){
  const {im,crop:b}=part,w=im.width,h=im.height;
  const ctx=canvas(w,h).getContext('2d');ctx.drawImage(im,0,0);
  const data=ctx.getImageData(0,0,w,h).data;
  const rows=[];
  for(let y=y0;y<=y1;y+=2){
    const j=Math.round((y-b.y)*h/b.h);
    let a=Infinity,c=-Infinity;
    for(let i=0;i<w;i++){
      const x=b.x+i*b.w/w;
      if(side*(x-mid)<0 || !(data[4*(j*w+i)+3]>125))continue;
      a=Math.min(a,x);c=Math.max(c,x);
    }
    if(c-a>1)rows.push([y,a,c]);
  }
  return rows.map(([y,a,b],i)=>{
    const span=rows.slice(Math.max(0,i-3),i+4);
    const avg=k=>span.reduce((sum,r)=>sum+r[k],0)/span.length;
    return [y,avg(1),avg(2)];
  });
}
function grid(parent,name,mat,rows,cols,point){
  const xyz=[],uv=[],idx=[];
  for(let j=0;j<rows;j++)for(let i=0;i<=cols;i++){
    const [x,y,z,u,v]=point(i/cols,j);
    xyz.push(x,-y,z);uv.push(u,1-v);
    const k=j*(cols+1)+i;
    if(j&&i)idx.push(k-cols-2,k-1,k,k-cols-2,k,k-cols-1);
  }
  const g=new T.BufferGeometry();g.setIndex(idx);
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals();
  const mesh=new T.Mesh(g,mat);mesh.name=name;parent.add(mesh);return mesh;
}
// Each half of a cross-section has its own UV mapping. Only the front carries
// facial features. The rear uses the crown and uniform fabric as colour sources.
function volume(parent,part,rows,depth,origin,options={}){
  const {crop:b}=part;
  const front=options.material||material(texture(part.im),options.cut);
  const pieces=[];
  for(const sign of [1,-1]){
    const mat=sign===1?front:options.back||front;
    const piece=grid(parent,part.id+(sign===1?'_front':'_back'),mat,rows.length,options.cols||32,(s,j)=>{
      const [y,left,right]=rows[j],a=(s-.5)*Math.PI;
      const x=(left+right)/2+(right-left)/2*Math.sin(a);
      const h=Math.cos(a);
      const z=depth(x,y,(right-left)/2,h,sign);
      let u=(x-b.x)/b.w,v=(y-b.y)/b.h;
      if(sign<0&&options.rearUV)[u,v]=options.rearUV(u,v,x,y);
      // Pull grazing UVs in from the ink outline to avoid stretching a
      // single dark pixel across the sides of the sleeve or ponytail.
      if(sign>0 || !options.rearUV){
        u+=((left+right)/2-x)/b.w * .14*(1-smooth(h,0,.48));
      }
      return [x-origin[0],y-origin[1],z-origin[2],u,v];
    });
    pieces.push(piece);
  }
  return pieces;
}
// Sweep elliptical rings along a strand. Colour follows its circumference,
// so a profile view never samples a mirrored strip of the front illustration.
function strand(parent,name,sections,tint=1){
  const curves=[0,2,3,4].map(k=>new T.SplineCurve(sections.map(r=>new T.Vector2(r[1],r[k]))));
  const colors=[],base=new T.Color(0x393750),shine=new T.Color(0x80789f);
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const mesh=grid(parent,name,mat,49,32,(s,j)=>{
    const t=j/48,a=s*2*Math.PI;
    const [x,z,w,d]=curves.map(c=>c.getPoint(t));
    const band=Math.exp(-(((t-.27-.032*Math.cos(3*a))/.055)**2));
    const stripe=.5+.5*Math.cos(6*a+.8*Math.sin(t*5));
    const highlight=.24*stripe+.65*band*(.6+.4*stripe)+.18*Math.exp(-(((t-.8)/.16)**2));
    const color=base.clone().lerp(shine,highlight).multiplyScalar(tint*(.84+.16*Math.cos(a)));
    colors.push(...color.toArray());
    return [x.y+Math.max(.05,w.y)*Math.sin(a),x.x,z.y+Math.max(.05,d.y)*Math.cos(a),s,t];
  });
  mesh.geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return mesh;
}
function faceTextures(){
  const base=art.head_base,b=base.crop;
  const draw=(ctx,key,scale=1)=>{
    const {crop:c,im}=art[key];
    ctx.drawImage(im,c.x-b.x,c.y-b.y+c.h*(1-scale)/2,c.w,c.h*scale);
  };
  const maps=new Map();
  return (blink,smile,mouth)=>{
    const key=[blink,smile,mouth].join(':');
    if(maps.has(key))return maps.get(key);
    const image=canvas(600,728),ctx=image.getContext('2d');
    ctx.scale(image.width/b.w,image.height/b.h);
    draw(ctx,'head_base');draw(ctx,'brows');
    if(blink)draw(ctx,'eyes_closed');
    else {draw(ctx,'eye_white');draw(ctx,'iris')}
    if(mouth)draw(ctx,'mouth_open',mouth);
    else if(smile){
      ctx.strokeStyle='#863f4a';ctx.lineWidth=1.15;ctx.lineCap='round';
      ctx.beginPath();ctx.moveTo(71,170);ctx.quadraticCurveTo(84,181,97,170);ctx.stroke();
    }else draw(ctx,'mouth_closed');
    const map=texture(image);maps.set(key,map);return map;
  };
}
export async function build(){
  await Promise.all(Object.values(art).map(async p=>{
    p.im=new Image();p.im.src=p.src;await p.im.decode();
  }));
  const root=new T.Group(),body=group(root,'Torso'),head=group(body,'Head',0,-258,0);
  const maps=faceTextures(),skin=material(maps(false,false,0),true);
  const hairMat=material(texture(art.front_hair.im));
  // Cross sections are [height, half width, temple depth, front, rear].
  // Their front UVs project directly into the source, independently of depth.
  function loft(name,profile,part,front,back,rearUV,detail=()=>0){
    const b=part.crop;
    const curves=profile[0].slice(1).map((_,i)=>new T.SplineCurve(profile.map(r=>new T.Vector2(r[0],r[i+1]))));
    const rows=Array.from({length:81},(_,j)=>curves.map(c=>c.getPoint(j/80)));
    for(const sign of [1,-1]){
      grid(head,name+(sign>0?'_front':'_back'),sign>0?front:back,rows.length,64,(s,j)=>{
        const [width,edge,near,far]=rows[j],a=(s-.5)*Math.PI;
        const y=width.x,x=mid+width.y*Math.sin(a);
        const z=edge.y+Math.cos(a)*((sign>0?near:far).y-edge.y)+(sign===1?detail(x,y):0);
        let [u,v]=sign>0?[(x-b.x)/b.w,(y-b.y)/b.h]:rearUV(s,y,x);
        if(sign>0 && name==='Face'){
          const inward=(1-smooth(Math.cos(a),0,.42))*smooth(y,258,274)*(1-smooth(y,323,352));
          u+=(.5-u)*.22*inward;
          if(y>320)u+=(.5-u)*.29*smooth(y,310,340)*(1-smooth(Math.cos(a),0,.55));
        }
        return [x-mid,y-258,z,u,v];
      });
    }
  }
  const dark=new T.MeshLambertMaterial({color:0xffdfce,side:T.DoubleSide});
  loft('Face',[
    [156,.2,0,0,0],[170,42,0,33,-34],[206,69,0,57,-56],[239,74,0,67,-64],
    [260,70,0,69,-63],[278,65,1,70,-57],[296,60,5,70,-52],[311,52,11,69,-37],
    [324,44,19,66,-19],[335,33,30,62,1],[345,17,41,56,27],[352,.2,49,49,49]
  ],art.head_base,skin,dark,()=>[0,0],(x,y)=>7*Math.exp(-(((x-mid)/12)**2)-(((y-300)/10)**2)));
  const fringe=art.front_hair;
  // Extend the rear crown to the nape without mirroring bangs or clips.
  const crown=[
    [145,.2,0,0,0],[151,31,0,32,-34],[167,57,0,58,-60],[196,77,0,77,-80],
    [222,86,0,84,-88],[249,88,0,85,-89],[270,87,0,83,-86],
    [295,79,-2,69,-77],[316,67,-6,49,-63],[331,46,-11,27,-47],[342,.3,-20,-20,-20]
  ];
  const fringeMat=material(texture(fringe.im),true);
  loft('Crown',crown,fringe,fringeMat,hairMat,(s,y,x)=>{
    const seam=(1-smooth(Math.sin(s*Math.PI),0,.48))*(1-smooth(y,175,219));
    return [T.MathUtils.lerp(.5+(x-mid)/330,(x-fringe.crop.x)/fringe.crop.w,seam),
      T.MathUtils.lerp(.09+.26*(y-145)/197,(y-fringe.crop.y)/fringe.crop.h,seam)];
  });
  const locks=[],arms=[];
  for(const s of [-1,1]){
    const suffix=s<0?'l':'r';
    // Overlap the painted fringe with swept temple hair down to the nape.
    const sweep=(parent,id,pts,k)=>strand(parent,id+'_'+suffix,pts.map(([x,y,...r])=>[x*s,parent===head?y:-y,...r]),k);
    sweep(head,'Temple',[[43,-99,3,1,1],[70,-71,2,12,30],[79,-30,1,12,39],[78,7,0,12,38],[68,43,-10,10,28],[47,72,-22,2,4]],.94);
    sweep(head,'Sideburn',[[74,-57,19,2,2],[80,-22,25,9,13],[75,12,30,11,13],[69,49,35,8,10],[58,88,40,5,6],[41,114,44,.2,.2]],1.04);
    sweep(head,'Wisp',[[74,-16,36,2,3],[66,24,40,4,5],[59,47,48,3,3],[45,63,54,.1,.1]],1.14);
    const tie=group(head,'Tail_'+suffix,s*80,46,-32);
    sweep(tie,'Ponytail',[[10,16,0,.3,.3],[17,9,-2,14,15],[35,-29,-3,23,24],[41,-109,-6,21,22],[62,-199,-10,23,19],[83,-262,-2,15,14],[76,-296,14,8,9],[49,-317,28,.1,.1]]);
    sweep(tie,'Inner',[[10,9,0,1,1],[15,-21,12,14,14],[21,-115,9,12,13],[30,-194,12,12,13],[55,-249,24,10,9],[57,-280,32,5,6],[46,-301,41,.1,.1]],1.18);
    sweep(tie,'Outer',[[16,9,-4,1,1],[38,-27,-16,9,10],[53,-88,-21,9,9],[74,-170,-24,8,8],[101,-235,-19,6,7],[103,-266,-6,3,4],[94,-284,2,.1,.1]],.91);
    locks.push(tie);
    const arm=art['arm_'+suffix+'_sailor'],shoulder=[mid+s*92,409,-6];
    const joint=group(body,'Shoulder_'+suffix,s*92,-409,-6);
    volume(joint,arm,scan(arm,379,807),(x,y,r,h,sign)=>-6+sign*h*r*.92,shoulder,{cut:true});
    arms.push(joint);
  }
  const suit=art.body;
  const origin=[mid,0,0];
  volume(body,suit,scan(suit,322,840),(x,y,r,h,sign)=>{
    const pleat=smooth(y,707,790)*Math.cos((x-mid)*.19)*3;
    const shoulder=smooth(y,361,421);
    // Separate front and back profiles. A loose blouse bridges the
    // ribs, then hangs away from the waist before reaching the skirt.
    const waist=smooth(y,490,609),hem=smooth(y,622,790);
    const base=23+shoulder*33-waist*9+hem*40;
    const u=(x-mid)/Math.max(r,1);
    const chest=Math.exp(-(((y-483)/61)**2));
    const drape=chest*(17+9*Math.exp(-(((Math.abs(u)-.38)/.33)**2)));
    const collar=5*Math.exp(-(((y-416)/37)**2));
    const bow=9*Math.exp(-(((y-474)/35)**2)-((u/.34)**2));
    const front=base+drape+collar+bow+7*Math.exp(-(((y-553)/57)**2));
    const back=base+9*Math.exp(-(((y-437)/82)**2))-6*smooth(y,490,600);
    return h*((sign>0?front:-back)+sign*pleat);
  },origin,{cut:true,cols:64,rearUV:(u,v,x,y)=>y<363?[.5,v]:y<436?[.28,.076]:y<741?[.26+.06*u,.28+v*.26]:[u,v]});
  for(const side of [-1,1]){
    volume(body,suit,scan(suit,812,1321,side),(x,y,r,h,sign)=>sign*h*r*.93+smooth(y,1260,1320)*15,origin,{cut:true});
  }
  return {root,head,body,arms,locks,skin,maps};
}
