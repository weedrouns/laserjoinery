import {bounds,design,format,id,jointReady,jointRefs,locate,numericParams,pathData,polyLength,same,subline,transform} from './geometry.js';
export const newProject=()=>({version:1,name:'Untitled',files:[],objects:[],joints:[],materials:[],kerf:0,compensate:false});
export function shareJointParameters(project,params){
  const values=Object.fromEntries(Object.keys(numericParams).map(key=>[key,params[key]]));
  if(!Object.values(values).every(Number.isFinite)||!Number.isInteger(values.count)||values.count<0||values.count>100)throw Error('Invalid shared joint parameters');
  project.sharedJointParams=values;
  for(const joint of project.joints)Object.assign(joint.p,values);
}
export const operations={cut:'#000000',score:'#176cd1',engrave:'#a42a68',fold:'#d87a12',reference:'#888888'};
export const stockMaterials=['Basswood','Birch plywood','Acrylic'].flatMap(type=>[2,3,4].map(thickness=>({
  id:'stock-'+type.toLowerCase().replaceAll(' ','-')+'-'+thickness,
  name:type+' · '+thickness+' mm',type,thickness,nominal:thickness,kerf:null,clearance:0.1,web:0.5,
  notes:'Measure actual sheet thickness and calibrate kerf before cutting.'
})));
export class History {
  constructor(state=newProject()){this.state=state;this.past=[];this.future=[];}
  apply(fn){
    const next=structuredClone(this.state);
    fn(next);
    this.past.push(this.state);
    if(this.past.length>40)this.past.shift();
    this.state=next;this.future=[];
  }
  undo(){if(this.past.length){this.future.push(this.state);this.state=this.past.pop();}}
  redo(){if(this.future.length){this.past.push(this.state);this.state=this.future.pop();}}
}
export const exportProject=p=>JSON.stringify(p,null,2);
export function openProject(source) {
  if(source.length>30_000_000)throw Error('Project exceeds the 30 MB limit');
  const p=JSON.parse(source);
  if(p?.version!==1)throw Error('Unsupported project schema version');
  const finite=x=>typeof x==='number'&&Number.isFinite(x), ids=new Set();
  const key=x=>{if(typeof x!=='string'||!x||ids.has(x))throw Error('Missing or duplicate project identifier');ids.add(x);};
  const strings=(...values)=>values.every(x=>typeof x==='string');
  if(!strings(p.name)||![p.objects,p.files,p.joints,p.materials].every(Array.isArray)||!finite(p.kerf)||p.kerf<0||typeof p.compensate!=='boolean')throw Error('Invalid project header');
  if(p.objects.length>10000||p.joints.length>10000)throw Error('Project object or joint limit exceeded');
  if(p.sharedJointParams!==undefined&&(!p.sharedJointParams||Object.keys(p.sharedJointParams).length!==Object.keys(numericParams).length||Object.keys(numericParams).some(k=>!finite(p.sharedJointParams[k]))||!Number.isInteger(p.sharedJointParams.count)||p.sharedJointParams.count<0||p.sharedJointParams.count>100))throw Error('Invalid shared joint parameters');
  function tree(nodes,depth=0){
    if(!Array.isArray(nodes)||depth>128)throw Error('Invalid project hierarchy');
    for(const node of nodes){
      if(!node||!strings(node.id,node.name))throw Error('Invalid hierarchy node');
      if(node.children!==undefined)tree(node.children,depth+1);
    }
  }
  for(const f of p.files){key(f.id);if(!strings(f.name,f.source))throw Error('Invalid embedded SVG');tree(f.tree);}
  function contours(cs,original) {
    if(!Array.isArray(cs))throw Error('Invalid object contours');
    for(const c of cs){
      if(!original)key(c.id);
      if(!Array.isArray(c.segments)||!Object.hasOwn(operations,c.operation)||typeof c.closed!=='boolean'||typeof c.hole!=='boolean')throw Error('Invalid contour');
      for(const s of c.segments){
        if(!original)key(s.id);
        if(!['line','curve'].includes(s.kind)||!Array.isArray(s.points)||s.points.length<2||s.points.some(q=>!Array.isArray(q)||q.length!==2||!q.every(finite)))throw Error('Invalid segment coordinates');
      }
    }
  }
  for(const o of p.objects){
    key(o.id);
    if(!strings(o.name,o.file)||![o.x,o.y,o.rotation].every(finite))throw Error('Invalid object transform');
    contours(o.contours,false);contours(o.original,true);
  }
  for(const m of p.materials){key(m.id);if(!strings(m.name)||![m.thickness,m.clearance,m.web].every(finite)||(m.kerf!==null&&!finite(m.kerf)))throw Error('Invalid material');}
  for(const j of p.joints){
    key(j.id);
    if(!strings(j.name,j.profile)||!j.p||typeof j.enabled!=='boolean')throw Error('Invalid joint');
    if(![undefined,'both','male','female'].includes(j.side)||!jointReady(j))throw Error('Invalid joint side or missing edge reference');
    for(const r of jointRefs(j)){
      if(!r||![r.from,r.to].every(finite)||r.from<0||r.to>1||r.from>=r.to||typeof r.reverse!=='boolean')throw Error('Invalid joint region');
      locate(p,r);
    }
  }
  return p;
}
export function addImport(p,imported){
  const present=p.objects.flatMap(o=>o.contours.flatMap(c=>c.segments.flatMap(s=>s.points.map(q=>transform(q,o)))));
  const x=present.length?bounds(present).maxX+12:0;
  for(const o of imported.objects){o.x=x-imported.box.minX;o.y=-imported.box.minY;}
  p.files.push(imported.file);p.objects.push(...imported.objects);
}
export const activeFor=(p,object,segment)=>p.joints.filter(j=>jointRefs(j).some(r=>r.object===object&&(!segment||r.segment===segment)));
export function splitEdge(p,ref,parts) {
  const {object,contour,segment}=locate(p,ref);
  if(object.locked)throw Error('Unlock the object first');
  if(activeFor(p,object.id,segment.id).length)throw Error('Remove the affected joint before splitting this edge');
  if(parts.length>100||parts.some((x,i)=>!Number.isFinite(x)||x<=0||x>=1||(i&&x<=parts[i-1])))throw Error('Split positions must be ordered and inside the edge');
  const ends=[...parts,1];
  const generated=ends.map((t,i)=>({...segment,id:i?id():segment.id,points:subline(segment.points,i?ends[i-1]:0,t)}));
  if(generated.some(s=>polyLength(s.points)<1e-6))throw Error('Split would create a zero-length segment');
  contour.segments.splice(contour.segments.indexOf(segment),1,...generated);
}
export function separateEdge(p,ref) {
  const {object,contour,segment}=locate(p,ref);
  if(object.locked||activeFor(p,object.id).some(j=>jointRefs(j).some(r=>r.contour===contour.id)))throw Error('Unlock the object and remove joints on this contour first');
  if(!contour.closed)throw Error('Select a closed contour to separate an edge');
  if(contour.hole||object.contours.some(c=>c.parent===contour.id))throw Error('Separation would invalidate a hole relationship');
  const i=contour.segments.indexOf(segment),newId=id();
  contour.segments=[...contour.segments.slice(i+1),...contour.segments.slice(0,i)];
  contour.closed=false;contour.intentional=false;contour.separated=newId;
  contour.separationIndex=i;
  object.contours.push({id:newId,segments:[segment],closed:false,hole:false,operation:contour.operation,intentional:false,separated:contour.id});
}
export function rejoinEdge(p,ref) {
  const {object,contour}=locate(p,ref);
  if(object.locked)throw Error('Unlock the object first');
  const peer=object.contours.find(c=>c.id===contour.separated);
  if(!peer||peer.separated!==contour.id)throw Error('No matching separated edge');
  const a=contour.separationIndex===undefined?peer:contour,b=a===contour?peer:contour;
  if(!same(a.segments.at(-1).points.at(-1),b.segments[0].points[0])||!same(b.segments.at(-1).points.at(-1),a.segments[0].points[0]))throw Error('Separated endpoints no longer match');
  a.segments.push(...b.segments);
  const pivot=(a.segments.length-a.separationIndex-1+a.segments.length)%a.segments.length;
  a.segments=[...a.segments.slice(pivot),...a.segments.slice(0,pivot)];
  a.closed=true;delete a.separated;delete a.separationIndex;
  object.contours=object.contours.filter(c=>c!==b);
}
export function moveVertex(p,ref,t,point) {
  const {object,contour,segment}=locate(p,ref);
  if(object.locked||p.joints.some(j=>jointRefs(j).some(r=>r.contour===contour.id)))throw Error('Unlock the object and remove joints on this contour before moving a vertex');
  const i=contour.segments.indexOf(segment),n=contour.segments.length;
  const atStart=t<0.5;
  const neighbor=atStart?i-1:i+1, peer=contour.segments[contour.closed?(neighbor+n)%n:neighbor];
  if(segment.kind!=='line'||peer?.kind==='curve')throw Error('Moving curve control points is unsupported');
  if(!point.every(Number.isFinite))throw Error('Vertex coordinates must be finite');
  segment.points[atStart?0:segment.points.length-1]=point;
  if(peer)peer.points[atStart?peer.points.length-1:0]=point;
}
export function mergeEdge(p,ref) {
  const {object,contour,segment}=locate(p,ref);
  const i=contour.segments.indexOf(segment),next=contour.segments[i+1];
  if(object.locked||!next||activeFor(p,object.id,segment.id).length||activeFor(p,object.id,next.id).length)throw Error('Select an unlocked edge with a following unassigned segment');
  if(segment.kind!=='line'||next.kind!=='line'||!same(segment.points.at(-1),next.points[0]))throw Error('Only connected straight edges can merge');
  const a=segment.points[0],b=segment.points.at(-1),c=next.points.at(-1);
  if(Math.abs(polyLength([a,b,c])-polyLength([a,c]))>1e-6)throw Error('The two segments are not collinear');
  segment.points=[a,c];contour.segments.splice(i+1,1);
}
export function regroup(p,ids,name) {
  const objects=p.objects.filter(o=>ids.includes(o.id));
  const entries=objects.map(o=>({id:o.id,name:o.name}));
  if(entries.length<2||new Set(objects.map(o=>o.file)).size!==1||objects.some(o=>o.locked))throw Error('Select at least two unlocked objects from one SVG');
  const file=p.files.find(f=>f.id===objects[0].file);
  const prune=nodes=>nodes.filter(n=>!ids.includes(n.id)).map(n=>n.children?{...n,children:prune(n.children)}:n);
  file.tree=[...prune(file.tree),{id:id(),name,children:entries}];
}
export function ungroup(p,groupId) {
  const visit=nodes=>nodes.flatMap(n=>n.id===groupId&&n.children?n.children:n.children?[{...n,children:visit(n.children)}]:[n]);
  for(const file of p.files)file.tree=visit(file.tree);
}
export function duplicateObject(p,source) {
  const copy=structuredClone(source);
  copy.id=id();copy.name+=' copy';copy.x+=12;copy.y+=12;
  const ids=new Map();
  for(const collection of [copy.contours,copy.original]){
    const next=old=>{if(!ids.has(old))ids.set(old,id());return ids.get(old);};
    for(const c of collection){
      c.id=next(c.id);
      if(c.parent)c.parent=next(c.parent);
      if(c.separated)c.separated=next(c.separated);
      for(const s of c.segments)s.id=next(s.id);
    }
  }
  p.objects.push(copy);
  const f=p.files.find(f=>f.id===copy.file);
  f?.tree.push({id:copy.id,name:copy.name});
}
const escape=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[x]);
export function exportSvg(p,{compensated=p.compensate,selected=null,group=true,arrange=false,include=['cut','score','engrave','fold'],colors=operations}={}) {
  const scoped=selected?p.objects.filter(o=>selected.includes(o.id)):p.objects;
  const {errors,byObject}=design({...p,objects:p.objects.filter(o=>!o.hidden||p.joints.some(j=>j.enabled&&jointRefs(j).some(r=>r.object===o.id)))},compensated);
  if(errors.length)throw Error(errors.join('\n'));
  const entries=scoped.filter(o=>!o.hidden).map(o=>({name:o.name,contours:(byObject.get(o.id)??[]).filter(c=>include.includes(c.operation)).map(c=>({...c,points:c.points.map(q=>transform(q,o))}))})).filter(o=>o.contours.length);
  if(arrange) {
    let x=0;
    for(const entry of entries){
      const b=bounds(entry.contours.flatMap(c=>c.points));
      for(const c of entry.contours)c.points=c.points.map(q=>[q[0]-b.minX+x,q[1]-b.minY]);
      x+=b.maxX-b.minX+8;
    }
  }
  const points=entries.flatMap(o=>o.contours.flatMap(c=>c.points));
  if(!points.length)throw Error('No visible geometry for export');
  const b=bounds(points),w=Math.max(0.01,b.maxX-b.minX),h=Math.max(0.01,b.maxY-b.minY);
  const body=entries.map(o=>{
    const content=o.contours.flatMap(c=>{
      const shell=o.contours.find(parent=>parent.id===c.parent&&parent.operation===c.operation);
      if(c.hole&&shell)return [];
      const related=o.contours.filter(h=>h.hole&&h.parent===c.id&&h.operation===c.operation);
      const data=[c,...related].map(part=>pathData(part.points,part.closed)).join(' ');
      return ['<path data-operation="'+c.operation+'" fill="none" fill-rule="evenodd" stroke="'+escape(colors[c.operation]??operations[c.operation])+'" stroke-width="0.1" d="'+data+'"/>'];
    }).join('\n');
    return group?'<g aria-label="'+escape(o.name)+'">\n'+content+'\n</g>':content;
  }).join('\n');
  const flag=compensated?' data-laserjoinery-compensated="true"':'';
  return '<svg xmlns="http://www.w3.org/2000/svg"'+flag+' width="'+format(w)+'mm" height="'+format(h)+'mm" viewBox="'+[b.minX,b.minY,w,h].map(format).join(' ')+'">\n'+body+'\n</svg>\n';
}
