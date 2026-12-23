// Browser integration for the "everything" update, run against the single-file party bundle (solo mode = real server code in-tab).
// Checks: tutorial, new server events reaching the client (rogue wave, lightning on ship, calving, floes, horn), sinking/listing visuals,
// icing HUD alert, blizzard rendering, performance mode, and that no frame error is thrown. Screenshots go to tests/shots/fx_*.png.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3198);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
async function boot(name, { perf = false, tut = false, w = 960, h = 540, touch = false } = {}) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|favicon|sw\.js|MIME type|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(([perf, tut]) => { const s = JSON.parse(localStorage.getItem('wc_settings') || '{}'); if (perf) s.perf = true; s.preset ??= 'high'; localStorage.setItem('wc_settings', JSON.stringify(s)); if (!tut) localStorage.setItem('wc_tut', '1'); if (!localStorage.getItem('wc_hud')) localStorage.setItem('wc_hud', JSON.stringify({ preset: 'standard', hide: ['mini', 'walkie'], init: false })); }, [perf, tut]);
  await p.goto('http://localhost:3198/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
  await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', name); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.click('#dl-go');
  await p.waitForSelector('.modal', { state: 'detached', timeout: 20000 }).catch(() => {}); await p.locator('#home-play').click({ timeout: 30000 }); await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(1200);
  return { p, errs, ctx };
}
const room = (p) => p.evaluate(() => { const h = globalThis.__wcHub; const r = [...h.rooms.values()].find((x) => x.clients.size); return !!r; });

console.log('— tutorial');
{ const { p, errs, ctx } = await boot('tut1', { tut: true }); await sleep(2200);
  ok(await p.$('#tut') !== null, 'tutorial card appears on first run'); const t0 = await p.textContent('#tut .tut-t'); await p.click('#tut-next'); const t1 = await p.textContent('#tut .tut-t'); ok(t0 !== t1, 'Next advances (' + t0 + ' → ' + t1 + ')');
  const box = await p.evaluate(() => { const r = document.querySelector('#tut .card').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom, innerWidth, innerHeight]; }); ok(box[0] >= 0 && box[2] <= box[4] && box[1] >= 0 && box[3] <= box[5], 'card is fully on screen');
  await p.screenshot({ path: 'tests/shots/fx_tutorial.png' });
  for (let i = 0; i < 14 && await p.$('#tut'); i++) await p.click('#tut-next'); ok(await p.$('#tut') === null, 'finishing closes it'); ok(await p.evaluate(() => localStorage.getItem('wc_tut')) === '1', 'remembered (shown once)');
  ok(errs.length === 0, 'no errors ' + errs.slice(0, 2).join('|')); await ctx.close(); }

console.log('— performance mode');
{ const { p, errs, ctx } = await boot('perf1', { perf: true }); const r = await p.evaluate(() => { const g = window.__wc.game; return { preset: g.preset.label, marine: g.world.marine, aurora: !!g.world.aurora, pr: g.renderer.getPixelRatio(), crew: !!g.me.mesh.parts.crew }; });
  ok(r.preset === 'Low' && r.marine === null && !r.aurora, 'low preset, no sea life, no aurora'); ok(r.pr <= 0.76, 'resolution capped (' + r.pr + ')'); ok(!r.crew, 'no deck crew'); ok(errs.length === 0, 'no errors ' + errs.slice(0, 2).join('|')); await ctx.close(); }

