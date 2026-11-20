// Visual + behaviour check of this update: speed, ship size, markers, scope, minimap, underwater scene. Screenshots: tests/shots/vis_*.png
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3199);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { const t = m.text(); if (/shader|GLSL|WebGL|ERROR/i.test(t)) console.log('  [console]', t.slice(0, 600)); });
await p.addInitScript(() => localStorage.setItem('wc_tut', '1'));
try {
  await p.goto('http://localhost:3199/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
  await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'Sourabhtilawat'); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.click('#dl-go');
  await p.waitForSelector('.modal', { state: 'detached', timeout: 20000 }).catch(() => {}); await p.locator('#home-play').click({ timeout: 30000 });
  await p.evaluate(() => window.__wc.api('/ships/select', { shipId: 'shadow' }).catch(async () => { await window.__wc.api('/ships/buy', { shipId: 'shadow' }); return window.__wc.api('/ships/select', { shipId: 'shadow' }); }));
  await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(2500);
  const info = await p.evaluate(() => { const g = window.__wc.game; return { id: g.me.def.id, len: g.me.def.len, ms: g.me.st.maxSpeed, sub: !!g.me.def.sub }; });
  ok(info.id === 'shadow' && info.sub, 'owner deployed the Shadow submarine: ' + JSON.stringify(info));
  ok(info.ms > 35, 'top speed is now fast (' + info.ms.toFixed(1) + ' m/s = ' + Math.round(info.ms * 1.944) + ' kn)');
  ok(info.len > 125, 'hull is larger (len ' + info.len + ' m)');
  await p.screenshot({ path: 'tests/shots/vis_1_surface.png' });
  // full ahead for a while: measure real speed
  await p.evaluate(() => { const c = window.__wc.controls.s; c.thr = 1; }); await sleep(9000);
  const sp = await p.evaluate(() => window.__wc.game.me.S.spd); ok(sp > 10, 'actual speed after 9 s at full throttle = ' + sp.toFixed(1) + ' m/s');
  // dive
  await p.evaluate(() => { window.__wc.controls.s.dive = 0.35; }); await sleep(14000);
  const d1 = await p.evaluate(() => ({ d: window.__wc.game.me.S.depth, under: window.__wc.game.world.underwater, cy: window.__wc.game.camera.position.y })); ok(d1.d > 30 && d1.under, 'submerged at ' + d1.d.toFixed(0) + ' m, underwater renderer on (cam y ' + d1.cy.toFixed(0) + ')');
  console.log('  dbg', JSON.stringify(await p.evaluate(() => { const g = window.__wc.game, w = g.world; return { bg: w.scene.background && w.scene.background.getHexString(), fog: w.scene.fog.color.getHexString(), den: w.scene.fog.density, uwVis: w.uw.group.visible, calls: g.renderer.info.render.calls, post: !!g.post, camy: g.camera.position.y, sky: w.sky.visible, ocean: w.ocean.visible, sun: w.sun.intensity, day: w.uw.shared.uDay.value, fogCol: w.uw.fogCol.toArray() }; })));
  await p.screenshot({ path: 'tests/shots/vis_2_underwater.png' });
  await p.evaluate(() => { window.__wc.controls.s.dive = 0.1; window.__wc.controls.s.pitch = 0.0; window.__wc.controls.s.yawRel = 1.3; }); await sleep(7000); await p.screenshot({ path: 'tests/shots/vis_3_underwater_side.png' });
  await p.evaluate(() => { window.__wc.controls.s.dive = 0; window.__wc.controls.s.yawRel = 0; window.__wc.controls.s.pitch = 0.2; }); await sleep(12000);
  const mm = await p.evaluate(() => { const c = document.querySelector('#cv-radar'); return { w: c.getBoundingClientRect().width, vis: getComputedStyle(document.querySelector('#h-radar')).display }; }); ok(mm.vis !== 'none' && mm.w >= 140, 'minimap visible ' + Math.round(mm.w) + ' px');
  // scope
  await p.evaluate(() => window.__wc.game.markers.setScope(2)); await sleep(800); await p.screenshot({ path: 'tests/shots/vis_4_scope.png' });
  const sc = await p.evaluate(() => ({ fov: window.__wc.game.camera.fov, vis: !document.querySelector('#h-scope').classList.contains('hidden'), txt: document.querySelector('#sc-info')?.textContent })); ok(sc.vis && sc.fov < 40, 'scope overlay on, fov narrowed to ' + sc.fov.toFixed(0) + '; ' + sc.txt);
  await p.evaluate(() => window.__wc.game.markers.setScope(0)); await sleep(300);
  // map back button + traffic visible
  const ents = await p.evaluate(() => window.__wc.game.ents.size); console.log('  contacts known:', ents);
  await p.evaluate(() => window.__wc.game.openMap()); await sleep(600); await p.screenshot({ path: 'tests/shots/vis_5_map.png' }); await p.click('#mp-back'); await sleep(300);
  ok(errs.length === 0, 'no page errors ' + errs.slice(0, 2).join(' | '));
} catch (e) { fail++; console.log('  ✘ exception:', e.message.slice(0, 300), errs.slice(0, 3)); }
await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
