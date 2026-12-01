// Underwater + surface screenshots: tests/shots/uw_*.png
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3196);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 960, height: 440 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await ctx.addInitScript(() => { localStorage.setItem('wc_tut', '1');  });
await p.goto('http://localhost:3196/'); await p.waitForSelector('#pg-solo', { state: 'attached', timeout: 60000 }); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.tap('.tabs button[data-m=register]'); await p.fill('#au-u', 'dm' + (Date.now() % 9999)); await p.fill('#au-p', 'secret1'); await p.tap('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.tap('#dl-go');
await p.waitForSelector('.modal', { state: 'detached' }).catch(() => {}); await p.waitForSelector('#home-play'); await p.locator('#home-play').click();
await p.evaluate(() => window.__wc.api('/ships/select', { shipId: 'shadow' }).catch(() => {})); await p.tap('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(2500);
console.log(await p.evaluate(() => { const g = window.__wc.game; return JSON.stringify({ me: Object.keys(g.me).slice(0, 30), st: g.me.st && Object.keys(g.me.st).slice(0, 30), pos: [g.me.x, g.me.z, g.me.st?.x, g.me.st?.z, g.me.you?.x] }); }));
await p.screenshot({ path: 'tests/shots/uw_surface.png' });
const ids = ['destroyer_arleigh', 'pirate_frigate'];
const info = await p.evaluate(() => { const G = window.__wc.game, D = window.__wcDbg; const out = []; const defs = ['havoc', 'aegis', 'dreadnought', 'hornet'].map((k) => { try { return G.defOf(k); } catch (e) { return null; } }).filter(Boolean); window.__t = []; let i = 0;
  const pick = [...(window.__wc.game.allDefs || [])]; for (const d of defs) { const m = D.buildShip(d), x = 1500 + i * 400; m.root.position.set(x, 0, 2900); m.root.rotation.y = -1.2; G.scene.add(m.root); for (let k = 0; k < 9; k++) D.addHitMark(m, d, x + (k % 2 ? 1 : -1) * d.beam * 0.5, 6 + Math.random() * 6, 2900 + (Math.random() - 0.5) * d.len * 0.6, 60 + Math.random() * 240); window.__t.push({ d, m, x, split: null, t: 0 }); out.push(d.id + ':' + D.canSplit(d)); i++; }
  let lt = performance.now(); const loop = () => { const n = performance.now(), dt = Math.min(0.2, (n - lt) / 1000); lt = n; for (const E of window.__t) { if (E.split) { E.t += dt; E.split.update(dt, E.t, E.m.root); } } requestAnimationFrame(loop); }; loop(); return out; });
console.log('defs', info.join(' '));
for (let i = 0; i < 4; i++) { const x = 1500 + i * 400, L = await p.evaluate((n) => window.__t[n]?.d.len || 100, i);
  await p.evaluate((v) => { window.__camDebug = v; }, { x: x + L * 0.5, y: 12, z: 2900 + L * 0.42, lx: x, ly: 6, lz: 2900 }); await sleep(900); await p.screenshot({ path: `tests/shots/dm_${i}_marks.png` });
  await p.evaluate((n) => { const E = window.__t[n]; if (E) { E.split = window.__wcDbg.splitShip(window.__wc.game.scene, E.m, E.d); E.t = 0; } }, i); await sleep(5500); await p.screenshot({ path: `tests/shots/dm_${i}_split.png` }); }
console.log('errors:', errs.slice(0, 5).join(' | ').slice(0, 600)); await b.close(); process.exit(0);
