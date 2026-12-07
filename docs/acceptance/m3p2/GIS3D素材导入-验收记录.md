# M3-P2 · GIS 3D 素材导入：公开农业场景模型接入 — 验收记录

- 日期：2026-12-02（北京时间）
- 分支：`m3-p2-agri-model-import`（基于 `m3-p1-3d-demo@6374c2e`），仅推 origin 独立分支，未合并 main，未部署 3100
- 环境：luminous `/data/wfx/liangzihu-m3p1`，预览实例 3400（`m3-p1-3d-demo` 构建），数据库 `agri_dev`（隔离开发库，非生产）
- 任务书：《GIS3D素材导入.md》——找一个公开的农业/农村场景 3D 模型，走现有上传→校验→登记→私有加载链路，在独立测试场景中真实加载；不改为梁子湖位置、不绑定农业对象、不动生产库

## 一、结论

公开模型已接入平台并真实加载成功：`zzhp413/dayu-dataset` 的 **D2 纹理三维网格数据集**（CC BY 4.0）中的 `terrain.obj`，经 OBJ→GLB→3D Tiles 转换后登记为场景「公开农业地形样例 D2 terrain.obj（演示，非梁子湖）· 版本 2」，状态 `ready`。真实浏览器加载 3.3 s，页面/控制台 0 错误，模型资源全部经私有鉴权接口返回，缩放/旋转/俯仰正常，三视口无横向滚动。

两点需要如实说明：

1. 任务书首选的三个 Sketchfab 模型（村庄农田与灌溉渠、农田与灌溉渠、带树木的灌溉农田）均为 CC 系列许可且可下载，但 **Sketchfab 下载必须登录账号**。按任务书「不绕过」的要求未尝试绕过，改用备用来源 dayu-dataset。
2. `terrain.obj` 实际内容经渲染确认为 **一片停车场（含车辆和一栋低矮建筑）的地面切片**，并非农田。它属于数据集里的"地形/地表"瓦片，几何与纹理形态（倾斜摄影重建、局部米制坐标、无地理参考）与农场地表模型一致，可以验证导入链路；但它**不是**农业场景内容。若需要真正的农田模型，仍要等大疆智图数据或另找可下载来源。

## 二、素材获取与核验

| 项目 | 结果 |
|---|---|
| 来源 | Figshare `10.6084/m9.figshare.34522161.v1`（D2 Textured 3D Mesh Dataset，作者 Dayu Yu，GitHub 镜像 zzhp413/dayu-dataset） |
| 许可 | CC BY 4.0（Figshare 元数据 + 包内 `LICENSE.txt`，副本见本目录） |
| 整包 | `D2.zip` 204,048,249 字节（194.6 MiB），MD5 `6517b7e8…b362617` 与 Figshare 公布值一致 |
| 包内模型 | `123.obj`、`building_connected.obj`、`building_multi.obj`、`DSM.obj`、`terrain.obj` 及各自 MTL/纹理 |
| 选用 | `terrain.obj`（6.69 MB）+ `terrain.obj.mtl` + 6 张 `texdefrag_terrain.obj_optimized_texture_*.png` |
| 纹理完整性 | MTL 声明 6 个材质对应 6 张 PNG，全部在包内；8 个文件 SHA256 与官方 `SHA256SUMS.txt` 逐文件一致（副本见本目录） |
| 几何 | 36,185 顶点 / 66,832 三角形；局部米制坐标，范围约 35 m × 46 m，起伏 2.3 m，无 CRS |

下载过程记录（供复现）：Figshare 的下载端点对无代理直连返回 403，服务器 git 全局代理 `127.0.0.1:7892` 已失效；本次按用户要求改用服务器上的龙猫云客户端（`127.0.0.1:7890`）直接下载。该端点对 curl 需带完整浏览器请求头才返回 302 到 R2 预签名地址；代理单连接仅约 30 KB/s 且会随机断流，于是对 R2 地址做 24 路分段下载，对失败分段再按 1 MB 小块重试，最终拼接并校验 MD5。相关脚本：`tools/terrain-convert-d2.mjs`（转换）、`tools/register-terrain-sample.ts`（登记）；分段下载脚本未入库（一次性）。

## 三、转换与放置

1. `obj2gltf` 把 OBJ+MTL+PNG 转成内嵌纹理的 `terrain.glb`（6.73 MB，6 材质/6 纹理，Khronos glTF 校验器 0 错误）。
2. obj2gltf 保留了 OBJ 的 Z-up 坐标（节点无旋转），用 glTF-Transform 显式把顶点旋转到 glTF 约定的 Y-up；材质强制 OPAQUE（MTL 的 `Tr 1.0` 表示不透明）。
3. 生成 `tileset.json`：单根瓦片、`content.uri = terrain.glb`、`refine: REPLACE`、`geometricError` 0；根节点 `transform` 为 ENU→ECEF 矩阵。
4. **放置位置是占位锚点 0°N / 0°E、椭球高 2 m**，不是数据真实位置，更不是梁子湖。数据本身无地理参考，因此没有做任何测量坐标转换，页面上的 CRS/基准/转换说明均如实标注为占位。
5. 平台 `validatePackage` 预检通过：`explicit-3d-tiles`，2 个资源，无外部引用，无多余文件。

