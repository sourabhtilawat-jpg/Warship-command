// Look-dev: renders any ship/monster/place in the real game.  node tools/look.mjs <outDir> <shots.json>   shot: {n, id?, up?, paint?, cam:[x,y,z], at:[x,y,z], o:[x,z], tod?, storm?, anim?}

import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const OUT = process.argv[2] || "/tmp/sp", SHOTS = JSON.parse(fs.readFileSync(process.argv[3])), V = false;
const W = 1280, H = 720; fs.mkdirSync(OUT, { recursive: true });
const port = 3390, html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(port);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); const p = await ctx.newPage(); p.setDefaultTimeout(120000); p.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text().slice(0, 200)); }); p.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 200)));
await ctx.addInitScript((NW) => { window.__NW = NW;
  localStorage.setItem('wc_tut', '1'); localStorage.setItem('wc_settings', JSON.stringify({ preset: 'ultra', autoQuality: false }));
  let vt = 1000; const q = []; performance.now = () => vt; window.requestAnimationFrame = (f) => { q.push(f); return q.length; };
  window.__step = (ms) => { vt += ms; const cur = q.splice(0); for (const f of cur) f(vt); }; window.__auto = true; setInterval(() => { if (window.__auto) window.__step(16.7); }, 16);
}, !!process.env.NOWAKE);
await p.goto(`http://localhost:${port}/`); await p.waitForSelector('#pg-solo', { state: 'attached', timeout: 60000 }); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'Sourabhtilawat'); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.click('#dl-go');
await p.waitForSelector('#home-play'); await p.locator('#home-play').click(); await p.waitForTimeout(1500); await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await p.waitForTimeout(2500);
await p.waitForFunction(() => window.__wc.game.world.placed, null, { timeout: 60000 }).catch(() => console.log('scenery not placed'));
const errs = []; p.on('console', (m) => { if (/error|warn/i.test(m.type()) && !/WebSocket|favicon|GPU stall|ReadPixels/.test(m.text())) errs.push(m.text().slice(0, 300)); });
await p.evaluate(() => { window.__auto = false; const G = window.__wc.game; G.degrade = () => {}; G.adapt = () => {}; G.weatherLock = true; Object.assign(G.weather, { storm: 0.2, rain: 0, fog: 0.03, windSpeed: 10, tod: 0.36, bliz: 0 });
  const c = document.querySelector('canvas'), keep = new Set(); for (let e = c; e; e = e.parentElement) keep.add(e); document.querySelectorAll('body *').forEach((e) => { if (!keep.has(e) && !c.contains(e)) e.style.setProperty('display', 'none', 'important'); }); const r0 = G.renderer.render.bind(G.renderer), p0 = G.post?.render.bind(G.post); window.__skip = false; G.renderer.render = (...a) => { if (!window.__skip) r0(...a); }; if (p0) G.post.render = (...a) => { if (!window.__skip) p0(...a); }; });
for (const s of SHOTS) {
  const info = await p.evaluate(async (s) => { const G = window.__wc.game, D = window.__wcDbg; if (window.__cur) { G.scene.remove(window.__cur.root); window.__cur = null; } const [ox, oz] = s.o || [-1000, 3100]; let r = {};
    if (s.id) { const def = G.defOf(s.id), m = D.buildShip(def, { up: s.up, paint: s.paint }); await m.swap; G.scene.add(m.root); window.__cur = m; window.__pose = (k) => { G.poseShip(m, def, ox, oz, s.h || 0, s.depth || 0, 0.016, 0, false, 1); D.animateShip(m, 0.016, (s.anim || 0) + k * 0.016, { spd: 8, cam: G.camera.position }); if (s.atk && m.parts.monster) m.parts.monster.uni.uG.value = 1; }; let tr = 0, dc = 0; m.hi.traverse((o) => { if (o.isMesh) { dc++; tr += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; } }); r = { len: def.len, tris: tr | 0, meshes: dc, turrets: m.parts.turrets.length, pbr: m.parts.pbr?.kind }; } else window.__pose = () => {};
    G.weather.tod = s.tod ?? 0.36; G.weather.storm = s.storm ?? 0.2; const L = s.id ? r.len : 1, c = s.cam, a = s.at || [0, 0.05, 0]; window.__camDebug = { x: ox + c[0] * L, y: c[1] * L, z: oz + c[2] * L, lx: ox + a[0] * L, ly: a[1] * L, lz: oz + a[2] * L }; window.__skip = true; for (let k = 0; k < 4; k++) { window.__pose(k); G.world.envT = 0; window.__step(16); } window.__skip = false; window.__pose(5); window.__step(16); r.calls = G.renderer.info.render.calls; r.rt = G.renderer.info.render.triangles; return r; }, s);
  console.log(s.n, JSON.stringify(info)); await p.screenshot({ path: `${OUT}/${s.n}.jpg`, type: 'jpeg', quality: 90, timeout: 150000 });
}
console.log('issues', [...new Set(errs)].slice(0, 6)); await b.close(); process.exit(0);
