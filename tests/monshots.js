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
// gallery: all five monsters side by side, two close-ups each (surface, and from the water)
await p.evaluate(() => { const G = window.__wc.game, D = window.__wcDbg; window.__mon = ['sea_serpent', 'kraken', 'abyssal_angler', 'titan_crab', 'ghost_leviathan'].map((id, i) => { const def = G.defOf(id), m = D.buildShip(def), x = 1500 + i * 1200, z = 2900; m.root.position.set(x, 0, z); G.scene.add(m.root); return { id, def, mesh: m, x, z }; });
  const loop = () => { for (const E of window.__mon) D.animateShip(E.mesh, 0.05, G.t, { spd: 5, cam: G.camera.position }); requestAnimationFrame(loop); }; loop(); });
const ids = ['sea_serpent', 'kraken', 'abyssal_angler', 'titan_crab', 'ghost_leviathan'];
for (let i = 0; i < 5; i++) { const x = 1500 + i * 1200, z = 2900, L = await p.evaluate((id) => window.__wc.game.defOf(id).len, ids[i]);
  const vs = [['a', x - L * 0.15, Math.max(14, L * 0.12), z + L * 0.85, x, L * 0.12, z], ['b', x + L * 0.3, -6, z + L * 0.42, x, L * 0.04, z]];
  for (const [n, cx, cy, cz, lx, ly, lz] of vs) { await p.evaluate((v) => { window.__camDebug = v; }, { x: cx, y: cy, z: cz, lx, ly, lz }); await sleep(1800); await p.screenshot({ path: `tests/shots/gal_${ids[i]}_${n}.png` }); } }
console.log('errors', errs.slice(0, 5)); await b.close(); process.exit(0);
