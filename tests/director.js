// Client behaviour: monster near the player -> battle theme, crew scream + rifle tracers, no frame errors. Uses the party (single-file) build.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3198);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const ctx = await b.newContext({ viewport: { width: 960, height: 540 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/MIME type/.test(m.text())) errs.push(m.text().slice(0, 300)); });   // the test file server answers sw.js with html
await p.addInitScript(() => localStorage.setItem('wc_tut', '1'));
try {
  await p.goto('http://localhost:3198/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
  await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'Directorqa'); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 40000 }).then(() => p.click('#dl-go')).catch(() => {});
  await p.waitForSelector('.modal', { state: 'detached', timeout: 20000 }).catch(() => {}); await p.locator('#home-play').click({ timeout: 30000 });
  await p.evaluate(() => window.__wc.api('/ships/select', { shipId: 'hornet' })); await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(2500);
  await p.evaluate(() => { window.__wc.Audio.init(); window.__wc.controls.s.thr = 1; }); await sleep(7000);
  const sail = await p.evaluate(() => { const T = window.__wc.Audio.th; return { want: T.sail.want, failed: !!T.sail.failed, sailDone: window.__wc.game.sailDone }; });
  ok(sail.sailDone && sail.want && !sail.failed, 'sail theme starts once the ship leaves port: ' + JSON.stringify(sail));
  const r = await p.evaluate(async () => {
    const g = window.__wc.game, A = window.__wc.Audio, S = g.me.S, real = g.ents; const def = (await import('data:text/javascript,export default 1')).default; // keep module graph untouched
    const fake = { id: 'fk1', last: { x: S.x + 520, z: S.z - 80, h: 0 }, r: 'e', def: { monster: 'monster_kraken', len: 95, height: 80 }, mesh: null };
    g.ents = new Map([...real, ['fk1', fake]]); let scream = 0, rifle = 0, roar = 0; const sc = A.scream, rf = A.rifle, ro = A.roar; A.scream = (...a) => { scream++; return sc.apply(A, a); }; A.rifle = (...a) => { rifle++; return rf.apply(A, a); }; A.roar = (...a) => { roar++; return ro.apply(A, a); };
    let tr = 0; for (let i = 0; i < 40; i++) { g.t += 0.1; g.director(0.1, g.me, S, g.camera); tr = Math.max(tr, g.tracers.filter((l) => l.visible).length); }
    fake.last.v = 60; fake.last.h = 0; let exz = null; const oe = g.fx.explosion; g.fx.explosion = (x, y, z, ...a) => { if (exz === null) exz = z; return oe.call(g.fx, x, y, z, ...a); }; g.handleEvent({ k: 'ex', x: fake.last.x, y: 5, z: fake.last.z, r: 12, w: 0 }); g.fx.explosion = oe; const lagOk = exz !== null && Math.abs((exz - fake.last.z) - 9) < 0.5; const arrow = !!document.querySelector('.thr.boss'); const lk0 = g.me.you.lock; g.me.you.lock = 'fk1'; g.camera.lookAt(fake.last.x, 10, fake.last.z); g.camera.updateMatrixWorld(); g.director(0.1, g.me, S, g.camera); const lockbox = document.getElementById('h-lockbox')?.style.display; g.me.you.lock = lk0; g.ents = real; return { lagOk, lockbox, arrow, scream, rifle, roar, tr, battle: A.th.battle.want, crew: !!g.me.mesh.parts.crew, crewN: g.me.mesh.parts.crew?.group.children.length };
  });
  ok(r.battle, 'battle theme requested when a monster is within 2.6 km: ' + JSON.stringify(r));
  ok(r.lagOk, 'blasts are pulled back by the render delay (no more hit-effects ahead of fast ships)'); ok(r.arrow, 'monster shows as a purple edge arrow'); ok(r.lockbox === 'block', 'lock bracket is drawn on the locked target (' + r.lockbox + ')'); ok(r.roar >= 1, 'monster roars when first seen'); ok(r.scream >= 1, 'crew screams as the monster closes in'); ok(r.crew && r.rifle >= 3 && r.tr > 0, `crew fire rifles at the monster (${r.rifle} shots, ${r.tr} tracers)`);
  await sleep(1500); const dec = await p.evaluate(() => { const T = window.__wc.Audio.th; return { sail: T.sail.el?.readyState, battle: T.battle.el?.readyState, bd: T.battle.el?.duration, playing: !T.battle.el?.paused, state: window.__wc.Audio.ctx.state }; }); ok(dec.bd > 150 && dec.playing, 'battle music streams in the browser ' + JSON.stringify(dec)); await p.screenshot({ path: 'tests/shots/director.png', timeout: 120000 }).catch(() => {});
  const bn = await p.evaluate(() => { const W = window.__wc; W.Audio.streak(4); W.Audio.win(); return true; }); ok(bn, 'streak and win sounds run without error');
  const cr = await p.evaluate(async () => { const W = window.__wc, c = W.controls; c.setCruise(true); c.s.thr = 0.2; await new Promise((r) => setTimeout(r, 400)); const on = c.s.cruise && c.s.thr === 1; W.game.showHit(420, false); const hm = document.getElementById('h-hitmark')?.classList.contains('big'); c.setCruise(false); return { on, hm }; }); ok(cr.on, 'cruise control holds full throttle'); ok(cr.hm, 'hit marker shows damage');
  ok(!errs.length, 'no page / frame errors ' + JSON.stringify(errs.slice(0, 3)));
} catch (e) { ok(false, 'exception: ' + e.message.slice(0, 300)); }
console.log(`${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
