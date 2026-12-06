// Play Store screenshots (1920x1080, touch HUD): node tools/storeshots.mjs  ->  /tmp/store/shot_*.png
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync('/tmp/store', { recursive: true });
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3197);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 960, height: 540 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await ctx.addInitScript(() => localStorage.setItem('wc_tut', '1'));
const shot = (n) => p.screenshot({ path: `/tmp/store/shot_${n}.png` });
await p.goto('http://localhost:3197/'); await p.waitForSelector('#pg-solo', { state: 'attached', timeout: 60000 }); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.tap('.tabs button[data-m=register]'); await p.fill('#au-u', 'Sourabhtilawat'); await p.fill('#au-p', 'secret1'); await p.tap('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.tap('#dl-go');
await p.waitForSelector('.modal', { state: 'detached' }).catch(() => {}); await p.waitForSelector('#home-play'); await sleep(2500); await shot('1_home'); await p.locator('#home-play').click(); await sleep(2500); await shot('2_hangar');
await p.evaluate(() => window.__wc.api('/ships/select', { shipId: 'shadow' }).catch(() => {})); await p.tap('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(2500);
await p.evaluate(() => { window.__wc.controls.s.thr = 1; }); await sleep(7000); await shot('3_sailing');
// stage ships for cinematic angles
const stage = await p.evaluate(() => { const G = window.__wc.game, D = window.__wcDbg, out = {}; window.__st = [];
  const add = (id, x, z, ry) => { let d; try { d = G.defOf(id); } catch (e) { return null; } if (!d) return null; const m = D.buildShip(d); m.root.position.set(x, 0, z); m.root.rotation.y = ry; G.scene.add(m.root); window.__st.push({ d, m, x, z }); return d; };
  out.a = add('dreadnought', 1500, 2900, -1.2)?.len; out.b = add('aegis', 1500 - 120, 2900 + 260, -1.15)?.len; out.c = add('havoc', 1500 + 140, 2900 - 240, -1.25)?.len;
  for (const E of window.__st) for (let k = 0; k < 7; k++) D.addHitMark(E.m, E.d, E.x + (k % 2 ? 1 : -1) * E.d.beam * 0.5, 6 + Math.random() * 6, E.z + (Math.random() - 0.5) * E.d.len * 0.6, 60 + Math.random() * 240);
  const mons = ['kraken', 'sea_serpent'].map((id, i) => { const d = G.defOf(id), m = D.buildShip(d); m.root.position.set(4200 + i * 900, 0, 2900); G.scene.add(m.root); return { d, m }; }); window.__mons = mons;
  let lt = performance.now(); const loop = () => { const n = performance.now(), dt = Math.min(0.2, (n - lt) / 1000); lt = n; for (const E of window.__mons) D.animateShip(E.m, dt, G.t, { spd: 5, cam: G.camera.position }); for (const E of window.__st) if (E.split) { E.t += dt; E.split.update(dt, E.t, E.m.root); } requestAnimationFrame(loop); }; loop(); return out; });
console.log('staged', JSON.stringify(stage));
const cam = async (v) => { await p.evaluate((c) => { window.__camDebug = c; }, v); await sleep(1600); };
await cam({ x: 1500 + 260, y: 22, z: 2900 + 420, lx: 1500, ly: 8, lz: 2900 }); await shot('4_fleet');
await cam({ x: 1500 + 110, y: 10, z: 2900 + 150, lx: 1500 - 20, ly: 6, lz: 2900 }); await shot('5_damage');
await p.evaluate(() => { const D = window.__wcDbg, G = window.__wc.game, E = window.__st[0]; E.split = D.splitShip(G.scene, E.m, E.d); E.t = 0; }); await sleep(100);
await cam({ x: 1500 + 150, y: 16, z: 2900 + 230, lx: 1500, ly: 6, lz: 2900 }); await sleep(2800); await shot('6_split');
await cam({ x: 4200 - 160, y: 26, z: 2900 + 330, lx: 4200 + 20, ly: 16, lz: 2900 }); await shot('7_monster');
await cam({ x: 4200 + 900 - 60, y: -5, z: 2900 + 150, lx: 4200 + 900, ly: 3, lz: 2900 }); await shot('8_monster_water');
// HUD-free plates for the feature graphic
await p.evaluate(() => { const c = document.querySelector('canvas'), keep = new Set(); for (let e = c; e; e = e.parentElement) keep.add(e); document.querySelectorAll('body *').forEach((e) => { if (!keep.has(e) && !c.contains(e)) e.style.setProperty('display', 'none', 'important'); }); });
await cam({ x: 1500 + 150, y: 16, z: 2900 + 230, lx: 1500, ly: 6, lz: 2900 }); await p.screenshot({ path: '/tmp/store/clean_split.png' });
await cam({ x: 4200 - 160, y: 26, z: 2900 + 330, lx: 4200 + 20, ly: 16, lz: 2900 }); await p.screenshot({ path: '/tmp/store/clean_monster.png' });
await cam({ x: 1500 + 260, y: 22, z: 2900 + 420, lx: 1500, ly: 8, lz: 2900 }); await p.screenshot({ path: '/tmp/store/clean_fleet.png' });
console.log('errors:', errs.slice(0, 4).join(' | ').slice(0, 400)); await b.close(); process.exit(0);
