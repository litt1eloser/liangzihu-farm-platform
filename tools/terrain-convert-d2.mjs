#!/usr/bin/env node
/**
 * 把 D2 terrain.obj(+mtl+png) 转成平台可登记的 3D Tiles 包：
 *   1) obj2gltf -> terrain.glb（Z-up OBJ 转 Y-up glTF，纹理内嵌）
 *   2) 读取 GLB 包围盒，生成 tileset.json，用 ENU->ECEF 矩阵把局部坐标放到锚点
 * 锚点是占位位置（默认 0°N/0°E，离椭球面 2 m），不代表数据真实地理位置。
 */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { transformPrimitive } from '@gltf-transform/functions';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

const D = '/data/wfx/m3-samples/agri-d2';
const SRC = resolve(D, 'src/terrain.obj');
const BUILD = resolve(D, 'build');
mkdirSync(BUILD, { recursive: true });
const GLB = resolve(BUILD, 'terrain.glb');

const latDeg = Number(process.env.ANCHOR_LAT ?? 0), lonDeg = Number(process.env.ANCHOR_LON ?? 0), h = Number(process.env.ANCHOR_H ?? 2);
const name = process.env.SCENE_NAME ?? '公开农业地形样例 terrain.obj';

// 1) OBJ -> GLB
execFileSync('npx', ['obj2gltf', '-i', SRC, '-o', GLB, '--up-axis', 'Z'], { cwd: D + '/tools', stdio: 'inherit' });

// 2) 读包围盒 + 材质，强制不透明（MTL 的 Tr 1.0 是“不透明”）
// obj2gltf 保留了 OBJ 的 Z-up 坐标（节点无旋转），这里显式把顶点转到 glTF 约定的 Y-up：
// (x,y,z)_obj -> (x, z, -y)，即 x=东、y=上、z=南
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(GLB);
const R_ZUP2YUP = [1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1];
for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) transformPrimitive(prim, R_ZUP2YUP);
for (const m of doc.getRoot().listMaterials()) { m.setAlphaMode('OPAQUE'); m.setDoubleSided(true); }
await io.write(GLB, doc);
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
for (const prim of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
  const p = prim.getAttribute('POSITION');
  p.getMin([]).forEach((v, i) => { min[i] = Math.min(min[i], v); });
  p.getMax([]).forEach((v, i) => { max[i] = Math.max(max[i], v); });
}
const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
const hx = (max[0] - min[0]) / 2, hy = (max[1] - min[1]) / 2, hz = (max[2] - min[2]) / 2;
const glbBytes = readFileSync(GLB).length;

// 3) ENU -> ECEF（WGS84）
const a = 6378137.0, e2 = 2 * (1 / 298.257223563) - (1 / 298.257223563) ** 2;
const lat = latDeg * Math.PI / 180, lon = lonDeg * Math.PI / 180;
const N = a / Math.sqrt(1 - e2 * Math.sin(lat) ** 2);
const ox = (N + h) * Math.cos(lat) * Math.cos(lon), oy = (N + h) * Math.cos(lat) * Math.sin(lon), oz = (N * (1 - e2) + h) * Math.sin(lat);
const sl = Math.sin(lat), cl = Math.cos(lat), so = Math.sin(lon), co = Math.cos(lon);
// 列向量：East, North, Up
const E = [-so, co, 0], Nn = [-sl * co, -sl * so, cl], U = [cl * co, cl * so, sl];
// Cesium 对 3D Tiles 的 glTF 内容会先做 Y-up→Z-up 转换 (x,y,z)_glTF → (x,−z,y)，再乘 tileset.transform。
// 因此 transform 与 boundingVolume.box 都要写在 Cesium 的 Z-up 模型空间里（X=东、Y=北、Z=上），
// 即列向量取 [East, North, Up]（与大雁塔样例一致）。
const M = [[E[0], Nn[0], U[0], ox], [E[1], Nn[1], U[1], oy], [E[2], Nn[2], U[2], oz], [0, 0, 0, 1]];
const transform = [M[0][0], M[1][0], M[2][0], M[3][0], M[0][1], M[1][1], M[2][1], M[3][1], M[0][2], M[1][2], M[2][2], M[3][2], M[0][3], M[1][3], M[2][3], M[3][3]];
// glTF 空间的中心/半轴 (cx,cy,cz) 换算到 Cesium 空间：(cx, −cz, cy)
const bc = [c[0], -c[2], c[1]], bh = [hx, hz, hy];
const extent = Math.max(hx, hy, hz);
const tileset = {
  asset: { version: '1.0', generator: 'obj2gltf(Z-up→Y-up) + Cesium Z-up 模型空间的 ENU→ECEF 占位锚点；D2 terrain.obj（CC BY 4.0，zzhp413/dayu-dataset / Figshare 10.6084/m9.figshare.34522161.v1）' },
  geometricError: Math.ceil(extent * 4),
  root: {
    boundingVolume: { box: [bc[0], bc[1], bc[2], bh[0], 0, 0, 0, bh[1], 0, 0, 0, bh[2]] },
    transform,
    geometricError: 0,
    refine: 'REPLACE',
    content: { uri: 'terrain.glb' },
  },
};
writeFileSync(resolve(BUILD, 'tileset.json'), JSON.stringify(tileset, null, 1));
const stats = { glbBytes, tilesetBytes: readFileSync(resolve(BUILD, 'tileset.json')).length, min, max, halfExtents: [hx, hy, hz], primitives: doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().length, 0), textures: doc.getRoot().listTextures().length, materials: doc.getRoot().listMaterials().length, triangles: doc.getRoot().listMeshes().reduce((n, m) => n + m.listPrimitives().reduce((k, p) => k + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0), 0), anchor: { latDeg, lonDeg, heightM: h } };
writeFileSync(resolve(D, 'stats.json'), JSON.stringify(stats, null, 2));
console.log(JSON.stringify(stats, null, 2));
