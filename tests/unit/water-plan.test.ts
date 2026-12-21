import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {parseWaterPlan,readWaterPlan} from '../../src/modules/map/water-plan';

function sample(){
 const xy=[1,2];
 return {type:'FeatureCollection',metadata:{centers:[xy,xy,xy,xy],source:'private'},
  features:[{geometry:{type:'Point',coordinates:xy,extra:'private'},
   properties:{id:'a',name:'样本',note:'测试',anchor:xy,kind:'pond',sourceShape:'private'}}]};
}
test('只公开渲染字段，拒绝损坏的几何、重复编号和无效的视角',()=>{
 const result=parseWaterPlan(JSON.stringify(sample()));
 assert.equal(result?.features.length,1);
 assert(!JSON.stringify(result).includes('private'));
 for(const corrupt of [
  (d:ReturnType<typeof sample>)=>d.features.push(d.features[0]),
  (d:ReturnType<typeof sample>)=>d.metadata.centers.pop(),
  (d:ReturnType<typeof sample>)=>d.features[0].geometry.coordinates=[200,30],
  (d:ReturnType<typeof sample>)=>Object.assign(d.features[0].properties,{route:[[1,2]]}),
  (d:ReturnType<typeof sample>)=>Object.assign(d.features[0].properties,{pond:'missing'})
 ]){
  const data=sample();corrupt(data);assert.equal(parseWaterPlan(JSON.stringify(data)),undefined);
 }
});
test('仅启用配置且有该农场权限的管理员或业主可读，缺图或损坏时隐藏专题',async()=>{
 const old=process.cwd(),temp=await mkdtemp(join(tmpdir(),'plan-'));
 const previous=process.env.TONGTIEHAI_PLAN_FARM_ID;
 const farm=[{id:'test',kind:'farm'}];
 try{
  process.chdir(temp);
  process.env.TONGTIEHAI_PLAN_FARM_ID='test';
  assert.equal(await readWaterPlan('owner',farm),undefined);
  await mkdir('.local');
  await writeFile('.local/tongtiehai.geojson',JSON.stringify(sample()));
  for(const role of ['owner','admin'] as const){
   assert.equal((await readWaterPlan(role,farm))?.features.length,1);
   assert.equal(await readWaterPlan(role,[{id:'other',kind:'farm'}]),undefined);
   assert.equal(await readWaterPlan(role,[{id:'test',kind:'field'}]),undefined);
  }
  for(const role of ['worker','expert','technician','maintainer'] as const)assert.equal(await readWaterPlan(role,farm),undefined);
  delete process.env.TONGTIEHAI_PLAN_FARM_ID;
  assert.equal(await readWaterPlan('owner',farm),undefined);
  process.env.TONGTIEHAI_PLAN_FARM_ID='test';
  await writeFile('.local/tongtiehai.geojson','{');
  assert.equal(await readWaterPlan('owner',farm),undefined);
 }finally{
  process.chdir(old);
  if(previous===undefined)delete process.env.TONGTIEHAI_PLAN_FARM_ID;else process.env.TONGTIEHAI_PLAN_FARM_ID=previous;
  await rm(temp,{recursive:true,force:true});
 }
});
