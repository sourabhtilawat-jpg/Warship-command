import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const PORT = 3113, DB = '/tmp/wc_shots.db'; for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true });
const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT, DB_PATH: DB }, stdio: 'ignore' }); const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); await sleep(1500);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const _c = await browser.newContext({ viewport: { width: 960, height: 540 } }); await _c.addInitScript((ng) => { localStorage.setItem('wc_tut', '1'); window.__noGlb = !!ng; }, !!process.env.NOGLB); const page = await _c.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`http://localhost:${PORT}`); await page.click('.tabs button[data-m=register]'); await page.fill('#au-u', 'shots'); await page.fill('#au-p', 'secret1'); await page.click('#au-go'); await page.waitForSelector('#dl-go', { timeout: 40000 }).then(async () => { await page.click('#dl-go'); await page.waitForSelector('.modal', { state: 'detached' }); }).catch(() => {}); await sleep(1200);
await page.evaluate(() => { document.querySelector('#menu')?.remove(); const g = window.__wc.game; g.mode = 'yard'; });
const list = process.argv.slice(2);
for (const [id, yaw, pitch] of list.map((a) => a.split(':'))) { await page.evaluate(([id, yaw, pitch, dist]) => { const g = window.__wc.game; g.setShowcase({ id }); g.yard.yaw = +yaw; g.yard.pitch = +pitch; g.yard.dist = dist; }, [id, yaw || 0.9, pitch || 0.2, +(process.env.DIST || 0.6)]); await sleep(1800); await page.screenshot({ path: `tests/shots/ship_${id}${process.env.NOGLB ? '_proc' : ''}.png` }); }
console.log('errors:', errs); await browser.close(); srv.kill();
