// Deterministic trailer renderer: virtual clock + scripted camera/staging, one JPEG per frame (any render speed).
//   node tools/trailer.mjs <h|v> <outDir> [probe=t1,t2,...]    h = 1280x720 (16:9), v = 720x1280 (9:16)
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const [, , FMT = 'h', OUT = '/tmp/trailer/h', PROBE] = process.argv; const FPS = 24, DUR = 22, V = FMT === 'v';
const W = V ? 720 : 1280, H = V ? 1280 : 720; fs.mkdirSync(OUT, { recursive: true });
const port = 3300 + (V ? 1 : 0), html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(port);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 200)));
await ctx.addInitScript((NW) => { window.__NW = NW;
  localStorage.setItem('wc_tut', '1'); localStorage.setItem('wc_settings', JSON.stringify({ preset: 'ultra', autoQuality: false }));
  let vt = 1000; const q = []; performance.now = () => vt; window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  window.__step = (ms) => { vt += ms; const cur = q.splice(0); for (const f of cur) f(vt); }; window.__auto = true; setInterval(() => { if (window.__auto) window.__step(16.7); }, 16);
}, !!process.env.NOWAKE);
await p.goto(`http://localhost:${port}/`); await p.waitForSelector('#pg-solo', { state: 'attached', timeout: 60000 }); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'Sourabhtilawat'); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.click('#dl-go');
await p.waitForSelector('#home-play'); await p.locator('#home-play').click(); await p.waitForTimeout(1500); await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await p.waitForTimeout(2500);

