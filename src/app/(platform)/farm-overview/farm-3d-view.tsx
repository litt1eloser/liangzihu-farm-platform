'use client';

import {useEffect,useRef,useState} from 'react';
import {tiandituWmtsUrls,validBrowserKey} from '@/modules/map-prototype/tianditu';
import {Markers,type Pins} from './hardware';
import {terrain,imagery,relief,imageBounds} from '@/modules/map/relief';
import {canalWidth,type LocalPhoto} from '@/modules/map/field-detail';
import {spots,type Spot} from './field-inspector';
import Polygon from 'ol/geom/Polygon.js';
import {WaterOverlay,type Water} from './water-plan';
import styles from './farm-3d-view.module.css';

type Geometry={type:string;coordinates:unknown};
export type SpatialItem={id:string;name:string;kind:string;geometry:Geometry|null};
type CadItem={id?:string;geometry:Geometry|null;properties:{category:string;layer_name:string;measure_value:number}};
type Props={
 water:Water|null;
 spot:Spot|null;photo:LocalPhoto|null;
 pins:Pins|null;linked:{center:[number,number];zoom:number}|null;
 cadSelectedId:string|null;onCad:(id:string)=>void;
 items:SpatialItem[];cadFeatures:CadItem[];selectedId:string|null;regionObjectIds:string[];focusVersion:number;
 visibility:Record<string,boolean>;cadVisibility:Record<string,boolean>;
 basemap:'vector'|'satellite';annotationsVisible:boolean;
 center:[number,number];zoom:number;homeVersion:number;
 onSelect:(id:string)=>void;onMessage:(text:string)=>void;onFallback:()=>void;
};

