import {defaults,id} from './geometry.js';
import {exportSvg,newProject} from './project.js';

export const couponModes={'kerf':'20 mm kerf gauge','tab-slot':'Tab and edge-slot fit','finger':'Finger joint fit','enclosed':'Enclosed receiving slot fit','setback':'Enclosed slot setback sweep'};
export const couponDefaults={mode:'enclosed',width:10,t:2,kerf:0.15,min:-0.1,max:0.3,step:0.1,setback:2,count:0};
function rectangle(name,x,y,w,h) {
  const corners=[[0,0],[w,0],[w,h],[0,h]];
  const contour={id:id(),closed:true,hole:false,parent:null,operation:'cut',intentional:false,segments:corners.map((p,i)=>({id:id(),kind:'line',points:[p,corners[(i+1)%4]]}))};
  return {id:id(),name,x,y,rotation:0,hidden:false,locked:false,file:'coupon',contours:[contour],original:[contour]};
}
const ref=o=>({object:o.id,contour:o.contours[0].id,segment:o.contours[0].segments[0].id,from:0,to:1,reverse:false});
export function calibrationSvg(cfg){
  const {mode,width,t,kerf,min,max,step,setback}=cfg;
  if(!Object.hasOwn(couponModes,mode)||![width,t,kerf,min,max,step,setback,cfg.count].every(Number.isFinite)||width<=0||t<=0||kerf<0||step<=0||setback<0.5||!Number.isInteger(cfg.count)||cfg.count<0)throw Error('Check the coupon dimensions and increment');
  const p=newProject();
  const label=(x,y,value)=>'<text x="'+x+'" y="'+y+'">'+value+'</text>';
  if(mode==='kerf'){
    const frame=rectangle('Uncompensated 20 mm square',0,0,20,20);
    p.objects.push(frame);
    return exportSvg(p).replace('</svg>','<g data-operation="engrave" fill="#a42a68" font-size="1.7">'+label(2,11,'20 mm nominal')+'</g>\n</svg>');
  }
  const count=cfg.count||Math.floor((max-min)/step+1e-7)+1;
  if(count<1||count>20||min+(count-1)*step>max+1e-6)throw Error('Choose 1–20 samples within the selected range');
  p.kerf=kerf;
  const wp=Math.max(24,width*2+8),hp=Math.max(16,t*3+setback+8,(mode==='setback'?max:0)+t+9),labels=[];
  for(let i=0;i<count;i++){
    const value=min+i*step,c=mode==='setback'?0.1:value, s=mode==='setback'?value:setback;
    const x=(i%5)*(wp+9),y=Math.floor(i/5)*(2*hp+18)+t+2;
    const M=rectangle('Male '+(i+1),x,y,wp,hp),F=rectangle('Female '+(i+1),x,y+hp+7,wp,hp);
    p.objects.push(M,F);
    p.joints.push({id:id(),name:'Sample '+(i+1),enabled:true,profile:mode==='setback'?'enclosed':mode,m:ref(M),f:ref(F),p:{...defaults,width,count:1,thickM:t,thickF:t,setback:s,shortClear:c,longClear:c}});
    const annotation=value.toFixed(2)+' mm';
    labels.push(label(x+2,y+hp-3,'M '+annotation),label(x+2,y+2*hp+4,'F '+annotation));
  }
  return exportSvg(p,{compensated:kerf>0}).replace('</svg>','<g data-operation="engrave" fill="#a42a68" font-size="2">'+labels.join('')+'</g>\n</svg>');
}