await p.evaluate(({ V, E }) => {
  window.__auto = false; window.__nowake = !!window.__NW; const G = window.__wc.game, D = window.__wcDbg, fx = G.fx; G.degrade = () => {}; G.adapt = () => {}; G.weatherLock = true; Object.assign(G.weather, E.WX ? JSON.parse(E.WX) : { storm: 0.3, rain: 0, fog: 0.03, windSpeed: 15, tod: 0.31, bliz: 0 });
  // HUD-free, black page
  const c = document.querySelector('canvas'), keep = new Set(); for (let e = c; e; e = e.parentElement) keep.add(e); document.querySelectorAll('body *').forEach((e) => { if (!keep.has(e) && !c.contains(e)) e.style.setProperty('display', 'none', 'important'); });
  // optional render skipping for fast-forward
  const r0 = G.renderer.render.bind(G.renderer), p0 = G.post ? G.post.render.bind(G.post) : null; window.__skip = false; G.renderer.render = (...a) => { if (!window.__skip) r0(...a); }; if (G.post) G.post.render = (...a) => { if (!window.__skip) p0(...a); };
  const K = V ? 0.72 : 1, PI = Math.PI, ease = (x) => x * x * (3 - 2 * x), cl = (x, a, b) => Math.max(a, Math.min(b, x));
  const mk = (id, x, z, h, spd, depth = 0) => { const def = G.defOf(id), mesh = D.buildShip(def); G.scene.add(mesh.root); const E = { def, mesh, x, z, h, spd, depth, wakeAcc: 0, dead: false, sinkT: 0, id }; G.poseShip(mesh, def, x, z, h, depth, 0.01, 0, false, 1); return E; };
  const sub = mk(E.SUB || 'shadow', -1050, 3100, PI / 2, 7, 15), dd = mk(E.ATK || 'aegis', -1000, 3100, PI / 2, 21), tg = mk(E.TGT || 'dreadnought', 300, 3100, PI / 2, 4);
  const mon = (() => { const def = G.defOf(E.MON || 'kraken'), mesh = D.buildShip(def); G.scene.add(mesh.root); mesh.root.position.set(500, -80, 3210); mesh.root.visible = false; return { def, mesh }; })();
  let missile = null, impacted = false, splitT = -1, shk = 0; const sinks = [];
  const step = (E, dt) => { E.x += Math.sin(E.h) * E.spd * dt; E.z -= Math.cos(E.h) * E.spd * dt; G.poseShip(E.mesh, E.def, E.x, E.z, E.h, E.depth, dt, E.dead ? E.sinkT : 0, false, E.dead ? 0 : 1); if (!window.__nowake) G.wake(E.mesh, E.def, { x: E.x, z: E.z, hdg: E.h, spd: E.spd, depth: E.depth }, dt, E, { sea: 0.5 }); };
  const cam = (x, y, z, lx, ly, lz) => { const s = fx.shake || 0, j = () => (Math.random() - 0.5) * s * 1.6; window.__camDebug = { x: x + j(), y: y + j(), z: z + j(), lx: lx + j() * 0.4, ly: ly + j() * 0.4, lz: lz + j() * 0.4 }; };
  // timeline (seconds of FILM): A deep 0-3.5, B chase 3.5-7.5, C missile 7.5-10.8, D impact 10.8-15.5, E monster 15.5-19, F pull-back 19-22
  window.__dir = (t) => {
    // simulation speed (slow motion on impact)
    let ts = 1; if (t >= 10.8 && t < 14.2) ts = t < 12.6 ? 0.2 : 0.2 + 0.8 * ease((t - 12.6) / 1.6); const dt = ts / 24; window.__dt = dt * 1000;
    sub.depth = 15 - cl(t - 2.5, 0, 9) * 0.9; step(sub, dt); if (t < 3.6) { fx.bubble(sub.x - Math.sin(sub.h) * 20, -sub.depth + 1, sub.z + 4); fx.bubble(sub.x - Math.sin(sub.h) * 24, -sub.depth + 2, sub.z + 2); }
    step(dd, dt); if (!tg.dead) step(tg, dt); G.stackSmoke(dd.mesh, dd.spd, dt, false); G.stackSmoke(tg.mesh, tg.spd, dt, tg.dead);
    if (t >= 7.5 && !missile) { missile = { s: 0, T: 3.3, x0: dd.x + 12, z0: dd.z, y0: 12 }; fx.missileLaunch(dd.x + 12, 14, dd.z, PI / 2, 1.3); G.flashAt(dd.x + 12, 14, dd.z, 900); }
    if (missile && !impacted) { missile.s += dt / missile.T; const s = Math.min(1, missile.s), tx = tg.x - 20, tz = tg.z; missile.x = missile.x0 + (tx - missile.x0) * s + (dd.spd * missile.T * 0.0); missile.z = missile.z0 + (tz - missile.z0) * s; missile.y = missile.y0 + 95 * Math.sin(PI * Math.pow(s, 0.8)) * (1 - s * 0.35) - s * 0;
      fx.smokeTrail(missile.x, missile.y, missile.z, 1.4); fx.smokeTrail(missile.x - 6, missile.y, missile.z, 1.2); fx.add.add(missile.x, missile.y, missile.z, 0, 0, 0, 0.1, 3, 6, [1, 0.9, 0.6, 1], [1, 0.4, 0.1, 0]);
      if (missile.s >= 1) { impacted = true; missile.hit = t; const x = tg.x, z = tg.z; fx.explosion(x, 10, z, 5.5); fx.explosion(x - 25, 14, z, 4); fx.addRing(x, z, 5, 220, 1.6, 0xffe2b0); fx.debris(x, 10, z, 30, 2); G.flashAt(x, 16, z, 4000); fx.shake = 1.6; for (let i = 0; i < 6; i++) D.addHitMark(tg.mesh, tg.def, x + (Math.random() - 0.5) * 60, 8, z + (Math.random() - 0.5) * 12, 90 + Math.random() * 200); splitT = 0; } }
    if (impacted) { splitT += dt; if (splitT > 0.35 && !tg.dead) { tg.dead = true; tg.spd = 1.5; } if (tg.dead) { tg.sinkT += dt; G.sinkFx(tg, tg.mesh, tg.def, tg.sinkT, dt); }
      for (const [at, o] of [[0.55, -55], [0.95, 40], [1.5, 80], [2.4, -20]]) if (splitT >= at && !sinks.includes(at)) { sinks.push(at); fx.explosion(tg.x + o, 12, tg.z + (Math.random() - 0.5) * 8, 1.6 + Math.random()); G.flashAt(tg.x + o, 14, tg.z, 1800); fx.shake = Math.max(fx.shake, 0.9); }
      if (Math.random() < dt * 14) fx.fire(tg.x + (Math.random() - 0.5) * 120, 8, tg.z + (Math.random() - 0.5) * 14, 2.2); }
    if (t >= 15.4) { const k = cl((t - 15.4) / 2.8, 0, 1); mon.mesh.root.position.y = -70 + 70 * ease(k); mon.mesh.root.visible = true; mon.mesh.root.position.x = 500; mon.mesh.root.position.z = 3210; mon.mesh.root.rotation.y = -PI / 2.6; window.__wcDbg.animateShip(mon.mesh, dt, G.t, { spd: 4, cam: G.camera.position }); if (k > 0.1 && k < 0.9 && Math.random() < 0.6) fx.splash(500 + (Math.random() - 0.5) * 70, 3210 + (Math.random() - 0.5) * 40, 2.2); }
    // ---- cameras
    const A = [t, 0, 0]; if (t < 3.5) { const k = t / 3.5; cam(-1000 - 6 * k, -9 + 1.5 * k, 3100 + (82 - 16 * k) * K, sub.x + 3, -sub.depth + 2.5, sub.z); }
    else if (t < 7.5) { const k = (t - 3.5); cam(dd.x - 95 * K + 33 * k, 4 + 1.2 * k, dd.z + (58 - 8 * k) * K, dd.x + 4, 9, dd.z); }
    else if (t < 10.8) { const k = (t - 7.5) / 3.3; if (!missile || !missile.x || k < 0.25) { const m = missile || { x: dd.x + 12, y: 14, z: dd.z }; cam(dd.x - 60 * K, 22 - 8 * k, dd.z + 38 * K, m.x + 40, m.y + 8, m.z); } else { const s = cl(k, 0, 1); cam(missile.x - 70 * K + 30 * s, missile.y + 14 + 30 * s, missile.z + 55 * K, missile.x + 60, missile.y - 14, missile.z); } }
    else if (t < 15.5) { const k = (t - 10.8) / 4.7, a = (205 + 90 * k) * PI / 180, r = (330 - 70 * k) * K; cam(tg.x + Math.cos(a) * r, 26 + 40 * k, tg.z + Math.sin(a) * r, tg.x, 16 + 6 * k, tg.z); }
    else if (t < 19) { const k = (t - 15.5) / 3.5; cam(170 + 40 * k, 14 + 4 * k, 3400 - 40 * k * K + (K < 1 ? 60 : 0), 500, 38 + 4 * k, 3210); }
    else { const k = ease((t - 19) / 3); cam(200 - 340 * k, 30 + 210 * k, 3500 + 260 * k, 380, 22, 3180); }
  };
}, { V, E: { SUB: process.env.SUB, ATK: process.env.ATK, TGT: process.env.TGT, MON: process.env.MON, WX: process.env.WX } });

const frames = Math.round(DUR * FPS); const probe = PROBE ? PROBE.split(',').map(Number) : null; const t0 = Date.now(); let f = 0;
const stepFrame = async (t, shot, path) => { await p.evaluate(({ t, skip }) => { window.__skip = skip; window.__dir(t); window.__step(window.__dt); }, { t, skip: !shot }); if (shot) { for (let k = 0; k < 3; k++) { try { await p.screenshot({ path, type: 'jpeg', quality: 93, timeout: 120000 }); break; } catch (e) { if (k === 2) throw e; } } } };
for (f = 0; f < frames; f++) {
  const t = f / FPS; const want = (probe ? probe.some((x) => Math.abs(x - t) < 0.5 / FPS) : true) && !fs.existsSync(`${OUT}/f_${String(f).padStart(4, '0')}.jpg`);
  await stepFrame(t, want, `${OUT}/f_${String(f).padStart(4, '0')}.jpg`); if (want && f % 24 === 0) console.log('frame', f, 'of', frames, ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
console.log('done', ((Date.now() - t0) / 1000).toFixed(0) + 's'); await b.close(); process.exit(0);
