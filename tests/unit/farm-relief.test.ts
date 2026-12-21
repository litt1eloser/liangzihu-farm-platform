import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {bounds,displayGrid,height} from '../../src/modules/map/relief';
import {hardwareRows} from '../../src/modules/map/hardware';

const z:number[]=JSON.parse(readFileSync('public/liangzihu/height.json','utf8'));
test('GLO-30 样区坐标、行方向与原格网对齐，区外不提供高度',()=>{
 assert.equal(z.length,161*141);
 for(let i=0;i<z.length;i++){
  const h=height(z,bounds[0]+(i%161)/3600,bounds[3]-Math.floor(i/161)/3600);
  assert(h!==null&&Math.abs(h-z[i])<1e-6);
 }
 assert.equal(height(z,114,30),null);
});
test('平滑仅影响显示，受限插值不引入局部尖峰',()=>{
 const original=z.slice(),grid=displayGrid(z);
 assert.deepEqual(z,original);
 for(let y=0;y<140;y+=2)for(let x=0;x<160;x+=2){
  const k=y*161+x,a=[grid[k],grid[k+1],grid[k+161],grid[k+162]];
  const h=height(grid,bounds[0]+(x+.5)/3600,bounds[3]-(y+.5)/3600)!;
  assert(h>=Math.min(...a)&&h<=Math.max(...a));
 }
});
test('设备仅限可见对象，闸门不重复，缺坐标不落点，监控通道不冒充实物',()=>{
 const row={id:'a',name:'通道',object_id:'field',kind:'camera_channel',geometry:{type:'Point',coordinates:[114.6,30.26]},verified:false};
 const result=hardwareRows([row,{...row,id:'b',geometry:null,verified:true},{...row,id:'c',object_id:'other'},{...row,id:'g'}],new Set(['field']),new Set(['g']));
 assert.equal(result.length,2);assert.equal(result[0].kind,'监控通道');assert.deepEqual(result[0].xy,[114.6,30.26]);assert.equal(result[0].verified,false);
 assert.equal(result[1].xy,null);assert.equal(result[1].verified,false);
});
