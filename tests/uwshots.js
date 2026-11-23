// Underwater + surface screenshots: tests/shots/uw_*.png
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3196);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 960, height: 440 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await ctx.addInitScript(() => { localStorage.setItem('wc_tut', '1');  });
await p.goto('http://localhost:3196/'); await p.waitForSelector('#pg-solo', { state: 'attached', timeout: 60000 }); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.tap('.tabs button[data-m=register]'); await p.fill('#au-u', 'uw' + (Date.now() % 9999)); await p.fill('#au-p', 'secret1'); await p.tap('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.tap('#dl-go');
await p.waitForSelector('.modal', { state: 'detached' }).catch(() => {}); await p.waitForSelector('#home-play'); await p.locator('#home-play').click();
await p.evaluate(() => window.__wc.api('/ships/select', { shipId: 'shadow' }).catch(() => {})); await p.tap('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(2500);
console.log(await p.evaluate(() => { const g = window.__wc.game; return JSON.stringify({ me: Object.keys(g.me).slice(0, 30), st: g.me.st && Object.keys(g.me.st).slice(0, 30), pos: [g.me.x, g.me.z, g.me.st?.x, g.me.st?.z, g.me.you?.x] }); }));
await p.screenshot({ path: 'tests/shots/uw_surface.png' });
// shots near Spawn Bay island (0,2350, r230): shelf water 300-450 m off its coast
const views = [['s1', 250, 9, 2850, 60, 1, 2520], ['s2', 700, 22, 2500, 300, 0, 2350], ['reef', 150, -10, 2730, 150, -18, 2650], ['reef2', -120, -8, 2790, -60, -14, 2700], ['deep', 300, -14, 2900, 250, -30, 2800], ['kelp', -260, -9, 2720, -200, -16, 2640]];
for (const [n, x, y, z, lx, ly, lz] of views) { await p.evaluate((v) => { window.__camDebug = v; }, { x, y, z, lx, ly, lz }); await sleep(5000); await p.screenshot({ path: `tests/shots/uw_${n}.png` }); }
const info = await p.evaluate(() => { const uw = window.__wc.game.world.uw; return { under: window.__wc.game.world.underwater, counts: Object.fromEntries(Object.entries(uw.reef.T).map(([k, m]) => [k, m.count])), life: uw.reef.life.map((l) => l.kind + ':' + l.o.visible).join(',') }; });
console.log(JSON.stringify(info)); console.log('errors', errs.slice(0, 5)); await b.close(); process.exit(0);
