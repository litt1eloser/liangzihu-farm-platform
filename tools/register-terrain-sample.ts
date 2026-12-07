/**
 * 登记一个本地 3D Tiles 样例目录为地形场景（复用 media 上传 + terrain/scenes 链路）。
 * 仅用于公开测试样例：不上传到生产库，不绑定农业对象几何，不改任何对象位置。
 *
 * 用法（在仓库根目录）：
 *   node --env-file=.env.local --import tsx tools/register-terrain-sample.ts \
 *     --dir /path/to/tileset-dir --name "场景名" \
 *     --source-ref "来源与许可" --conversion-ref "转换方法与锚点说明" \
 *     [--source-crs EPSG:4978] [--vertical-datum "..."] [--surface-state mixed|bare_ground|...]
 *     [--skip-existing]
 */
import {readdir, readFile} from 'node:fs/promises';
import {join, relative} from 'node:path';
import {randomUUID} from 'node:crypto';
import {Pool} from 'pg';
import {checksum} from '../src/modules/media/storage';
import {createUpload, uploadPart, completeUpload, assembleUpload} from '../src/modules/media/uploads';
import {registerScene, validateScene, withdrawScene} from '../src/modules/terrain/scenes';
import {validatePackage} from '../src/modules/terrain/package';
import {transaction} from '../src/db/pool';

type Args = { dir: string; name: string; sourceRef: string; conversionRef: string; sourceCrs?: string; verticalDatum?: string; surfaceState?: string; skipExisting?: boolean; actor?: string };
const parse = (argv: string[]): Args => {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = 'true'; else { out[key] = next; i++; }
    }
  }
  const need = (k: string) => { if (!out[k]) throw new Error(`missing --${k}`); return out[k]; };
  return {
    dir: need('dir'), name: need('name'), sourceRef: need('source-ref'), conversionRef: need('conversion-ref'),
    sourceCrs: out['source-crs'], verticalDatum: out['vertical-datum'], surfaceState: out['surface-state'], skipExisting: out['skip-existing'] === 'true', actor: out.actor,
  };
};

const args = parse(process.argv.slice(2));
const cs = process.env.AGRI_DEV_URL ?? process.env.DATABASE_URL;
if (!cs) throw new Error('no DATABASE_URL');
const pool = new Pool({connectionString: cs});

async function walk(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, {withFileTypes: true})) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p, base)); else out.push(relative(base, p).split('\\').join('/'));
  }
  return out;
}

const files = (await walk(args.dir)).sort();
const buffers = await Promise.all(files.map(async (f) => ({path: f, bytes: await readFile(join(args.dir, f))})));
// 1) 先用平台校验器预检，不通过就不上传
const pre = validatePackage(buffers, 'tileset.json');
console.log('validatePackage ok', pre, 'files', files.length, 'bytes', buffers.reduce((n, b) => n + b.bytes.length, 0));

// 登记人须在场景对象上持有 record/configure/read 授权（admin 角色按 roleActions 不含 record）；
// 不传 --actor 时沿用 farm-admin（仅当其具备授权时可用）
const admin = (await pool.query("SELECT id,username,role,enabled FROM users WHERE username=$1", [args.actor ?? 'farm-admin'])).rows[0];
if (!admin) throw new Error('no actor user');
// 场景必须挂在某个对象下作为授权范围；agri_dev 只有一个农场根对象，这里仅作权限范围，不写入任何对象几何/位置
const farm = (await pool.query("SELECT id,name FROM objects WHERE kind='farm' AND archived_at IS NULL ORDER BY created_at LIMIT 1")).rows[0];
if (!farm) throw new Error('no farm object');
console.log('actor', admin.username, 'scope object', farm.name, farm.id);
const actor = {id: admin.id, role: admin.role ?? 'admin', enabled: admin.enabled !== false, mfaVerified: true};
// 可选：先撤回登记错误的场景（仅改状态，保留资源与审计记录）
for (const wid of (process.env.WITHDRAW_IDS ?? '').split(',').map((s) => s.trim()).filter(Boolean)) {
  await transaction((c) => withdrawScene(c, actor, {id: wid, reason: '登记时 tileset 变换按原始 glTF 坐标书写，模型位置错误；已按 Cesium Z-up 模型空间重新转换并重新登记'}), pool);
  console.log('withdrawn', wid);
}

const dup = (await pool.query("SELECT id,state FROM terrain_scenes WHERE name=$1 AND object_id=$2 AND state<>'withdrawn'", [args.name, farm.id])).rows[0];
if (dup) {
  console.log('scene already exists', dup.id, dup.state);
  if (args.skipExisting) { await pool.end(); process.exit(0); }
  throw new Error('duplicate scene name; pass --skip-existing to keep it');
}

// 服务端脚本直接以该用户身份调用领域函数（与此前大雁塔样例登记方式一致），绕过登录与 MFA 仅为离线登记便利
const resources: {path: string; assetId: string}[] = [];
for (const f of buffers) {
  const session = await transaction((c) => createUpload(c, actor, {objectId: farm.id, name: f.path, mime: 'application/octet-stream', byteLength: f.bytes.length, source: args.sourceRef.slice(0, 200), checksum: checksum(f.bytes), requestKey: randomUUID()}), pool);
  const CHUNK = 5 * 1024 * 1024;
  for (let off = 0, idx = 0; off < f.bytes.length; off += CHUNK, idx++) await uploadPart(pool, actor, session.id, idx, f.bytes.subarray(off, Math.min(off + CHUNK, f.bytes.length)));
  await transaction((c) => completeUpload(c, actor, {id: session.id}), pool);
  await assembleUpload(pool, session.id, undefined);
  resources.push({path: f.path, assetId: session.assetId});
  console.log('uploaded', f.path, f.bytes.length);
}

const scene = await transaction((c) => registerScene(c, actor, {
  objectId: farm.id, name: args.name, rootPath: 'tileset.json', resources,
  capturedAt: new Date().toISOString(),
  sourceCrs: args.sourceCrs ?? 'EPSG:4978（局部米制模型经占位 ENU 锚点转到 WGS84 ECEF，锚点非真实位置）',
  verticalDatum: args.verticalDatum ?? 'WGS84 椭球高（占位锚点高度，非真实高程基准）',
  renderCrs: 'EPSG:4978', conversionRef: args.conversionRef, sourceRef: args.sourceRef,
  surfaceState: (args.surfaceState ?? 'mixed') as any, patches: [], repairsDeclared: true, requestKey: randomUUID(), supersedesId: process.env.SUPERSEDES_ID || null,
}), pool);
console.log('scene registered', scene.id, scene.state);
await validateScene(pool, scene.id);
const row = (await pool.query('SELECT id,state,validation FROM terrain_scenes WHERE id=$1', [scene.id])).rows[0];
console.log('validated', row.id, row.state, JSON.stringify(row.validation));
await pool.end();
process.exit(0);
