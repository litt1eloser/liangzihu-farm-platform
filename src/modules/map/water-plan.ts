import {readFile} from 'node:fs/promises';
import type {Actor} from '../../platform/types';

export type XY=[number,number];
type RecordInfo={
 id:string;kind:string;name:string;note:string;anchor:XY;
 quantity?:number;pond?:string;route?:XY[];areaMu?:number;platformMu?:number;
};
type Geometry={type:'Point';coordinates:XY}|{type:'LineString';coordinates:XY[]}|{type:'Polygon';coordinates:XY[][]};
export type Plan={features:{properties:RecordInfo;geometry:Geometry}[];metadata:{centers:XY[]}};

function point(p:unknown):p is XY {
 return Array.isArray(p)&&p.length===2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
}
function line(points:unknown):points is XY[]{
 return Array.isArray(points)&&points.length>=2&&points.every(point);
}
function validGeometry(g:Geometry){
 if(g?.type==='Point')return point(g.coordinates);
 if(g?.type==='LineString')return line(g.coordinates);
 if(g?.type!=='Polygon'||!Array.isArray(g.coordinates)||g.coordinates.length!==1)return false;
 const ring=g.coordinates[0];
 return line(ring)&&ring.length>=4&&ring[0][0]===ring.at(-1)![0]&&ring[0][1]===ring.at(-1)![1];
}

// Only return the fields used by the map. The source may include file names and internal notes.
export function parseWaterPlan(raw:string):Plan|undefined {
 const data=JSON.parse(raw);
 const centers=data?.metadata?.centers;
 if(data?.type!=='FeatureCollection'||!Array.isArray(centers)||centers.length!==4||!centers.every(point)||
    !Array.isArray(data.features)||!data.features.length)return;
 const features:Plan['features']=[];
 const ids=new Set<string>();
 for(const row of data.features){
  if(!row?.properties||!validGeometry(row.geometry))return;
  const {id,kind,name,note,anchor,quantity,pond,route,areaMu,platformMu}=row.properties;
  if(typeof id!=='string'||!id||ids.has(id)||typeof name!=='string'||typeof kind!=='string'||
     typeof note!=='string'||!point(anchor)||(pond!=null&&typeof pond!=='string')||
     (route!=null&&!line(route))||[quantity,areaMu,platformMu].some(n=>n!=null&&(!Number.isFinite(n)||n<0)))return;
  ids.add(id);
  const {type,coordinates}=row.geometry;
  features.push({geometry:{type,coordinates},properties:{id,kind,name,note,anchor,quantity,pond,route,areaMu,platformMu}});
 }
 const ponds=new Set(features.filter(f=>f.properties.kind==='pond').map(f=>f.properties.id));
 if(features.some(({properties:p})=>p.pond!=null&&!ponds.has(p.pond)))return;
 return {features,metadata:{centers}};
}

export async function readWaterPlan(role:Actor['role'],items:{id:string;kind:string}[]){
 const farmId=process.env.TONGTIEHAI_PLAN_FARM_ID;
 if(!farmId||(role!=='admin'&&role!=='owner')||!items.some(o=>o.kind==='farm'&&o.id===farmId))return;
 try{
  const plan=parseWaterPlan(await readFile('.local/tongtiehai.geojson','utf8'));
  if(plan)return plan;
 }catch(e){
  if((e as NodeJS.ErrnoException).code==='ENOENT')return;
 }
 console.warn('补水图层未能读取，请核对私有图层格式与访问权限。');
}