declare global{interface Window{Cesium?:typeof import('cesium');CESIUM_BASE_URL?:string}}
let loading:Promise<typeof import('cesium')>|null=null;
function runtime(){
 if(window.Cesium)return Promise.resolve(window.Cesium);
 if(loading)return loading;
 loading=new Promise<typeof import('cesium')>((resolve,reject)=>{
  window.CESIUM_BASE_URL='/vendor/cesium/';
  if(!document.querySelector('link[data-cesium]')){
   const link=document.createElement('link');link.rel='stylesheet';link.href='/vendor/cesium/Widgets/widgets.css';link.dataset.cesium='true';document.head.appendChild(link);
  }
  const script=document.createElement('script');script.src='/vendor/cesium/Cesium.js';script.async=true;
  script.onload=()=>window.Cesium?resolve(window.Cesium):reject(Error('三维引擎初始化失败'));
  script.onerror=()=>reject(Error('三维引擎资源加载失败'));
  document.head.appendChild(script);
 }).catch(error=>{loading=null;throw error;});
 return loading;
}
function paths(geometry:Geometry|null):number[][][]{
 if(!geometry)return [];
 const c=geometry.coordinates as any;
 if(geometry.type==='Point'&&Array.isArray(c)&&Number.isFinite(c[0])&&Number.isFinite(c[1]))return [[[c[0],c[1]]]];
 if(geometry.type==='MultiPoint'&&Array.isArray(c))return c.filter((p:any)=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])).map((p:any)=>[[p[0],p[1]]]);
 if(geometry.type==='LineString'&&Array.isArray(c))return [c];
 if(geometry.type==='MultiLineString'&&Array.isArray(c))return c;
 if(geometry.type==='Polygon'&&Array.isArray(c))return c;
 if(geometry.type==='MultiPolygon'&&Array.isArray(c))return c.flatMap((poly:any)=>poly);
 return [];
}
function validPath(p:number[][]):boolean{return p.length>0&&p.every(x=>Array.isArray(x)&&x.length>=2&&Number.isFinite(x[0])&&Number.isFinite(x[1])&&Math.abs(x[0])<=180&&Math.abs(x[1])<=90)}
function extentOf(geometry:Geometry|null):[number,number,number,number]|null{
 const all=paths(geometry).flat().filter(p=>validPath([p]));
 if(!all.length)return null;
 return [Math.min(...all.map(x=>x[0])),Math.min(...all.map(x=>x[1])),Math.max(...all.map(x=>x[0])),Math.max(...all.map(x=>x[1]))];
}
function look(viewer:import('cesium').Viewer,center:[number,number],zoom:number,angle:number){
 const C=window.Cesium!;
 const metres=156543.034*Math.cos(C.Math.toRadians(center[1]))/2**zoom;
 const distance=Math.min(16000000,Math.max(160,metres*Math.max(viewer.canvas.clientWidth,viewer.canvas.clientHeight)*.91));
 viewer.camera.lookAt(C.Cartesian3.fromDegrees(...center,17),new C.HeadingPitchRange(0,C.Math.toRadians(-angle),distance));
 viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
 viewer.scene.requestRender();
}
export default function Farm3DView(props:Props){
 const host=useRef<HTMLDivElement>(null),viewerRef=useRef<any>(null),engineRef=useRef<typeof import('cesium')|null>(null);
 const [phase,setPhase]=useState<'loading'|'ready'|'failed'>('loading');
 const [note,setNote]=useState('三维地图准备中…');
 const [resetCounter,setResetCounter]=useState(0);
 const [factor,setFactor]=useState(4),[angle,setAngle]=useState(47);
 const [available,setAvailable]=useState(false);
 const current=useRef(props);current.current=props;

 useEffect(()=>{
  let disposed=false;
  void(async()=>{
   const C=await runtime();
   if(disposed||!host.current)return;
   engineRef.current=C;C.Ion.defaultAccessToken='';
   const grid=await fetch('/liangzihu/height.json').then(r=>r.json()).then(z=>terrain(C,z)).catch(()=>null);
   if(disposed||!host.current)return;
   const viewer=new C.Viewer(host.current,{
    baseLayer:false,baseLayerPicker:false,geocoder:false,homeButton:false,sceneModePicker:false,
    animation:false,timeline:false,fullscreenButton:false,selectionIndicator:false,infoBox:false,
    navigationHelpButton:false,skyBox:false,skyAtmosphere:false,terrainProvider:grid??new C.EllipsoidTerrainProvider(),
    requestRenderMode:true,maximumRenderTimeChange:Infinity,contextOptions:{webgl:{alpha:false}}
   });
   if(disposed){viewer.destroy();return;}
   viewerRef.current=viewer;
   viewer.resolutionScale=Math.min(2,Math.max(1.25,window.devicePixelRatio||1));
   viewer.scene.postProcessStages.fxaa.enabled=true;
   viewer.scene.globe.maximumScreenSpaceError=1.35;
   viewer.scene.screenSpaceCameraController.minimumZoomDistance=65;
   setAvailable(!!grid);
   viewer.scene.globe.baseColor=C.Color.fromCssColorString('#dbe5da');
   viewer.scene.backgroundColor=C.Color.fromCssColorString('#dce7dd');
   viewer.scene.globe.depthTestAgainstTerrain=false;
   const initial=current.current;
   look(viewer,initial.center,initial.zoom,47);
   viewer.screenSpaceEventHandler.setInputAction((event:{position:import('cesium').Cartesian2})=>{
    if(current.current.water)return;
    const hits=current.current.spot?viewer.scene.drillPick(event.position,6):[];
    const picked=hits.find(hit=>hit.id?.id?.startsWith('cad-reference:')&&hit.id.name==='canal')??hits[0]??viewer.scene.pick(event.position);
    const id=picked?.id?.id as string|undefined;
    if(id?.startsWith('cad-reference:'))current.current.onCad(id.slice(14).replace(/:(line|surface|band|label):[0-9]+$/,''));
    if(id?.startsWith('farm-object:'))current.current.onSelect(id.slice('farm-object:'.length).split(':')[0]);
   },C.ScreenSpaceEventType.LEFT_CLICK);
   viewer.scene.renderError.addEventListener(()=>{
    if(!disposed){setPhase('failed');setNote('当前设备无法绘制三维，请切回二维地图。');}
   });
   setPhase('ready');setNote(grid?'':'地形文件未能载入 · 当前为参考椭球');
   viewer.scene.requestRender();
  })().catch(()=>{if(!disposed){setPhase('failed');setNote('三维加载失败，请使用二维地图。');}});
  return()=>{disposed=true;const viewer=viewerRef.current;viewerRef.current=null;engineRef.current=null;if(viewer&&!viewer.isDestroyed())viewer.destroy();};
 },[]);

 // Use the same source object IDs as the 2D workbench; these layers are visualizations, not verified elevation.
 useEffect(()=>{
  const C=engineRef.current,viewer=viewerRef.current;if(!C||!viewer||phase!=='ready')return;
  viewer.entities.removeAll();
  if(props.water){viewer.scene.requestRender();return;}
  const detail=!!props.spot;
  const labels=new Set<string>();
  const ponds=new Map<string,number>();
  const shapeKey=(geometry:Geometry|null)=>extentOf(geometry)?.map(n=>n.toFixed(8)).join(',');
  for(const item of props.items){
   if(item.kind!=='pond')continue;
   const key=shapeKey(item.geometry);if(key)ponds.set(key,(ponds.get(key)??0)+1);
  }
  const label=(id:string,xy:number[],text:string,background:string,limit:number)=>{
   const key=xy.map(v=>v.toFixed(6)).join('/');
   if(labels.has(key))return;
   labels.add(key);
   viewer.entities.add({id:id+':label:0',position:C.Cartesian3.fromDegrees(xy[0],xy[1]),label:{
    text,font:'bold 14px sans-serif',showBackground:true,backgroundColor:C.Color.fromCssColorString(background),
    backgroundPadding:new C.Cartesian2(7,4),fillColor:C.Color.WHITE,disableDepthTestDistance:Infinity,
    heightReference:C.HeightReference.CLAMP_TO_GROUND,distanceDisplayCondition:new C.DistanceDisplayCondition(0,limit)
   }});
  }
  const draw=(id:string,name:string,geometry:Geometry|null,kind:string,selected:boolean,cad=false,meta?:CadItem['properties'])=>{
   const p=paths(geometry),color=selected?C.Color.YELLOW:cad?C.Color.fromCssColorString(kind==='canal'?'#4cc7f1':kind==='road'?'#f1bf6c':'#d9efad'):kind==='pond'?C.Color.fromCssColorString('#2c86cf'):kind==='channel'?C.Color.fromCssColorString('#428bc6'):C.Color.fromCssColorString('#e1ef92');
   const canal=detail&&kind==='canal',pond=detail&&kind==='pond',field=detail&&kind==='field';
   const width=canal&&meta?canalWidth(meta.layer_name):null;
   const lineColor=selected?C.Color.YELLOW:canal?C.Color.fromCssColorString('#5deaff'):pond?C.Color.fromCssColorString('#c0fffb'):field?C.Color.fromCssColorString('#ffe3a0'):!cad&&kind==='field'?C.Color.fromCssColorString('#ffffdd'):color;
   for(let i=0;i<p.length;i++){
    const path=p[i];if(!validPath(path))continue;
    const coords=C.Cartesian3.fromDegreesArray(path.flatMap(x=>[x[0],x[1]]));
    if(path.length>=3&&(geometry?.type==='Polygon'||geometry?.type==='MultiPolygon')&&i===0){
     viewer.entities.add({id:id+':surface:'+i,name,polygon:{hierarchy:coords,material:selected?color.withAlpha(.36):pond?C.Color.fromCssColorString('#007e99af'):field?C.Color.fromCssColorString('#95bd463d'):color.withAlpha(cad ? .04 : .17)}});
    }
    if(i===0&&(pond||field)&&geometry?.type==='Polygon'){
     const [x,y,span]=new Polygon(geometry.coordinates as number[][][]).getInteriorPoint().getCoordinates();
     const pondText=(ponds.get(shapeKey(geometry)??'')??0)>1?'塘口 · 重叠待核':name.replace('ABCDEFD区','A 区').replace('新屋湾毛家湾','新屋湾').replace('塘口','塘 ');
     if(pond||span>.00055)label(id,[x,y],pond?pondText:/农田\d+$/.test(name)?'田 '+name.split('农田').pop():name,pond?'#005769ed':'#233923cb',pond?1100:630);
    }
    if(canal&&width&&geometry?.type==='LineString'&&coords.length>=2){
     viewer.entities.add({id:id+':band:'+i,name:'canal',corridor:{positions:coords,width,cornerType:C.CornerType.BEVELED,
      material:C.Color.fromCssColorString(selected?'#fff464':'#009cca'),zIndex:3}});
     if(meta&&width>=3&&meta.measure_value>170&&props.spot?.index===1){
      const a=path[Math.floor((path.length-1)/2)],b=path[Math.ceil((path.length-1)/2)];
      label(id,[(a[0]+b[0])/2,(a[1]+b[1])/2],(meta.layer_name.includes('环行')?'环沟 ':'生态渠 ')+width+' m','#043e59ed',800);
     }
    }
    const outlined=field||pond||canal;
    const material=canal&&!width?new C.PolylineDashMaterialProperty({color:lineColor,dashLength:12}):
     outlined?new C.PolylineOutlineMaterialProperty({color:lineColor,outlineColor:C.Color.fromCssColorString(field?'#634a27':'#003d59'),outlineWidth:1.25}):lineColor;
    if(path.length>=2)viewer.entities.add({id:id+':line:'+i,name,polyline:{positions:coords,width:selected?5:canal?width?3.4:2.5:pond?4.4:field?3.4:cad?1.15:2.25,material,clampToGround:true,zIndex:canal?6:pond?2:1}});
    if(path.length===1&&!cad)viewer.entities.add({id:id+':point:'+i,name,position:coords[0],point:{pixelSize:selected?13:9,color,outlineColor:C.Color.WHITE,outlineWidth:1,heightReference:C.HeightReference.CLAMP_TO_GROUND}});
   }
  };
  for(const item of props.items){
   if(props.visibility[item.kind]===false&&! (props.selectedId===item.id))continue;
   if(item.kind==='mobile'&&!item.geometry)continue;
   draw('farm-object:'+item.id,item.name,item.geometry,item.kind,props.selectedId===item.id);
  }
  for(const feature of props.cadFeatures){
   const cat=feature.properties.category;
   if(props.cadVisibility[cat]===false)continue;
   draw('cad-reference:'+String(feature.id??''),cat,feature.geometry,cat,props.cadSelectedId===feature.id,true,feature.properties);
  }
  viewer.scene.requestRender();
 },[phase,props.items,props.cadFeatures,props.selectedId,props.visibility,props.cadVisibility,props.cadSelectedId,props.spot,!!props.water]);

 useEffect(()=>{
  const C=engineRef.current,viewer=viewerRef.current;if(!C||!viewer||phase!=='ready')return;
  viewer.imageryLayers.removeAll(true);
  let finished=false;
  const addPhoto=async()=>{
   if(!props.photo)return;
   const photo=await C.SingleTileImageryProvider.fromUrl(props.photo.url,{rectangle:C.Rectangle.fromDegrees(...props.photo.extent)});
   if(!finished){viewer.imageryLayers.addImageryProvider(photo);viewer.scene.requestRender();}
  };
  if(!validBrowserKey(process.env.NEXT_PUBLIC_TIANDITU_KEY??'')){
   let disposed=false;
   const rect=C.Rectangle.fromDegrees(...imageBounds);
   // Cesium stretches its lowest imagery layer across the globe. Keep the sample bounded.
   const blank=document.createElement('canvas');blank.width=blank.height=2;
   const ctx=blank.getContext('2d')!;ctx.fillStyle='#dce5dc';ctx.fillRect(0,0,2,2);
   void Promise.all([C.SingleTileImageryProvider.fromUrl(blank.toDataURL()),C.SingleTileImageryProvider.fromUrl(props.basemap==='satellite'?imagery:relief,{rectangle:rect})]).then(([base,provider])=>{
    if(!disposed){viewer.imageryLayers.addImageryProvider(base);viewer.imageryLayers.addImageryProvider(provider);viewer.scene.requestRender();return addPhoto();}
   }).catch(()=>{if(!disposed)setNote('底图无法读取，请检查本地资源');});
   return ()=>{disposed=true;finished=true;};
  }
  const key=process.env.NEXT_PUBLIC_TIANDITU_KEY!;
  const add=(layer:'img'|'vec'|'cia'|'cva')=>{
   const provider=new C.UrlTemplateImageryProvider({
    url:tiandituWmtsUrls(layer,key)[0],tilingScheme:new C.WebMercatorTilingScheme(),
    maximumLevel:18,credit:'天地图 © 国家地理信息公共服务平台'
   });
   viewer.imageryLayers.addImageryProvider(provider);
  };
  add(props.basemap==='satellite'?'img':'vec');
  if(props.annotationsVisible)add(props.basemap==='satellite'?'cia':'cva');
  viewer.scene.requestRender();
  void addPhoto().catch(()=>{if(!finished)setNote('正射图读取失败');});
  return ()=>{finished=true;};
 },[phase,props.basemap,props.annotationsVisible,props.photo]);

 // Selection changes in the existing directory should focus the same 3D object, without opening a second details system.
 useEffect(()=>{
  const C=engineRef.current,viewer=viewerRef.current;if(!C||!viewer||phase!=='ready')return;
  const focused=props.selectedId?props.items.filter(i=>i.id===props.selectedId):props.items.filter(i=>props.regionObjectIds.includes(i.id));
  if(!focused.length||props.linked)return;
  const bounds=focused.map(i=>extentOf(i.geometry)).filter((e):e is [number,number,number,number]=>e!==null);
  if(!bounds.length){setNote('该对象或片区尚无有效地图位置，业务详情仍可查看。');return;}
  const west=Math.min(...bounds.map(e=>e[0])),south=Math.min(...bounds.map(e=>e[1])),east=Math.max(...bounds.map(e=>e[2])),north=Math.max(...bounds.map(e=>e[3]));
  const sphere=C.BoundingSphere.fromPoints([C.Cartesian3.fromDegrees(west,south,0),C.Cartesian3.fromDegrees(east,north,0)]);
  viewer.camera.flyToBoundingSphere(sphere,{duration:.7,offset:new C.HeadingPitchRange(0,C.Math.toRadians(-58),Math.max(sphere.radius*3.5,350))});
 },[phase,props.selectedId,props.focusVersion,props.items,props.regionObjectIds.join(',')]);


 useEffect(()=>{
  const v=viewerRef.current;if(!v||phase!=='ready')return;
  v.scene.verticalExaggeration=available?factor:1;
  v.scene.verticalExaggerationRelativeHeight=16;
  v.scene.requestRender();
 },[phase,available,factor]);
 useEffect(()=>{
  const v=viewerRef.current;if(!v||phase!=='ready')return;
  const ref=props.linked??current.current;
  if(!props.linked&&resetCounter===0&&current.current.selectedId&&angle===47)return;
  const spot=props.spot&&spots[props.spot.index];
  if(props.water&&!props.linked)look(v,props.water.state.focus.center,props.water.state.focus.zoom,angle);
  else if(spot&&!props.linked)look(v,[...spot.center],spot.zoom,angle);
  else look(v,ref.center,ref.zoom,angle);
 },[phase,props.linked,angle,resetCounter,props.spot,props.water?.state.focus]);
 useEffect(()=>{setFactor(props.spot||props.water?1:4);},[!!props.spot,!!props.water]);
 const pin=props.pins?.active;
 useEffect(()=>{
  if(phase==='ready'&&pin?.xy&&!props.linked)look(viewerRef.current,pin.xy,props.spot?18:17,angle);
 },[phase,pin?.id]);
 useEffect(()=>{
  const C=engineRef.current,viewer=viewerRef.current;if(!C||!viewer||phase!=='ready'||props.homeVersion===0||props.linked)return;
  const bounds=props.items.map(i=>extentOf(i.geometry)).filter((e):e is [number,number,number,number]=>e!==null);
  if(!bounds.length)return;
  const west=Math.min(...bounds.map(e=>e[0])),south=Math.min(...bounds.map(e=>e[1])),east=Math.max(...bounds.map(e=>e[2])),north=Math.max(...bounds.map(e=>e[3]));
  const sphere=C.BoundingSphere.fromPoints([C.Cartesian3.fromDegrees(west,south,16),C.Cartesian3.fromDegrees(east,north,16)]);
  viewer.camera.flyToBoundingSphere(sphere,{duration:.6,offset:new C.HeadingPitchRange(0,C.Math.toRadians(-angle),Math.max(250,sphere.radius*2.35))});
 },[props.homeVersion]);
 return <div className={styles.root} aria-label="三维农业地图" role="application">
  <div ref={host} className={styles.canvas}/>
  {phase==='ready'&&props.water&&<WaterOverlay water={props.water} viewer={viewerRef.current}/>}
  {phase==='ready'&&props.pins&&<Markers viewer={viewerRef.current} pins={props.pins}/>}
  <div className={styles.actions}>
   {available&&<button type="button" title="地表起伏显示倍率" onClick={()=>setFactor(factor===1?4:factor===4?8:1)}>起伏 ×{factor}</button>}
   <button type="button" onClick={()=>setAngle(angle===47?32:angle===32?70:47)}>俯角 {angle}°</button>
   <button type="button" onClick={()=>setResetCounter(n=>n+1)} disabled={phase!=='ready'}>复位视角</button>
   {phase==='failed'&&<button type="button" onClick={props.onFallback}>返回 2D</button>}
  </div>
  <div className={styles.notice} role="status">
   {phase==='loading'?'正在加载 Cesium 三维引擎…':note}
   {phase==='ready'&&available&&<a href="/liangzihu/LICENSE.txt" target="_blank">{props.spot?'图纸叠加 · ':''}三维 · Copernicus GLO-30 · 约 30 m{props.spot&&props.basemap==='satellite'&&!props.photo&&!validBrowserKey(process.env.NEXT_PUBLIC_TIANDITU_KEY??'')?' · 影像 10 m':''} {props.linked?' · 左图联动':''} ↗</a>}
  </div>
 </div>;
}
