// Rigid alignment in mm. Only the scan transform can change.
(function(root){
'use strict';
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>Math.sqrt(dot(a,a));
const mat=(R,x)=>R.map(a=>dot(a,x)),map=(T,p)=>add(mat(T.R,p),T.t),eye=n=>Array.from({length:n},(_,i)=>Array.from({length:n},(_,j)=>+(i===j)));
const transpose=A=>A[0].map((_,i)=>A.map(a=>a[i])),product=(A,B)=>transpose(transpose(B).map(c=>mat(A,c)));
const mean=(x,w)=>mul(x.reduce((s,p,i)=>add(s,mul(p,w[i])),[0,0,0]),1/w.reduce((a,b)=>a+b,0));
const pct=(arr,q)=>arr.slice().sort((a,b)=>a-b)[Math.floor((arr.length-1)*q)];
const rad=Math.PI/180;
function rotation(axis,theta){
 const a=(axis+1)%3,b=(axis+2)%3,r=eye(3);
 r[a][a]=r[b][b]=Math.cos(theta);r[b][a]=Math.sin(theta);r[a][b]=-r[b][a];return r;
}
// Horn's unit quaternion solution, diagonalized by Jacobi rotations.
function rigid(x,y,w=x.map(()=>1)){
 const m=mean(x,w),n=mean(y,w),S=eye(3).map(r=>r.map(()=>0));
 x.forEach((p,i)=>{const a=sub(p,m),b=sub(y[i],n);for(let j=0;j<3;j++)for(let k=0;k<3;k++)S[j][k]+=w[i]*a[j]*b[k]});
 const [[a,b,c],[d,e,f],[g,h,i]]=S;
 let M=[[a+e+i,f-h,g-c,b-d],[f-h,a-e-i,b+d,c+g],[g-c,b+d,e-a-i,f+h],[b-d,c+g,f+h,i-a-e]],V=eye(4);
 for(let it=0;it<50;it++){
   let p=0,q=1;
   for(let j=0;j<4;j++)for(let k=j+1;k<4;k++)if(Math.abs(M[j][k])>Math.abs(M[p][q])){p=j;q=k}
   if(Math.abs(M[p][q])<1e-9)break;
   const t=Math.atan2(2*M[p][q],M[q][q]-M[p][p])/2,C=Math.cos(t),D=Math.sin(t);
   for(const row of [...M,...V]){let u=row[p],v=row[q];row[p]=C*u-D*v;row[q]=D*u+C*v}
   for(let j=0;j<4;j++){let u=M[p][j],v=M[q][j];M[p][j]=C*u-D*v;M[q][j]=D*u+C*v}
 }
 const vals=M.map((r,k)=>r[k]),idx=vals.indexOf(Math.max(...vals)),[s,l,u,v]=V.map(r=>r[idx]);
 const R=[[1-2*(u*u+v*v),2*(l*u-s*v),2*(l*v+s*u)],[2*(l*u+s*v),1-2*(l*l+v*v),2*(u*v-s*l)],[2*(l*v-s*u),2*(u*v+s*l),1-2*(l*l+u*u)]];
 return {R,t:sub(n,mat(R,m))};
}
function closest(p,path){
 let best=Infinity,j=0,f=0;
 for(let k=1;k<path.length;k++){
  const a=path[k-1],b=path[k],x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],dx=p[0]-a[0],dy=p[1]-a[1],dz=p[2]-a[2];
  const t=Math.max(0,Math.min(1,(dx*x+dy*y+dz*z)/(x*x+y*y+z*z||1)));
  const d=(dx-t*x)**2+(dy-t*y)**2+(dz-t*z)**2;
  if(d<best){best=d;j=k;f=t}
 }
 return {j,f,d:Math.sqrt(best),q:add(path[j-1],mul(sub(path[j],path[j-1]),f))};
}
function estimate(data,pts,curve,at){
 if(pts.length!==137||!pts[4]||!pts[126]||pts[4].line!==50||pts[126].line!==206)throw Error('This trial requires the left E7 standard perimeter.');
 const xyz=p=>[p.x*25.4,p.y*25.4,p.z*25.4];
 const holes=[128,129,130,132].map((i,j)=>{
  const p=pts[i],b=p.b*rad,c=p.c*rad;
  return sub(xyz(p),mul([Math.sin(b)*Math.cos(c),Math.sin(b)*Math.sin(c),Math.cos(b)],j===3?50.8:25.4));
 });
 const axis=p=>[Math.sin(p.b*rad)*Math.cos(p.c*rad),Math.sin(p.b*rad)*Math.sin(p.c*rad),Math.cos(p.b*rad)];
 const path=[xyz(pts[4])],axes=[axis(pts[4])];
 for(let i=5;i<=126;i++){
  const c=curve(pts,i);
  if(c)for(let j=1;j<12;j++){
   path.push(xyz(at(c,j/12)));
   axes.push(add(mul(axis(pts[i-1]),1-j/12),mul(axis(pts[i]),j/12)));
  }
  axes.push(axis(pts[i]));
  path.push(xyz(pts[i]));
 }
 const edges=data.edges,anchors=data.anchors,base=rigid(anchors,holes);
 const refs=[];
 edges.slice(0,7).forEach(e=>e.points.forEach((p,i)=>{if(!e.flags[i]&&i%4===0)refs.push(p)}));
 function evaluate(T){
  const ds=[],hd=anchors.map((p,i)=>norm(sub(map(T,p),holes[i])));
  const lines=edges.map((e,k)=>{
   const points=e.points.map(p=>map(T,p)),radial=[],axial=[],dist=points.map((p,i)=>{
    const {j,f,q,d}=closest(p,path);
    if(!e.flags[i]){
     const v=add(mul(axes[j-1],1-f),mul(axes[j],f)),z=dot(sub(p,q),v)/(norm(v)||1);
     radial.push(Math.sqrt(Math.max(0,d*d-z*z))-25.4*3/32);
     axial.push(z);
    }
    return d;
   }),valid=dist.filter((v,i)=>!e.flags[i]);
   if(k<7)ds.push(...valid);
   return {points,dist,radial:pct(radial,.5),axial:pct(axial,.5),flags:e.flags,name:e.name,median:pct(valid,.5),p95:pct(valid,.95)};
  });
  return {lines,hd,rms:Math.sqrt(hd.reduce((v,x)=>v+x*x,0)/hd.length),median:pct(ds,.5),p95:pct(ds,.95),count:ds.length};
 }
 const start=evaluate(base);
 let auto=base;
 // Bounded robust ICP. Keep total landmark influence comparable to the reliable exterior seam samples.
 for(let it=0;it<18;it++){
  const x=anchors.slice(),y=holes.slice(),w=x.map(()=>refs.length/4);
  for(const p of refs){
   const {d,q}=closest(map(auto,p),path);
   if(d<=10){x.push(p);y.push(q);w.push(Math.min(1,4/Math.max(.001,d)))}
  }
  const next=rigid(x,y,w);
  if(anchors.some(p=>norm(sub(map(next,p),map(base,p)))>3))break;
  auto=next;
 }
 let result=evaluate(auto);
 if(result.median>start.median||result.rms>start.rms+1){auto=base;result=start}
 return {base,auto,evaluate,start,result,holes,anchors,path};
}
function adjust(T,delta,pivot){
 let r=eye(3);
 for(let i=0;i<3;i++)r=product(rotation(i,delta[3+i]*rad),r);
 return {R:product(r,T.R),t:add(add(pivot,mat(r,sub(T.t,pivot))),delta.slice(0,3))};
}
root.ScanFit={add,sub,mul,mat,dot,norm,transpose,product,rotation,map,adjust,estimate,rigid,closest};
})(globalThis);
(function(S){
'use strict';
const {mat,sub,add,mul,product,map,dot,transpose,norm}=S;
function decode(data){
 const bytes=Uint8Array.from(atob(data.skin),a=>a.charCodeAt(0));
 const [n,m]=new Uint32Array(bytes.buffer,0,2);
 if(!n||n>400000||m%3||bytes.length!==8+9*n+3*m)throw Error('Invalid mesh');
 const p=new Int16Array(bytes.buffer,8,n*3),normal=new Int8Array(bytes.buffer,8+6*n,n*3);
 const ind=new Uint32Array(m);
 for(let i=0,j=8+9*n;i<m;i++,j+=3){
  ind[i]=bytes[j]|(bytes[j+1]<<8)|(bytes[j+2]<<16);
  if(ind[i]>=n)throw Error('Invalid mesh index');
 }
 return {p,normal,ind,origin:data.origin,n,m};
}
function shade(ctx,geo,T,frame,w,h){
 const {p,normal,ind,origin,n,m}=geo,{basis,center,scale}=frame;
 const [x,y,z]=product(basis,T.R),[cx,cy,cz]=mat(basis,sub(map(T,origin),center));
 const img=ctx.createImageData(w,h),pixels=img.data,depth=new Float32Array(w*h).fill(-1e8),v=new Float32Array(n*4);
 const light=add(add(mul(x,-.26),mul(y,-.48)),mul(z,.76));
 for(let i=0,k=0;i<p.length;i+=3,k+=4){
  const a=p[i]/60,b=p[i+1]/60,c=p[i+2]/60;
  v[k]=w/2+(cx+x[0]*a+x[1]*b+x[2]*c)*scale;
  v[k+1]=h/2+(cy+y[0]*a+y[1]*b+y[2]*c)*scale;
  v[k+2]=cz+z[0]*a+z[1]*b+z[2]*c;
  const li=(normal[i]*light[0]+normal[i+1]*light[1]+normal[i+2]*light[2])/127;
  v[k+3]=Math.max(41,94+138*li+20*Math.max(0,li)**14);
 }
 for(let f=0;f<m;f+=3){
  const a=ind[f]*4,b=ind[f+1]*4,d=ind[f+2]*4;
  const x0=v[a],y0=v[a+1],x1=v[b],y1=v[b+1],x2=v[d],y2=v[d+1];
  const l=Math.max(0,Math.ceil(Math.min(x0,x1,x2))),r=Math.min(w-1,Math.floor(Math.max(x0,x1,x2)));
  const top=Math.max(0,Math.ceil(Math.min(y0,y1,y2))),bottom=Math.min(h-1,Math.floor(Math.max(y0,y1,y2)));
  if(r<l||bottom<top)continue;
  const dx=x1-x0,dy=y1-y0,ex=x2-x0,ey=y2-y0,det=dx*ey-dy*ex;
  if(Math.abs(det)<1e-7)continue;
  for(let j=top;j<=bottom;j++)for(let i=l;i<=r;i++){
   const u=((i-x0)*ey-(j-y0)*ex)/det,s=((j-y0)*dx-(i-x0)*dy)/det;
   if(u<0||s<0||u+s>1)continue;
   const k=j*w+i,zd=v[a+2]*(1-u-s)+v[b+2]*u+v[d+2]*s;
   if(zd<=depth[k])continue;
   depth[k]=zd;
   const val=v[a+3]*(1-u-s)+v[b+3]*u+v[d+3]*s;
   pixels[4*k]=val*.86;pixels[4*k+1]=val*.96;pixels[4*k+2]=val+3;pixels[4*k+3]=255;
  }
 }
 ctx.putImageData(img,0,0);
}
function heat(d){return d<2?'#18dcc5':d<4?'#fcd34d':d<6?'#ff873a':'#ff527c'}
function screen(p,F,w,h){const q=sub(p,F.center);return [w/2+F.scale*dot(q,F.basis[0]),h/2+F.scale*dot(q,F.basis[1])]}
function lines(ctx,state,frame,w,h,options={}){
 const {fit,T,result}=state,{heatmap=false,seams=true,path=true,anchors=false,size=1,focus=-1}=options;
 const pos=p=>screen(p,frame,w,h);
 ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
 function stroke(pts,width,color){
  ctx.beginPath();ctx.moveTo(...pts[0]);for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);
  ctx.lineWidth=size*width;ctx.strokeStyle=color;ctx.stroke();
 }
 if(seams)result.lines.forEach((e,j)=>{
  const p=e.points.map(pos);ctx.globalAlpha=focus<0||j===focus?1:.38;
  stroke(p,5,'#102d41b0');
  let k=0;
  while(k<p.length-1){
   const style=i=>e.flags[i]?'check':heatmap?heat(e.dist[i]):'#2cf3cf';
   const key=style(k);let l=k+1;while(l<p.length-1&&style(l)===key)l++;
   ctx.setLineDash(key==='check'?[3*size,5*size]:[]);
   stroke(p.slice(k,l+1),2.8,key==='check'?'#ffffff':key);k=l;
  }
  ctx.setLineDash([]);ctx.globalAlpha=1;
 });
 if(path){
  const p=fit.path.map(pos);
  stroke(p,4.2,'#24102abe');stroke(p,2.2,heatmap?'#f0f7ff':'#fc79d3');
 }
 if(anchors)fit.holes.forEach((p,i)=>{
  const q=pos(map(T,fit.anchors[i])),a=pos(p);
  stroke([q,a],2,'#fff');
  ctx.strokeStyle='#ffc45a';ctx.lineWidth=2*size;ctx.beginPath();ctx.arc(...q,7*size,0,Math.PI*2);ctx.stroke();
  ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(...a,2.7*size,0,Math.PI*2);ctx.fill();
 });
 ctx.restore();
}
function frame(basis,points,w,h,fraction=.78,zoom=1,pan=[0,0]){
 const span=basis.map(ax=>{let l=Infinity,r=-Infinity;for(const p of points){const f=dot(ax,p);l=Math.min(l,f);r=Math.max(r,f)}return [l,r]});
 const scale=fraction*zoom*Math.min(w/Math.max(1,span[0][1]-span[0][0]),h/Math.max(1,span[1][1]-span[1][0]));
 const center=mat(transpose(basis),span.map(([l,r],i)=>(l+r)/2-(pan[i]||0)/scale));
 return {basis,center,scale};
}
Object.assign(S,{decode,shade,heat,screen,lines,frame});
})(globalThis.ScanFit);
