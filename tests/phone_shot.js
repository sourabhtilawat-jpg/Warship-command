// Phone-sized screenshots (touch layout) for eyeballing the HUD: tests/shots/phone_*.png
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3195);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }); const p = await ctx.newPage();
await ctx.addInitScript(() => localStorage.setItem('wc_tut', '1'));
await p.goto('http://localhost:3195/'); await p.waitForSelector('#pg-solo'); await p.tap('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.tap('.tabs button[data-m=register]'); await p.fill('#au-u', 'Sourabhtilawat'); await p.fill('#au-p', 'secret1'); await p.tap('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.tap('#dl-go');
await p.waitForSelector('.modal', { state: 'detached' }).catch(() => {}); await p.waitForSelector('#home-play'); await p.screenshot({ path: 'tests/shots/phone_home.png' }); await p.locator('#home-play').click();
await p.evaluate(() => window.__wc.api('/ships/select', { shipId: 'shadow' }).catch(() => {})); await p.tap('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(2500);
await p.evaluate(() => { window.__wc.controls.s.thr = 1; }); await sleep(6000); await p.screenshot({ path: 'tests/shots/phone_surface.png' });
await p.evaluate(() => { window.__wc.controls.s.dive = 0.25; }); await sleep(12000); await p.screenshot({ path: 'tests/shots/phone_sub.png' });
await p.evaluate(() => { window.__wc.controls.s.dive = 0; }); await sleep(9000); await p.evaluate(() => window.__wc.game.markers.setScope(2)); await sleep(700); await p.screenshot({ path: 'tests/shots/phone_scope.png' });
await b.close(); process.exit(0);