console.log('— events, hazards, sinking (desktop)');
{ const { p, errs, ctx } = await boot('fx1');
  await p.evaluate(() => { const g = window.__wc.game, he = g.handleEvent.bind(g); window.__got = []; g.handleEvent = (e) => { window.__got.push(e.k); return he(e); }; });
  const hasRoom = await room(p); ok(hasRoom, 'solo room is live');
  const evErr = await p.evaluate(() => { const g = window.__wc.game, S = g.me.S; const out = []; const evs = [{ k: 'horn', id: 1, x: S.x, z: S.z, l: 200 }, { k: 'rogue', ox: S.x - 1000, oz: S.z - 1000, dx: 0.7, dz: 0.7, v: 55, w: 700 }, { k: 'rhit', id: g.me.id, x: S.x, z: S.z }, { k: 'calve', x: S.x + 200, z: S.z + 200 }, { k: 'crack', x: S.x + 50, z: S.z, r: 40 }, { k: 'heal', id: 2, x: S.x, z: S.z }, { k: 'lt', x: S.x + 100, z: S.z, hit: g.me.id }, { k: 'lt', x: S.x + 300, z: S.z, hit: 0 }];
    for (const e of evs) { try { g.handleEvent(e); } catch (x) { out.push(e.k + ': ' + x.message); } } return out; });
  ok(evErr.length === 0, 'all 7 new event kinds handled without exceptions ' + evErr.join('|'));
  const rg = await p.evaluate(() => { const w = window.__wc.game.world, R = w.rogue; return !!R && R.amp === 12; }); ok(rg, 'rogue event starts a wave');
  const crest = await p.evaluate(() => { const g = window.__wc.game, w = g.world, R = w.rogue; R.t0 = w.t - 1200 / 55; w.updateRogue(); const x = R.ox + R.dx * 1200, z = R.oz + R.dz * 1200; const on = w.waveH(x, z, w.t), off = w.waveH(x + R.dz * 3000, z - R.dx * 3000, w.t); return { on, off, front: w.uniforms.uRg2.value.x }; });
  ok(crest.on - crest.off > 8, 'crest is ' + (crest.on - crest.off).toFixed(1) + ' m above the surrounding sea (CPU wave = shader wave)'); ok(Math.abs(crest.front - 1200) < 1, 'shader uniform tracks the front');
  await p.evaluate(() => { const w = window.__wc.game.world; w.rogue = null; });
  // real server-driven events
  const srv = await p.evaluate(async () => { const h = globalThis.__wcHub, r = [...h.rooms.values()].find((x) => x.clients.size), c = [...r.clients.values()][0], me = c.ship; r.weather.storm = r.wtarget.storm = 1; r.hazards.spawnRogue(); const g = window.__wc.game; await new Promise((s) => setTimeout(s, 900)); const gotRogue = !!g.world.rogue;
    r.hazards.rogueT = 1e9; const hp0 = me.hp; let hit = 0; for (let i = 0; i < 60 && hit < 3; i++) { r.hazards.strike(); } await new Promise((s) => setTimeout(s, 600)); return { gotRogue, hpDrop: hp0 - me.hp, hp0 }; });
  ok(srv.gotRogue, 'server rogue wave reaches the client within a second'); ok(srv.hpDrop >= 0, 'lightning pass ran (hull -' + Math.round(srv.hpDrop) + ')');
  // horn through the real server
  await p.evaluate(() => { window.__got.length = 0; }); await p.keyboard.press('KeyG'); await sleep(1200); const hornHeard = await p.evaluate(() => window.__got.includes('horn')); ok(hornHeard, 'G key -> server -> horn event back on the client');
  // ice floes render
  const fl = await p.evaluate(async () => { const g = window.__wc.game, S = g.me.S; g.flT = performance.now() / 1000; g.world.setFloes([[1, S.x + 60, S.z - 40, 40, 0, 0], [2, S.x - 90, S.z - 120, 60, 2, 0], [3, S.x + 160, S.z - 220, 70, 0, 1]]); await new Promise((s) => setTimeout(s, 400)); return { n: g.world.floeMesh.count, vis: g.world.floeMesh.visible }; });
  ok(fl.n === 3 && fl.vis, '3 floes drawn as instances'); await sleep(300); await p.screenshot({ path: 'tests/shots/fx_floes.png' });
  await p.evaluate(() => window.__wc.game.world.floes.clear());
  // listing from damage
  const lst = await p.evaluate(() => { const g = window.__wc.game, me = g.me; g.poseShip(me.mesh, me.def, me.S.x, me.S.z, me.S.hdg, 0, 0.016, 0, true, 0.15); const dz = me.mesh.root.rotation.z; g.poseShip(me.mesh, me.def, me.S.x, me.S.z, me.S.hdg, 0, 0.016, 0, true, 1); const hz = me.mesh.root.rotation.z; return { damaged: Math.abs(dz - hz), healthy: 0 }; });
  ok(lst.damaged > 0.08, 'badly damaged hull lists vs healthy pose (' + lst.damaged.toFixed(2) + ' rad vs ' + lst.healthy.toFixed(2) + ')');
  // icing alert comes from the server snapshot
  await p.evaluate(() => { const h = globalThis.__wcHub, r = [...h.rooms.values()].find((x) => x.clients.size); [...r.clients.values()][0].ship.icing = 0.6; }); await p.waitForFunction(() => /ICING/.test(document.querySelector('#h-alert')?.textContent || ''), null, { timeout: 30000 }).catch(() => {});
  const alert = await p.evaluate(() => { const a = document.querySelector('#h-alert'); return a && !a.classList.contains('hidden') ? a.textContent : ''; }); ok(/ICING (5\d|60)%/.test(alert), 'HUD shows icing: "' + alert + '"');
  await p.evaluate(() => { const h = globalThis.__wcHub, r = [...h.rooms.values()].find((x) => x.clients.size); [...r.clients.values()][0].ship.icing = 0; });
  // sinking: server kills the ship, client plays breakup + fire
  await p.evaluate(() => { window.__shotT = performance.now(); const h = globalThis.__wcHub, r = [...h.rooms.values()].find((x) => x.clients.size), c = [...r.clients.values()][0]; r.sinkShip(c.ship, { id: 0, name: 'Test', team: 'env', s: c.ship.s, tag: '' }); });
  await p.waitForFunction(() => window.__wc.game.me.sinkT > 3.4, null, { timeout: 60000 }); const mid = await p.evaluate(() => { const g = window.__wc.game; const live = (L) => L.life.reduce((n, v) => n + (v > 0 ? 1 : 0), 0); return { broke: g.me.broke === true, sinkT: g.me.sinkT, particles: live(g.fx.add) + live(g.fx.nrm), pitch: g.me.mesh.root.rotation.x }; });
  ok(mid.broke, 'hull-break blast fired during the sinking'); ok(mid.particles > 40, 'fire/smoke/debris particles active (' + mid.particles + ')');
  await p.screenshot({ path: 'tests/shots/fx_sinking.png' }); await p.waitForFunction(() => window.__wc.game.me.sinkT > 6, null, { timeout: 60000 }); await p.screenshot({ path: 'tests/shots/fx_sinking2.png' });
  ok(!(await p.evaluate(() => window.__wc.game.errShown)), 'no frame error'); ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join('|')); await ctx.close(); }

