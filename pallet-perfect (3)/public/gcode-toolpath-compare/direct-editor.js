(function () {
  'use strict';
  window.createCncEditor = function (api) {
    const $=id=>document.getElementById(id),canvas=$('viewer'),wrap=document.querySelector('.viewerWrap');
    const stage=document.createElement('div');stage.className='canvasStage';canvas.before(stage);stage.append(canvas,$('pointTooltip'));
    const bar=document.createElement('section');bar.className='directEditor';bar.setAttribute('aria-label','Visual point editor');
    bar.innerHTML=`<div class="directTop"><strong>Manual editor</strong><span class="editBadge">Edited A · purple</span><button id="editUndo" disabled>Undo</button><button id="editRedo" disabled>Redo</button><button id="replacePrimary" title="Use the applied edited version as Program A and begin a new round of edits" disabled>Lock In</button><button id="downloadEdited">Download edited program</button><button id="expandEditor">Expand editor</button></div>
      <p class="selectionHint">Click to select or drag a point. Shift-click another point to select a section.</p>
      <div id="sectionChoices" class="directActions"><span id="sectionSummary">Select a section to straighten or curve.</span><button id="openStraight" disabled>Straighten</button><button id="openCurve" disabled>Curve</button><button id="openFree" disabled>Free Warp</button><button id="clearPins" disabled>Clear selection</button></div>
      <section id="operationPanel" class="operationPanel" hidden aria-label="Selected section operation"><div class="operationHeading"><strong id="operationTitle"></strong><button id="closeOperation">Back to selection</button></div><p id="operationHelp" class="editHelp"></p><fieldset id="operationAxisGroup"><legend>Axes to change</legend><div id="operationAxes" class="operationAxes"></div></fieldset><div id="freeOptions" hidden><label>Section movement <select id="freeMovement"><option value="warp">Warp · fixed ends</option><option value="shift">Shift · all selected points</option></select></label><p class="editHelp">Drag a selected point using the movement axes below. Warp tapers to the fixed ends; Shift moves the whole selection equally. Points outside the selection stay fixed.</p></div><div id="curveOptions" hidden><label>Curve apex point <input id="curveApex" type="number" min="1" step="1" placeholder="Automatic"></label><p class="editHelp">Leave blank to use the selected inside point, or choose an apex automatically. Endpoints and apex stay fixed.</p></div><label id="autoCurvePointsRow"><input id="autoCurvePoints" type="checkbox" checked> Automatically add curve points</label><label id="blendBeyondRow"><input id="blendBeyond" type="checkbox"> Blend beyond selection (both ends)</label><div id="blendSettings" hidden><label>Blend reach per end <output id="blendReachLabel">0.050″</output><input id="blendReach" type="range" min="0" max="0.333" step="0.001" value="0.050"></label><label>Blend strength <output id="blendStrengthLabel">100%</output><input id="blendStrength" type="range" min="0" max="100" step="1" value="100"></label><p class="editHelp">Reach is distance along the original path. The far boundary stays fixed. Stops at section or motion changes. Strength 100% gives the fullest tangent blend; lower values keep more of the original path.</p></div><div class="directActions"><button id="previewStraight">Preview straightening</button><button id="previewCurve">Preview curve</button><button id="applyEdit" class="primary" disabled>Apply preview</button><button id="cancelEdit" disabled>Cancel preview</button></div></section>
      <div id="manualSettings" class="directSettings"><span>Move axes</span><span id="axisLocks"></span><label class="dragMode">Direction <select id="dragDirection"><option value="perpendicular">Perpendicular to cutter</option><option value="parallel">Parallel to cutter</option><option value="isolated" selected>Isolated movements</option></select></label><label id="dragScopeRow" hidden>Move <select id="dragScope"><option value="point">Only this point</option><option value="section">Smooth selected section</option></select></label></div>
      <div class="viewSettings"><span class="viewTools"><button id="editView3d">3D</button><button id="editViewXY">XY</button><button id="editViewXZ">XZ</button><button id="editViewYZ">YZ</button><button id="oppositeSide" title="Turn the view 180° around machine Z">Opposite side</button><button id="floorSideButton" title="Switch to the other face of the XY floor">View underside</button><button id="editFit">Fit all</button><button id="centerSelected" title="Center the selected point or the middle of the selected path" disabled>Focus</button><button id="highlightPass" aria-pressed="false" title="Highlight the pass at the selected point, or Shift-select its exact limits" disabled>Highlight This Pass</button></span><label class="zoomControl" for="zoomSlider">Zoom <input id="zoomSlider" type="range" min="0" max="1000" step="1" aria-label="Viewer zoom"><output id="zoomReadout" for="zoomSlider">1×</output></label><label class="cutterToggle" title="Show a visual reference plane beneath the toolpath in 3D"><input id="showFloor" type="checkbox" checked>3D floor</label><label class="cutterToggle"><input id="editShowCutter" type="checkbox" checked>Show cutter</label></div>
      <details id="moreTools" class="extraTools"><summary>More point and file tools</summary><div class="directActions"><button id="pickStart">Pick start</button><button id="pickEnd">Pick end</button><button id="deleteSelected" disabled>Delete selected point</button><button id="deleteInterior" disabled>Delete section interior</button><label>Position % <input id="insertPercent" type="number" min="0.001" max="99.999" step="any" value="50" aria-label="New point position percent"></label><button id="insertAfter" disabled>Add point after selected</button><label class="fileBtn">Import saved edit plan<input id="importPlan" type="file" accept=".json"></label><button id="copyToB">Reset edited A</button></div></details>
      <div class="pinSummary"><span id="startPinText">Start: not pinned</span><span id="endPinText">End: not pinned</span><span id="editCount">No draft edits</span></div>
      <div id="editStatus" class="editStatus" role="status" aria-live="polite"></div>`;
    const tools=document.createElement('nav');tools.className='pathTools';tools.setAttribute('aria-label','Point tools');tools.innerHTML=`<button id="moveMode" class="active" aria-pressed="true" title="Select and move points">Move</button><button id="addPointMode" aria-pressed="false" title="Click anywhere on an A segment to add an editable point">+ Add</button><button id="deletePointMode" aria-pressed="false" title="Click an A point to delete it">− Delete</button>`;stage.append(tools);
    wrap.append(bar);
    const lock=document.createElement('button');lock.id='lockIn';lock.className='lockInCorner';lock.textContent='Lock In';lock.title='Make these edits the new Program A';lock.disabled=true;stage.append(lock);
    const orb=document.createElement('canvas');orb.id='navigationOrb';orb.width=320;orb.height=320;orb.tabIndex=0;orb.setAttribute('role','application');orb.title='Drag the center to orbit. Turn the outer ring to spin in the current plane.';
    orb.setAttribute('aria-label',orb.title+' Arrow keys orbit, Shift plus Left or Right spins, Home resets.');stage.append(orb);
    let orbDrag=null;
    function orbPosition(e){
      const r=orb.getBoundingClientRect();
      const x=(e.clientX-r.left)*160/r.width-80, y=(e.clientY-r.top)*160/r.height-76;
      return {x,y,radius:Math.hypot(x,y)};
    }
    orb.addEventListener('pointerdown',e=>{
      if(e.button!==0||gesture||orbDrag)return;
      const p=orbPosition(e);if(p.radius>77)return;
      e.preventDefault();orb.focus();orb.setPointerCapture(e.pointerId);
      orbDrag={id:e.pointerId,previous:p,orbit:p.radius>=61?null:api.startOrbit(e.clientX,e.clientY)};
    });
    orb.addEventListener('pointermove',e=>{
      if(!orbDrag||e.pointerId!==orbDrag.id)return;
      if(e.buttons!==undefined&&!(e.buttons&1)){stopOrb(e);return;}
      if(orbDrag.orbit){
        orbDrag.orbit(e.clientX,e.clientY);
        return;
      }
      const previous=orbDrag.previous,current=orbPosition(e);
      orbDrag.previous=current;
      // Only count travel along the rim. A chord through the hub is not a turn.
      const onRim=p=>p.radius>=57&&p.radius<=84;
      if(!onRim(previous)||!onRim(current))return;
      const cross=previous.x*current.y-previous.y*current.x;
      const dot=previous.x*current.x+previous.y*current.y;
      const angle=Math.atan2(cross,dot);
      if(Math.abs(angle)<=Math.PI/4)api.spinView(angle);
    });
    function stopOrb(e){
      if(!orbDrag||(e.pointerId!==undefined&&orbDrag.id!==e.pointerId))return;
      const id=orbDrag.id;orbDrag=null;
      if(orb.hasPointerCapture?.(id))orb.releasePointerCapture(id);
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture'])orb.addEventListener(type,stopOrb);
    window.addEventListener('blur',stopOrb);
    document.addEventListener('visibilitychange',e=>{if(document.hidden)stopOrb(e)});
    orb.addEventListener('keydown',e=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      if(e.key==='Home')api.home();
      else if(e.shiftKey && ['ArrowLeft','ArrowRight'].includes(e.key))api.spinView((e.key==='ArrowRight'?1:-1)*Math.PI/36);
      else api.rotateView(e.key==='ArrowRight'?12:e.key==='ArrowLeft'?-12:0,e.key==='ArrowDown'?12:e.key==='ArrowUp'?-12:0);
    });
    function syncOrbit(){const c=orb.getContext('2d');c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,160,160);c.fillStyle='#fffffff0';c.strokeStyle='#cbd5e1';c.lineWidth=1;c.beginPath();c.arc(80,76,75,0,Math.PI*2);c.fill();c.stroke();
      c.beginPath();c.arc(80,76,68,0,Math.PI*2);c.lineWidth=12;c.strokeStyle='#d1e8e5';c.stroke();
      c.strokeStyle='#327970';c.lineWidth=1.5;
      for(let i=0;i<12;i++){const a=i*Math.PI/6;c.beginPath();c.moveTo(80+66*Math.cos(a),76+66*Math.sin(a));c.lineTo(80+71*Math.cos(a),76+71*Math.sin(a));c.stroke();}
      c.font='bold 12px system-ui';c.textAlign='center';c.textBaseline='middle';const ends=[];for(const [axis,color]of [['x','#dc2626'],['y','#15803d'],['z','#2563eb']])for(const sign of [-1,1]){const q=api.orient({x:axis==='x'?sign:0,y:axis==='y'?sign:0,z:axis==='z'?sign:0});ends.push({axis,color,sign,...q});}ends.sort((a,b)=>a.z-b.z);for(const q of ends){const x=80+q.x*48,y=76-q.y*48;c.globalAlpha=q.z<-.05?.55:1;c.strokeStyle=q.color;c.lineWidth=q.sign>0?2.5:1.5;c.setLineDash(q.sign<0?[3,3]:[]);c.beginPath();c.moveTo(80,76);c.lineTo(x,y);c.stroke();c.setLineDash([]);c.beginPath();c.arc(x,y,13,0,Math.PI*2);c.fillStyle=q.sign>0?q.color:'#fff';c.fill();c.stroke();c.fillStyle=q.sign>0?'#fff':q.color;c.fillText((q.sign>0?'+':'−')+q.axis.toUpperCase(),x,y);}c.globalAlpha=1;c.fillStyle='#475569';c.font='11px system-ui';c.fillText('Center: orbit · Ring: spin',80,155);}
    const badge=document.createElement('div');badge.id='selectionBadge';badge.className='selectionBadge';badge.hidden=true;stage.append(badge);
    const panel=document.createElement('section');panel.className='editPanel';panel.setAttribute('aria-label','Precision and edit review');
    panel.innerHTML=`<p id="programLimitations" class="editHelp"></p>
      <details><summary>Precise coordinates &amp; blade calibration</summary><div class="editColumns"><fieldset><legend>Selected A point</legend><div class="editSelect"><label>Point number<input id="editPoint" aria-label="Edit point number" type="number" min="1" step="1"></label><button id="selectPoint">Go to point</button><button id="useCurrent">Use current A point</button></div><p id="selectedInfo" class="editHelp"></p><div id="editAxes" class="editAxes"></div><button id="previewPoint">Preview coordinate edit</button></fieldset>
      <fieldset><legend>Blade normal at B=0, C=0</legend><label>Zero-angle direction <select id="normalAxis" aria-label="Zero-angle blade normal"><option value="x">X (display-frame default)</option><option value="y">Y</option><option value="z">Z</option></select></label><p class="editHelp">The guide rotates with B/C using the displayed cutter frame. Choose the direction perpendicular to your blade's broad face when B=0 and C=0. X is a starting convention, not a calibrated machine mounting.</p><p class="editHelp">Parallel dragging follows the in-plane guide: Y for an X normal, or X for a Y/Z normal at zero angles. Cutter modes follow the cutter direction and keep B/C fixed. Isolated movements drag only the selected X/Y/Z axes; select one axis for a straight axis move, or several for movement within those axes. B/C remain available for numeric edits.</p><div class="editSelect"><label>Start point<input id="rangeStart" type="number" min="1" step="1" placeholder="Pick on path"></label><label>End point<input id="rangeEnd" type="number" min="1" step="1" placeholder="Pick on path"></label></div><p class="editHelp">Straighten, Curve and Warp keep the pins fixed. Shift includes both pins. All intervening points are selected in program order. Straightening evenly interpolates unlocked axes. Even curve uses its axis checkboxes (independent of movement locks) and a circular arc through the ends and selected or automatic apex, evenly spaced on each side. Locked axes are preserved, so full 3D spacing can differ. Cutter angles and all axes outside the selected curve axes stay unchanged.</p></fieldset></div></details>
      <details><summary>Review coordinate changes</summary><div id="editDiff" class="editDiff"></div></details>
      <details><summary>Give ChatGPT an exact editing request</summary><p class="editHelp">Uses your pinned range, selected point, source lines, axis locks and draft edits. Nothing is sent automatically.</p><div class="editIntent"><label for="editIntent">What should change?</label><textarea id="editIntent" placeholder="Describe the change you want."></textarea></div><div class="editActions"><button id="makeRequest">Prepare request</button><button id="copyRequest" disabled>Copy request</button><button id="downloadPlan">Download edit plan</button></div><textarea id="requestText" aria-label="ChatGPT editing request" readonly></textarea></details>
      <p class="editHelp">Download edited program saves the purple A version as G-code. Lock In replaces Program A with the edited version in this session. Download saves a file to your computer. Arrow keys move the selected point 0.005 inch along its guide; Ctrl-Z is disabled. Use the Undo button if needed. Use Delete selected point (or the Delete key), or delete a section’s interior while retaining its endpoints. Right-click a segment to insert at the clicked location, or use Add point after selected with Position % (50% is halfway). New XYZ and B/C values are weighted between the neighbors, independent of axis locks. Added points can be edited and downloaded with the purple A program. Clicks within 12 screen pixels snap to an existing point.</p>`;
    wrap.after(panel);
    let highlight=false, selected=0,base=[],undo=[],redo=[],pending=null,mode='move',startPin=null,endPin=null,gesture=null,projection=null,activeOperation=null,hoverSegment=null;
    const clone=pts=>pts.map(p=>({...p})),fmt=n=>Number.isFinite(n)?String(Number(n.toFixed(6))):'—',program=()=>api.getB();
    const axes=()=>CncEdit.AXES.filter(a=>$('unlock_'+a)?.checked),editableAxes=()=>['x','y','z','b','c',...['a','u','v','w'].filter(a=>program().axesUsed.has(a.toUpperCase()))];
    const section=()=>startPin!==null&&endPin!==null?[Math.min(startPin,endPin),Math.max(startPin,endPin)]:null;
    const inside=i=>{const r=section();return r&&i>r[0]&&i<r[1];};
    function say(text,error=false){$('editStatus').textContent=text;$('editStatus').classList.toggle('error',error);}
    function attempt(fn){try{return fn();}catch(e){say(e.message,true);return false;}}
    function invalidateRequest(){$('requestText').value='';$('copyRequest').disabled=true;}
    function isolatedVector(p,dx=1,dy=0){
      const allowed=axes().filter(a=>['x','y','z'].includes(a));if(!allowed.length)throw new Error('Select X, Y or Z for dragging. B/C can be edited numerically.');
      const b=projection?.bounds;if(!b)throw new Error('Fit the view first.');const W=canvas.clientWidth,H=canvas.clientHeight,q=api.project(p,b,W,H);
      const columns=allowed.map(a=>{const r=api.project({...p,[a]:p[a]+1},b,W,H);return [r[0]-q[0],r[1]-q[1]];});
      let xx=0,xy=0,yy=0;for(const [x,y]of columns){xx+=x*x;xy+=x*y;yy+=y*y;}const eps=Math.max(xx+yy,1)*1e-9;xx+=eps;yy+=eps;const det=xx*yy-xy*xy,u=(yy*dx-xy*dy)/det,v=(xx*dy-xy*dx)/det;
      const n={x:0,y:0,z:0};columns.forEach(([x,y],i)=>n[allowed[i]]=x*u+y*v);return n;
    }
    function dragVector(p){if($('dragDirection').value!=='isolated')return CncEdit.cutterDirection(p,$('normalAxis').value,$('dragDirection').value);let n=isolatedVector(p),len=Math.hypot(n.x,n.y,n.z);if(len<1e-8){n=isolatedVector(p,0,-1);len=Math.hypot(n.x,n.y,n.z);}if(len<1e-8)throw new Error('Selected axis points into this view. Rotate the view.');return Object.fromEntries(Object.entries(n).map(([a,v])=>[a,v/len]));}
    function syncZoom(){const text=Number(api.zoom().toFixed(2))+'×';$('zoomReadout').textContent=text;$('zoomSlider').value=1000*Math.log(api.zoom()/.12)/Math.log(1000/.12);$('zoomSlider').setAttribute('aria-valuetext',text);}
    function axesUI(){
      $('operationAxes').replaceChildren();
      for(const a of ['x','y','z']){const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.id='operation_'+a;check.checked=true;check.setAttribute('aria-label','Section change '+a.toUpperCase());check.onchange=()=>{cancel();};label.append(check,' '+a.toUpperCase());$('operationAxes').append(label);}

      $('axisLocks').replaceChildren();$('editAxes').replaceChildren();
      for(const a of editableAxes()){
        const label=document.createElement('label'),check=document.createElement('input');check.type='checkbox';check.id='unlock_'+a;check.checked=a==='x';check.setAttribute('aria-label','Change '+a.toUpperCase());label.append(check,' '+a.toUpperCase());$('axisLocks').append(label);
        const valueLabel=document.createElement('label'),input=document.createElement('input');input.type='number';input.step='any';input.id='value_'+a;input.setAttribute('aria-label',a.toUpperCase()+' coordinate');valueLabel.append(a.toUpperCase(),input);$('editAxes').append(valueLabel);
        check.onchange=()=>{$('dragDirection').value='isolated';isolatedAxes=axes();cancel();say('Isolated movements: selected axes updated.');};input.oninput=()=>cancel(false);
      }
    }
    function reset(){highlight=false;hidePointMenu();gesture=null;base=clone(program().pts);undo=[];redo=[];pending=null;selected=0;startPin=endPin=null;mode='move';activeOperation=null;hoverSegment=null;projection=null;api.clearAnchor();$('rangeStart').value='';$('rangeEnd').value='';axesUI();refresh();say(program().pts.length?'Click a A point and drag along the teal guide.':'Load a program. Load Program A to start editing.');}
    function refresh(){
      const b=program(),p=selected>0?(pending?pending.pts:b.pts)[selected]:null,has=b.pts.length>1;invalidateRequest();
      $('programLimitations').textContent=b.limitations?.length?'This file includes '+b.limitations.join(', ')+'. Review source coordinates within one cutting section; these commands are not fully simulated.':'';
      $('editPoint').value=selected||'';$('editPoint').max=Math.max(1,b.pts.length-1);$('selectedInfo').textContent=p?`A point ${selected} · source line ${p.line}${p.block!==null?' · N'+p.block:''} · ${b.unitLabel}`:'Click a point in the viewer.';
      for(const a of editableAxes())if($('value_'+a)){$('value_'+a).value=p?String(p[a]):'';$('value_'+a).disabled=!p||!$('unlock_'+a).checked;}
      $('downloadEdited').disabled=!has||!!pending||!!gesture;$('replacePrimary').disabled=$('lockIn').disabled=!has||!!gesture||!(pending||CncEdit.changes(base,program().pts).length);$('copyToB').disabled=api.getA().pts.length<2;for(const id of ['selectPoint','useCurrent','makeRequest','downloadPlan'])$(id).disabled=!has;$('previewPoint').disabled=!p;$('centerSelected').disabled=!p&&!section();
      $('highlightPass').disabled=!p&&!section();$('highlightPass').setAttribute('aria-pressed',String(highlight));
      $('highlightPass').classList.toggle('active',highlight);
      for(const id of ['pickStart','pickEnd','moveMode'])$(id).disabled=!has&&api.getA().pts.length<2;
      $('deleteSelected').disabled=!canDelete(selected)||!!pending||!!gesture;$('deleteInterior').disabled=!section()||Math.abs(endPin-startPin)<2||!!pending||!!gesture;$('insertAfter').disabled=!canInsert(selected+1)||!!pending||!!gesture;
      $('addPointMode').disabled=$('deletePointMode').disabled=!has||!!pending||!!gesture;
      const r=section(),usable=!!r&&r[1]-r[0]>=2;
      $('openStraight').disabled=$('openCurve').disabled=!usable||!!pending||!!gesture; $('openFree').disabled=!r||!!pending||!!gesture;
      $('sectionSummary').textContent=r?`Points ${r[0]}–${r[1]} selected`:'Select a section to straighten or curve.';
      $('sectionChoices').hidden=!!activeOperation||!!pending; $('operationPanel').hidden=!activeOperation&&!pending; $('manualSettings').hidden=(!!activeOperation&&activeOperation!=='free')||!!pending; $('moreTools').hidden=!!activeOperation||!!pending;panel.hidden=!!activeOperation; $('operationAxisGroup').hidden=!activeOperation||activeOperation==='free';$('freeOptions').hidden=activeOperation!=='free'; $('curveOptions').hidden=activeOperation!=='curve';$('autoCurvePointsRow').hidden=activeOperation!=='curve';$('blendBeyondRow').hidden=!activeOperation||activeOperation==='free';$('blendSettings').hidden=!activeOperation||activeOperation==='free'||!$('blendBeyond').checked;
      $('previewStraight').hidden=activeOperation!=='straight';$('previewCurve').hidden=activeOperation!=='curve';
      $('operationTitle').textContent=activeOperation==='free'?'Free Warp selected section':activeOperation==='curve'?'Curve selected section':activeOperation==='straight'?'Straighten selected section':'Coordinate preview';
      $('operationHelp').textContent=activeOperation==='free'?'Choose Warp or Shift, choose movement axes, then drag. Lock In makes the edited version Program A.':activeOperation==='curve'?'Choose the axes to change, then preview an even curve through the ends and apex. Other axes and cutter angles stay fixed.':'Choose one or more axes to straighten between the fixed endpoints. Other axes stay unchanged.';
      $('editUndo').disabled=!undo.length;$('editRedo').disabled=!redo.length;$('previewStraight').disabled=startPin===null||endPin===null||Math.abs(endPin-startPin)<2||!!pending;$('previewCurve').disabled=!section()||Math.abs(endPin-startPin)<2||!!pending;
      $('applyEdit').disabled=!pending;$('cancelEdit').disabled=!pending;$('clearPins').disabled=startPin===null&&endPin===null;$('applyEdit').textContent=pending?.kind==='point'?'Apply coordinates':pending?.kind==='curve'?'Apply curve':pending?'Apply straightening':'Apply preview';
      for(const [id,m]of [['moveMode','move'],['pickStart','start'],['pickEnd','end'],['addPointMode','add'],['deletePointMode','delete']]){$(id).classList.toggle('active',mode===m);$(id).setAttribute('aria-pressed',String(mode===m));}
      $('startPinText').textContent=startPin===null?'Start: not pinned':`Start: E${startPin} · locked`;$('endPinText').textContent=endPin===null?'End: not pinned':`End: E${endPin} · locked`;
      const rows=CncEdit.changes(base,b.pts);$('editCount').textContent=`${rows.length} point${rows.length===1?'':'s'} changed${pending?' · preview pending':''}`;renderDiff(pending?CncEdit.changes(b.pts,pending.pts):rows);
      $('selectionBadge').hidden=!p||!api.showB();if(p)$('selectionBadge').textContent=`E${selected} · Line ${p.line}   X ${fmt(p.x)}   Y ${fmt(p.y)}   Z ${fmt(p.z)}   B ${fmt(p.b)}°   C ${fmt(p.c)}°`;
    }
    function renderDiff(rows){const target=$('editDiff');target.replaceChildren();if(!rows.length){target.textContent='No coordinate changes.';return;}const table=document.createElement('table'),caption=document.createElement('caption');caption.textContent=pending?'Preview (not applied)':'Draft changes from primary A';table.append(caption);const head=document.createElement('tr');for(const t of ['Point / line','Axis','Before','After']){const th=document.createElement('th');th.textContent=t;head.append(th);}table.append(head);for(const row of rows.slice(0,100))for(const [axis,values]of Object.entries(row.axes)){const tr=document.createElement('tr');for(const v of [`${row.point} / ${row.line}`,axis,fmt(values.before),fmt(values.after)]){const td=document.createElement('td');td.textContent=v;tr.append(td);}table.append(tr);}target.append(table);if(rows.length>100)target.append('First 100 changed points shown. The edit plan includes all changes.');}
    function cancel(update=true){pending=null;invalidateRequest();if(update)refresh();else{$('applyEdit').disabled=true;$('cancelEdit').disabled=true;}api.draw();}
    function choose(i){if(!Number.isInteger(i)||i<1||i>=program().pts.length)throw new Error('Choose a valid A point.');pending=null;selected=i;api.anchor(i);refresh();api.goB(i);}
    function pin(which,i){activeOperation=null;CncEdit.editPoint(program().pts,i,{x:program().pts[i].x});if(i===(which==='start'?endPin:startPin))throw new Error('Choose a different endpoint.');const other=which==='start'?endPin:startPin;if(other!==null)CncEdit.validateSection(program().pts,Math.min(i,other),Math.max(i,other));if(which==='start')startPin=i;else endPin=i;$('rangeStart').value=startPin??'';$('rangeEnd').value=endPin??'';choose(i);mode=which==='start'&&endPin===null?'end':'move';refresh();api.draw();say(mode==='end'?`Start E${i} locked. Now click the end point.`:'Section locked. Drag an inside point to morph it, or choose Straighten section / Even curve.');}
    function selectSection(first,last){activeOperation=null;if(first===last)throw new Error('Shift-click a different point to select a section.');const lo=Math.min(first,last),hi=Math.max(first,last);CncEdit.validateSection(program().pts,lo,hi);startPin=lo;endPin=hi;$('rangeStart').value=lo;$('rangeEnd').value=hi;mode='move';choose(last);say(`E${lo}–E${hi} selected. Choose Straighten, Curve, or Free Warp.`);}
    function preview(pts,description,kind,mapping){const rows=CncEdit.changes(program().pts,pts);if(!rows.length){cancel();say('These coordinates are already aligned.');return;}pending={pts,description,kind,mapping};refresh();api.draw();say(`${description}: ${rows.length} point(s) in teal. Apply to keep, or cancel.`);}
    function apply(){if(!pending)return;activeOperation=null;undo.push(clone(program().pts));redo=[];const next=pending;pending=null;api.setPoints(next.pts);if(next.mapping){startPin=next.mapping.start;endPin=next.mapping.end;selected=startPin;$('rangeStart').value=startPin;$('rangeEnd').value=endPin;}if(selected)api.anchor(selected);refresh();api.draw();api.readouts();say(next.description+' applied. Undo restores the previous shape.');}
    function history(from,to,label){activeOperation=null;cancelGesture();if(!from.length)return;pending=null;to.push(clone(program().pts));const restored=from.pop();if(restored.length!==program().pts.length){startPin=endPin=null;$('rangeStart').value=$('rangeEnd').value='';}api.setPoints(restored);selected=Math.min(selected,restored.length-1);if(selected)api.anchor(selected);refresh();api.draw();api.readouts();say(label);}
    $('editUndo').onclick=()=>history(undo,redo,'Edit undone.');$('editRedo').onclick=()=>history(redo,undo,'Edit restored.');$('centerSelected').onclick=()=>{
      const r=section(),pts=program().pts;
      if(r || selected)api.center(r?CncNav.midpoint(pts,...r):pts[selected]);
    };
    $('highlightPass').onclick=()=>{highlight=!highlight;refresh();api.draw();};
    function passSelection(){
      if(!highlight||!selected)return null;
      const span=CncNav.pass(program().pts,selected,section());
      return span && {span, selected, firstLine:program().pts[span[0]].line, lastLine:program().pts[span[1]].line};
    }
    $('expandEditor').onclick=()=>{const expanded=wrap.classList.toggle('expandedEditor');document.body.classList.toggle('editingExpanded',expanded);$('expandEditor').textContent=expanded?'Exit expanded view':'Expand editor';api.resize();};
    for(const [id,v]of [['editView3d','3d'],['editViewXY','xy'],['editViewXZ','xz'],['editViewYZ','yz']])$(id).onclick=()=>api.setView(v);$('editFit').onclick=api.fit;
    $('zoomSlider').oninput=()=>{cancelGesture();api.setZoom(.12*Math.pow(1000/.12,Number($('zoomSlider').value)/1000));};
    $('editShowCutter').checked=$('showCutter').checked;
    $('editShowCutter').onchange=()=>{cancelGesture();$('showCutter').checked=$('editShowCutter').checked;api.draw();};
    $('showCutter').addEventListener('change',()=>{$('editShowCutter').checked=$('showCutter').checked;});
    let isolatedAxes=['x'];
    $('dragDirection').onchange=()=>{cancelGesture();for(const a of CncEdit.AXES){const check=$('unlock_'+a);if(check)check.checked=$('dragDirection').value==='isolated'?isolatedAxes.includes(a):['x','y','z'].includes(a);}invalidateRequest();api.draw();say($('dragDirection').value==='isolated'?'Drag using only the selected X/Y/Z axes. Arrow keys move 0.005 inch.':'Follow the cutter guide; B/C stay fixed.');};
    $('dragScope').onchange=()=>{cancelGesture();invalidateRequest();say($('dragScope').value==='point'?'Dragging moves only the selected point. Section endpoints remain fixed.':'Dragging an inside point smoothly moves its neighbors, tapering to zero at both endpoints.');};
    $('copyToB').onclick=()=>{if(program().name&&!window.confirm('Reset edited A to the original and discard edits?'))return;api.copyA();reset();api.draw();say('Edited A is ready. Click a point and drag it.');};
    for(const [id,m]of [['moveMode','move'],['pickStart','start'],['pickEnd','end'],['addPointMode','add'],['deletePointMode','delete']])$(id).onclick=()=>{cancelGesture();pending=null;activeOperation=null;hoverSegment=null;mode=m;refresh();api.draw();say(m==='move'?'Click a point and drag. Empty space moves the view.':m==='add'?'Click an A line to add a point there. Near an existing point, the click selects it.':m==='delete'?'Click an A point to delete it. Undo restores it.':`Click the ${m} point on the path to lock it in.`);};
    $('clearPins').onclick=()=>{startPin=endPin=null;activeOperation=null;mode='move';$('rangeStart').value=$('rangeEnd').value='';cancel();say('Pins cleared. All points can move again.');};
    $('selectPoint').onclick=()=>attempt(()=>choose(Number($('editPoint').value)));$('editPoint').onkeydown=e=>{if(e.key==='Enter')attempt(()=>choose(Number($('editPoint').value)));};$('useCurrent').onclick=()=>attempt(()=>choose(api.currentB()));
    for(const [id,which]of [['rangeStart','start'],['rangeEnd','end']])$(id).onchange=()=>attempt(()=>pin(which,Number($(id).value)));
    $('normalAxis').onchange=()=>{cancelGesture();cancel();say('Blade-relative guide updated. Confirm its direction against your machine mounting.');};
    $('previewPoint').onclick=()=>attempt(()=>{if([startPin,endPin].includes(selected))throw new Error('This endpoint is locked. Clear pins to edit it.');const values={};for(const a of axes()){if($('value_'+a).value.trim()==='')throw new Error('Enter a value for '+a.toUpperCase());values[a]=Number($('value_'+a).value);}preview(CncEdit.editPoint(program().pts,selected,values),'Edit A point '+selected,'point');});
    $('previewStraight').onclick=()=>attempt(()=>{if(startPin===null||endPin===null)throw new Error('Pick both endpoints first.');previewSection('straight');});$('applyEdit').onclick=apply;$('cancelEdit').onclick=()=>{cancel();say('Preview cancelled.');};
    $('previewCurve').onclick=()=>attempt(()=>{const r=section();if(!r)throw new Error('Select a section first.');const allowed=sectionAxes();if(!allowed.length)throw new Error('Choose at least one axis.');const spatial=allowed.length===1?['x','y','z']:allowed,pts=program().pts;let apex=$('curveApex').value.trim()?Number($('curveApex').value):selected;if($('curveApex').value.trim()&&!inside(apex))throw new Error('Choose an apex strictly inside the section.');if(!inside(apex)){const a=pts[r[0]],b=pts[r[1]],v=spatial.map(k=>b[k]-a[k]),vv=v.reduce((sum,x)=>sum+x*x,0);let best=-1;apex=Math.floor((r[0]+r[1])/2);for(let i=r[0]+1;i<r[1];i++){const w=spatial.map(k=>pts[i][k]-a[k]),t=vv?w.reduce((sum,x,j)=>sum+x*v[j],0)/vv:0,error=w.reduce((sum,x,j)=>sum+(x-t*v[j])**2,0);if(error>best){best=error;apex=i;}}}previewSection('curve',apex);});
    const sectionAxes=()=>['x','y','z'].filter(a=>$('operation_'+a).checked);
    function previewSection(kind,apex){
      const r=section(),unit=api.nudgeUnit(program().pts[r[0]]),out=CncEdit.sectionEdit(program().pts,...r,{kind,apex,axes:sectionAxes(),addPoints:kind==='curve'&&$('autoCurvePoints').checked,reach:$('blendBeyond').checked?Number($('blendReach').value)*unit:0,strength:Number($('blendStrength').value)/100,spacing:.05*unit});
      const a=api.getA();CncIO.exportProgram(a.sourceText,a.pts,out.pts);
      preview(out.pts,`${kind==='curve'?'Even curve':'Straightening'}; ${out.added} added point(s)${$('blendBeyond').checked?'; blend reach up to '+$('blendReach').value+' inch per end at '+$('blendStrength').value+'%':''}`,kind,out);
    }
    $('curveApex').oninput=()=>cancel();
    for(const id of ['blendBeyond','autoCurvePoints','blendReach','blendStrength'])$(id).oninput=()=>{cancel();$('blendReachLabel').textContent=Number($('blendReach').value).toFixed(3)+'″';$('blendStrengthLabel').textContent=$('blendStrength').value+'%';};
    function openOperation(kind){cancelGesture();pending=null;mode='move';activeOperation=kind;hoverSegment=null;refresh();api.draw();say('Choose axes, then preview. Nothing changes until Apply.');}
    $('openStraight').onclick=()=>openOperation('straight');$('openCurve').onclick=()=>openOperation('curve');$('openFree').onclick=()=>openOperation('free');$('freeMovement').onchange=()=>{cancelGesture();refresh();api.draw();};
    $('closeOperation').onclick=()=>{activeOperation=null;cancel();say('Section remains selected. Choose an operation or drag a point.');};
    function pickSegment(e){if(!projection||!api.showB())return null;const pts=program().pts,{x,y}=cursorPos(e),b=projection.bounds;if(api.behindFloor?.(x,y))return null;let segment=null,best=100;
      for(let i=2;i<pts.length;i++){
        if(!canInsert(i))continue;
        const {d,t}=api.closestOnMove(pts,i,x,y,b,canvas.clientWidth,canvas.clientHeight);
        if(d<best&&t>0&&t<1){best=d;segment={index:i,t}}
      }
      return segment;
    }
    function cursorPos(e){const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
    function pick(e){const {x,y}=cursorPos(e);let nearest=null,d=196;for(const p of api.hits()){if(p.index===0||!['E','A'].includes(p.key)||!p.point.editable)continue;const n=(p.x-x)**2+(p.y-y)**2;if(n<d){nearest=p;d=n;}}return nearest;}
    const pointMenu=document.createElement('div');pointMenu.className='pointContextMenu';pointMenu.hidden=true;pointMenu.setAttribute('role','menu');document.body.append(pointMenu);
    function hidePointMenu(){pointMenu.hidden=true;}
    document.addEventListener('pointerdown',e=>{if(!pointMenu.contains(e.target))hidePointMenu();});document.addEventListener('keydown',e=>{if(e.key==='Escape')hidePointMenu();});
    canvas.addEventListener('contextmenu',e=>{e.preventDefault();if(pending||gesture){say('Finish the preview or drag first.',true);return;}if(!program().pts.length)api.copyA();if(!projection||!api.showB())return;
      const pts=program().pts,{x,y}=cursorPos(e),b=projection.bounds,W=canvas.clientWidth,H=canvas.clientHeight;if(api.behindFloor?.(x,y)){hidePointMenu();return}let near=null,dist=12*12,segment=null,best=10*10;
      for(let i=1;i<pts.length;i++){if(!pts[i].editable)continue;const q=api.project(pts[i],b,W,H);if(api.behindFloor?.(...q))continue;const d=(q[0]-x)**2+(q[1]-y)**2;if(d<=dist){near=i;dist=d;}}
      if(near===null)segment=pickSegment(e);
      if(near===null&&!segment){hidePointMenu();return;}pointMenu.replaceChildren();
      const title=document.createElement('div');title.textContent=near!==null?'Point E'+near+' (snapped)':'Between E'+(segment.index-1)+' and E'+segment.index;pointMenu.append(title);
      function action(label,disabled,run){const button=document.createElement('button');button.textContent=label;button.disabled=disabled;button.setAttribute('role','menuitem');button.onclick=()=>{hidePointMenu();attempt(run);};pointMenu.append(button);}
      function addPoint(){return insertAt(segment.index,segment.t);}
      action(near!==null?'Add point (snapped to existing point)':'Add point',near!==null,addPoint);
      action('Delete point',near===null||!canDelete(near),()=>removePoints([near]));
      for(const which of ['start','end'])action('Set '+which+' point',false,()=>pin(which,near!==null?near:addPoint()));
      if(near!==null){choose(near);api.draw();}pointMenu.hidden=false;pointMenu.style.left=Math.max(4,Math.min(e.clientX,window.innerWidth-260))+'px';pointMenu.style.top=Math.max(4,Math.min(e.clientY,window.innerHeight-pointMenu.offsetHeight-8))+'px';pointMenu.querySelector('button:not(:disabled)')?.focus();
    });
    function canInsert(index){const pts=program().pts,a=pts[index-1],b=pts[index];return index>=2&&!!a&&!!b&&a.editable&&b.editable&&a.section===b.section&&a.type===b.type&&a.unitLabel===b.unitLabel;}
    function canDelete(i){const pts=program().pts;return i>1&&i<pts.length-1&&![startPin,endPin].includes(i)&&pts.slice(i-1,i+2).every(p=>p.editable&&p.section===pts[i].section&&p.unitLabel===pts[i].unitLabel);}
    function checkTopology(next){if(pending||gesture)throw new Error('Finish the preview or drag first.');const a=api.getA();CncIO.exportProgram(a.sourceText,a.pts,next);}
    function insertAt(index,t){
      if(!canInsert(index))throw new Error('Select a point with a following linear segment in the same cutting section.');
      const before=clone(program().pts),next=CncEdit.insertPoint(before,index,t,crypto.randomUUID());
      const curve=api.previewCurve(before,index);
      if(curve)Object.assign(next[index],api.curveAt(curve,t));
      checkTopology(next);
      undo.push(before);redo=[];if(startPin!==null&&startPin>=index)startPin++;if(endPin!==null&&endPin>=index)endPin++;
      $('rangeStart').value=startPin??'';$('rangeEnd').value=endPin??'';api.setPoints(next);choose(index);api.draw();api.readouts();
      say(`Point added ${fmt(t*100)}% along the segment. ${curve?'XYZ follows the estimated spline. B/C interpolate between neighbors.':'XYZ and B/C interpolate between neighbors.'}`);return index;
    }
    function removePoints(indices){
      if(indices.some(i=>!canDelete(i)))throw new Error('Keep locked endpoints and section boundaries. Clear pins to delete a pinned interior point.');
      const before=clone(program().pts),next=CncEdit.deletePoints(before,indices);checkTopology(next);const removed=new Set(indices),map=i=>i===null?null:i-indices.filter(n=>n<i).length;
      undo.push(before);redo=[];startPin=map(startPin);endPin=map(endPin);$('rangeStart').value=startPin??'';$('rangeEnd').value=endPin??'';
      const nextSelected=Math.min(map(selected)||Math.min(...indices),next.length-1);api.setPoints(next);choose(Math.max(1,nextSelected));api.draw();api.readouts();say(`${removed.size} point(s) deleted. The remaining neighbors connect directly.`);
    }
    $('deleteSelected').onclick=()=>attempt(()=>removePoints([selected]));
    $('deleteInterior').onclick=()=>attempt(()=>{const r=section();if(!r)throw new Error('Select a section first.');removePoints(Array.from({length:r[1]-r[0]-1},(_,n)=>r[0]+n+1));});
    $('insertAfter').onclick=()=>attempt(()=>insertAt(selected+1,Number($('insertPercent').value)/100));
    function moveRange(points,range,index,normal,distance,allowed){if(index<range[0]||index>range[1])throw new Error('Choose a point within the selected section.');const spatial=allowed.filter(a=>['x','y','z'].includes(a));return activeOperation==='free'&&$('freeMovement').value==='shift'?CncEdit.shiftRange(points,...range,normal,distance,spatial):CncEdit.morphRange(points,...range,index,normal,distance,spatial);}
    function pointerDown(e){
      if(e.button!==0||e.altKey)return false;const at=cursorPos(e);if(api.behindFloor?.(at.x,at.y))return false;const hit=pick(e);
      if(pending){say('Apply or cancel the preview before editing the path.',true);return true;}
      if(!e.shiftKey&&mode==='add'){if(hit){attempt(()=>choose(hit.index));say('Existing point selected. Click farther along a segment to add a new point.');return true;}const segment=pickSegment(e);if(!segment)return false;attempt(()=>{insertAt(segment.index,segment.t);mode='move';hoverSegment=null;refresh();});return true;}
      if(!e.shiftKey&&mode==='delete'){if(!hit)return false;attempt(()=>removePoints([hit.index]));return true;}
      if(!hit)return mode==='start'||mode==='end';
      const pickMode=mode;if(!program().pts.length){api.copyA();mode=pickMode;}
      if(pending){say('Apply or cancel the teal preview before selecting another point.',true);return true;}
      if(e.shiftKey){attempt(()=>{if(!selected)throw new Error('Click the first point, then Shift-click the other endpoint.');selectSection(selected,hit.index);});return true;}
      if(mode==='start'||mode==='end'){attempt(()=>pin(mode,hit.index));return true;}
      if(activeOperation&&activeOperation!=='free'){attempt(()=>choose(hit.index));say('Point selected. Use an inside point for the curve apex, then preview.');return true;}
      if(activeOperation==='free'&&section()&&(hit.index<section()[0]||hit.index>section()[1])){say('Drag a point within the selected section.',true);return true;}
      if(!attempt(()=>{choose(hit.index);return true;}))return true;
      if([startPin,endPin].includes(selected)&&!(activeOperation==='free'&&$('freeMovement').value==='shift')){say(`E${selected} is a locked endpoint. Clear pins to move it.`);return true;}
      attempt(()=>{
        const original=clone(program().pts),p=original[selected],normal=dragVector(p),range=activeOperation==='free'?section():$('dragScope').value==='section'&&inside(selected)?section():null;
        if(range)moveRange(original,range,selected,normal,0,axes());else CncEdit.moveOnNormal(original,selected,normal,0,axes());
        const b=projection?.bounds;if(!b)throw new Error('Fit the view before dragging.');
        const W=canvas.clientWidth,H=canvas.clientHeight,span=Math.max(1,b.xmax-b.xmin,b.ymax-b.ymin,b.zmax-b.zmin),probe=span*.005;
        const center=api.project(p,b,W,H),q=api.project({x:p.x+normal.x*probe,y:p.y+normal.y*probe,z:p.z+normal.z*probe},b,W,H),screen={x:(q[0]-center[0])/probe,y:(q[1]-center[1])/probe};
        if(Math.hypot(screen.x,screen.y)*span<4)throw new Error('The guide points into this view. Rotate the view or choose another side.');
        gesture={id:e.pointerId,index:selected,original,normal,screen,range,bounds:{...b},start:cursorPos(e),moved:false,distance:0,allowed:axes()};canvas.setPointerCapture(e.pointerId);canvas.classList.add('pointDragging');say(`E${selected} selected. ${range?$('freeMovement').value==='shift'?'Drag to shift every selected point.':'Drag to warp this section; ends stay fixed.':'Drag along the teal guide.'} Release to keep. Esc cancels.`);
      });return true;
    }
    function pointerMove(e){if(!gesture){hoverSegment=mode==='add'&&!pick(e)?pickSegment(e):null;canvas.classList.toggle('pointHover',!!pick(e)||!!hoverSegment);if(mode==='add')api.draw();return false;}if(e.pointerId!==gesture.id)return true;const pos=cursorPos(e),dx=pos.x-gesture.start.x,dy=pos.y-gesture.start.y;if(!gesture.moved&&Math.hypot(dx,dy)<4)return true;gesture.moved=true;const v=gesture.screen;gesture.distance=(dx*v.x+dy*v.y)/(v.x*v.x+v.y*v.y);if($('dragDirection').value==='isolated'){const n=isolatedVector(gesture.original[gesture.index],dx,dy),len=Math.hypot(n.x,n.y,n.z);gesture.distance=len;gesture.normal=len>1e-12?Object.fromEntries(Object.entries(n).map(([a,v])=>[a,v/len])):{x:0,y:0,z:0};}attempt(()=>{const g=gesture;api.setPoints(g.range?moveRange(g.original,g.range,g.index,g.normal,g.distance,g.allowed):CncEdit.moveOnNormal(g.original,g.index,g.normal,g.distance,g.allowed,[startPin,endPin]));refresh();api.draw();api.readouts();say(`${g.range?'Morphing section at':'Moving'} E${selected}: ${fmt(g.distance)} ${program().unitLabel} ${$('dragDirection').value} to blade. Release to keep · Esc cancels.`);});return true;}
    function pointerUp(e){if(!gesture||e.pointerId!==gesture.id)return false;const g=gesture;gesture=null;canvas.classList.remove('pointDragging');if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);api.anchor(selected);if(CncEdit.changes(g.original,program().pts).length){undo.push(g.original);redo=[];say(g.range?`Section moved in ${activeOperation==='free'?$('freeMovement').value:'warp'} mode. Lock In to make it Program A, or Undo.`:`E${selected} moved. Undo reverses this drag.`);}else say(`E${selected} selected. Rotate or zoom around it; drag its guide to move it.`);refresh();api.draw();return true;}
    function cancelGesture(){if(!gesture)return;const g=gesture;gesture=null;api.setPoints(g.original);canvas.classList.remove('pointDragging');if(canvas.hasPointerCapture(g.id))canvas.releasePointerCapture(g.id);refresh();api.draw();api.readouts();say('Drag cancelled. Point restored.');}
    document.addEventListener('keydown',e=>{
      if(e.target===orb)return;
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.stopImmediatePropagation();return;}
      if(e.target===orb)return;
      if(['Delete','Backspace'].includes(e.key)&&selected&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.closest('input,textarea,select,[contenteditable="true"]')){e.preventDefault();if(!e.repeat)attempt(()=>removePoints([selected]));return;}
      if(e.key==='Escape'){cancelGesture();if(pending)cancel();mode='move';activeOperation=null;hoverSegment=null;refresh();api.draw();return;}
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)||e.ctrlKey||e.metaKey||e.altKey||!selected||e.target.closest('input,textarea,select,[contenteditable="true"]'))return;
      e.preventDefault();if(e.repeat)return;
      attempt(()=>{if(pending||gesture)throw new Error('Finish the preview or drag first.');const before=clone(program().pts),p=before[selected],normal=$('dragDirection').value==='isolated'?(()=>{const n=isolatedVector(p,e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:0,e.key==='ArrowDown'?1:e.key==='ArrowUp'?-1:0),len=Math.hypot(n.x,n.y,n.z);if(len<1e-8)throw new Error('Use the other arrows or rotate the view for this axis.');return Object.fromEntries(Object.entries(n).map(([a,v])=>[a,v/len]));})():dragVector(p),b=projection?.bounds;if(!b)throw new Error('Fit the view first.');const q=api.project(p,b,canvas.clientWidth,canvas.clientHeight),r=api.project({x:p.x+normal.x,y:p.y+normal.y,z:p.z+normal.z},b,canvas.clientWidth,canvas.clientHeight),component=e.key==='ArrowLeft'||e.key==='ArrowRight'?r[0]-q[0]:q[1]-r[1];if(Math.abs(component)<1e-5)throw new Error('The guide has no direction for this arrow in this view. Use the other arrows or rotate.');const sign=$('dragDirection').value==='isolated'?1:(e.key==='ArrowRight'||e.key==='ArrowUp'?1:-1)*Math.sign(component),distance=sign*.005*api.nudgeUnit(p),range=activeOperation==='free'?section():$('dragScope').value==='section'&&inside(selected)?section():null;const next=range?moveRange(before,range,selected,normal,distance,axes()):CncEdit.moveOnNormal(before,selected,normal,distance,axes(),[startPin,endPin]);undo.push(before);redo=[];api.setPoints(next);refresh();api.draw();api.readouts();say('Selected point moved 0.005 inch along the guide.');});
    },true);window.addEventListener('blur',cancelGesture);document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelGesture();});
    function download(text,name,type){const url=URL.createObjectURL(new Blob([text],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
    $('replacePrimary').onclick=()=>attempt(()=>{if(gesture)throw new Error('Release the drag first.');if(pending)apply();if(!CncEdit.changes(base,program().pts).length)throw new Error('Make an edit first.');api.replacePrimary();say('Edited version is now Program A. Point numbers and source lines refreshed; a new edit history has started. Continue editing or download when ready.');});
    $('lockIn').onclick=()=>$('replacePrimary').onclick();
    $('downloadEdited').onclick=()=>attempt(()=>{if(pending||gesture)throw new Error('Apply or cancel the preview first.');const text=api.exportEdited(),name=api.getA().name.replace(/(\.[^.]+)?$/,m=>'Edited'+m);download(text,name,'text/plain');say('Edited program downloaded: '+name);});
    $('importPlan').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{const data=JSON.parse(await file.text()),a=api.getA();if(!a.sourceText)throw new Error('Load the original program into A first.');if(data.file!==a.name&&data.file!==a.name+' (working copy)')throw new Error('This plan belongs to '+data.file+'. Load that original into A.');let next=clone(a.pts);if(data.editedPoints){if(data.originalSourceText!==a.sourceText)throw new Error('The original source does not match this plan.');CncIO.exportProgram(a.sourceText,a.pts,data.editedPoints);next=clone(data.editedPoints);}for(const row of data.editedPoints?[]:data.draftChanges||[]){const index=next.findIndex(p=>p.line===row.line),p=next[index];if(!p||p.block!==row.block)throw new Error('Plan source line mapping does not match.');for(const [axis,values]of Object.entries(row.axes)){const ax=axis.toLowerCase();if(!CncEdit.AXES.includes(ax)||Math.abs(p[ax]-values.before)>1e-7||!Number.isFinite(values.after))throw new Error('Plan source coordinates do not match at line '+row.line);next=CncEdit.editPoint(next,index,{[ax]:values.after});}}api.copyA();undo.push(clone(program().pts));api.setPoints(next);refresh();api.draw();api.readouts();say('Saved edits restored into purple A.');}catch(err){say(err.message,true);}e.target.value='';};
    function plan(){if(pending||gesture)throw new Error('Finish or cancel the edit before preparing a request.');const b=program(),start=startPin!==null&&endPin!==null?Math.min(startPin,endPin):selected,end=startPin!==null&&endPin!==null?Math.max(startPin,endPin):selected;if(!start||!b.pts[start])throw new Error('Click a point or pin a range first.');return {format:'cnc-draft-edit-plan-v2',purpose:'Review only; not executable CNC code',file:b.name,units:b.unitLabel,selectedPoint:selected,range:{start,end},pins:{start:startPin,end:endPin},bladeNormalAtZero:$('normalAxis').value.toUpperCase(),dragDirection:$('dragDirection').value,dragScope:$('dragScope').value,editableAxes:axes().map(a=>a.toUpperCase()),instruction:$('editIntent').value.trim(),sourceLines:b.pts.slice(start,end+1).map((p,j)=>({point:start+j,line:p.line,block:p.block,original:p.raw,coordinates:Object.fromEntries(editableAxes().map(a=>[a.toUpperCase(),p[a]]))})),draftChanges:CncEdit.changes(base,b.pts),editedPoints:clone(b.pts),originalSourceText:api.getA().sourceText};}
    $('makeRequest').onclick=()=>attempt(()=>{const data=plan();$('requestText').value='Please review this Thermwood CNC edit request. Preserve unselected axes and unrelated source lines. Validate against the full original program before producing runnable G-code.\n\n'+JSON.stringify(data,null,2);$('copyRequest').disabled=false;say('Request prepared. Copy it into ChatGPT.');});
    $('copyRequest').onclick=async()=>{try{await navigator.clipboard.writeText($('requestText').value);say('Request copied.');}catch{$('requestText').focus();$('requestText').select();say('Copy the selected request text.');}};
    $('downloadPlan').onclick=()=>attempt(()=>{const data=plan(),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=(data.file||'program')+'.edit-plan.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);say('Edit plan downloaded. Original G-code unchanged.');});
    function overlay(ctx,b,W,H){
      projection={bounds:b};if(hoverSegment){const h=hoverSegment,a=program().pts[h.index-1],c=program().pts[h.index],curve=api.previewCurve(program().pts,h.index),p=curve?api.curveAt(curve,h.t):{x:a.x+(c.x-a.x)*h.t,y:a.y+(c.y-a.y)*h.t,z:a.z+(c.z-a.z)*h.t},q=api.project(p,b,W,H);ctx.save();ctx.strokeStyle='#9333ea';ctx.lineWidth=2;ctx.beginPath();ctx.arc(q[0],q[1],7,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(q[0]-11,q[1]);ctx.lineTo(q[0]+11,q[1]);ctx.moveTo(q[0],q[1]-11);ctx.lineTo(q[0],q[1]+11);ctx.stroke();ctx.restore();} $('selectionBadge').hidden=!selected||!program().pts[selected]||!api.showB();if(!api.showB())return;const pts=program().pts;ctx.save();
      if(startPin!==null&&endPin!==null){ctx.strokeStyle='#d97706';ctx.lineWidth=5;ctx.globalAlpha=.5;ctx.beginPath();for(let i=Math.min(startPin,endPin)+1;i<=Math.max(startPin,endPin);i++){api.traceMove(ctx,pts,i,b,W,H);}ctx.stroke();ctx.globalAlpha=1;}
      if(pending){ctx.strokeStyle='#0f766e';ctx.lineWidth=3;ctx.setLineDash([7,4]);ctx.beginPath();for(let i=1;i<pending.pts.length;i++){if(pending.pts[i].type==='rapid'&&!api.showRapid())continue;api.traceMove(ctx,pending.pts,i,b,W,H);}ctx.stroke();ctx.setLineDash([]);}
      for(const [i,label,color]of [[startPin,'START','#b45309'],[endPin,'END','#9333ea']])if(i!==null&&pts[i]){const q=api.project(pts[i],b,W,H);ctx.fillStyle='#fff';ctx.strokeStyle=color;ctx.lineWidth=3;ctx.beginPath();ctx.rect(q[0]-10,q[1]-10,20,20);ctx.fill();ctx.stroke();ctx.font='bold 13px system-ui';ctx.fillStyle=color;ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.strokeText(`${label} E${i}`,q[0]+16,q[1]-16);ctx.fillText(`${label} E${i}`,q[0]+16,q[1]-16);}
      if(selected>0&&pts[selected]){const p=(pending?pending.pts:pts)[selected],q=api.project(p,b,W,H);ctx.strokeStyle='#0f766e';ctx.lineWidth=3;ctx.beginPath();ctx.arc(...q,16,0,Math.PI*2);ctx.stroke();
        if(![startPin,endPin].includes(selected)||(activeOperation==='free'&&$('freeMovement').value==='shift')){let n;try{n=dragVector(p)}catch{ctx.restore();return}const span=Math.max(1,b.xmax-b.xmin,b.ymax-b.ymin,b.zmax-b.zmin),t=span*.005,r=api.project({x:p.x+n.x*t,y:p.y+n.y*t,z:p.z+n.z*t},b,W,H),dx=r[0]-q[0],dy=r[1]-q[1],len=Math.hypot(dx,dy);if(len>.02){const ux=dx/len,uy=dy/len;ctx.setLineDash([5,4]);ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(q[0]-ux*68,q[1]-uy*68);ctx.lineTo(q[0]+ux*68,q[1]+uy*68);ctx.stroke();ctx.setLineDash([]);for(const s of [-1,1]){const x=q[0]+ux*68*s,y=q[1]+uy*68*s;ctx.beginPath();ctx.moveTo(x-ux*9*s-uy*5,y-uy*9*s+ux*5);ctx.lineTo(x,y);ctx.lineTo(x-ux*9*s+uy*5,y-uy*9*s-ux*5);ctx.stroke();}}}
      }ctx.restore();
    }
    reset();syncZoom();return {reset,refresh,syncZoom,syncOrbit,passSelection,overlay,pointerDown,pointerMove,pointerUp,cancelGesture,selectSplit:i=>{if(pending||gesture){say("Finish the edit before jumping to a split.",true);return}choose(i)},frozenBounds:()=>gesture?.bounds,hasChanges:()=>!!pending||!!gesture||CncEdit.changes(base,program().pts).length>0};
  };
})();

