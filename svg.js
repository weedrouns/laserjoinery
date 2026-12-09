import {area,bounds,contains,distance,id,same,sub} from './geometry.js';
const NS='http://www.w3.org/2000/svg';
const supported=new Set(['svg','g','path','rect','circle','ellipse','line','polygon','polyline','title','desc','metadata','defs']);
const unitFactors={mm:1,cm:10,in:25.4,px:25.4/96,pt:25.4/72};
const I=()=>new DOMMatrix();
const numberPattern=/[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?/ig;
const nums=value=>(value?.match(numberPattern)??[]).map(Number);
function physical(value,explicit) {
  const m=/^\s*([+\-]?(?:\d+\.?\d*|\.\d+)(?:e[+\-]?\d+)?)\s*(mm|cm|in|px|pt)?\s*$/i.exec(value??'');
  if(!m||!m[2]&&!explicit)return null;
  return Number(m[1])*unitFactors[m[2]?.toLowerCase()??explicit];
}
function viewport(el,nested,explicit) {
  const view=nums(el.getAttribute('viewBox'));
  const width=el.getAttribute('width'),height=el.getAttribute('height');
  const w=nested?(width===null?NaN:Number(width)):physical(width,explicit);
  const h=nested?(height===null?NaN:Number(height)):physical(height,explicit);
  if(nested&&(!Number.isFinite(w)||!Number.isFinite(h)))throw Error('Nested SVG needs numeric width and height');
  if(!nested&&((w===null||h===null)&&!explicit))throw Error('Choose units for unspecified physical dimensions');
  const sxUnit=nested?1:unitFactors[explicit??'px'];
  const dimension=(value,fallback)=>value??fallback;
  const W=dimension(w,view[2]*sxUnit),H=dimension(h,view[3]*sxUnit);
  if(!(W>0&&H>0&&Number.isFinite(W)&&Number.isFinite(H)))throw Error('SVG requires positive physical dimensions or a valid viewBox');
  if(!view.length)return {matrix:I().scale(nested?1:unitFactors[explicit??'px']),width:W,height:H};
  if(view.length!==4||view[2]<=0||view[3]<=0)throw Error('Invalid SVG viewBox');
  let sx=W/view[2],sy=H/view[3],dx=0,dy=0;
  const par=(el.getAttribute('preserveAspectRatio')??'xMidYMid meet').trim();
  if(par!=='none') {
    const s=par.includes('slice')?Math.max(sx,sy):Math.min(sx,sy);
    dx=(W-view[2]*s)*(par.includes('xMax')?1:par.includes('xMin')?0:0.5);
    dy=(H-view[3]*s)*(par.includes('YMax')?1:par.includes('YMin')?0:0.5);
    sx=sy=s;
  }
  return {matrix:I().translate(dx,dy).scale(sx,sy).translate(-view[0],-view[1]),width:W,height:H};
}
function transformList(value='') {
  let matrix=I(), index=0;
  for(const m of value.matchAll(/([A-Za-z]+)\s*\(([^)]*)\)/g)){
    if(value.slice(index,m.index).replace(/[\s,]/g,''))throw Error('Invalid SVG transform');
    index=m.index+m[0].length;
    const n=nums(m[2]);
    if(n.some(v=>!Number.isFinite(v))||m[2].replace(numberPattern,'').replace(/[\s,]/g,''))throw Error('Invalid SVG transform numbers');
    const [a,b,c]=n;
    switch(m[1]){
      case 'matrix': if(n.length!==6)throw Error('Invalid matrix'); matrix=matrix.multiply(new DOMMatrix(n)); break;
      case 'translate': if(n.length<1||n.length>2)throw Error('Invalid translation');matrix=matrix.translate(a,b??0);break;
      case 'scale': if(n.length<1||n.length>2)throw Error('Invalid scale');matrix=matrix.scale(a,b??a);break;
      case 'rotate': if(![1,3].includes(n.length))throw Error('Invalid rotation');matrix=matrix.translate(b??0,c??0).rotate(a).translate(-(b??0),-(c??0));break;
      case 'skewX': if(n.length!==1)throw Error('Invalid skew');matrix=matrix.skewX(a);break;
      case 'skewY': if(n.length!==1)throw Error('Invalid skew');matrix=matrix.skewY(a);break;
      default: throw Error('Unsupported SVG transform '+m[1]);
    }
  }
  if(value.slice(index).replace(/[\s,]/g,''))throw Error('Invalid SVG transform');
  return matrix;
}
function sampleCurve(start,end,cmd,map) {
  const el=document.createElementNS(NS,'path');
  el.setAttribute('d','M '+start.join(' ')+' '+cmd);
  const length=el.getTotalLength();
  const at=t=>{const p=el.getPointAtLength(length*t);return map([p.x,p.y]);};
  const output=[map(start)];
  const split=(a,b,A,B,depth)=>{
    const span=distance(A,B);
    const err=[0.25,0.5,0.75].some(f=>{
      const q=at(a+(b-a)*f),v=sub(B,A),l2=v[0]**2+v[1]**2;
      const u=l2?Math.max(0,Math.min(1,((q[0]-A[0])*v[0]+(q[1]-A[1])*v[1])/l2)):0;
      return distance(q,[A[0]+u*v[0],A[1]+u*v[1]])>0.015;
    });
    if((err||span>8)&&depth<13){const mid=(a+b)/2,M=at(mid);split(a,mid,A,M,depth+1);split(mid,b,M,B,depth+1);}
    else output.push(B);
  };
  split(0,1,output[0],map(end),0);
  return output;
}
function contoursFromPath(data,map) {
  const parts=data.match(/[AaCcHhLlMmQqSsTtVvZz]|[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?/ig)??[];
  if(data.replace(/[AaCcHhLlMmQqSsTtVvZz]|[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:e[+-]?\d+)?/ig,'').replace(/[\s,]/g,''))throw Error('Unsupported SVG path syntax');
  const arity={M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7};
  let i=0, current=[0,0],origin=current, previous='', control,cmd,contour;
  const contours=[];
  const append=(end,curve)=>{
    if(!contour)throw Error('Path must begin with a move');
    const points=curve?sampleCurve(current,end,curve,map):[map(current),map(end)];
    contour.segments.push({id:id(),kind:curve?'curve':'line',points});
    current=end;
  };
  while(i<parts.length) {
    if(/^[a-z]$/i.test(parts[i]))cmd=parts[i++];
    if(!cmd)throw Error('Missing SVG path command');
    const type=cmd.toUpperCase(),rel=cmd!==type;
    if(type==='Z'){
      if(!contour)throw Error('Close command has no contour');
      if(!same(current,origin))append(origin);
      contour.closed=true;current=origin;cmd=null;previous=type;continue;
    }
    const n=arity[type], a=parts.slice(i,i+n).map(Number);
    if(a.length!==n||a.some(v=>!Number.isFinite(v)))throw Error('Incomplete SVG path segment');
    i+=n;
    const xy=(x,y)=>[x+(rel?current[0]:0),y+(rel?current[1]:0)];
    const reflected=()=>[2*current[0]-control[0],2*current[1]-control[1]];
    if(type==='M'){
      current=xy(...a);origin=current;
      contour={id:id(),segments:[],closed:false,hole:false,parent:null,operation:'cut',intentional:false};
      contours.push(contour);cmd=rel?'l':'L';
    } else if(type==='L')append(xy(...a));
    else if(type==='H')append([xy(a[0],0)[0],current[1]]);
    else if(type==='V')append([current[0],xy(0,a[0])[1]]);
    else if(type==='C'||type==='S'){
      const first=type==='C'?xy(a[0],a[1]):['C','S'].includes(previous)?reflected():current;
      const next=xy(...a.slice(-4,-2)),end=xy(...a.slice(-2));
      append(end,'C '+[...first,...next,...end].join(' '));control=next;
    } else if(type==='Q'||type==='T'){
      const next=type==='Q'?xy(a[0],a[1]):['Q','T'].includes(previous)?reflected():current;
      const end=xy(...a.slice(-2));
      append(end,'Q '+[...next,...end].join(' '));control=next;
    } else if(type==='A'){
      const end=xy(...a.slice(-2));
      if(![0,1].includes(a[3])||![0,1].includes(a[4]))throw Error('Arc flags must be separated 0 or 1 values');
      append(end,a[0]&&a[1]?'A '+[...a.slice(0,5),...end].join(' '):null);
    }
    previous=type;
  }
  return contours.filter(c=>c.segments.length);
}
function primitive(el) {
  const read=key=>{
    const v=el.getAttribute(key);
    if(v===null)return 0;
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(v.trim()))throw Error('Unsupported coordinate '+key+'='+v);
    return Number(v);
  };
  const t=el.localName;
  if(t==='path')return el.getAttribute('d')??'';
  if(t==='polygon'||t==='polyline')return 'M '+(el.getAttribute('points')??'')+(t==='polygon'?' Z':'');
  if(t==='line')return 'M '+[read('x1'),read('y1')]+' L '+[read('x2'),read('y2')];
  if(t==='circle'||t==='ellipse'){
    const x=read('cx'),y=read('cy'),a=read(t==='circle'?'r':'rx'),b=read(t==='circle'?'r':'ry');
    if(a<=0||b<=0)throw Error('Invalid ellipse radius');
    return 'M '+[x-a,y]+' A '+[a,b,0,1,0,x+a,y]+' A '+[a,b,0,1,0,x-a,y]+' Z';
  }
  const x=read('x'),y=read('y'),w=read('width'),h=read('height');
  if(w<=0||h<=0)throw Error('Invalid rectangle size');
  const rx=Math.min(w/2,el.hasAttribute('rx')?read('rx'):read('ry'));
  const ry=Math.min(h/2,el.hasAttribute('ry')?read('ry'):read('rx'));
  const X=x+w,Y=y+h;
  if(rx<0||ry<0)throw Error('Negative corner radius');
  if(!rx||!ry)return 'M '+[x,y]+' H '+X+' V '+Y+' H '+x+' Z';
  const arc=(a,b)=>' A '+[rx,ry,0,0,1,a,b];
  return 'M '+[x+rx,y]+' H '+(X-rx)+arc(X,y+ry)+' V '+(Y-ry)+arc(X-rx,Y)+' H '+(x+rx)+arc(x,Y-ry)+' V '+(y+ry)+arc(x+rx,y)+' Z';
}
const pointsOf=c=>c.segments.flatMap(s=>s.points.slice(0,-1));
export function importSvg(source,name,explicitUnit) {
  if(source.length>2_000_000||/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('SVG exceeds 2 MB or contains a forbidden declaration');
  const doc=new DOMParser().parseFromString(source,'image/svg+xml'),root=doc.documentElement;
  if(root.localName!=='svg'||doc.querySelector('parsererror')||root.namespaceURI!==NS)throw Error('Invalid SVG document or missing SVG namespace');
  const physical=viewport(root,false,explicitUnit);
  if(doc.getElementsByTagName('*').length>10000)throw Error('SVG exceeds the 10,000 element limit');
  const report=new Set(),objects=[], file={id:id(),name,source,unit:explicitUnit??'declared',width:physical.width,height:physical.height,tree:[],compensated:root.getAttribute('data-laserjoinery-compensated')==='true'};
  if(file.compensated)report.add('This SVG already contains compensated laser centerlines');
  const walk=(el,matrix,tree,rule)=>{
    const t=el.localName;
    if(el.namespaceURI!==NS||!supported.has(t)){report.add('Ignored <'+t+'>');return;}
    if(['defs','metadata','title','desc'].includes(t))return;
    const style=el.getAttribute('style')??'';
    if(el.getAttribute('display')==='none'||/display\s*:\s*none/i.test(style)||el.getAttribute('visibility')==='hidden'){report.add('Skipped hidden geometry');return;}
    if(el.hasAttribute('clip-path')||el.hasAttribute('mask')||/clip-path|mask\s*:|transform\s*:/i.test(style)){report.add('Skipped masked, clipped, or CSS-transformed geometry');return;}
    if([...el.attributes].some(a=>/^on|href$/i.test(a.name)||/^on/i.test(a.name)||/url\s*\(/i.test(a.value)))report.add('Ignored active or external SVG attributes');
    const own=matrix.multiply(transformList(el.getAttribute('transform')??''));
    rule=el.getAttribute('fill-rule')??(/fill-rule\s*:\s*(evenodd|nonzero)/i.exec(style)?.[1])??rule;
    const label=el.getAttribute('id')||t;
    if(t==='g'||t==='svg'){
      const node={id:id(),name:label,children:[]};tree.push(node);
      let next=own;
      if(t==='svg'&&el!==root){
        const x=Number(el.getAttribute('x')??0),y=Number(el.getAttribute('y')??0);
        if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Nested SVG needs numeric x and y');
        next=own.translate(x,y).multiply(viewport(el,true,explicitUnit).matrix);
        report.add('Nested SVG viewport clipping is unsupported');
      }
      for(const child of el.children)walk(child,next,node.children,rule);
      return;
    }
    const map=p=>{const q=own.transformPoint({x:p[0],y:p[1]});return [q.x,q.y];};
    const contours=contoursFromPath(primitive(el),map);
    const operation=el.getAttribute('data-operation');
    if(['cut','score','engrave','fold','reference'].includes(operation)){
      for(const c of contours){c.operation=operation;c.intentional=!c.closed;}
    }
    for(const c of contours.filter(c=>c.closed)){
      const points=pointsOf(c);
      const parents=contours.filter(other=>other!==c&&other.closed&&Math.abs(area(pointsOf(other)))>Math.abs(area(points))&&contains(pointsOf(other),points[0])).sort((a,b)=>Math.abs(area(pointsOf(a)))-Math.abs(area(pointsOf(b))));
      c.hole=parents.length%2===1;c.parent=c.hole?parents[0].id:null;
      if(c.hole&&rule!=='evenodd'&&Math.sign(area(points))===Math.sign(area(pointsOf(parents[0]))))report.add('Same-winding nested subpaths interpreted as cutting holes');
    }
    if(contours.length){
      const object={id:id(),file:file.id,name:name.replace(/\.svg$/i,'')+(objects.length?' · '+label:''),x:0,y:0,rotation:0,hidden:false,locked:false,material:null,kerf:null,contours,original:structuredClone(contours)};
      objects.push(object);tree.push({id:object.id,name:object.name});
    }
  };
  walk(root,physical.matrix,file.tree,'nonzero');
  if(!objects.length)throw Error('No supported SVG geometry. '+[...report].join('. '));
  const box=bounds(objects.flatMap(o=>o.contours.flatMap(c=>c.segments.flatMap(s=>s.points))));
  return {file,objects,box,report:[...report]};
}