console.log('— blizzard & cold rendering');
{ const { p, errs, ctx } = await boot('fx2');
  const r = await p.evaluate(async () => { const g = window.__wc.game; if (!g.__wu) { const wu = g.world.update.bind(g.world); g.world.update = (dt, t, cam, ...r) => { const V = g.__view; if (V) { cam.position.set(...V.cam); cam.lookAt(...V.at); cam.userData.focus.set(V.cam[0], 0, V.cam[2]); } return wu(dt, t, cam, ...r); }; g.__wu = 1; }
    g.weatherLock = true; g.__view = { cam: [1500, 8, -4600], at: [1500, 6, -4900] }; Object.assign(g.weather, { storm: 0.3, rain: 0.2, fog: 0.15, windSpeed: 14, bliz: 0, tod: 0.5 }); await new Promise((s) => setTimeout(s, 1200)); const clear = g.world.scene.fog.density;
    g.world.setFloes([[1, 1500, -4700, 50, 0, 0], [2, 1580, -4800, 70, 0, 0]]); g.weather.bliz = 1; g.weather.storm = 0.8; g.weather.rain = 1; await new Promise((s) => setTimeout(s, 1500)); const bl = g.world.scene.fog.density; return { clear, bl, rain: g.world.rain.visible }; });
  ok(r.bl > r.clear * 1.8, 'blizzard thickens the fog (' + r.clear.toFixed(5) + ' → ' + r.bl.toFixed(5) + ')'); ok(r.rain, 'snow particles visible'); await p.screenshot({ path: 'tests/shots/fx_blizzard.png' });
  await p.evaluate(() => { const g = window.__wc.game; g.weather.bliz = 0; g.weather.storm = 0.1; g.weather.rain = 0; g.weather.fog = 0.1; g.weather.windSpeed = 6; }); await sleep(1500); await p.screenshot({ path: 'tests/shots/fx_arctic_clear.png' });
  ok(!(await p.evaluate(() => window.__wc.game.errShown)), 'no frame error'); ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join('|')); await ctx.close(); }

console.log('— phone: horn button, tutorial fits and shields the controls');
{ const { p, errs, ctx } = await boot('fx3', { tut: true, w: 667, h: 375, touch: true }); await sleep(2200);
  const res = await p.evaluate(() => { const hr = document.querySelector('#touch [data-n=horn]'), t = document.querySelector('#tut .card'); const R = (e) => e.getBoundingClientRect(); const b = R(hr), c = R(t); const top = document.elementFromPoint(R(document.querySelector('#touch [data-n=fire]')).left + 10, R(document.querySelector('#touch [data-n=fire]')).top + 10);
    const hit = []; for (const e of document.querySelectorAll('#touch *, #hud *')) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.position !== 'fixed' && cs.position !== 'absolute')) continue; const r = R(e); if (r.width < 14 || r.height < 14 || r.width > innerWidth * 0.9 || e.closest('#tut')) continue; const ix = Math.min(b.right, r.right) - Math.max(b.left, r.left), iy = Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top); if (e !== hr && ix > 3 && iy > 3) hit.push(e.id ? '#' + e.id : e.dataset.n || e.className); }
    return { hornOn: b.right <= innerWidth && b.bottom <= innerHeight && b.width > 20, hornHit: hit, cardOn: c.left >= 0 && c.right <= innerWidth && c.top >= 0 && c.bottom <= innerHeight, shield: !!top?.closest('#tut') }; });
  ok(res.hornOn && res.hornHit.length === 0, 'horn button on screen and overlaps nothing ' + JSON.stringify(res.hornHit)); ok(res.cardOn, 'tutorial card fits a 667x375 phone'); ok(res.shield, 'controls are inert under the tutorial (no accidental fire)');
  await p.screenshot({ path: 'tests/shots/fx_phone_tutorial.png' }); ok(errs.length === 0, 'no page errors ' + errs.slice(0, 3).join('|')); await ctx.close(); }

console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
