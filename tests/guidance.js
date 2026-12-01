// Attack guidance + cinematic slow-mo: synthetic hit/sink events drive the real client; checks arrows, banner, slow-mo and its recovery.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const html = fs.readFileSync('client/dist-party/index.html'); const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3197);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 } }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await ctx.addInitScript(() => localStorage.setItem('wc_tut', '1'));
await p.goto('http://localhost:3197/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'Sourabhtilawat'); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.click('#dl-go');
await p.waitForSelector('#home-play'); await p.click('#home-play'); await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(2000);
const r = await p.evaluate(async () => {
  const g = window.__wc.game, me = g.me, out = {}; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  g.ents.set(9001, { id: 9001, n: 'Pirate Raider', last: { x: me.S.x + 600, z: me.S.z, k: 1 } });
  g.handleEvent({ k: 'hit', t: me.id, a: 9001, d: 30, c: 0, x: me.S.x, y: 5, z: me.S.z }); await sleep(300);
  out.arrow = !!document.querySelector('#h-threat .thr'); out.banner = document.querySelector('#h-attack')?.textContent || ''; out.bannerOn = document.querySelector('#h-attack')?.classList.contains('on');
  g.handleEvent({ k: 'hit', t: me.id, a: 424242, d: 10, c: 0, x: me.S.x, y: 5, z: me.S.z }); out.unseen = document.querySelector('#h-attack')?.textContent || '';
  g.cine.cool = 0; g.slowMo(1.2, 0.25); await sleep(500); out.slowScale = g.timeScale; out.bars = document.body.classList.contains('cine'); for (let i = 0; i < 60 && g.cine.t > 0; i++) await sleep(250); out.after = g.timeScale; out.barsAfter = document.body.classList.contains('cine');
  g.settings.cinematic = false; g.cine.cool = 0; g.slowMo(1, 0.2); out.disabled = g.cine.t <= 0; g.settings.cinematic = true;
  const big = me.you.mhp * 0.4; g.cine.cool = 0; g.handleEvent({ k: 'hit', t: me.id, a: 9001, d: big, c: 0, x: me.S.x, y: 5, z: me.S.z }); out.bigHit = g.cine.t > 0;
  // aim assist: a moving enemy slightly off the crosshair gets a lead-point aim; one far off the crosshair does not
  const cam = g.camera, d = cam.up.clone(); cam.getWorldDirection(d); const sel = me.you.wp[g.sel], range = 700;
  const place = (off) => { const L = Math.atan2(d.x, -d.z) + off, R = 450; return { x: cam.position.x + Math.sin(L) * R, z: cam.position.z - Math.cos(L) * R }; };
  const near = place(0.03); g.ents.set(9002, { id: 9002, r: 'e', n: 'T', last: { x: near.x, z: near.z }, x: near.x, z: near.z, h: 0, v: 14, def: { height: 12 } });
  const a1 = g.aimAssist(me, cam, d, range, sel); out.assist = !!a1 && a1[2] === 9002 && Math.abs(a1[0] - near.x) + Math.abs(a1[1] - near.z) > 1; g.ents.delete(9002);
  const far = place(0.6); g.ents.set(9003, { id: 9003, r: 'e', n: 'T', last: { x: far.x, z: far.z }, x: far.x, z: far.z, h: 0, v: 14, def: { height: 12 } }); out.noAssist = !g.aimAssist(me, cam, d, range, sel); g.ents.delete(9003);
  return out; });
ok(r.arrow, 'attacker arrow appears around the crosshair'); ok(/HIT FROM \d{3}° [NESW]{1,2} · Pirate Raider · 600 m/.test(r.banner) && r.bannerOn, `banner shows bearing, name, range ("${r.banner}")`);
ok(/UNSEEN|HIT ON/.test(r.unseen), 'unseen attacker is reported honestly'); ok(r.slowScale < 0.6 && r.bars, `slow-mo engages (time scale ${r.slowScale?.toFixed(2)}, letterbox on)`);
ok(r.after === 1 && !r.barsAfter, 'time returns to normal and bars retract'); ok(r.disabled, 'settings toggle disables slow-mo'); ok(r.bigHit, 'a heavy hit on you triggers slow-mo');
ok(r.assist, 'aim assist leads a moving enemy near the crosshair'); ok(r.noAssist, 'aim assist ignores enemies far from the crosshair');
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await b.close(); srv.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
