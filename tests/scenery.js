import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const PORT = 3113, DB = '/tmp/wc_shots.db'; for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true });
const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT, DB_PATH: DB }, stdio: 'ignore' }); const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); await sleep(1500);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const _c = await browser.newContext({ viewport: { width: 960, height: 540 } }); await _c.addInitScript(() => localStorage.setItem('wc_tut', '1')); const page = await _c.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`http://localhost:${PORT}`); await page.click('.tabs button[data-m=register]'); await page.fill('#au-u', 'shots'); await page.fill('#au-p', 'secret1'); await page.click('#au-go'); await page.waitForSelector('#dl-go'); await page.click('#dl-go'); await page.waitForSelector('.modal', { state: 'detached' }); await sleep(1200);
await page.evaluate(() => { document.querySelector('#menu')?.remove(); const g = window.__wc.game; g.mode = 'yard'; });
const list = process.argv.slice(2);

const views = JSON.parse(process.argv[2]);
for (const v of views) {
  await page.evaluate((v) => { const g = window.__wc.game; if (!g.__wu) { const wu = g.world.update.bind(g.world); g.world.update = (dt, t, cam, ...r) => { const V = g.__view; if (V) { cam.position.set(...V.cam); cam.lookAt(...V.at); cam.userData.focus.set(V.cam[0], 0, V.cam[2]); } return wu(dt, t, cam, ...r); }; g.__wu = 1; } if (!g.__orig) { g.__orig = g.idleFrame.bind(g); g.idleFrame = (dt) => { g.__orig(dt); const V = g.__view; if (V) { g.camera.position.set(...V.cam); g.camera.lookAt(...V.at); } }; } g.__view = v; if (v.w) Object.assign(g.weather, v.w);
    if (v.marine) { const m = g.world.marine; let i = 0; for (const c of m.list) { c.placed = true; c.o.visible = true; c.x = v.cam[0] + 18 + (i % 3) * 14; c.z = v.cam[2] - 30 + Math.floor(i / 3) * 10; c.hdg = 1.2 + i * 0.4; c.spd = 4; c.next = 0.3 + (i % 4) * 0.4; i++; } } }, v);
  await sleep(v.wait || 2500); await page.screenshot({ path: `tests/shots/sc_${v.name}.png` });
}
console.log('errors:', errs); await browser.close(); srv.kill();
