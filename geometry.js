export const EPS = 1e-6;
export const add = (a,b) => [a[0]+b[0],a[1]+b[1]];
export const sub = (a,b) => [a[0]-b[0],a[1]-b[1]];
export const scale = (a,k) => [a[0]*k,a[1]*k];
export const dot = (a,b) => a[0]*b[0]+a[1]*b[1];
export const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
export const length = a => Math.hypot(...a);
export const unit = a => scale(a,1/length(a));
export const left = a => [-a[1],a[0]];
export const distance = (a,b) => length(sub(a,b));
export const same = (a,b) => distance(a,b)<EPS;
export const id = () => crypto.randomUUID();
export const area = points => points.reduce((sum,p,i)=>sum+cross(p,points[(i+1)%points.length]),0)/2;
export const edges = points => points.map((p,i)=>[p,points[(i+1)%points.length]]);
export const transform = (p,o) => {
  const t=o.rotation*Math.PI/180;
  return [p[0]*Math.cos(t)-p[1]*Math.sin(t)+o.x,p[0]*Math.sin(t)+p[1]*Math.cos(t)+o.y];
};
export function bounds(points) {
  const box={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
  for(const [x,y] of points) {
    box.minX=Math.min(box.minX,x); box.minY=Math.min(box.minY,y);
    box.maxX=Math.max(box.maxX,x); box.maxY=Math.max(box.maxY,y);
  }
  return box;
}
export function projection(p,a,b) {
  const v=sub(b,a), q=dot(v,v);
  const t=q?Math.max(0,Math.min(1,dot(sub(p,a),v)/q)):0;
  return {t,point:add(a,scale(v,t))};
}
const pointLineDistance = (p,a,b)=>distance(p,projection(p,a,b).point);
function intersects(a,b,c,d) {
  const x=sub(b,a), y=sub(d,c), det=cross(x,y);
  if(Math.abs(det)<EPS) return [pointLineDistance(a,c,d),pointLineDistance(b,c,d),pointLineDistance(c,a,b),pointLineDistance(d,a,b)].some(n=>n<EPS);
  const v=sub(c,a), t=cross(v,y)/det, u=cross(v,x)/det;
  return t>=-EPS&&u>=-EPS&&t<=1+EPS&&u<=1+EPS;
}
export function contains(poly,p) {
  let inside=false;
  for(const [a,b] of edges(poly)) {
    if(pointLineDistance(p,a,b)<EPS) return false;
    if((a[1]>p[1])!==(b[1]>p[1]) && p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0]) inside=!inside;
  }
  return inside;
}
export function boundaryDistance(A,B) {
  let min=Infinity;
  for(const [a,b] of edges(A)) for(const [c,d] of edges(B)) {
    if(intersects(a,b,c,d)) return 0;
    min=Math.min(min,pointLineDistance(a,c,d),pointLineDistance(b,c,d),pointLineDistance(c,a,b),pointLineDistance(d,a,b));
  }
  return min;
}
export function samePolyline(A,B) {
  return A.length===B.length && (A.every((p,i)=>same(p,B[i]))||A.every((p,i)=>same(p,B[B.length-1-i])));
}
export function validPolygon(points) {
  if(points.length<3||points.some(p=>!p.every(Number.isFinite))||Math.abs(area(points))<EPS)return false;
  const list=edges(points);
  for(let i=0;i<list.length;i++) {
    if(same(...list[i]))return false;
    for(let j=i+2;j<list.length;j++) {
      if(i===0&&j===list.length-1)continue;
      if(intersects(...list[i],...list[j]))return false;
    }
  }
  return true;
}
export const contourPoints = c => c.segments.flatMap((s,i)=>i?s.points.slice(1):s.points).filter((p,i,list)=>!(c.closed&&i===list.length-1&&same(p,list[0])));
export const polyLength = pts => pts.slice(1).reduce((n,p,i)=>n+distance(p,pts[i]),0);
export function pointAt(pts,t) {
  let remaining=Math.max(0,Math.min(1,t))*polyLength(pts);
  for(let i=1;i<pts.length;i++){
    const d=distance(pts[i-1],pts[i]);
    if(remaining<=d&&d>EPS)return add(pts[i-1],scale(sub(pts[i],pts[i-1]),remaining/d));
    remaining-=d;
  }
  return pts.at(-1);
}
export function subline(pts,from,to) {
  const total=polyLength(pts), result=[pointAt(pts,from)];
  let d=0;
  for(let i=1;i<pts.length-1;i++){
    d+=distance(pts[i-1],pts[i]);
    if(d>from*total+EPS&&d<to*total-EPS)result.push(pts[i]);
  }
  const end=pointAt(pts,to);
  if(!same(result.at(-1),end))result.push(end);
  return result;
}
export function offset(points, delta) {
  if(Math.abs(delta)<EPS)return points;
  const sign=Math.sign(area(points));
  const moved=edges(points).map(([a,b])=>{
    if(same(a,b))throw Error('Zero-length contour segment');
    const shift=scale(left(unit(sub(b,a))),-sign*delta);
    return [add(a,shift),add(b,shift)];
  });
  const result=moved.map(([b,c],i)=>{
    const [p,a]=moved[(i+moved.length-1)%moved.length],u=sub(a,p),v=sub(c,b),den=cross(u,v);
    if(Math.abs(den)<EPS){if(dot(u,v)<0)throw Error('Reversing offset corner');return b;}
    const q=add(a,scale(u,cross(sub(b,a),v)/den));
    if(distance(q,points[i])>Math.abs(delta)*20+EPS)throw Error('Offset miter exceeds limit');
    return q;
  });
  if(!validPolygon(result)||Math.sign(area(result))!==sign ||
    (delta<0 && (result.some(p=>!contains(points,p))||boundaryDistance(points,result)<Math.abs(delta)-EPS)) ||
    (delta>0 && (points.some(p=>!contains(result,p))||boundaryDistance(points,result)<delta-EPS)))throw Error('Offset collapsed or crosses the nominal contour');
  return result;
}
export const profiles = {'finger':'90° finger','angled':'Angled finger','tab-slot':'Tab and edge slot','enclosed':'Enclosed receiving slot','interlock':'Interlocking','tab':'Simple tab','none':'No joint'};
export const numericParams = {width:'Tab or finger width (mm)',count:'Count (0 = automatic)',spacing:'Gap (mm, 0 = distribute)',thickM:'Male thickness (mm)',thickF:'Female thickness (mm)',shortClear:'Total short clearance (mm)',longClear:'Total long clearance (mm)',setback:'Slot setback (mm)',web:'Minimum remaining material (mm)',depth:'Tab depth (mm, 0 = automatic)',protrude:'Extra engagement (mm)',slotW:'Slot short size (mm, 0 = automatic)',slotL:'Slot long size (mm, 0 = automatic)',radius:'Slot corner radius (mm)',angle:'Assembly angle (degrees)',mismatch:'Edge-length tolerance (mm)',kerf:'Joint kerf (mm, −1 = inherit)'};
export const defaults = {width:10,count:0,spacing:0,thickM:2,thickF:2,shortClear:0.1,longClear:0.1,setback:2,web:0.5,depth:0,protrude:0,slotW:0,slotL:0,radius:0,angle:90,mismatch:0.05,kerf:-1,mirror:false};
export function locate(project,ref) {
  const object=project.objects.find(x=>x.id===ref.object);
  const contour=object?.contours.find(x=>x.id===ref.contour);
  const segment=contour?.segments.find(x=>x.id===ref.segment);
  if(!segment)throw Error('The selected edge no longer exists');
  return {object,contour,segment};
}
function frame(project,ref) {
  const found=locate(project,ref), {contour,segment}=found;
  if(!contour.closed||contour.hole||contour.operation!=='cut')throw Error('Select a closed exterior cutting edge');
  if(segment.kind!=='line')throw Error('This joint profile requires straight edges');
  if(!(ref.from>=0&&ref.to<=1&&ref.from<ref.to))throw Error('The region must be inside the selected edge');
  const a=segment.points[0],b=segment.points.at(-1), direction=unit(sub(b,a));
  if(!Number.isFinite(direction[0]))throw Error('Zero-length edge');
  const tangent=scale(direction,ref.reverse?-1:1);
  const inward=scale(left(direction),Math.sign(area(contourPoints(contour))));
  const origin=pointAt(segment.points,ref.reverse?ref.to:ref.from);
  return {...found,ref,L:distance(a,b)*(ref.to-ref.from),at:(x,y=0)=>add(origin,add(scale(tangent,x),scale(inward,y)))};
}
function roundedRect(x,y,w,h,r) {
  if(r<EPS)return [[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
  const points=[];
  for(const [cx,cy,a] of [[x+w-r,y+r,-90],[x+w-r,y+h-r,0],[x+r,y+h-r,90],[x+r,y+r,180]]) {
    for(let i=0;i<=8;i++){
      const rad=(a+i*90/8)*Math.PI/180, point=[cx+r*Math.cos(rad),cy+r*Math.sin(rad)];
      if(!points.length||!same(points.at(-1),point))points.push(point);
    }
  }
  if(same(points[0],points.at(-1)))points.pop();
  return points;
}
function stepped(f,cells,radius=0) {
  const pts=[f.at(0)];
  for(const {start,end,depth,flare=0} of cells.sort((a,b)=>a.start-b.start)){
    const corners=[f.at(start),f.at(start-flare,depth),f.at(end+flare,depth),f.at(end)];
    pts.push(corners[0]);
    for(let i=1;i<3;i++){
      const a=corners[i-1],b=corners[i],c=corners[i+1];
      const r=Math.min(radius,distance(a,b)/3,distance(b,c)/3);
      if(r<EPS){pts.push(b);continue;}
      const u=add(b,scale(unit(sub(a,b)),r)),v=add(b,scale(unit(sub(c,b)),r));
      for(let s=0;s<=6;s++){
        const t=s/6;
        pts.push(add(add(scale(u,(1-t)**2),scale(b,2*t*(1-t))),scale(v,t*t)));
      }
    }
    pts.push(corners[3]);
  }
  pts.push(f.at(f.L));
  const clean=pts.filter((p,i)=>!i||!same(p,pts[i-1]));
  return f.ref.reverse?clean.reverse():clean;
}
export function jointRefs(joint) {
  if(joint.side==='male')return joint.m?[joint.m]:[];
  if(joint.side==='female')return joint.f?[joint.f]:[];
  return [joint.m,joint.f].filter(Boolean);
}
export function jointReady(joint) {
  return jointRefs(joint).length===(joint.side==='male'||joint.side==='female'?1:2);
}
export function generateJoint(project,joint) {
  const {p,profile}=joint;
  if(!Object.hasOwn(profiles,profile))throw Error('Unknown joint profile');
  if(profile==='none')return {edits:[],holes:[],matches:[]};
  if(!jointReady(joint))throw Error('Assign the edge or edges to modify');
  const maleOnly=joint.side==='male',femaleOnly=joint.side==='female';
  if(femaleOnly&&profile==='tab')throw Error('Simple tab only generates male geometry. Choose a slot or finger profile.');
  const m=frame(project,femaleOnly?joint.f:joint.m),f=frame(project,maleOnly?joint.m:joint.f);
  if(!maleOnly&&!femaleOnly&&m.segment.id===f.segment.id)throw Error('Choose two different edges');
  if(Object.keys(numericParams).some(key=>!Number.isFinite(p[key])))throw Error('Joint parameters must be finite numbers');
  if(p.width<=0||p.thickM<=0||p.thickF<=0||p.count<0||p.count>100||!Number.isInteger(p.count)||p.spacing<0||p.web<0||p.setback<0||p.radius<0||p.slotW<0||p.slotL<0||p.depth<0||p.protrude<0||p.mismatch<0||p.kerf< -1)throw Error('Check positive dimensions and the tab count (0–100)');
  if(Math.abs(m.L-f.L)>p.mismatch+EPS)throw Error('Mating regions differ in length by '+Math.abs(m.L-f.L).toFixed(3)+' mm. Select matching regions.');
  const L=Math.min(m.L,f.L), mc=[],fc=[],holes=[],matches=[];
  const depth=p.depth||p.thickF+p.protrude;
  const center=(fr,x)=>x+(fr.L-L)/2;
  const mate=x=>p.mirror?L-x:x;
  if(['finger','angled','interlock'].includes(profile)) {
    const endMargin=Math.abs(p.longClear)/2+0.05;
    const usable=L-2*endMargin;
    const count=p.count||Math.max(1,Math.floor(usable/p.width/2));
    const pitch=usable/(2*count);
    if(pitch-Math.abs(p.longClear)<=EPS)throw Error('Clearance exceeds finger width');
    const angle=(profile==='angled'?p.angle:90)*Math.PI/180;
    if(angle<Math.PI/4||angle>3*Math.PI/4)throw Error('Supported assembly angles are 45°–135°');
    for(let i=0;i<count;i++) {
      const x=endMargin+(2*i+0.5)*pitch, y=mate(x);
      const w=pitch-p.longClear/2, r=pitch+p.longClear/2;
      const male=center(m,x),female=center(f,y);
      const a=male-w/2,b=male+w/2;
      const c=female-r/2,d=female+r/2;
      if(profile==='interlock'){
        const flare=Math.min(pitch*0.16,p.thickM*0.6,p.thickF*0.6);
        const fit=Math.max(EPS,Math.min(w,r)-2*flare);
        const common=Math.min(pitch/4,flare), left=x+pitch/4;
        const mx=center(m,left),fx=center(f,mate(left));
        const throatM=Math.min(fit,w-2*common),throatF=Math.min(fit+p.longClear,r-2*common);
        if(throatM<=EPS||throatF<=EPS)throw Error('Interlock throat is too narrow');
        mc.push({start:mx-throatM/2,end:mx+throatM/2,depth:-p.thickF,flare:common});
        fc.push({start:fx-throatF/2,end:fx+throatF/2,depth:p.thickM,flare:common});
      }else{
        mc.push({start:a,end:b,depth:-p.thickF/Math.sin(angle)});
        fc.push({start:c,end:d,depth:p.thickM/Math.sin(angle)});
      }
      const correspond=profile==='interlock'?x+pitch/4:x;
      matches.push([m.at(center(m,correspond)),f.at(center(f,mate(correspond)))]);
    }
  } else {
    const sw=p.slotW||p.thickM+p.shortClear,sl=p.slotL||p.width+p.longClear;
    if(sw<=EPS||sl<=EPS||p.radius>Math.min(sw,sl)/2)throw Error('Slot dimensions or corner radius are invalid');
    const footprint=profile==='tab'?p.width:Math.max(p.width,sl);
    const pitch=footprint+(p.spacing||Math.max(2,p.web));
    const count=p.count||Math.min(100,Math.floor((L+pitch-footprint)/pitch));
    if(count<1)throw Error('The joint region is too short for a tab');
    const step=p.spacing?pitch:L/count;
    if(step*(count-1)+footprint>L+EPS||step<footprint-EPS)throw Error('Tabs and slots do not fit within the region');
    for(let i=0;i<count;i++) {
      const x=L/2+step*(i-(count-1)/2),mx=center(m,x),fx=center(f,mate(x));
      mc.push({start:mx-p.width/2,end:mx+p.width/2,depth:-depth});
      if(profile==='enclosed') {
        const points=roundedRect(fx-sl/2,p.setback,sl,sw,p.radius).map(([u,v])=>f.at(u,v));
        holes.push({id:joint.id+'-'+i,object:f.object.id,parent:f.contour.id,hole:true,closed:true,operation:'cut',joint:joint.id,points,web:p.web});
      } else if(profile==='tab-slot')fc.push({start:fx-sl/2,end:fx+sl/2,depth:sw});
      matches.push([m.at(mx),f.at(fx,profile==='enclosed'?p.setback+sw/2:0)]);
    }
  }
  const fingerRadius=['finger','angled','interlock'].includes(profile)?p.radius:0;
  return {edits:[...(!femaleOnly?[{...m.ref,points:stepped(m,mc,fingerRadius)}]:[]),...(!maleOnly&&fc.length?[{...f.ref,points:stepped(f,fc,fingerRadius)}]:[])],holes:maleOnly?[]:holes,matches:maleOnly||femaleOnly?[]:matches};
}
export function design(project,compensated=false) {
  const errors=[],warnings=[],generated=[],claimed=new Map(), byObject=new Map();
  for(const j of project.joints.filter(x=>x.enabled&&x.profile!=='none')) {
    try {
      const refs=jointRefs(j);
      for(const ref of refs) {
        if((claimed.get(ref.segment)||[]).some(r=>ref.from<r.to-EPS&&ref.to>r.from+EPS))throw Error('Joint region overlaps a different joint');
      }
      const g=generateJoint(project,j);
      for(const ref of refs)claimed.set(ref.segment,[...(claimed.get(ref.segment)||[]),ref]);
      generated.push({...g,joint:j});
    } catch(err){errors.push(j.name+': '+err.message);}
  }
  for(const o of project.objects) {
    const list=[];
    for(const c of o.contours) {
      if(!c.segments.length)continue;
      const points=[], ids=new Set();
      for(const s of c.segments) {
        const changes=generated.flatMap(g=>g.edits.filter(e=>e.segment===s.id).map(e=>({...e,joint:g.joint.id}))).sort((a,b)=>a.from-b.from);
        let t=0;
        const append=part=>{for(const p of part)if(!points.length||!same(points.at(-1),p))points.push(p);};
        for(const e of changes){append(subline(s.points,t,e.from));append(e.points);t=e.to;ids.add(e.joint);}
        append(subline(s.points,t,1));
      }
      if(c.closed&&!same(points[0],points.at(-1))) errors.push(o.name+': disconnected closed contour '+c.id.slice(0,8));
      if(c.closed&&same(points[0],points.at(-1)))points.pop();
      if(c.closed&&!validPolygon(points))errors.push(o.name+': invalid or self-intersecting contour '+c.id.slice(0,8));
      if(!c.closed&&!c.intentional)errors.push(o.name+': designate an operation for the open contour');
      if(c.segments.some(s=>polyLength(s.points)<EPS))errors.push(o.name+': zero-length segment');
      list.push({...c,points,joints:[...ids]});
    }
    list.push(...generated.flatMap(g=>g.holes.filter(h=>h.object===o.id).map(h=>({...h,joints:[h.joint]}))));
    const checkHoles=()=>{
      const holes=list.filter(c=>c.closed&&c.hole);
      for(const h of holes) {
        const shell=list.find(c=>c.id===h.parent);
        const web=h.web??EPS;
        if(!shell||!validPolygon(h.points)||h.points.some(p=>!contains(shell.points,p))||boundaryDistance(shell.points,h.points)<Math.max(web,EPS)-EPS/2) errors.push(o.name+': hole '+h.id.slice(0,8)+' crosses the exterior or leaves insufficient material');
        for(const peer of holes.slice(holes.indexOf(h)+1).filter(c=>c.parent===h.parent)){
          if(contains(h.points,peer.points[0])||contains(peer.points,h.points[0])||boundaryDistance(h.points,peer.points)<Math.max(web,peer.web??EPS,EPS)-EPS/2)errors.push(o.name+': holes overlap or leave insufficient material');
        }
      }
    };
    checkHoles();
    if(compensated) {
      if(project.files.some(file=>file.id===o.file&&file.compensated)){
        errors.push(o.name+': source already contains compensated cut centerlines');
        byObject.set(o.id,list);
        continue;
      }
      for(const c of list.filter(c=>c.closed&&c.operation==='cut')) {
        const material=project.materials.find(m=>m.id===o.material);
        const overrides=[...new Set(c.joints.map(ref=>project.joints.find(j=>j.id===ref)?.p.kerf).filter(k=>k>=0))];
        if(overrides.length>1){errors.push(o.name+': conflicting kerf overrides on one contour');continue;}
        const k=overrides[0]??o.kerf??material?.kerf??project.kerf;
        if(!Number.isFinite(k)||k<0){errors.push(o.name+': invalid kerf');continue;}
        try{c.points=offset(c.points,(c.hole?-1:1)*k/2);}
        catch(err){errors.push(o.name+': '+err.message+' on contour '+c.id.slice(0,8));}
      }
      checkHoles();
    }
    byObject.set(o.id,list);
  }
  const visible=[...byObject].flatMap(([oid,cs])=>{
    const o=project.objects.find(x=>x.id===oid);
    return o.hidden?[]:cs.filter(c=>c.operation==='cut').map(c=>({id:c.id,points:c.points.map(p=>transform(p,o)),closed:c.closed}));
  });
  for(let i=0;i<visible.length;i++)for(let j=i+1;j<visible.length;j++){
    if(samePolyline(visible[i].points,visible[j].points))errors.push('Duplicate cut contours '+visible[i].id.slice(0,8)+' and '+visible[j].id.slice(0,8));
  }
  const collinear=new Map();
  for(const c of visible){
    const list=c.closed?edges(c.points):c.points.slice(1).map((b,i)=>[c.points[i],b]);
    for(const [a,b] of list){
      if(same(a,b))continue;
      const direction=unit(sub(b,a)), d=direction[0]<-EPS||(Math.abs(direction[0])<EPS&&direction[1]<0)?scale(direction,-1):direction;
      const key=[d[0],d[1],cross(d,a)].map(x=>Math.round(x/EPS)).join(',');
      const [from,to]=[dot(d,a),dot(d,b)].sort((x,y)=>x-y);
      if(!collinear.has(key))collinear.set(key,[]);
      collinear.get(key).push({from,to,id:c.id});
    }
  }
  for(const ranges of collinear.values()){
    ranges.sort((a,b)=>a.from-b.from);
    let furthest=null;
    for(const r of ranges){
      if(furthest&&r.from<furthest.to-EPS)errors.push('Overlapping cut lines on contour '+r.id.slice(0,8));
      if(!furthest||r.to>furthest.to)furthest=r;
    }
  }
  return {byObject,errors:[...new Set(errors)],warnings,generated};
}
export const format = x=>Number(x.toFixed(6)).toString();
export function pathData(pts,closed=false) {
  return pts.map(([x,y],i)=>(i?'L':'M')+format(x)+' '+format(y)).join(' ')+(closed?' Z':'');
}
