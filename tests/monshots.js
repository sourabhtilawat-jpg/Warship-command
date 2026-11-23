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
// monster attack stage: sea serpent + ghost leviathan firing breath at a ship, then a body strike
await p.evaluate(() => { const G = window.__wc.game, D = window.__wcDbg, mk = (id, x, z, hdg) => { const def = G.defOf(id), m = D.buildShip(def); m.root.position.set(x, 0, z); m.root.rotation.y = -hdg; G.scene.add(m.root); return { def, mesh: m, x, z, h: hdg, last: {}, dead: false, id: 0 }; };
  window.__mon = [mk('sea_serpent', 700, 2900, -Math.PI / 2), mk('abyssal_angler', 650, 2560, -Math.PI / 2)]; window.__mon.forEach((E) => { E.mesh.parts.monster && 0; });
  const loop = () => { for (const E of window.__mon) D.animateShip(E.mesh, 0.05, G.t, { spd: 5, cam: G.camera.position }); requestAnimationFrame(loop); }; loop();
  window.__fire = () => { const E = window.__mon[0]; G.mfx.beam({ id: 0, x: E.x - Math.sin(1.5708) * 0 - 140, y: 26, z: E.z, tx: 150, tz: 2900, n: 3 }, E); const E2 = window.__mon[1]; E2.mesh.parts.monster.atk = { kind: 'melee', t0: G.t, dur: 1.2 }; }; });
const mviews = [['u1', 600, -10, 3040, 700, -2, 2900], ['m1', 330, 55, 3180, 560, 24, 2900], ['m2', 420, 40, 3100, 520, 24, 2900]];
for (const [n, x, y, z, lx, ly, lz] of mviews) { await p.evaluate((v) => { window.__camDebug = v; }, { x, y, z, lx, ly, lz }); for (let k = 0; k < 4; k++) { await p.evaluate(() => window.__fire()); await sleep(1500); await p.screenshot({ path: `tests/shots/mon_${n}_${k}.png` }); } }
const info = await p.evaluate(() => { return { beams: window.__wc.game.mfx.beams.length }; });
console.log(JSON.stringify(info)); console.log('errors', errs.slice(0, 5)); await b.close(); process.exit(0);
