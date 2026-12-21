import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {canalWidth} from '../../src/modules/map/field-detail';

test('仅将括号内有单位的标注作为沟渠图纸宽度',()=>{
 for(const [name,w] of [['新建雨水沟（0.5m)',.5],['生态渠I型（6米）',6],['3-4生产路标注层',null],['2-2新建农渠',null],['环行沟(3.5m)',3.5],['排水沟(0m)',null]] as const)assert.equal(canalWidth(name),w);
});
test('竣工图保持线和面的区别，未标宽的线不补造断面',()=>{
 const {features}=JSON.parse(readFileSync('data/cad-reference/completion-reference.json','utf8'));
 let known=0,unknown=0,area=0;
 for(const f of features){
  if(f.properties.category!=='canal')continue;
  if(f.geometry.type==='Polygon')area++;
  else if(canalWidth(f.properties.layer_name))known++;
  else unknown++;
 }
 assert.deepEqual([known,unknown,area],[56,12,2]);
});
