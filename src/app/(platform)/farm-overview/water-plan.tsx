'use client';
import {useEffect,useRef} from 'react';
import type Map from 'ol/Map.js';
import {fromLonLat} from 'ol/proj.js';
import type {Viewer} from 'cesium';
import s from './water-plan.module.css';

import type {Plan,XY} from '@/modules/map/water-plan';
export type {Plan} from '@/modules/map/water-plan';
export type WaterState={focus:{center:XY;zoom:number};selected:string;layers:string[]};
export type Water={plan:Plan;state:WaterState;pick:(id:string)=>void};
const roads=['ring','road','dirt','gravel','paved'];
const groups:Record<string,string>={road:'道路',pvc:'PVC 排水',cable:'电缆与围栏',aux:'监控与配电',ditch:'清淤沟渠'};
const ink:Record<string,string>={ring:'#ececdf',paved:'#edf0e6',road:'#ebdfbf',dirt:'#e9ad64',gravel:'#fff0b4',pipe:'#fb4233',branch:'#fb4233',pvc:'#334dac',cable:'#ffe03d',fence:'#e58cdb',bank:'#6bd4eb',ditch:'#29ccd4',pond:'#57cfda'};
function group(k:string){return roads.includes(k)?'road':k==='fence'?'cable':k==='site'||k==='bridge'?'aux':k;}
function details(w:Water){
 const records=w.plan.features.map(f=>f.properties);
 const selected=records.find(p=>p.id===w.state.selected);
 const valve=selected?.kind==='valve'?selected:records.find(p=>p.kind==='valve'&&p.pond===selected?.id&&p.pond);
 const pond=selected?.kind==='pond'?selected:records.find(p=>p.id===valve?.pond);
 return {records,selected,valve,pond};
}
export function WaterList({water,toggle}:{water:Water;toggle:(group:string)=>void}){
 const {records,selected,valve,pond}=details(water);
 const quantity=records.find(p=>p.id==='pump')?.quantity;
 const valves=records.filter(p=>p.kind==='valve');
 const layers=water.state.layers;
 return <aside className={s.list} aria-label="铜铁海补水规划">
  <header><small>铜铁海　 /　规划图层</small><h2>坑塘补水与道路</h2><p>图纸配准 · 现场位置待核</p></header>
  <div className={s.flow}><b>铜铁海</b> → <button onClick={()=>water.pick('pump')}>泵房{quantity?' '+quantity+' 套':''}</button> → PE 管 → 塘口</div>
  <section><h3>按塘查看 <small>点击追踪供水路径</small></h3>
  <div className={s.grid}>{records.filter(p=>p.kind==='pond').map(p=><button key={p.id} onClick={()=>water.pick(p.id)} aria-pressed={pond===p} data-has={records.some(q=>q.pond===p.id&&q.kind==='valve')}>{p.id}</button>)}</div>
  <p>红点表示邻近 PE 阀位，供塘关系待核。F 编号对应图中 F-清系列。</p></section>
  <section className={s.facts} aria-live="polite">
  <h3>{pond?.name??selected?.name??'沿湖供水管网'}</h3>
  {pond&&<b>图注 {pond.areaMu} 亩{pond.platformMu?' · 二级平台 '+pond.platformMu+' 亩':''}</b>}
  <p>{pond?.note??selected?.note??'点击管线、阀位或塘口查看来源。地图只展示规划，不反映设备运行状态。'}</p>
  {valve&&<strong>{valve.name} · PE 支管＋阀门</strong>}
  {selected?.kind==='valve'&&pond&&<p>{selected.note}</p>}
  {pond&&!valve&&<p>未确认接入该供水管网。</p>}
  </section>
  <section><h3>支管与阀门 <small>{valves.length} 处图示</small></h3>
  <select aria-label="选择 PE 支管阀门" value={valve?.id??''} onChange={e=>water.pick(e.target.value)}><option value="">查看全部阀位</option>
  {valves.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></section>
  <section><h3>配套设施</h3><div className={s.checks}>{Object.entries(groups).map(([k,title])=><label key={k}><input type="checkbox" checked={layers.includes(k)} onChange={()=>toggle(k)}/>{title}</label>)}</div>
  {layers.includes('road')&&<p>土路为棕色虚线，碎石路为浅黄线，环湖路与水泥路为浅灰线。</p>}
  {layers.includes('aux')&&<p>监控、配电及拟建停车场按图面文字定位，未绑定设备。</p>}
  <p>资料来源　铜铁海坑塘水面配套设施规划图</p></section>
 </aside>;
}

export function WaterOverlay({water,map,viewer}:{water:Water;map?:Map|null;viewer?:Viewer}){
 const ref=useRef<HTMLCanvasElement>(null);
 useEffect(()=>{
  const canvas=ref.current,ctx=canvas?.getContext('2d'),C=window.Cesium;
  if(!canvas||!ctx||(!viewer&&!map))return;
  const host=canvas.parentElement!,{selected,valve,pond}=details(water);
  const fs=water.plan.features.filter(f=>!(group(f.properties.kind) in groups)||water.state.layers.includes(group(f.properties.kind)));
  // Draw PE above any coincident road or ditch edge.
  const order=(k:string)=>k==='pipe'||k==='branch'?3:roads.includes(k)?2:k==='pond'?1:0;
  fs.sort((a,b)=>order(a.properties.kind)-order(b.properties.kind));
  const targets:{path:Path2D;id:string;point:boolean;area:boolean}[]=[];
  const project=(xy:XY):XY=>{
   if(viewer&&C){
    const c=C.Cartographic.fromDegrees(...xy);
    c.height=viewer.scene.globe.getHeight(c)??16;
    const px=C.SceneTransforms.worldToWindowCoordinates(viewer.scene,C.Cartographic.toCartesian(c));
    return px?[px.x,px.y]:[NaN,NaN];
   }
   return (map?.getPixelFromCoordinate(fromLonLat(xy)) as XY|null)??[NaN,NaN];
  };
  const draw=()=>{
   const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h||viewer?.isDestroyed())return;
   const r=Math.min(2,Math.max(1.5,window.devicePixelRatio||1));
   if(canvas.width!==Math.round(w*r)||canvas.height!==Math.round(h*r)){canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);}
   ctx.setTransform(r,0,0,r,0,0);ctx.clearRect(0,0,w,h);
   ctx.lineCap=ctx.lineJoin='round';targets.length=0;
   const tags:{x:number;y:number;title:string;bg:string;priority:number}[]=[];
   const stroke=(path:Path2D,col:string,size:number)=>{ctx.strokeStyle=col;ctx.lineWidth=size;ctx.stroke(path);};
   function line(coords:XY[]){
    const p=new Path2D();
    coords.forEach((a,i)=>{const [x,y]=project(a);if(i===0)p.moveTo(x,y);else p.lineTo(x,y);});return p;
   }
   function tag(x:number,y:number,title:string,bg:string,priority:number){tags.push({x,y,title,bg,priority});}
   for(const f of fs){
    const {kind:k,id,anchor,name}=f.properties,g=f.geometry;
    if(g.type==='Point')continue;
    const polygon=g.type==='Polygon',pipe=k==='pipe'||k==='branch';
    const p=line(polygon?(g.coordinates as XY[][])[0]:g.coordinates as XY[]);
    const on=id===selected?.id||id===pond?.id;
    if(polygon){
     p.closePath();ctx.fillStyle=k==='ditch'?'#1bacb33c':on?'#10c9bfaa':'#0c67789c';ctx.fill(p);
    }
    if(k==='dirt'||k==='cable'||k==='fence'||k==='ditch')ctx.setLineDash([7,4]);
    const width=pipe?4.2:polygon?1.7:k==='bank'?1.5:roads.includes(k)?3.2:2;
    stroke(p,pipe?'#fff5e7dc':'#102a2f88',width+2);
    stroke(p,on?'#ffea68':ink[k]??'#fff',on?width+1.5:width);
    ctx.setLineDash([]);
    targets.push({path:p,id,point:false,area:polygon});
    const [x,y]=project(anchor);
    if(k==='pond')tag(x,y,id.startsWith('AB')?id:name,on?'#096355':'#073842ef',on?10:5);
    if(roads.includes(k))tag(x,y+(k==='dirt'?15:0),name.split(' · ')[0],'#493827d9',1);
    if(k==='ditch'||k==='cable'||k==='fence')tag(x,y,name,'#0a474bcc',2);
   }
   if(valve?.route){
    const path=line(valve.route);
    stroke(path,'#6e1c18',7);stroke(path,'#ffde58',4.8);
    ctx.setLineDash([7,8]);stroke(path,'#de3522',2.5);ctx.setLineDash([]);
   }
   for(const f of fs){
    if(f.geometry.type!=='Point')continue;
    const {id,kind:k,anchor,name}=f.properties,[x,y]=project(anchor);
    if(!Number.isFinite(x)||x<0||x>w||y<0||y>h)continue;
    const on=selected?.id===id||valve?.id===id;
    if(k==='water'){tag(x,y,'铜 铁 海','#12476dcc',3);continue;}
    const size=k==='pump'?10:on?8:k==='valve'?6:4;
    const p=new Path2D();p.arc(x,y,size,0,Math.PI*2);
    ctx.fillStyle=k==='pump'?'#075a46':k==='valve'||k==='tee'?'#df3a21':k==='pvc'?'#3854ff':'#95632e';
    ctx.fill(p);stroke(p,on?'#ffed54':'#fff',on?3:1.8);
    targets.push({path:p,id,point:true,area:false});
    if(k==='valve'){
     ctx.fillStyle='#fff';ctx.fill(new Path2D('M'+(x-3)+' '+(y-2.6)+' l6 5.2 v-5.2 l-6 5.2z'));
     if(on)tag(x+30,y-25,name,'#9c2818',6);
    }else tag(x+(k==='tee'?39:0),y+(k==='pump'?25:k==='tee'?16:-18),k==='pump'?'取水泵房':name,k==='pump'?'#09483e':k==='tee'?'#89251d':k==='pvc'?'#253f82':'#59402c',k==='pump'?11:k==='tee'?7:3);
   }
   const occupied:number[][]=[];
   for(const t of tags.sort((a,b)=>b.priority-a.priority)){
    const {x,y,priority}=t;
    ctx.font=(priority>4?'bold 13px':'12px')+' sans-serif';
    const dx=ctx.measureText(t.title).width/2+7;
    if(!Number.isFinite(x)||x<dx||x>w-dx||y<16||y>h-16||occupied.some(([a,b,d])=>Math.abs(x-a)<dx+d+3&&Math.abs(y-b)<24))continue;
    occupied.push([x,y,dx]);ctx.fillStyle=t.bg;ctx.beginPath();ctx.roundRect(x-dx,y-11,dx*2,22,5);ctx.fill();
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff';ctx.fillText(t.title,x,y+.5);
   }
  };
  const pick=(e:MouseEvent)=>{
   if(!(e.target instanceof Element)||e.target.closest('button,a,input,select'))return;
   const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
   ctx.save();ctx.resetTransform();ctx.lineWidth=10;
   const hit=targets.slice().reverse().find(t=>((t.point||t.area)&&ctx.isPointInPath(t.path,x,y))||ctx.isPointInStroke(t.path,x,y));
   ctx.restore();if(hit)water.pick(hit.id);
  };
  host.addEventListener('click',pick,true);draw();
  const remove=viewer?.scene.postRender.addEventListener(draw);
  map?.on('postrender',draw);
  return ()=>{remove?.();map?.un('postrender',draw);host.removeEventListener('click',pick,true);};
 },[water,map,viewer]);
 return <canvas ref={ref} className={s.overlay} aria-label="铜铁海规划图纸叠加"/>;
}
