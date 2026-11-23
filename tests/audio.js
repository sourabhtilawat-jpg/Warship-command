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
  await p.addInitScript(([perf, tut]) => { const s = JSON.parse(localStorage.getItem('wc_settings') || '{}'); if (perf) s.perf = true; localStorage.setItem('wc_settings', JSON.stringify(s)); if (!tut) localStorage.setItem('wc_tut', '1'); }, [perf, tut]);
  await p.goto('http://localhost:3198/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
  await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', name); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.click('#dl-go');
  await p.waitForSelector('.modal', { state: 'detached', timeout: 20000 }).catch(() => {}); await p.locator('#home-play').click({ timeout: 30000 }); await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await sleep(1200);
  return { p, errs, ctx };
}
const room = (p) => p.evaluate(() => { const h = globalThis.__wcHub; const r = [...h.rooms.values()].find((x) => x.clients.size); return !!r; });

console.log('— ElevenLabs samples');
{ const { p, errs, ctx } = await boot('aud1'); await sleep(2500);
  const r = await p.evaluate(async () => { const A = window.__wc.Audio; for (let i = 0; i < 40 && Object.keys(A.buf).length < 14; i++) await new Promise((r) => setTimeout(r, 250));
    const names = Object.keys(A.buf), dur = Object.fromEntries(names.map((k) => [k, +A.buf[k].duration.toFixed(1)]));
    const played = {}; for (const n of ['horn', 'big', 'gun', 'expl', 'splash', 'thunder', 'missile', 'ping', 'bell', 'creak', 'groan', 'rogue', 'crack', 'calve', 'heal', 'sink']) { try { played[n] = A.play(n, { x: 0, y: 5, z: 0 }, 0.01); } catch (e) { played[n] = String(e); } }
    return { names, dur, played, loops: !!(A.amb.s_ocean && A.amb.s_wind), state: A.ctx.state }; });
  ok(r.names.length === 14, 'all 14 samples decoded (' + r.names.length + ')'); ok(Object.values(r.dur).every((d) => d > 2.5 && d <= 30.1), 'durations sane ' + JSON.stringify(r.dur));
  ok(Object.values(r.played).every((v) => v === true), 'every mapped sfx plays a sample: ' + JSON.stringify(r.played)); ok(r.loops, 'ocean + wind sample loops running');
  console.log('— voice callouts');
  const v = await p.evaluate(async () => { const C = window.__wc.Callouts; for (let i = 0; i < 40 && Object.keys(C.buf).length < 19; i++) await new Promise((r) => setTimeout(r, 250));
    const n = Object.keys(C.buf).length, durs = Object.values(C.buf).map((b) => b.duration);
    localStorage.setItem('wc_settings', JSON.stringify({ voiceMode: 'all' })); C.lastAny = -1e9; C.last = {}; C.playing = null; const first = C.say('welcome'), again = C.say('welcome'), dmg = C.say('damage'), low = C.say('hit'), urgent = C.say('abandon'), pend = C.say('nonexistent');
    localStorage.setItem('wc_settings', JSON.stringify({ callouts: false, voiceMode: 'all' })); C.lastAny = -1e9; C.last = {}; C.playing = null; const off = C.say('contact'); localStorage.setItem('wc_settings', JSON.stringify({ voiceMode: 'all' })); C.lastAny = -1e9; C.last = {}; C.playing = null; const on = C.say('contact');
    return { dmg, n, min: Math.min(...durs), max: Math.max(...durs), first, again, low, urgent, pend, off, on }; });
  ok(v.n === 19, '19 voice lines decoded (' + v.n + ')'); ok(v.min > 1.5 && v.max < 4.6, 'line lengths sane ' + v.min.toFixed(1) + '–' + v.max.toFixed(1) + ' s');
  ok(v.first === true && v.again === false, 'line plays once, cooldown blocks repeat'); ok(v.dmg === true && v.low === false && v.urgent === true, 'low-priority line does not talk over another; urgent one interrupts');
  ok(v.pend === false, 'unknown line is skipped without error'); ok(v.off === false && v.on === true, 'Settings toggle disables / re-enables callouts');
  { const r = await p.evaluate(async () => { const A = window.__wc.Audio; A.voiceDuck(0.5); const d = A.sfxG.gain.value; await new Promise((x) => setTimeout(x, 3500)); A.unduck(); await new Promise((x) => setTimeout(x, 800)); return { d, after: A.sfxG.gain.value, vol: A.vol.sfx, ducked: A.ducked, finite: Number.isFinite(A.sfxG.gain.value) && Number.isFinite(A.genG.gain.value) }; });
    ok(r.finite && Math.abs(r.after - r.vol) < 0.05 && !r.ducked, 'effects volume fully returns after a voice line (never stuck muted): ' + JSON.stringify(r)); }
  const before = await p.evaluate(() => 0); await p.evaluate(() => { window.__wc.Audio.sfx('horn', null, 1); window.__wc.Audio.sfx('expl', { x: 10, y: 5, z: 10 }, 2, 500); window.__wc.Audio.updateAmbient({ speedFrac: 0.5, wind: 0.5, rain: 0, sea: 0.5, bliz: 0.5 }); }); await sleep(500);
  ok(errs.length === 0, 'no page errors with samples' + (errs[0] ? ': ' + errs[0] : '')); await ctx.close(); }
await b.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
