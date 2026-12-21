'use client';
import {useEffect,useRef} from 'react';
import type Map from 'ol/Map.js';
import {fromLonLat} from 'ol/proj.js';
import type {Viewer} from 'cesium';
import s from './hardware.module.css';

export type Pin={id:string;name:string;kind:string;xy:[number,number]|null;source:string;verified?:boolean};
export type Gate={deviceId:string;name:string;geometry:{type:string;coordinates:unknown}|null;positionVerified:boolean};
export function gatePin(g:Gate):Pin{
 const p=g.geometry?.coordinates;
 const xy:[number,number]|null=g.geometry?.type==='Point'&&Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90?[p[0],p[1]]:null;
 return {id:'device-'+g.deviceId,name:g.name,kind:'水闸',xy,verified:!!xy&&g.positionVerified,source:'设备登记'};
}
export type Pins={detail?:boolean;rows:Pin[];active:Pin|null;onPick:(p:Pin)=>void};
const icons:Record<string,string>={'摄像头':'M2 5h10v9H2z M12 8l6-3v9l-6-3z','水闸':'M3 16V3h14v13 M3 6h14M6 6v7h8V6M2 17q4-2 8 0t8 0','泵站':'M2 16h16 M6 16V9a4 4 0 0 1 8 0v7 M10 5V2h8v4h-4 M9 10h2','蓄水池':'M2 5v12h16V5 M3 10q4-3 7 0t7 0 M3 13q4-3 7 0t7 0'};
export function Markers({pins,map,viewer}:{pins:Pins;map?:Map|null;viewer?:Viewer}){
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=root.current;if(!el)return;
  const C=window.Cesium;
  const nodes=Array.from(el.children) as HTMLButtonElement[];
  function redraw(){
   const taken=new Set<string>();
   const placed:{x:number;y:number;label:HTMLElement|null}[]=[];
   // Keep the selected marker on top. Close neighbours remain selectable in the list.
   nodes.forEach((button,i)=>{
    const row=pins.rows[i],xy=row.xy;
    if(!xy)return;
    let p=map?.getPixelFromCoordinate(fromLonLat(xy));
    if(viewer&&C&&!viewer.isDestroyed()){
     const c=C.Cartographic.fromDegrees(...xy);
     const scene=viewer.scene;
     c.height=scene.globe.getHeight(c)??0;
     const win=C.SceneTransforms.worldToWindowCoordinates(scene,C.Cartographic.toCartesian(c));
     if(win)p=[win.x,win.y];
    }
    const cell=p?Math.round(p[0]/24)+','+Math.round(p[1]/24):'';
    button.hidden=!p||taken.has(cell)&&pins.active?.id!==row.id;
    if(!button.hidden&&p){
     if(pins.detail)placed.push({x:p[0],y:p[1],label:button.querySelector('span')});
     button.style.transform='translate('+Math.round(p[0]-13)+'px,'+Math.round(p[1]-29)+'px)';taken.add(cell);}
   });
   for(const t of placed){
    if(!t.label)continue;
    const crowded=(sign:number)=>placed.some(o=>o!==t&&Math.abs(t.y-o.y)<27&&(o.x-t.x)*sign>0&&(o.x-t.x)*sign<117);
    const left=crowded(1);
    t.label.hidden=left&&crowded(-1);
    t.label.style.left=left?'auto':'29px';
    t.label.style.right=left?'29px':'auto';
   }
  }
  redraw();
  if(viewer)return viewer.scene.postRender.addEventListener(redraw);
  if(map){map.on('postrender',redraw);return()=>map.un('postrender',redraw);}
 },[map,viewer,pins]);
 return <div ref={root} className={s.markers} data-detail={!!pins.detail}>{pins.rows.map(r=><button key={r.id} type="button" hidden={!r.xy} data-kind={r.kind} data-verified={!!r.verified} aria-pressed={pins.active?.id===r.id} title={r.name+' · '+(r.verified?'已核实':r.source+'待核')} onClick={()=>pins.onPick(r)}><svg viewBox="0 0 20 20" width="17" height="17"><path d={icons[r.kind]??(r.kind==='监控通道'?icons.摄像头:'M4 4h12v12H4zM7 10h6M10 7v6')} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/></svg>{pins.detail&&r.kind==='水闸'&&<span>{r.name.replace(/^.*水闸/,'闸')}{r.verified?'':' · 待核'}</span>}</button>)}</div>;
}
export function Inventory({pins,all,filter,change,close}:{pins:Pins;all:Pin[];filter:string;change:(x:string)=>void;close:()=>void}){
 const selected=pins.active;
 return <div className={s.box}>
 <div><b>硬件点位</b><button type="button" onClick={close} aria-label="关闭硬件清单">×</button></div>
 <small>{all.filter(x=>x.verified).length} 已核实 · {all.filter(x=>x.xy&&!x.verified).length} 待核 · {all.filter(x=>!x.xy).length} 缺坐标</small>
 <select aria-label="筛选硬件" value={filter} onChange={e=>change(e.target.value)}>{['全部',...new Set(all.map(x=>x.kind)),'缺坐标'].map(k=><option key={k}>{k}</option>)}</select>
 {selected&&<p><b>{selected.name}</b><br/>{selected.source} · {selected.verified?'已核实':selected.xy?'待现场核实':'待补坐标'}<br/>{selected.xy?.map(x=>x.toFixed(6)).join(' , ')}</p>}
 {all.length===0&&<p>当前授权范围没有设备登记。</p>}
 <section>{pins.rows.map(x=><button key={x.id} aria-pressed={selected?.id===x.id} onClick={()=>pins.onPick(x)}>{x.name}<small>{!x.xy?'待补':x.verified?'已核实':x.source}</small></button>)}</section>
 </div>;
}
