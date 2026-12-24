// Land Cruiser pilot. The alignment workspace is isolated from the motion editor.
(function(S){
'use strict';
const {map,sub,add,mul,mat,product,rotation,transpose}=S;
const baseCamera=[[-.970946513,.158506685,.179272141],[.103893827,.954099864,-.280890587],[.215566561,.254104467,.942847802]];
const deg=Math.PI/180;
const camera=([a,b,c])=>product(rotation(2,c*deg),product(rotation(0,b*deg),product(rotation(1,a*deg),baseCamera)));
const views=[[19,-12,6],[0,0,0],[-28,-5,0],[10,65,8]];
const presets=[[-16,2,7],[-1,-32,2],[51,-7,7],[37,-32,7],[44,-36,7],[34,-42,9],[34,14,10],[10,72,8],[10,72,8],[10,72,8]];
const fmt=x=>x.toFixed(2);
const labels=['Wheel arch','Upper horizontal','Vertical return','Center ledge','Step corner','Step edge','Rear panel drop','Underside A','Underside B','Underside C'];
function check(data){
 const triple=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<5000);
 if(data.version!=='lc-left-e7-v1'||!triple(data.origin)||typeof data.skin!=='string'||data.skin.length>6000000||!Array.isArray(data.anchors)||data.anchors.length!==4||!data.anchors.every(triple)||!Array.isArray(data.edges)||data.edges.length!==10||!data.edges.every(e=>Array.isArray(e.points)&&e.points.length>1&&e.points.length<1000&&e.points.every(triple)&&Array.isArray(e.flags)&&e.flags.length===e.points.length&&e.flags.every(x=>[0,1,2].includes(x)))||typeof data.source!=='string'||data.source.length>20000||!data.source.includes('(PROGRAM NAME: Land Cruiser - Left)'))throw Error('Open the LandCruiser-E7-Alignment.html file from this trial.');
}
function mount(el,data,api){
 check(data);
 const geo=S.decode(data),parsed=api.parse(data.source),fit=S.estimate(data,parsed.pts,api.curve,api.at);
 let T=fit.auto,result=fit.result,mode='auto',delta=[0,0,0,0,0,0],focus=-1,basis=camera(views[0]),pan=[0,0],zoom=1,drag=null,locked=true,pivot=0;
 const center=fit.holes.reduce((p,q)=>add(p,mul(q,.25)),[0,0,0]);
 const pivots=[center,...fit.holes,fit.path[0]];
 el.className='lcFit';
 el.innerHTML=`
 <header><div><small>ECOOLOGICAL &nbsp; / &nbsp; SCAN ALIGNMENT &nbsp; • &nbsp; 01</small>
 <h2>Land Cruiser <span>Left rear bumper</span></h2></div><div class="lcTag">E7 &nbsp; / &nbsp; STANDARD LEADING EDGE</div></header>
 <div class="lcGrid">
  <div class="lcViewer">
   <div class="lcNav"><div><button data-viewnum="0">Overview</button><button data-viewnum="1">Rear</button><button data-viewnum="2">Side</button><button data-viewnum="3">Below</button></div>
   <div><button data-c="out" aria-label="Zoom out">−</button><button data-c="in" aria-label="Zoom in">+</button><button data-c="home">Fit</button></div></div>
   <div class="lcStage"><canvas data-c="scene" aria-label="3D bumper mesh with seam and E7 path"></canvas><span data-c="caption"></span></div>
   <div class="lcLegend"><label><input type="checkbox" data-c="seam" checked><i></i> Scan seams</label><label><input type="checkbox" data-c="path" checked><i data-c="swatch"></i> E7 path</label><label><input type="checkbox" data-c="anchors"> Landmarks</label><label><input type="checkbox" data-c="heat"> Distance map</label>
   <label>Surface <input type="range" min="0" max="100" data-c="opacity" value="90"></label></div>
   <div data-c="key" hidden><b style="color:#18dcc5">● &lt;2</b> &nbsp; <b style="color:#fcd34d">● 2–4</b> &nbsp; <b style="color:#ff873a">● 4–6</b> &nbsp; <b style="color:#ff527c">● ≥6 mm</b> &nbsp; · &nbsp; Nearest path distance</div>
   <div class="lcTip" data-c="hint"></div>
  </div>
  <aside>
   <div class="lcChoice"><button data-c="base">Landmarks</button><button data-c="auto">Edge fit</button></div>
   <div class="lcMetrics"><div><small>Exterior median</small><strong data-c="median"></strong></div><div><small>Landmark RMS</small><strong data-c="rms"></strong></div></div>
   <div class="lcRow lcTop"><b>Inspect a seam</b><span>Median · mm</span></div>
   <div data-c="list"></div>
   <p>Underside rows are checks only. Dashed white spans mark uncertain scan data.</p>
  </aside>
 </div>
 <details class="lcAdjust"><summary>Fine-tune the scan <span data-c="state">Locked</span></summary>
 <div class="lcNav"><div><button data-c="lock">Unlock scan</button><button data-c="reset">Reset adjustments</button></div>
 <div><label>Pivot <select data-c="pivot"><option>Landmark center</option><option>Fastener 1</option><option>Fastener 2</option><option>Fastener 3</option><option>Sensor</option><option>Point 4</option></select></label></div></div>
 <div class="lcAxes"></div><div class="lcNav"><span>Move in program axes. Rotations use X, then Y, then Z. The G-code stays fixed.</span>
 <div><button data-c="save">Save placement</button><label class="lcBtn">Restore<input type="file" accept=".json" data-c="restore" hidden></label></div></div></details>
 <div class="lcFoot"><b>Visual alignment only</b> · Distances compare the vehicle seams with the estimated XYZ path at points 4–126. They are not installed gaps or trim corrections. Cutter radius, length adjustment, fixture offsets and part flex are unresolved.</div>
 <details><summary>Inspect the 3/16″ cutter reference</summary><p>Choose a seam to inspect. At each sample we take the nearest point on the XYZ trace, estimate the B/C tool axis there and resolve the distance along and across that axis. The radial value subtracts the 2.381 mm tool radius. A negative value falls inside an imaginary cylinder extended in both directions. Axial values point toward the holder when positive.</p><p data-c="radius"></p><p>These are geometric references only. The actual contact height, flute length and machine offsets are unknown. This check does not drive placement or predict material removal.</p></details>
 <details><summary>How the fit works and what to verify</summary><p>Three fastener heads and the parking sensor are matched to centers estimated from the one- and two-inch approach moves. The edge fit refines that rigid placement using seven exterior traces. It excludes the three underside traces and uncertain samples. No scale or deformation is applied. The landmark RMS uses all four markers that helped establish the pose, so it is not an independent accuracy test.</p>
 <p>The display mesh is reduced from Land Cruiser - Rear Side.stl. Measurements use the fitted seam coordinates from the original scan. The purple line follows the left E7 standard program with approximate G05 smoothing. The commanded tip is a reference only. A 3/16-inch cutter is listed, but the contact height and active tool compensation are unverified. Check actual fixture references and the installed overlay before drawing conclusions about trim.</p></details>`;
 const $=k=>el.querySelector('[data-c="'+k+'"]'),canvas=$('scene'),g=canvas.getContext('2d'),skin=document.createElement('canvas'),sg=skin.getContext('2d');
 const rows=labels.map((s,i)=>{
  const b=document.createElement('button');b.className='lcRow';b.innerHTML='<span>'+s+'</span><b></b>';b.onclick=()=>choose(i);$('list').append(b);return b;
 });
 const inputs=['X · mm','Y · mm','Z · mm','X · °','Y · °','Z · °'].map((s,i)=>{
  const label=document.createElement('label');label.textContent=s;
  const x=document.createElement('input');x.type='number';x.step=i<3?'.127':'.1';x.min=i<3?-100:-180;x.max=-Number(x.min);
  x.onchange=()=>{if(!locked&&x.value&&x.checkValidity())delta[i]=Number(x.value);refresh()};
  label.append(x);el.querySelector('.lcAxes').append(label);return x;
 });
 let frame,queued=false,dirty=true;
 function redraw(rebuild=true){
  dirty=dirty||rebuild;if(queued)return;queued=true;
  requestAnimationFrame(()=>{queued=false;paint()});
 }
 function paint(){
  const w=canvas.clientWidth,h=canvas.clientHeight;if(w<1||h<1)return;
  const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(2100000/(w*h)));
  const W=Math.round(w*ratio),H=Math.round(h*ratio);
  if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;dirty=true}
  const points=focus<0?fit.path:fit.result.lines[focus].points;
  frame=S.frame(basis,points,w,h,focus<0?.8:.64,zoom,pan);
  if(dirty){
   const f=drag?Math.min(1,Math.sqrt(265000/(w*h))):ratio;
   skin.width=Math.round(f*w);skin.height=Math.round(f*h);
   S.shade(sg,geo,T,{...frame,scale:frame.scale*f},skin.width,skin.height);dirty=false;
  }
  g.setTransform(ratio,0,0,ratio,0,0);g.fillStyle='#112936';g.fillRect(0,0,w+1,h+1);
  g.globalAlpha=Number($('opacity').value)/100;g.drawImage(skin,0,0,w,h);g.globalAlpha=1;
  S.lines(g,{fit,T,result},frame,w,h,{size:w<600?.78:1,focus,heatmap:$('heat').checked,seams:$('seam').checked,path:$('path').checked,anchors:$('anchors').checked});
 }
 function choose(i){
  focus=i;basis=camera(i<0?views[0]:presets[i]);zoom=1;pan=[0,0];updateLabels();redraw();
 }
 function updateLabels(){
  const manual=delta.some(Boolean);
  const stat=result.lines[focus<0?1:focus];
  $('radius').textContent=labels[focus<0?1:focus]+'  /  Median radial difference '+fmt(stat.radial)+' mm  ·  Median axial position '+fmt(stat.axial)+' mm';
  $('caption').textContent=(focus<0?'All seams':labels[focus])+'  /  '+(mode==='auto'?'Edge fit':'Landmarks')+(manual?' + manual':'');
  $('median').textContent=fmt(result.median)+' mm';$('rms').textContent=fmt(result.rms)+' mm';
  $('key').hidden=!$('heat').checked;$('swatch').style.background=$('heat').checked?'#f0f7ff':'#fc79d3';
  $('state').textContent=locked?'Locked':'Move scan';$('lock').textContent=locked?'Unlock scan':'Lock scan';
  $('pivot').disabled=locked;$('pivot').value=$('pivot').options[pivot].value;
  $('hint').textContent=(locked?'Drag to orbit · Shift-drag to pan':'Drag to move scan · Shift-drag to orbit')+' · Scroll to zoom · Lines show through the mesh';
  for(const k of ['auto','base'])$(k).setAttribute('aria-pressed',String(k===mode));
  inputs.forEach((x,i)=>{x.disabled=locked;x.value=Number(delta[i].toFixed(4))});
  rows.forEach((row,i)=>{row.setAttribute('aria-pressed',String(focus===i));row.lastChild.textContent=fmt(result.lines[i].median)});
 }
 function refresh(){
  const base=fit[mode];T=delta.some(Boolean)?S.adjust(base,delta,pivots[pivot]):base;
  result=T===base?(mode==='auto'?fit.result:fit.start):fit.evaluate(T);
  updateLabels();redraw();api.changed?.();
 }
 for(const k of ['base','auto'])$(k).onclick=()=>{mode=k;refresh()};
 $('lock').onclick=()=>{locked=!locked;updateLabels()};
 $('reset').onclick=()=>{delta.fill(0);refresh()};
 $('pivot').onchange=()=>{
  const next=$('pivot').selectedIndex;
  const t=S.adjust(fit[mode],delta,pivots[next]).t;
  delta.splice(0,3,...add(delta,sub(T.t,t)));pivot=next;refresh();
 };
 $('save').onclick=()=>{
  const payload={id:data.version,mode,delta,pivot,scanToProgramMM:T};
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
  a.download='LandCruiser-E7-placement.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
 };
 $('restore').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value='';
  try{
   const obj=JSON.parse(await file.text());
   if(obj.id!==data.version||!['base','auto'].includes(obj.mode)||!Array.isArray(obj.delta)||obj.delta.length!==6||obj.delta.some((v,i)=>!Number.isFinite(v)||Math.abs(v)>(i<3?100:180))||!Number.isInteger(obj.pivot)||!pivots[obj.pivot])throw Error();
   mode=obj.mode;delta=obj.delta;pivot=obj.pivot;locked=true;refresh();
  }catch{alert('Choose a saved E7 placement from this viewer.')}
 };
 el.querySelectorAll('[data-viewnum]').forEach(b=>b.onclick=()=>{
  choose(-1);basis=camera(views[Number(b.dataset.viewnum)]);redraw();
 });
 $('home').onclick=()=>choose(-1);
 function zoomBy(f){zoom=Math.max(.25,Math.min(45,zoom*f));redraw()}
 $('in').onclick=()=>zoomBy(1.3);$('out').onclick=()=>zoomBy(1/1.3);
 for(const k of ['seam','path','anchors','heat','opacity'])$(k).oninput=()=>{updateLabels();redraw(false)};
 canvas.onwheel=e=>{e.preventDefault();zoomBy(Math.exp(-e.deltaY*.0015))};
 canvas.onpointerdown=e=>{
  if(e.button!==0||drag||!frame)return;
  drag={x:e.clientX,y:e.clientY,id:e.pointerId,action:locked?(e.shiftKey?'pan':'orbit'):(e.shiftKey?'orbit':'move')};
  canvas.setPointerCapture(e.pointerId);
 };
 canvas.onpointermove=e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;drag.x=e.clientX;drag.y=e.clientY;
  if(drag.action==='orbit')basis=product(rotation(0,-dy*.008),product(rotation(1,dx*.008),basis));
  if(drag.action==='pan'){pan[0]+=dx;pan[1]+=dy}
  if(drag.action==='move'){
   const shift=mat(transpose(basis),[dx/frame.scale,dy/frame.scale,0]);
   for(let k=0;k<3;k++)delta[k]=Math.min(100,Math.max(-100,delta[k]+shift[k]));
   refresh();return;
  }
  redraw();
 };
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{if(e.pointerId===drag?.id){drag=null;redraw()}};
 const observer=new ResizeObserver(()=>redraw());observer.observe(canvas);
 updateLabels();redraw();
 return {get state(){return {T,fit,result,geo}},dispose(){observer.disconnect()}};
}
S.mount=mount;
})(globalThis.ScanFit);