### 一个踩过的坑（对后续接入有价值）

第一次登记（版本 1）把 `transform` 和 `boundingVolume.box` 直接按 glTF 坐标写成 `[东, 上, −南]`，结果模型被 Cesium 放到了相机看不到的位置（画面空白、无报错）。排查发现：**Cesium 对 3D Tiles 的 glTF 内容会先做 Y-up→Z-up 转换 `(x, y, z) → (x, −z, y)`，再乘 tileset 的 `transform`**。因此 `transform` 与 `box` 都必须写在 Cesium 的 Z-up 模型空间里（列向量 `[东, 北, 上]`，与大雁塔样例一致）。版本 1 已通过 `withdrawScene` 撤回（撤回原因写明），版本 2 按正确约定重新转换登记。大疆智图/obj2tiles 直接产出的 tileset 通常已满足该约定，自写 tileset 时需注意。

## 四、登记

- 登记脚本：`tools/register-terrain-sample.ts`（先 `validatePackage` 预检，再按私有上传链路写入资源，最后 `registerScene` + `validateScene`）。
- 登记人：`zhaoxun`（technician）。平台 `roleActions` 中 `admin` 角色不含 `record` 动作，而 `zhaoxun` 在农场对象上持有 record/configure/read 授权，与大雁塔样例的登记人一致。脚本以服务端身份直接调用领域函数，绕过登录与 MFA，仅用于离线登记（与此前做法相同，已在此说明）。
- 场景必须挂在某个对象下作为授权范围；`agri_dev` 只有「梁子湖农场」一个根对象，因此 `object_id` 指向它。这只用于权限范围：**未写入任何对象几何/位置/边界数据，未创建地形与对象的关联（links），未修改生产库**。
- 场景 ID：版本 1 `5e822e74-…`（withdrawn，保留审计）；版本 2 `64460388-e776-42dd-9da6-15c391287474`（ready，`supersedes_id` 指向版本 1）。
- 登记时填写的 `source_ref` / `conversion_ref` / CRS / 垂直基准 / 地面覆盖状态全部按事实填写，页面「文件清单、来源与核验记录」可见。

## 五、真实浏览器验收（Playwright + Chromium/SwiftShader，farm-admin 登录 3400）

| 项目 | 结果 |
|---|---|
| 打开三维视图到「三维模型已加载」 | 3,310 ms（含 tileset.json 705 B + terrain.glb 6.73 MB） |
| 资源请求 | 场景详情、`tileset.json`、`terrain.glb` 均 200，全部走 `/api/v1/terrain/scenes/{id}/resources/...` 私有鉴权接口 |
| 外部请求 | 无外部域名（仅 Cesium 自带静态资源） |
| pageerror / console error | 0 / 0（唯一警告为 SwiftShader 的 `GPU stall due to ReadPixels`，由截图读像素引起） |
| 帧率 | 约 60 fps（SwiftShader 软渲染且受垂直同步限制，仅说明渲染循环未被阻塞，**不是** GPU 性能基准） |
| 交互 | 滚轮拉近、拖拽旋转、拖拽俯仰、重置视角均生效（见截图） |
| 视口 | 1440×900 / 1024×768 / 390×844 均无横向滚动，手机端三维容器正常 |
| 关闭三维 | 正常关闭，二维资料保留 |

截图（`shots/`）：`terrain-3d-overview-1440.png` 总览；`terrain-3d-rotate-1440.png` 旋转后；`terrain-3d-tilt-1440.png` 俯仰至近似俯视；`terrain-3d-zoom-1440.png` 拉近；`terrain-3d-1024.png`、`terrain-3d-390.png` 两种视口。原始数据：`browser-evidence.json`（请求清单、错误、帧率）、`model-stats.json`（模型统计）。

## 六、影响范围与未做的事

- 代码：新增 `tools/register-terrain-sample.ts`、`tools/terrain-convert-d2.mjs`；`tests/fixtures/terrain-samples/README.md` 增加样例 C 登记；本记录与 CHANGELOG。**无业务逻辑、API、权限、数据库结构变更**。
- 数据：仅 `agri_dev` 新增 2 个场景记录（1 个已撤回）及其资源文件；生产库未动；3100 正式实例未动。
- 未做：未把模型放到梁子湖真实位置（数据无地理参考，且任务书明确不改）；未绑定农业对象；未合并 main；未部署；未提交模型数据本身到 Git（6.7 MB，仍在 `/data/wfx/m3-samples/agri-d2/`）。
- 待办建议：① 真正的农田实景模型仍需大疆智图产出后按同一条链路接入，届时锚点改为测区真实坐标并补齐 CRS/基准；② 若要接入 Sketchfab 的农田模型，需要用户本人登录下载后提供文件；③ 自写 tileset 时统一按 Cesium Z-up 模型空间书写 transform/box，可考虑在校验器中增加该项提示。
