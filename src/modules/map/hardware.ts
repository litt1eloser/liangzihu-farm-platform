// Use only current, authorized object bindings. Video channels are not physical cameras.
type Row={id:string;name:string;object_id:string;kind:string;geometry:{type:string;coordinates:unknown}|null;verified:boolean};
export function hardwareRows(rows:Row[],objects:Set<string>,gates:Set<string>){
 return rows.filter(r=>objects.has(r.object_id)&&!gates.has(r.id)).map(r=>{
  const p=r.geometry?.coordinates;
  const xy=r.geometry?.type==='Point'&&Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90?[p[0],p[1]]:null;
  return {id:'device-'+r.id,name:r.name,kind:r.kind==='camera_channel'?'监控通道':r.kind==='gateway'?'网关':'实体设备',
   xy,verified:!!xy&&r.verified===true,source:'设备登记'};
 });
}
