import {chromium} from 'playwright';
import {writeFileSync, mkdirSync} from 'node:fs';
const SCENE = process.env.SCENE_NAME ?? '公开农业地形样例';
const OUT = process.env.OUT ?? '/data/wfx/m3-samples/agri-d2/shots';
mkdirSync(OUT, {recursive: true});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const run = async () => {
  const b = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']});
  const ctx = await b.newContext({viewport: {width: 1440, height: 900}, deviceScaleFactor: 1, locale: 'zh-CN'});
  const p = await ctx.newPage();
  const errors: string[] = [], warns: string[] = [], reqs: {url: string; status: number; bytes: number}[] = [];
  p.on('pageerror', (e) => errors.push('PAGEERROR ' + e.message.slice(0, 200)));
  p.on('console', (m) => { if (m.type() === 'error') errors.push('CONSOLE ' + m.text().slice(0, 200)); if (m.type() === 'warning') warns.push(m.text().slice(0, 160)); });
  p.on('response', async (r) => { const u = r.url(); if (u.includes('/api/v1/terrain/scenes/')) { let bytes = 0; try { bytes = (await r.body()).length; } catch {} reqs.push({url: u.replace(/^https?:\/\/[^/]+/, ''), status: r.status(), bytes}); } });
  const external = new Set<string>();
  p.on('request', (r) => { const u = new URL(r.url()); if (!['127.0.0.1', 'localhost'].includes(u.hostname)) external.add(u.hostname); });

  const t0 = Date.now();
  await p.goto('http://127.0.0.1:3400/login');
  await p.locator('input[name="username"]').fill(process.env.M3P1_USER ?? '');
  await p.locator('input[name="password"]').fill(process.env.M3P1_PASS ?? '');
  await p.getByRole('button', {name: '登录'}).click();
  await p.waitForURL((u) => !u.pathname.includes('/login'), {timeout: 15000});
  await p.goto('http://127.0.0.1:3400/terrain');
  const all = p.locator('option', {hasText: SCENE});
  await all.first().waitFor({timeout: 60000, state: 'attached'});
  let opt = all.last();
  for (let i = 0; i < await all.count(); i++) { if (((await all.nth(i).textContent()) ?? '').includes('版本2')) opt = all.nth(i); }
  const sceneId = await opt.getAttribute('value');
  await p.selectOption('select', {label: (await opt.textContent())!.trim()});
  await sleep(1200);
  await p.screenshot({path: `${OUT}/terrain-page-1440.png`});

  const tLoad0 = Date.now();
  await p.getByRole('button', {name: '打开三维视图'}).click();
  await p.getByText('三维模型已加载', {exact: true}).waitFor({timeout: 120000});
  const loadMs = Date.now() - tLoad0;
  await sleep(4000);
  // 三维画布在首屏下方：滚入视口后直接对画布元素截图与交互
  const canvas = p.locator('canvas').last();
  await canvas.scrollIntoViewIfNeeded();
  await sleep(1500);
  const shotCanvas = async (name: string) => { await canvas.screenshot({path: `${OUT}/${name}.png`}); await p.screenshot({path: `${OUT}/${name}-page.png`}); };
  await shotCanvas('terrain-3d-overview-1440');

  // 帧率采样（SwiftShader 软渲染，仅作相对参考）
  const fps: number = await p.evaluate('new Promise((res) => { let n = 0; const s = performance.now(); const tick = () => { n++; if (performance.now() - s < 3000) requestAnimationFrame(tick); else res(n / 3); }; requestAnimationFrame(tick); })');

  // 交互：拉近、旋转、倾斜，各截一张
  const box = await canvas.boundingBox();
  const cx = box!.x + box!.width / 2, cy = box!.y + box!.height / 2;
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + 300, cy + 40, {steps: 20}); await p.mouse.up();
  await sleep(2500);
  await shotCanvas('terrain-3d-rotate-1440');
  await p.getByRole('button', {name: '重置视角'}).click(); await sleep(2000);
  await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx, cy - 200, {steps: 20}); await p.mouse.up();
  await sleep(2500);
  await shotCanvas('terrain-3d-tilt-1440');
  await p.getByRole('button', {name: '重置视角'}).click(); await sleep(2000);
  await p.mouse.move(cx, cy);
  for (let i = 0; i < 2; i++) { await p.mouse.wheel(0, -300); await sleep(300); }
  await sleep(2500);
  await shotCanvas('terrain-3d-zoom-1440');

  // 三视口
  for (const [w, h] of [[1024, 768], [390, 844]]) {
    await p.setViewportSize({width: w, height: h}); await sleep(2500);
    await canvas.scrollIntoViewIfNeeded(); await sleep(800);
    await p.screenshot({path: `${OUT}/terrain-3d-${w}.png`});
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    if (sw > w + 1) errors.push(`HSCROLL ${w}: scrollWidth ${sw}`);
  }
  // 关闭并确认释放
  await p.setViewportSize({width: 1440, height: 900}); await sleep(800);
  const closeBtn = p.getByRole('button', {name: /关闭|返回/}).first();
  if (await closeBtn.count()) { await closeBtn.click(); await sleep(1500); await p.screenshot({path: `${OUT}/terrain-closed-1440.png`}); }

  const summary = {sceneId, loadMs, fps, errors, warns: warns.slice(0, 10), terrainRequests: reqs, externalHosts: [...external], totalMs: Date.now() - t0};
  writeFileSync(`${OUT}/evidence.json`, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));
  await b.close();
};
run().catch((e) => {console.error(e); process.exit(1);});
