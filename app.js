import {bounds,contains,defaults,design,distance,id,jointReady,jointRefs,locate,numericParams,pathData,pointAt,polyLength,profiles,projection,subline,transform,contourPoints,unit,sub,dot} from './geometry.js';
import {importSvg} from './svg.js';
import {calibrationSvg,couponDefaults,couponModes} from './calibration.js';
import {History,activeFor,addImport,duplicateObject,exportProject,exportSvg,mergeEdge,moveVertex,newProject,openProject,operations,regroup,rejoinEdge,separateEdge,shareJointParameters,splitEdge,stockMaterials,ungroup} from './project.js';
const $=x=>document.getElementById(x);
const svgNS='http://www.w3.org/2000/svg';
const create=(tag,attrs={},text)=>{const el=document.createElement(tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);if(text!==undefined)el.textContent=text;return el;};
const svg=(tag,attrs={})=>{const el=document.createElementNS(svgNS,tag);for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);return el;};
const hints={
  'Assign male':'Use the selected region for protrusions. Review the preview, then apply the joint.',
  'Assign female':'Use the selected region for receiving geometry. Enclosed slots preserve the outside edge.',
  'Assign as male':'Use this region for protrusions. Choose Male edge only to work without a mate.',
  'Assign as female':'Use this region for receiving geometry. Choose Female edge only to work without a mate.',
  'Apply joint':'Keep the preview. Its orange and violet cuts become solid.',
  'Pick region':'Click two points on the same edge. The rest of the edge keeps its shape.',
  'Split at pointer':'Subdivide the edge at the right-click position and keep the contour joined.',
  'Split by distance or count':'Enter 50 for 50%, 10mm for distance, or 3x for three equal sections.',
  'Separate edge':'Detach one edge from a simple closed outline, creating open cutting paths.',
  'Rejoin separated edge':'Reconnect a separated edge if its endpoints still match.',
  'Merge with next edge':'Merge two connected straight segments on the same line.',
  'Reverse selection':'Reverse the direction used for the next joint assignment.',
  'Restore imported geometry':'Restore the original contours and review any affected joints.',
  'Modify geometry':'Choose both mating edges, or generate on one assigned edge.',
  'Slot setback (mm)':'Distance from the original female edge to the closest nominal slot boundary.',
  'Total long clearance (mm)':'Total fit allowance along the edge. Positive values loosen the fit.',
  'Total short clearance (mm)':'Amount added to male sheet thickness to size an automatic slot.',
  'Global kerf (mm)':'Enter the measured cut width. Compensation uses half this value per contour.',
  'Material':'Preset thickness is nominal. Measure the sheet and edit the material as needed.'
};
const button=(text,click,attrs={})=>{const b=create('button',{type:'button',...(hints[text]?{title:hints[text]}:{}),...attrs},text);b.onclick=click;return b;};
const readLocal=(k,fallback)=>{try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}};
const putLocal=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));}catch{}};
let history=new History(), selected=new Set(), edge=null, joint=null, draft=null, hover=null, cursor=[0,0], measure=[], mode='edge', dirty=false, activeGroup=null;
let lastSaved='', clickedPoint=null, mark=null, paramBasis='mm', previewCache, slotWarningShown=false;
let importQueue=Promise.resolve();
let edgeSelection=[];
let view={x:-10,y:-10,w:130}, drag, openGroups=new Map();
const prefs={grid:true,snap:false,gridSize:10,theme:'dark',original:false,nominal:true,compensated:false,compare:false,autosave:false,...readLocal('laserjoinery-prefs',{})};
const modes={object:'Object',group:'Group',contour:'Contour',edge:'Edge',vertex:'Vertex',joint:'Joint',measure:'Measure',pan:'Pan'};
const p=()=>history.state;
const canvas=$('canvas');
const num=(x)=>Number.isFinite(x)?x.toFixed(2):'—';
const tell=t=>{$('notice').textContent=t;};
const fail=e=>tell(e.message??String(e));
const savePrefs=()=>{putLocal('laserjoinery-prefs',prefs);render();};
const setMode=m=>{mode=m;mark=null;if(m==='measure')measure=[];hideContext();render();};
const selectedObject=()=>p().objects.find(o=>selected.has(o.id));
function refNow(){if(!edge)throw Error('Select an edge first');return edge;}
function change(fn,{quiet=false}={}) {
  try{history.apply(fn);dirty=true;if(prefs.autosave)putLocal('laserjoinery-autosave',p());if(!quiet)tell('');render();return true;}catch(e){fail(e);return false;}
}
function currentJoint(){return p().joints.find(j=>j.id===joint);}
function displayProject(){
  if(currentJoint()||!draft||!jointReady(draft))return p();
  return {...p(),joints:[...p().joints,{...draft,id:'preview',name:'Preview'}]};
}
function selectedPath(){
  if(!edge)return null;
  try{return locate(p(),edge);}catch{return null;}
}
function addFileInput(){ $('svgFiles').click(); }
async function importFiles(files,projectHistory){
  const imports=[],reports=[];
  for(const file of files){
    if(history!==projectHistory)return;
    try{
      const text=await file.text();
      let entry;
      try{entry=importSvg(text,file.name);}
      catch(e){
        if(!e.message.startsWith('Choose units'))throw e;
        const units=await chooseUnits(file.name);
        if(!units){reports.push(file.name+': import cancelled');continue;}
        entry=importSvg(text,file.name,units);
      }
      imports.push(entry);
      reports.push(...entry.report.map(msg=>file.name+': '+msg));
    }catch(e){reports.push(file.name+': '+e.message);}
  }
  if(history!==projectHistory)return;
  if(imports.length&&change(model=>{for(const item of imports)addImport(model,item);})){
    fit();reports.unshift(imports.length+' SVG '+(imports.length===1?'file':'files')+' added to the current project.');
  }
  if(reports.length)tell(reports.join('\n'));
}
function queueImport(files){
  const projectHistory=history;
  importQueue=importQueue.then(()=>importFiles(files,projectHistory)).catch(fail);
}
function chooseUnits(name){
  return new Promise(resolve=>{
    const select=create('select');
    for(const u of ['mm','cm','in','px','pt'])select.append(create('option',{value:u},u));
    showDialog('Set source units',[create('p',{},name+' has missing or unitless physical dimensions. Choose the unit for its unitless dimensions or viewBox.'),select,button('Import at this scale',()=>{$('modal').returnValue=select.value;$('modal').close();},{class:'primary'})]);
    $('modal').addEventListener('close',()=>resolve($('modal').returnValue),{once:true});
  });
}
function showDialog(title,content){
  $('modal').returnValue='';
  $('modalContent').replaceChildren(create('h3',{},title),...content);
  if(!$('modal').open)$('modal').showModal();
}
function download(name,text,type='application/json'){
  const url=URL.createObjectURL(new Blob([text],{type})),link=create('a',{href:url,download:name});
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
const safeName=s=>s.replace(/[^a-z0-9_.-]+/ig,'-')||'laserjoinery';
function save(){
  lastSaved=exportProject(p());download(safeName(p().name)+'.laserjoinery',lastSaved);
  dirty=false;tell('Project download started.');
}
function clearSelection(){ selected=new Set();edge=null;edgeSelection=[];joint=null;draft=null;hover=null;mark=null;measure=[];openGroups=new Map();activeGroup=null;paramBasis='mm';slotWarningShown=false; }
function clearAllowed(){return !dirty||confirm('Discard unsaved project changes?');}
function fit(){
  const pts=p().objects.filter(o=>!o.hidden).flatMap(o=>o.contours.flatMap(c=>c.segments.flatMap(s=>s.points.map(q=>transform(q,o)))));
  if(!pts.length){view={x:-10,y:-10,w:130};render();return;}
  const b=bounds(pts),r=canvas.getBoundingClientRect(),ar=(r.width||600)/(r.height||400);
  view.w=Math.max(35,b.maxX-b.minX+24,(b.maxY-b.minY+24)*ar);
  view.x=(b.minX+b.maxX-view.w)/2;view.y=(b.minY+b.maxY-view.w/ar)/2;render();
}
function coords(e){
  const r=canvas.getBoundingClientRect(), k=view.w/r.width;
  return [view.x+(e.clientX-r.left)*k,view.y+(e.clientY-r.top)*k];
}
function zoom(f,q){
  const r=canvas.getBoundingClientRect(), h=view.w*r.height/r.width;
  q=q??[view.x+view.w/2,view.y+h/2];
  const w=Math.min(20000,Math.max(2,view.w*f)), ratio=w/view.w;
  view={x:q[0]+(view.x-q[0])*ratio,y:q[1]+(view.y-q[1])*ratio,w};renderCanvas();
}
function snapping(q) {
  if(!prefs.snap)return q;
  const tol=9*view.w/canvas.clientWidth;
  let best=q, d=tol;
  for(const o of p().objects.filter(o=>!o.hidden))for(const c of o.contours)for(const s of c.segments){
    const pts=[s.points[0],s.points.at(-1),pointAt(s.points,0.5)].map(v=>transform(v,o));
    for(const v of pts){const x=distance(v,q);if(x<d){d=x;best=v;}}
  }
  if(best!==q)return best;
  const boundary=hit(q);
  if(boundary){
    const {object,segment}=locate(p(),boundary);
    return transform(pointAt(segment.points,boundary.at),object);
  }
  return q.map(x=>Math.round(x/prefs.gridSize)*prefs.gridSize);
}
function hit(q){
  const tol=9*view.w/canvas.clientWidth;
  let choice=null,best=tol;
  for(const o of p().objects.filter(o=>!o.hidden&&!o.locked))for(const c of o.contours)for(const s of c.segments) {
    const pts=s.points.map(v=>transform(v,o));let prefix=0;
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],len=distance(a,b),sample=projection(q,a,b),d=distance(q,sample.point);
      if(d<best){best=d;choice={object:o.id,contour:c.id,segment:s.id,from:0,to:1,reverse:false,at:(prefix+sample.t*len)/polyLength(pts)};}
      prefix+=len;
    }
  }
  return choice;
}
function objectAt(q){
  const direct=hit(q);
  if(direct)return direct;
  const candidates=[...p().objects].reverse().filter(o=>!o.hidden&&!o.locked);
  for(const o of candidates){
    const inside=c=>contains(contourPoints(c).map(point=>transform(point,o)),q);
    if(o.contours.some(c=>c.closed&&!c.hole&&inside(c))&&!o.contours.some(c=>c.closed&&c.hole&&inside(c)))return {object:o.id};
  }
  return null;
}
function hideContext(){$('context').hidden=true;}
function selectHit(e,q){
  if(mode==='measure'){if(measure.length===2)measure=[];measure.push(snapping(q));render();return;}
  const h=['object','group'].includes(mode)?objectAt(q):hit(q);clickedPoint=h?.at??null;
  if(!h){if(!e.shiftKey){selected.clear();edge=null;edgeSelection=[];joint=null;}render();return;}
  if(mark!==null&&edge?.segment===h.segment){
    if(mark==='start'){mark=h.at;tell('Pick the region end on the same edge.');}
    else {edge={...edge,from:Math.min(mark,h.at),to:Math.max(mark,h.at)};mark=null;tell('');render();}
    return;
  }
  joint=null;activeGroup=null;
  if(!e.shiftKey)selected.clear();
  selected.add(h.object);
  if(['edge','contour','vertex','joint'].includes(mode)){
    if(e.shiftKey&&edge) {
      try{
        const A=locate(p(),edge).segment,B=locate(p(),h).segment;
        const dotValue=dot(unit(sub(A.points.at(-1),A.points[0])),unit(sub(B.points.at(-1),B.points[0])));
        tell('Edge angle '+num(Math.acos(Math.max(-1,Math.min(1,dotValue)))*180/Math.PI)+'°');
      }catch{}
    }
    edgeSelection=e.shiftKey?[...edgeSelection.filter(r=>r.segment!==h.segment),h]:[h];
    edge=h;
    if(mode==='joint'){
      const j=activeFor(p(),h.object,h.segment).find(j=>jointRefs(j).some(r=>r.segment===h.segment&&h.at>=r.from&&h.at<=r.to));
      if(j)joint=j.id;
    }
  } else {edge=null;edgeSelection=[];}
  if(mode==='group'){const o=p().objects.find(x=>x.id===h.object); selectGroup(findGroup(p().files.find(f=>f.id===o.file)?.tree,h.object)?.node);}
  render();
}
function findGroup(tree,oid,parent=null){
  for(const n of tree??[]){if(n.id===oid)return {node:parent};const found=findGroup(n.children,oid,n);if(found)return found;}
  return null;
}
function selectGroup(node){
  if(!node)return;
  const collect=n=>n.children?n.children.flatMap(collect):[n.id];
  selected=new Set(collect(node));edge=null;joint=null;activeGroup=node.id;render();
}
canvas.addEventListener('pointerdown',e=>{
  hideContext();const q=coords(e);
  if(e.button===1||(e.button===0&&mode==='pan')){
    e.preventDefault();canvas.setPointerCapture(e.pointerId);
    drag={kind:'pan',client:[e.clientX,e.clientY],x:view.x,y:view.y};return;
  }
  if(e.button!==0)return;
  selectHit(e,q);
  if(mode==='object'&&objectAt(q)){
    canvas.setPointerCapture(e.pointerId);
    const objects=p().objects.filter(o=>selected.has(o.id)&&!o.locked).map(o=>({id:o.id,x:o.x,y:o.y}));
    drag={kind:'move',from:q,objects,delta:[0,0]};
  }
});
canvas.addEventListener('pointermove',e=>{
  cursor=coords(e);
  if(drag?.kind==='pan'){
    const k=view.w/canvas.clientWidth;view.x=drag.x-(e.clientX-drag.client[0])*k;view.y=drag.y-(e.clientY-drag.client[1])*k;
  } else if(drag?.kind==='move') {
    const dx=cursor[0]-drag.from[0],dy=cursor[1]-drag.from[1];
    drag.delta=prefs.snap?[Math.round(dx/prefs.gridSize)*prefs.gridSize,Math.round(dy/prefs.gridSize)*prefs.gridSize]:[dx,dy];
  } else if(['edge','vertex','joint','contour'].includes(mode))hover=hit(cursor);
  renderCanvas();
});
canvas.addEventListener('pointerup',()=>{
  const prev=drag;drag=null;
  if(prev?.kind==='move'&&Math.hypot(...prev.delta)>0.001)change(model=>{
    for(const o of model.objects.filter(x=>prev.objects.some(a=>a.id===x.id))){o.x+=prev.delta[0];o.y+=prev.delta[1];}
  });
});
canvas.addEventListener('pointercancel',()=>{drag=null;renderCanvas();});
canvas.addEventListener('pointerleave',()=>{hover=null;if(!drag)renderCanvas();});
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY>0?1.14:0.877,coords(e));},{passive:false});
canvas.addEventListener('contextmenu',e=>{
  e.preventDefault();const h=hit(coords(e));
  if(h&&edge?.segment!==h.segment){edge=h;selected=new Set([h.object]);joint=null;render();}
  clickedPoint=h?.at??clickedPoint;
  const items=jointMenu();
  if(!items.length)return;
  const r=$('workspace').getBoundingClientRect(),ctx=$('context');
  const hint=create('p',{class:'context-help'},h?'Assign a role to preview a joint, or split an edge while keeping the contour joined.':'Manage the selected object or group.');
  ctx.replaceChildren(hint,...items,manualLink(h?'Edge editing in the manual':'Open instruction manual',h?'#page=2':''));ctx.style.left=Math.max(0,Math.min(r.width-240,e.clientX-r.left))+'px';ctx.style.top=Math.max(0,Math.min(r.height-270,e.clientY-r.top))+'px';ctx.hidden=false;
});
function manualLink(label='Open instruction manual (PDF)',section=''){
  return create('a',{href:'/LaserJoinery-Manual.pdf'+section,target:'_blank',rel:'noopener',class:'manual-link'},label);
}
function field(label,value,onChange,opts={}){
  const control=opts.options?create('select'):create('input',{type:opts.type??(typeof value==='number'?'number':'text'),...(typeof value==='number'?{step:'any'}:{})});
  control.setAttribute('aria-label',label);
  if(hints[label])control.title=hints[label];
  if(opts.options) for(const [id,name] of Object.entries(opts.options))control.append(create('option',{value:id},name));
  if(opts.type==='checkbox')control.checked=Boolean(value);else control.value=value??'';
  control.disabled=Boolean(opts.disabled);
  control.onchange=()=>onChange(opts.type==='checkbox'?control.checked:typeof value==='number'&&control.value!==''?Number(control.value):control.value);
  const wrapper=create('label',{class:'field'});
  wrapper.append(create('span',{},label),control);
  return wrapper;
}
function block(title,content){
  const el=create('section',{class:'properties-block'});el.append(create('h3',{},title),...content);return el;
}
function fields(...els){const e=create('div',{class:'fields'});e.append(...els);return e;}
function buttons(...els){const e=create('div',{class:'buttons'});e.append(...els);return e;}
function setRole(role){
  const r={...refNow()};delete r.at;
  if(!draft)draft={name:'Joint '+(p().joints.length+1),profile:'enclosed',side:'both',enabled:true,m:null,f:null,p:{...defaults,...p().sharedJointParams}};
  const hadRole=!!draft[role];
  draft[role]=r;joint=null;
  const o=locate(p(),r).object, material=p().materials.find(x=>x.id===o.material);
  if(material&&!p().sharedJointParams&&(!hadRole||confirm('Use the new material profile defaults for this role?'))){
    draft.p[role==='m'?'thickM':'thickF']=material.thickness;
    if(role==='f'){draft.p.web=material.web;draft.p.shortClear=material.clearance;draft.p.longClear=material.clearance;}
  }
  render();
}
function removeObjects(){
  const ids=[...selected].filter(key=>!p().objects.find(o=>o.id===key)?.locked);
  if(!ids.length)return;
  const affected=p().joints.filter(j=>jointRefs(j).some(ref=>ids.includes(ref.object)));
  if(!confirm('Delete '+ids.length+' object(s)'+(affected.length?' and '+affected.length+' joint(s)':'')+'?'))return;
  change(model=>{model.objects=model.objects.filter(o=>!ids.includes(o.id));model.joints=model.joints.filter(j=>!affected.some(a=>a.id===j.id));});
  clearSelection();render();
}
function restoreObject(o){
  const affected=activeFor(p(),o.id);
  if(o.locked||!confirm('Restore imported geometry'+(affected.length?' and remove its affected joints':'')+'?'))return;
  change(model=>{const target=model.objects.find(x=>x.id===o.id);target.contours=structuredClone(target.original);model.joints=model.joints.filter(j=>!affected.some(a=>a.id===j.id));});
  edge=null;render();
}
function editEdge(action){
  try{
    const r=refNow(), {segment}=locate(p(),r),L=polyLength(segment.points);
    if(action==='separate'){change(model=>separateEdge(model,r));edge=null;render();return;}
    if(action==='rejoin'){change(model=>rejoinEdge(model,r));edge=null;render();return;}
    const text=action==='point'?String(clickedPoint*100):prompt('Split at percentage (e.g. 50), millimeters (e.g. 10mm), or equal sections (e.g. 3x)','50');
    if(text===null)return;
    const raw=text.trim().toLowerCase(), n=Number(raw.replace(/(?:mm|x|%)$/,''));
    if(raw.endsWith('x')&&(!Number.isInteger(n)||n<2||n>100))throw Error('Choose 2–100 sections');
    const regions=raw.endsWith('x')?Array.from({length:n-1},(_,i)=>(i+1)/n):[raw.endsWith('mm')?n/L:n/100];
    if(change(model=>splitEdge(model,r,regions))){edge={...r,from:0,to:1};render();}
  }catch(e){fail(e);}
}
function jointMenu(){
  const run=func=>()=>{hideContext();try{func();}catch(e){fail(e);}};
  const list=[];
  if(selectedPath()){
    list.push(button('Assign as male',run(()=>setRole('m'))),button('Assign as female',run(()=>setRole('f'))),button('Split at pointer',run(()=>editEdge('point'))),button('Split by distance or count',run(()=>editEdge('split'))),button('Separate edge',run(()=>editEdge('separate'))),button('Rejoin separated edge',run(()=>editEdge('rejoin'))),button('Merge with next edge',run(()=>change(model=>mergeEdge(model,refNow())))),button('Reverse selection',run(()=>{edge.reverse=!edge.reverse;render();})));
    if(mode==='vertex')list.push(button('Edit vertex coordinates',run(vertexDialog)));
    list.push(button('Select connected contour edges',run(()=>{
      const r=refNow(),{contour}=locate(p(),r);
      edgeSelection=contour.segments.map(s=>({...r,segment:s.id,from:0,to:1}));
      render();
    })));
    list.push(button('Delete edge',run(()=>{
      const r=refNow();
      if(!confirm('Delete the selected edge? This will open its cutting contour.'))return;
      if(change(model=>{
        const original=locate(model,r);
        if(original.contour.closed){
          separateEdge(model,r);
          const partial=original.contour.separated;
          original.object.contours=original.object.contours.filter(c=>c.id!==partial);
          delete original.contour.separated;delete original.contour.separationIndex;
        }else throw Error('Only deleting one edge from a closed outline is supported');
      })){edge=null;render();}
    })));
  }
  const o=selectedObject();
  if(o){list.push(button('Duplicate',run(()=>change(model=>duplicateObject(model,o)))),button('Restore imported geometry',run(()=>restoreObject(o))),button('Delete selected',run(removeObjects)));}
  if(activeGroup)list.push(button('Ungroup',run(()=>{change(model=>ungroup(model,activeGroup));activeGroup=null;})));
  if(selected.size>1)list.push(button('Regroup selected',run(groupDialog)));
  return list;
}
function groupDialog(){
  let name='Group';
  showDialog('Group selected objects',[fields(field('Group name',name,v=>{name=v;})),button('Group',()=>{
    if(change(model=>regroup(model,[...selected],name)))$('modal').close();
  })]);
}
function vertexDialog(){
  const r=refNow(),{segment}=locate(p(),r),t=clickedPoint??r.at??0,q=segment.points[t<0.5?0:segment.points.length-1];
  const coords=[...q];
  showDialog('Edit vertex in object coordinates',[fields(field('Local X (mm)',q[0],v=>{coords[0]=v;}),field('Local Y (mm)',q[1],v=>{coords[1]=v;})),button('Apply vertex',()=>{
    if(change(model=>moveVertex(model,r,t,coords)))$('modal').close();
  })]);
}
function treeNode(node){
  if(node.children){
    const d=create('details');d.open=openGroups.get(node.id)??true;
    d.ontoggle=()=>openGroups.set(node.id,d.open);
    const title=create('summary',{},node.name);
    title.ondblclick=()=>selectGroup(node);
    title.oncontextmenu=e=>{e.preventDefault();selectGroup(node);showDialog(node.name,[button('Ungroup',()=>{change(model=>ungroup(model,node.id));$('modal').close();})]);};
    d.append(title,...node.children.map(treeNode).filter(Boolean));return d;
  }
  const o=p().objects.find(x=>x.id===node.id);if(!o)return null;
  const select=button(o.name,e=>{if(!e.shiftKey)selected.clear();selected.add(o.id);edge=null;joint=null;activeGroup=null;render();},{'aria-pressed':String(selected.has(o.id))});
  const upd=(k,v)=>change(model=>{model.objects.find(x=>x.id===o.id)[k]=v;});
  const hide=button(o.hidden?'○':'◉',()=>upd('hidden',!o.hidden),{class:'small',title:o.hidden?'Show':'Hide','aria-label':o.hidden?'Show '+o.name:'Hide '+o.name});
  const lock=button(o.locked?'▣':'□',()=>upd('locked',!o.locked),{class:'small',title:o.locked?'Unlock':'Lock','aria-label':o.locked?'Unlock '+o.name:'Lock '+o.name});
  const row=create('div',{class:'tree-row'});row.append(select,hide,lock);return row;
}
function renderTree(){
  $('projectName').textContent=p().name;
  const files=p().files.map(f=>treeNode({id:f.id,name:f.name,children:f.tree}));
  $('tree').replaceChildren(...files);
  $('joints').replaceChildren(...p().joints.map(j=>button(j.name+' · '+(j.enabled?profiles[j.profile]:'Paused'),()=>{joint=j.id;render();},{'aria-pressed':String(joint===j.id)})));
}
function objectPane(o){
  const b=bounds(o.contours.flatMap(c=>c.segments.flatMap(s=>s.points)));
  const upd=(k,v)=>{if(typeof o[k]==='number'&&!Number.isFinite(v))return tell('Enter a finite number');change(model=>{model.objects.find(x=>x.id===o.id)[k]=v;});};
  return block('Object',[create('p',{class:'muted'},num(b.maxX-b.minX)+' × '+num(b.maxY-b.minY)+' mm · '+(p().files.find(f=>f.id===o.file)?.name??'')),fields(
    field('Name',o.name,v=>upd('name',v)),
    field('X (mm)',o.x,v=>upd('x',v),{disabled:o.locked}),field('Y (mm)',o.y,v=>upd('y',v),{disabled:o.locked}),
    field('Rotation (°)',o.rotation,v=>upd('rotation',v),{disabled:o.locked}),
    field('Material',o.material??'',v=>change(model=>{
      const preset=stockMaterials.find(m=>m.id===v);
      if(preset&&!model.materials.some(m=>m.id===v))model.materials.push({...preset});
      model.objects.find(x=>x.id===o.id).material=v||null;
    }),{options:{'':'Default',...Object.fromEntries([...stockMaterials,...p().materials].map(m=>[m.id,m.name]))}}),
    field('Object kerf override (mm)',o.kerf??'',v=>{const n=v===''?null:Number(v);if(n!==null&&(!Number.isFinite(n)||n<0))return tell('Enter a nonnegative kerf');upd('kerf',n);},{type:'number'})
  ),buttons(button('Duplicate',()=>change(model=>duplicateObject(model,o))),button('Restore',()=>restoreObject(o)),button('Delete',removeObjects))]);
}
function edgePane(found){
  const {object,contour,segment}=found,r=edge,L=polyLength(segment.points);
  const limit=paramBasis==='percent'?100:L;
  const set=(key,value)=>{if(Number.isFinite(value)&&value>=0&&value<=limit){edge={...r,[key]:value/limit};render();}else tell('Choose a distance within the edge');};
  return block(contour.hole?'Interior edge':'Edge',[
    create('p',{class:'muted'},object.name+' · '+segment.kind+' · '+num(L)+' mm · '+(contour.closed?'closed':'open')),
    create('p',{class:'muted'},'Endpoints '+transform(segment.points[0],object).map(num).join(', ')+' → '+transform(segment.points.at(-1),object).map(num).join(', ')+' mm'),
    ...(edgeSelection.length>1?[create('p',{},edgeSelection.length+' edges selected. The active edge supplies the joint reference.')]:[]),
    create('p',{},'Selected region '+num((r.to-r.from)*L)+' mm'),
    fields(field('Region units',paramBasis,v=>{paramBasis=v;render();},{options:{percent:'Percent',mm:'Distance (mm)'}}),
    field('Start',Number((r.from*limit).toFixed(5)),v=>set('from',v)),field('End',Number((r.to*limit).toFixed(5)),v=>set('to',v)),
    field('Reverse direction',r.reverse,v=>{edge.reverse=v;render();},{type:'checkbox'}),
    field('Fabrication operation',contour.operation,v=>change(model=>{const c=locate(model,r).contour;c.operation=v;c.intentional=!c.closed;}),{options:operationsOptions(),disabled:object.locked})),
    buttons(button('Pick region',()=>{mark='start';tell('Pick a start point on this edge.');}),button('Assign male',()=>setRole('m')),button('Assign female',()=>setRole('f'))),
    buttons(button('Split',()=>editEdge('split')),button('Separate',()=>editEdge('separate')),button('Rejoin',()=>editEdge('rejoin')), ...(!contour.closed&&!contour.intentional?[button('Mark intentional open',()=>change(model=>{locate(model,r).contour.intentional=true;}))]:[]))
  ]);
}
const operationsOptions=()=>Object.fromEntries(Object.keys(operations).map(x=>[x,x[0].toUpperCase()+x.slice(1)]));
function explainSlotFit(){
  showDialog('Receiving slot does not fit',[
    create('p',{},'A slot crosses the exterior or leaves less material than the specified minimum.'),
    create('p',{},'Adjust Count or Tab or finger width manually. Try fewer tabs, smaller tabs, or a region farther from the end of the material. If you override the slot length, adjust Slot long size too.'),
    button('Return to joint settings',()=>$('modal').close(),{class:'primary'})
  ]);
}
function jointPane(j){
  const editing=!!currentJoint();
  const edit=(fn)=>{if(editing)change(model=>fn(model.joints.find(q=>q.id===j.id)));else{fn(j);render();}};
  const label=r=>r?(p().objects.find(o=>o.id===r.object)?.name??'Missing edge'):'Select an edge and assign its role';
  const geometry=design(displayProject(),false);
  const issues=geometry.errors;
  const slotWarning=issues.some(issue=>issue.includes('crosses the exterior or leaves insufficient material'));
  if(slotWarning&&!slotWarningShown&&!$('modal').open){
    slotWarningShown=true;
    queueMicrotask(explainSlotFit);
  }else if(!slotWarning)slotWarningShown=false;
  const ready=jointReady(j);
  const scope={both:'Both edges',male:'Male edge only',female:'Female edge only'};
  const choices=editing?Object.fromEntries(Object.entries(scope).filter(([side])=>jointReady({...j,side}))):scope;
  const general=['width','count','thickM','thickF','longClear','mismatch','kerf'];
  const tab=['spacing','depth','protrude'];
  const keys=[...general,...(['enclosed','tab','tab-slot'].includes(j.profile)?tab:[]),...(['enclosed','tab-slot'].includes(j.profile)?['shortClear','slotW','slotL']:[]),...(j.profile==='enclosed'?['setback','radius','web']:[]),...(['finger','angled','interlock'].includes(j.profile)?['radius']:[]),...(j.profile==='angled'?['angle']:[])];
  const invert=role=>{if(j[role])edit(q=>{q[role].reverse=!q[role].reverse;});};
  function setParameter(key,value){
    if(typeof value!=='number'||!Number.isFinite(value))return tell('Enter a finite number');
    if(key==='count'&&(!Number.isInteger(value)||value<0||value>100))return tell('Enter a whole count from 0 to 100.');
    const params={...j.p,[key]:value};
    const applyShared=()=>{
      if(!editing)j.p[key]=value;
      change(model=>shareJointParameters(model,params));
    };
    if(key==='count'&&value>0&&value!==j.p.count){
      showDialog('Apply these joint settings to all workpieces?',[
        create('p',{},'Apply the count and other numeric joint settings to existing joints and use them for future joints in this project. Profiles, assigned edges, and directions are kept. Check each workpiece for fit after applying.'),
        buttons(button('This joint only',()=>{$('modal').close();edit(q=>{q.p[key]=value;});}),
          button('Apply to all joints',()=>{$('modal').close();applyShared();},{class:'primary'}))
      ]);
      $('modal').addEventListener('close',render,{once:true});
    }else if(p().sharedJointParams)applyShared();
    else edit(q=>{q.p[key]=value;});
  }
  return block(editing?'Joint properties':'Joint preview',[
    create('p',{},'Male · '+label(j.m)),create('p',{},'Female · '+label(j.f)),
    create('p',{class:'muted'},editing?'Applied geometry is highlighted on the canvas.':!ready?'Assign both mating edges, or choose a single edge under Modify geometry.':'Colored geometry is a preview. Apply the joint to include it in the design.'),
    fields(field('Joint name',j.name,v=>edit(q=>{q.name=v;})),
    field('Profile',j.profile,v=>edit(q=>{q.profile=v;}),{options:profiles}),
    field('Modify geometry',j.side??'both',v=>edit(q=>{q.side=v;}),{options:choices}),
    ...keys.map(k=>field(k==='radius'&&j.profile!=='enclosed'?'Finger corner rounding (mm)':numericParams[k],j.p[k],v=>setParameter(k,v))),
    field('Mirror positions',j.p.mirror,v=>edit(q=>{q.p.mirror=v;}),{type:'checkbox'}),
    ...(editing?[field('Enabled',j.enabled,v=>edit(q=>{q.enabled=v;}),{type:'checkbox'})]:[])),
    buttons(button('Reverse male',()=>invert('m'),j.m?{}:{disabled:''}),button('Reverse female',()=>invert('f'),j.f?{}:{disabled:''}),button('Swap roles',()=>edit(q=>{[q.m,q.f]=[q.f,q.m];[q.p.thickM,q.p.thickF]=[q.p.thickF,q.p.thickM];if(q.side==='male')q.side='female';else if(q.side==='female')q.side='male';}))),
    ...([...new Set(issues)].slice(0,8).map(msg=>create('p',{class:'error'},msg))),
    ...(slotWarning?[button('How to make the slot fit',explainSlotFit)]:[]),
    ...(p().sharedJointParams?[create('p',{class:'muted'},'Numeric joint settings are shared across the project.'),button('Stop sharing joint settings',()=>change(model=>{delete model.sharedJointParams;}))]:[]),
    editing?button('Delete joint',()=>{if(change(model=>{model.joints=model.joints.filter(q=>q.id!==j.id);})){joint=null;render();}}):buttons(
      button('Apply joint',()=>{if(issues.length)return tell(issues.join('\n'));const jid=id();if(change(model=>{model.joints.push({...structuredClone(j),id:jid});})){draft=null;joint=jid;prefs.nominal=true;render();tell('Joint applied. Colored cut geometry is visible on the canvas.');}},{class:'primary',...(!ready||issues.length?{disabled:''}:{})}),
      button('Discard',()=>{draft=null;render();}))
  ]);
}
function drawPath(layer,pts,closed,stroke,width,cls='off',dash){
  if(!pts.length)return;
  const e=svg('path',{d:pathData(pts,closed),fill:'none',stroke,'stroke-width':width,'vector-effect':'non-scaling-stroke',class:cls,'stroke-linecap':'round','stroke-linejoin':'round'});
  if(dash)e.setAttribute('stroke-dasharray',dash);
  layer.append(e);
  return e;
}
function renderCanvas(){
  const r=canvas.getBoundingClientRect();if(!r.width||!r.height)return;
  const ratio=view.w/r.width,h=r.height*ratio;
  canvas.setAttribute('viewBox',[view.x,view.y,view.w,h].join(' '));canvas.dataset.mode=mode;
  const layer=document.createDocumentFragment();
  if(!previewCache){
    const model=displayProject();
    previewCache={model,nominal:design(model,false),compensated:prefs.compensated?design(model,true):null};
  }
  const {model,nominal,compensated}=previewCache;
  if(prefs.grid){
    const light=prefs.theme==='light';
    const step=prefs.gridSize*Math.max(1,Math.ceil(view.w/(prefs.gridSize*100)));
    for(let x=Math.ceil(view.x/step)*step;x<view.x+view.w;x+=step)drawPath(layer,[[x,view.y],[x,view.y+h]],false,light?'#dbe4eb':'#24303e',1);
    for(let y=Math.ceil(view.y/step)*step;y<view.y+h;y+=step)drawPath(layer,[[view.x,y],[view.x+view.w,y]],false,light?'#dbe4eb':'#24303e',1);
    const color=light?'#50647a':'#9caec0';
    for(let x=Math.ceil(view.x/(step*2))*step*2;x<view.x+view.w;x+=step*2){
      const t=svg('text',{x:x+2*ratio,y:view.y+12*ratio,'font-size':11*ratio,fill:color});t.textContent=Math.round(x);layer.append(t);
    }
    for(let y=Math.ceil(view.y/(step*2))*step*2;y<view.y+h;y+=step*2){
      const t=svg('text',{x:view.x+3*ratio,y:y-3*ratio,'font-size':11*ratio,fill:color});t.textContent=Math.round(y);layer.append(t);
    }
  }
  for(const o of model.objects.filter(o=>!o.hidden)){
    const moved=drag?.kind==='move'&&drag.objects.some(q=>q.id===o.id)?{...o,x:o.x+drag.delta[0],y:o.y+drag.delta[1]}:o;
    const world=pts=>pts.map(q=>transform(q,moved));
    if(prefs.original)for(const c of o.contours)drawPath(layer,world(contourPoints(c)),c.closed,o.locked?'#5a697a':'#7189a1',1,'off','4 3');
    if(prefs.nominal)for(const c of nominal.byObject.get(o.id)??[])drawPath(layer,world(c.points),c.closed,!c.closed&&!c.intentional?'#eb7777':c.joints.length?'#53d9bf':selected.has(o.id)&&mode==='object'?'#ffd276':prefs.theme==='light'?'#23425e':'#c8d7e5',1.45);
    if(compensated)for(const c of compensated.byObject.get(o.id)??[])drawPath(layer,world(c.points),c.closed,'#e39b51',1.5,'off','4 2');
    if(mode==='vertex'&&selected.has(o.id))for(const c of o.contours)for(const s of c.segments){const q=world([s.points[0]])[0];layer.append(svg('circle',{cx:q[0],cy:q[1],r:3.5*ratio,fill:'#ffd276'}));}
  }
  const highlight=(ref,color,width)=>{
    if(!ref)return;
    try{
      const {object,contour,segment}=locate(model,ref);
      if(object.hidden)return;
      const pts=mode==='contour'&&ref===edge?contourPoints(contour):subline(segment.points,ref.from,ref.to);
      drawPath(layer,pts.map(q=>transform(q,object)),mode==='contour'&&ref===edge&&contour.closed,color,width);
      if(ref===edge&&pts.length>1){
        const display=pts.map(q=>transform(q,object)),mid=pointAt(display,0.55);
        const tip=pointAt(display,ref.reverse?0.41:0.69),v=sub(tip,mid);
        if(Math.hypot(...v)>1e-6){
          const d=unit(v),a=[tip[0]-d[0]*7*ratio,tip[1]-d[1]*7*ratio];
          drawPath(layer,[[a[0]-d[1]*4*ratio,a[1]+d[0]*4*ratio],tip,[a[0]+d[1]*4*ratio,a[1]-d[0]*4*ratio]],false,color,width);
        }
      }
    }catch{}
  };
  const replaced=ref=>ref&&nominal.generated.some(g=>g.edits.some(e=>e.segment===ref.segment&&e.from<ref.to&&e.to>ref.from));
  if(!replaced(hover))highlight(hover,'#69b8ff',2.5);
  for(const ref of edgeSelection.filter(r=>edge&&r.segment!==edge.segment))highlight(ref,'#d5bd77',2);
  if(!replaced(edge))highlight(edge,'#ffd276',3);
  const j=currentJoint()??draft;
  if(draft&&!currentJoint()){
    if(!replaced(j?.m))highlight(j?.m,'#f5a354',2.3);
    if(!replaced(j?.f))highlight(j?.f,'#bd9dff',2.3);
  }
  if(prefs.nominal)for(const g of nominal.generated){
    for(const c of [...g.edits,...g.holes]){
      const o=model.objects.find(o=>o.id===c.object);
      if(!o||o.hidden)continue;
      const moved=drag?.kind==='move'&&drag.objects.some(q=>q.id===o.id)?{...o,x:o.x+drag.delta[0],y:o.y+drag.delta[1]}:o;
      const isMale=!c.hole&&c.segment===g.joint.m?.segment&&g.joint.side!=='female';
      const path=drawPath(layer,c.points.map(pt=>transform(pt,moved)),!!c.hole,isMale?'#f5a354':'#bd9dff',2.5,'off',g.joint.id==='preview'?'5 3':undefined);
      path?.setAttribute('data-joint-geometry',g.joint.id==='preview'?'preview':'applied');
    }
  }
  if(prefs.compare)for(const g of nominal.generated.filter(g=>g.joint.id===j?.id||g.joint.id==='preview')){
    const M=model.objects.find(o=>o.id===g.joint.m?.object),F=model.objects.find(o=>o.id===g.joint.f?.object);
    if(M&&F&&!M.hidden&&!F.hidden)for(const match of g.matches)drawPath(layer,[transform(match[0],M),transform(match[1],F)],false,'#bd9dff',1,'off','2 5');
  }
  if(measure.length)for(const [x,y] of measure)layer.append(svg('circle',{cx:x,cy:y,r:4*ratio,fill:'#ffd276'}));
  if(measure.length===2)drawPath(layer,measure,false,'#ffd276',2);
  canvas.replaceChildren(layer);
  $('status').textContent='mm · Grid '+prefs.gridSize+' mm · '+num(r.width/view.w)+' px/mm · '+cursor.map(num).join(', ')+(edge&&selectedPath()?' · Edge '+num(polyLength(selectedPath().segment.points))+' mm':'')+(measure.length===2?' · Distance '+num(distance(...measure))+' mm':'')+' · '+selected.size+' selected · '+((compensated??nominal).errors.length?'Validation errors':'Geometry valid');
}
function render(){
  previewCache=null;
  document.documentElement.classList.toggle('light',prefs.theme==='light');
  $('modes').replaceChildren(...Object.entries(modes).map(([k,v])=>button(v,()=>setMode(k),{'aria-pressed':String(mode===k)})));
  $('grid').setAttribute('aria-pressed',String(prefs.grid));$('snap').setAttribute('aria-pressed',String(prefs.snap));$('empty').hidden=!!p().objects.length;
  $('undo').disabled=!history.past.length;$('redo').disabled=!history.future.length;
  renderTree();
  const props=[],o=selectedObject(),found=selectedPath(),j=currentJoint()??draft;
  if(!j)slotWarningShown=false;
  if(o)props.push(objectPane(o));if(found)props.push(edgePane(found));if(j)props.push(jointPane(j));
  if(selected.size>1)props.push(button('Regroup selected',groupDialog));
  if(!props.length)props.push(create('p',{class:'muted'},'Select an object or an edge to inspect it.'));
  $('properties').replaceChildren(...props);renderCanvas();
}
function settings(){
  const patch=(k,v)=>{prefs[k]=v;savePrefs();};
  showDialog('Workspace settings',[fields(
    field('Theme',prefs.theme,v=>patch('theme',v),{options:{dark:'Dark',light:'Light'}}),
    field('Grid spacing (mm)',prefs.gridSize,v=>{if(v>0&&Number.isFinite(v))patch('gridSize',v);}),
    field('Original contours',prefs.original,v=>patch('original',v),{type:'checkbox'}),
    field('Nominal contours',prefs.nominal,v=>patch('nominal',v),{type:'checkbox'}),
    field('Compensated preview',prefs.compensated,v=>patch('compensated',v),{type:'checkbox'}),
    field('Mating correspondence',prefs.compare,v=>patch('compare',v),{type:'checkbox'}),
    field('Local autosave',prefs.autosave,v=>{patch('autosave',v);if(v)putLocal('laserjoinery-autosave',p());},{type:'checkbox'}),
    field('Enable compensated export',p().compensate,v=>{change(m=>{m.compensate=v;});if(v){prefs.compensated=true;savePrefs();}},{type:'checkbox'}),
    field('Global kerf (mm)',p().kerf,v=>{if(v>=0&&Number.isFinite(v))change(m=>{m.kerf=v;});}),
    field('Project name',p().name,v=>change(m=>{m.name=v;}))
  ),button('Recover local autosave',()=>{
    if(!clearAllowed())return;
    try{const recovered=readLocal('laserjoinery-autosave',null);if(!recovered)throw Error('No autosave exists');history=new History(openProject(JSON.stringify(recovered)));clearSelection();dirty=true;$('modal').close();fit();}catch(e){fail(e);}
  })]);
}
function materialLibrary(){
  const saved=readLocal('laserjoinery-materials',[]);
  const local=[...new Map([...stockMaterials,...saved].map(m=>[m.id,m])).values()];
  const select=field('Reusable materials','',v=>{const m=local.find(x=>x.id===v);if(m&&!p().materials.some(x=>x.id===v)){change(model=>model.materials.push(m));materialLibrary();}},{options:{'':'Choose to add',...Object.fromEntries(local.map(m=>[m.id,m.name]))}});
  const m={id:id(),name:'New material',type:'Sheet',thickness:2,nominal:2,kerf:0,clearance:0.1,web:0.5,notes:''};
  const form=record=>fields(...Object.entries({name:'Material name',type:'Material type',nominal:'Nominal thickness',thickness:'Measured thickness',kerf:'Kerf (blank = inherit)',clearance:'Fit clearance',web:'Minimum web',notes:'Notes'}).map(([k,l])=>field(l,record[k],v=>{record[k]=k==='kerf'?(v===''?null:Number(v)):v;})),button('Save material',()=>{
    if(!record.name||!['nominal','thickness','clearance','web'].every(k=>Number.isFinite(record[k]))||(record.kerf!==null&&(!Number.isFinite(record.kerf)||record.kerf<0))||record.thickness<=0||record.web<0)return tell('Check material dimensions.');
    if(change(model=>{model.materials=model.materials.filter(x=>x.id!==record.id);model.materials.push({...record});})){
      putLocal('laserjoinery-materials',[...saved.filter(x=>x.id!==record.id),{...record}]);materialLibrary();
    }
  }));
  showDialog('Material library',[select,...p().materials.map(x=>{const d=create('details');d.append(create('summary',{},x.name),form({...x}));return d;}),form(m)]);
}
function showExport(){
  const state={compensated:p().compensate,group:true,arrange:false,scope:'all',include:['cut','score','engrave','fold'],colors:{...operations}};
  showDialog('Export cutting SVG',[fields(
    field('Geometry',state.compensated?'comp':'nom',v=>{state.compensated=v==='comp';},{options:{nom:'Nominal',comp:'Kerf-compensated'}}),
    field('Scope',state.scope,v=>{state.scope=v;},{options:{all:'Visible objects',selected:'Selected objects',individual:'Individual SVG files'}}),
    field('Group by object',state.group,v=>{state.group=v;},{type:'checkbox'}),
    field('Arrange in a row for cutting',state.arrange,v=>{state.arrange=v;},{type:'checkbox'}),
    ...Object.keys(operations).map(k=>field('Include '+k,state.include.includes(k),v=>{state.include=v?[...state.include,k]:state.include.filter(x=>x!==k);},{type:'checkbox'})),
    ...Object.keys(operations).map(k=>field(k+' stroke',state.colors[k],v=>{state.colors[k]=/^#[0-9a-f]{6}$/i.test(v)?v:operations[k];},{type:'color'}))
  ),create('p',{class:'muted'},'For compensated SVGs, leave additional kerf offsets disabled in LightBurn.'),button('Download SVG',()=>{
    try{
      const inputs=state.scope==='individual'?p().objects.filter(o=>!o.hidden).map(o=>[o.name,[o.id]]):[[p().name,state.scope==='selected'?[...selected]:null]];
      const outputs=inputs.map(([name,ids])=>[safeName(name)+'.svg',exportSvg(p(),{...state,selected:ids})]);
      for(const [name,source] of outputs)download(name,source,'image/svg+xml');
      $('modal').close();tell('SVG download started.');
    }catch(e){const old=$('modalContent').querySelector('.export-error');old?.remove();$('modalContent').append(create('p',{class:'error export-error'},e.message));}
  },{class:'primary'})]);
}
function coupon(){
  const cfg={...couponDefaults};
  showDialog('Calibration coupons',[create('p',{class:'muted'},'Cut test pieces in your actual material. Range values are clearances except for the setback sweep. Labels are a separate engraving operation.'),fields(
    field('Coupon type',cfg.mode,v=>{cfg.mode=v;},{options:couponModes}),
    ...Object.entries({width:'Tab width (mm)',t:'Material thickness (mm)',kerf:'Kerf estimate (mm)',min:'First sample value (mm)',max:'Last sample value (mm)',step:'Increment (mm)',setback:'Setback (mm)',count:'Sample count (0 = automatic)'}).map(([k,l])=>field(l,cfg[k],v=>{cfg[k]=v;}))),button('Download calibration SVG',()=>{
      try{
        download('laserjoinery-'+cfg.mode+'-calibration.svg',calibrationSvg(cfg),'image/svg+xml');
      }catch(e){
        $('modalContent').querySelector('.coupon-error')?.remove();
        $('modalContent').append(create('p',{class:'error coupon-error'},e.message));
      }
    },{class:'primary'})]);
}
$('import').onclick=addFileInput;$('emptyImport').onclick=addFileInput;
$('svgFiles').onchange=e=>{const files=[...e.target.files];e.target.value='';queueImport(files);};
$('workspace').ondragover=e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault();};
$('workspace').ondrop=e=>{e.preventDefault();queueImport([...e.dataTransfer.files]);};
$('open').onclick=()=>{if(clearAllowed())$('projectFile').click();};
$('projectFile').onchange=async e=>{const file=e.target.files[0];e.target.value='';if(!file)return;try{history=new History(openProject(await file.text()));dirty=false;clearSelection();tell('');fit();}catch(err){fail(err);}};
$('new').onclick=()=>{if(clearAllowed()){history=new History(newProject());dirty=false;clearSelection();tell('');fit();}};
$('save').onclick=save;$('export').onclick=showExport;
$('saveAs').onclick=()=>{
  let name=p().name;
  showDialog('Save project as',[fields(field('Project name',name,v=>{name=v;})),button('Save named project',()=>{
    if(name.trim()&&change(model=>{model.name=name.trim();})){$('modal').close();save();}
  },{class:'primary'})]);
};
$('undo').onclick=()=>{history.undo();dirty=exportProject(p())!==lastSaved;render();};
$('redo').onclick=()=>{history.redo();dirty=exportProject(p())!==lastSaved;render();};
$('settings').onclick=settings;$('materials').onclick=materialLibrary;$('coupon').onclick=coupon;
$('help').onclick=()=>showDialog('Using LaserJoinery',[
  manualLink(),
  create('p',{},'Import grouped SVG drawings. Use Edge mode and click a path segment. Set the region and assign the male role, then select another edge and assign the female role.'),
  create('p',{},'Choose a joint profile in the preview. For enclosed slots, the setback is the distance to the nearest slot edge. Use Reverse and Mirror to align mating positions. Apply after validation.'),
  create('p',{},'Wheel to zoom, middle-drag to pan, and right-click for edge operations. Ctrl+Z undoes, Ctrl+Y redoes, and Ctrl+S downloads the project.')
]);
$('grid').onclick=()=>{prefs.grid=!prefs.grid;savePrefs();};$('snap').onclick=()=>{prefs.snap=!prefs.snap;savePrefs();};
$('fit').onclick=fit;$('reset').onclick=()=>{view={x:0,y:0,w:canvas.clientWidth/(96/25.4)};renderCanvas();};
$('zoomIn').onclick=()=>zoom(0.8);$('zoomOut').onclick=()=>zoom(1.25);
window.addEventListener('resize',renderCanvas);
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'){hideContext();mark=null;}
  if(!e.ctrlKey&&['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName))return;
  const k=e.key.toLowerCase();
  if(e.ctrlKey&&['z','y','s'].includes(k)){e.preventDefault();if(k==='s')save();else if(k==='y'||e.shiftKey)$('redo').click();else $('undo').click();}
  if(!e.ctrlKey&&['e','o','v','p','f','m'].includes(k)){const action={e:'edge',o:'object',v:'vertex',p:'pan',m:'measure'}[k];if(k==='f')fit();else setMode(action);}
});
render();
