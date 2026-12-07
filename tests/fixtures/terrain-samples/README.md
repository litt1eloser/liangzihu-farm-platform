# M3-P0 公开 3D Tiles 测试样例登记

本目录只登记样例来源与许可；样例数据体积较大，**不纳入 Git 分发**，验收环境通过 `M3_SAMPLES_DIR` 环境变量指向本地样例目录（默认仓库根下 `.m3-samples/`，该目录已忽略）。

样例均为公开测试模型，**不是梁子湖实景、不与任何农场对象绑定**，仅用于验证三维管线能否加载真实世界规模的 3D Tiles 包。

## 样例 A：离散 LOD 龙（dragon）

- 来源：CesiumGS/3d-tiles-samples 仓库 `1.0/TilesetWithDiscreteLOD/`
  - https://github.com/CesiumGS/3d-tiles-samples/tree/main/1.0/TilesetWithDiscreteLOD
- 内容：斯坦福龙（Stanford Dragon）网格的三级抽稀，根/子/孙瓦片按屏幕空间误差逐级替换，用于验证离散 LOD 切换。
- 许可：该目录 README 标注 [CC0](https://creativecommons.org/share-your-work/public-domain/cc0/)（公共领域）。
- 文件清单（4 个，约 4.6 MB）：`tileset.json`、`dragon_low.b3dm`、`dragon_medium.b3dm`、`dragon_high.b3dm`。
- 放置位置：`$M3_SAMPLES_DIR/dragon/`。

## 样例 B：obj2tiles 多层瓦片（obj2tiles）

- 来源：bertt/cesium_3dtiles_samples 仓库 `samples/obj2tiles/`
  - https://github.com/bertt/cesium_3dtiles_samples/tree/master/samples/obj2tiles
- 内容：由 obj2tiles 工具从 OBJ 模型转换的多层 3D Tiles（LOD-0/1/2 共 45 个 b3dm），用于验证多瓦片树的逐级请求与缓存。
- 许可：仓库 `master/LICENSE` 为 MIT License。
- 文件清单（46 个，约 32 MB）：根 `tileset.json` + `LOD-0/`、`LOD-1/`、`LOD-2/` 下 45 个 `.b3dm`。
- 放置位置：`$M3_SAMPLES_DIR/obj2tiles/`。

## 样例 C：D2 纹理网格的 terrain 切片（agri-d2，M3-P2）

- 来源：Figshare [10.6084/m9.figshare.34522161.v1](https://figshare.com/articles/dataset/D2_Textured_3D_Mesh_Dataset/34522161)（D2 Textured 3D Mesh Dataset，作者 Dayu Yu；GitHub 镜像 [zzhp413/dayu-dataset](https://github.com/zzhp413/dayu-dataset)）。
- 内容：倾斜摄影重建的带纹理网格，取其中的 `d2/terrain.obj`（+ `.mtl` + 6 张 PNG 纹理），36,185 顶点 / 66,832 三角形，约 35 m × 46 m。实际为停车场地表切片，用于验证“公开 OBJ 模型 → 3D Tiles → 平台私有加载”链路，**不是农田，不是梁子湖实景**。
- 许可：[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)，使用时需署名作者 Dayu Yu 并注明来源。
- 核验：整包 `D2.zip` MD5 与 Figshare 公布值一致；8 个文件 SHA256 与官方 `SHA256SUMS.txt` 一致（副本见 `docs/acceptance/m3p2/`）。
- 转换与放置：`tools/terrain-convert-d2.mjs`（obj2gltf → GLB，顶点转 Y-up，tileset 按 Cesium Z-up 模型空间写 ENU→ECEF）；放置在**占位锚点 0°N/0°E、椭球高 2 m**，非真实位置。
- 放置位置：原始数据 `/data/wfx/m3-samples/agri-d2/download/D2.zip`，解包 `src/`，转换产物 `build/`（`tileset.json` + `terrain.glb`，约 6.7 MB）。数据不进 Git。
- 登记：`tools/register-terrain-sample.ts`，详细记录见 `docs/acceptance/m3p2/GIS3D素材导入-验收记录.md`。

## 使用方式

```bash
M3_SAMPLES_DIR=/data/wfx/m3-samples node --env-file=.env.test.local --import tsx --test tests/acceptance/m3-p0-terrain-samples-browser.test.ts
```

测试会把样例按私有上传链路（上传→组装→注册场景→校验）写入随机测试 schema，再经 `/api/v1/terrain/scenes/{id}/resources/...` 私有鉴权接口在真实浏览器（SwiftShader WebGL）中加载，验证 LOD、资源释放、三视口布局与「重置视角」。
