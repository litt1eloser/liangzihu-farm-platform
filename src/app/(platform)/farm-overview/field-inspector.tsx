'use client';
import {useRef,useState} from 'react';
import {readPhoto,type LocalPhoto} from '@/modules/map/field-detail';
import styles from './field-inspector.module.css';

export const spots=[
 {name:'田界',center:[114.62453,30.26137],zoom:17.93,hint:'金色线沿田块施工边界绘制，田埂位置、宽度和高度待核。'},
 {name:'沟渠',center:[114.61902,30.26377],zoom:17.72,hint:'蓝线标示沟渠，虚线表示宽度待核。点击沟渠可查图纸标宽。'},
 {name:'闸位',center:[114.62383,30.25051],zoom:17.66,hint:'橙色为待核闸位。图纸文字位置可能偏离闸体，点击可查来源。'},
 {name:'塘口',center:[114.61899,30.26095],zoom:18,hint:'青色表示清淤范围。两条登记范围重合，水岸和水深待核。'}
] as const;
export type Spot={index:number};
export default function FieldInspector({spot,go,photo,load,exit}:{spot:Spot;go:(i:number)=>void;photo:LocalPhoto|null;load:(p:LocalPhoto|null)=>void;exit:()=>void}){
 const input=useRef<HTMLInputElement>(null);
 const [status,message]=useState('');
 return <section className={styles.tools} aria-label="田间精看工具">
  <div>{spots.map((v,i)=><button type="button" key={i} aria-pressed={i===spot.index} onClick={()=>go(i)}>{v.name}</button>)}
  <button type="button" title="北向上 EPSG:4326，8 位 RGB，单边不超过 4096 像素。影像只在本机处理。" onClick={()=>{if(photo){load(null);message('');}else input.current?.click();}}>{photo?'移除正射图':'导入正射图'}</button>
  <button type="button" onClick={exit} aria-label="退出田间精看">×</button></div>
  <input hidden ref={input} type="file" accept=".tif,.tiff" onChange={async e=>{
   const file=e.target.files?.[0];if(!file)return;e.target.value='';message('正在本机读取影像…');
   try{const p=await readPhoto(file);load(p);message('');}
   catch(error){message(error instanceof Error?error.message:'请检查 GeoTIFF 格式。');}
  }}/>
  <p>{spots[spot.index].hint}</p>
  {(status||photo)&&<p role="status">{status||'本地正射图 · '+photo?.spacing}</p>}
 </section>;
}
