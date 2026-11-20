// End-to-end browser test: real server + headless Chrome (SwiftShader WebGL). Registers, buys, deploys, fights, checks for console errors.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const PORT = 3111, URL = `http://localhost:${PORT}`; const DB = '/tmp/wc_e2e.db'; for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true });
const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT, DB_PATH: DB, MOD_USERS: 'tester' }, stdio: ['ignore', 'pipe', 'pipe'] }); let slog = ''; srv.stdout.on('data', (d) => (slog += d)); srv.stderr.on('data', (d) => (slog += d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); await sleep(1500);
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✘ ') + m); };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['microphone'] }); const page = await ctx.newPage(); await ctx.addInitScript(() => localStorage.setItem('wc_tut', '1'));
const errors = []; page.on('pageerror', (e) => errors.push('pageerror: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 3).join('\n'))); page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(URL); await page.waitForSelector('#au-u', { timeout: 20000 }); ok(true, 'auth screen rendered');
await page.screenshot({ path: 'tests/shots/1_auth.png' });
await page.click('.tabs button[data-m=register]'); await page.fill('#au-u', 'tester'); await page.fill('#au-p', 'secret1'); await page.click('#au-go');
await page.waitForSelector('#menu', { timeout: 15000 }); ok(true, 'registered + menu shown (WebSocket auth ok)');
await page.waitForSelector('#dl-go', { timeout: 8000 }); ok(true, 'daily login modal shown'); await page.click('#dl-go'); await page.waitForSelector('.modal', { state: 'detached', timeout: 8000 }); await sleep(1200); await page.screenshot({ path: 'tests/shots/2_menu.png' });
// home screen comes first (player chooses Play / Shipyard / ...), not the deploy form
ok(await page.$('#home-play') !== null && await page.$('#d-go') === null, 'home menu shows first; Deploy is not forced'); await page.screenshot({ path: 'tests/shots/2_home.png' });
// shipyard
await page.click('#nav button[data-p=yard]'); await page.waitForSelector('#yard .list', { timeout: 8000 }); await sleep(800); ok(true, 'shipyard opened');
await page.screenshot({ path: 'tests/shots/3_yard_viper.png' });
const ids = await page.evaluate(() => [...document.querySelectorAll('#yard [data-s]')].map((n) => n.dataset.s)); ok(ids.length === 26, `shipyard lists ${ids.length} ships`);
// cycle through every ship model to catch builder errors
let built = 0; for (const id of ids) { await page.evaluate((i) => document.querySelector(`#yard [data-s="${i}"]`).click(), id); await sleep(60); built++; }
ok(built === 26 && errors.length === 0, 'all 26 ship models built without errors' + (errors.length ? ': ' + errors[0] : ''));
await page.evaluate(() => document.querySelector('#yard [data-s="aegis"], #yard [data-s]:nth-of-type(12)')?.click()); await sleep(300);
for (const sid of ['frigate_a', 'carrier', 'sub']) { /* optional captures */ }
await page.evaluate((i) => document.querySelector(`#yard [data-s="${i}"]`).click(), ids[Math.floor(ids.length / 2)]); await sleep(600); await page.screenshot({ path: 'tests/shots/4_yard_mid.png' });
await page.click('#y-back'); await page.waitForSelector('#panel #d-go'); 
// deploy
await page.locator('#home-play').click({ timeout: 30000 }); await page.click('#d-go'); await page.waitForSelector('#hud:not(.hidden) #h-status', { timeout: 15000 }); ok(true, 'deployed into battle (welcome + HUD)');
await page.waitForFunction(() => window.__wc.game.ready, null, { timeout: 15000 }); ok(true, 'first server snapshot received');
await sleep(2500);
const st = await page.evaluate(() => { const g = window.__wc.game; return { x: g.me.S.x, z: g.me.S.z, hp: g.me.you.hp, ents: g.ents.size, fps: g.fps }; }); ok(Number.isFinite(st.x), `own ship at ${Math.round(st.x)},${Math.round(st.z)}`);
await page.screenshot({ path: 'tests/shots/5_battle_idle.png' });
// drive: throttle up + steer, check prediction matches server
await page.keyboard.down('KeyW'); await sleep(2500); await page.keyboard.up('KeyW'); await page.keyboard.down('KeyD'); await sleep(1200); await page.keyboard.up('KeyD'); await sleep(1500);
const mv = await page.evaluate(() => { const g = window.__wc.game, S = g.me.S, A = g.me.A; return { spd: S.spd, err: Math.hypot(S.x - A.x, S.z - A.z), thr: g.controls.s.thr, hdg: S.hdg }; });
ok(mv.spd > 3, `ship accelerates (speed ${mv.spd.toFixed(1)} m/s)`); ok(mv.err < 40, `prediction within ${mv.err.toFixed(1)} m of server`);
// fire + weapon switch + map + chat
await page.mouse.move(640, 360); await page.mouse.down(); await sleep(1500); await page.mouse.up();
await page.keyboard.press('Digit2'); await page.keyboard.press('KeyE'); await page.keyboard.press('KeyM'); await page.waitForSelector('#map canvas', { timeout: 3000 }); await sleep(400); ok(true, 'tactical map opens'); await page.screenshot({ path: 'tests/shots/6_map.png' }); await page.click('#mp-back'); await sleep(300); ok(await page.$('#map') === null, 'map BACK button closes the map (desktop)'); await page.keyboard.press('KeyM'); await page.waitForSelector('#map canvas'); await page.keyboard.press('KeyM'); await sleep(200);
await page.keyboard.press('Enter'); await page.keyboard.type('hello fleet'); await page.keyboard.press('Enter'); await sleep(800);
const chat = await page.evaluate(() => document.querySelector('#h-chatlog').textContent); ok(/hello fleet/.test(chat), 'chat message round-trips through server');
// voice: enable mic with fake device, press PTT
const vs = await page.evaluate(async () => { const V = window.__wc.Voice; await V.init(); await V.enableMic(); V.start(); V.pttDown(); const on = V.ptt && V.track.enabled; V.pttUp(); return { mic: V.micOk, on, off: !V.track.enabled }; });
ok(vs.mic && vs.on && vs.off, 'WebRTC mic capture + push-to-talk gating works (track enabled only while held)');
// camera modes + screenshots
await page.keyboard.press('KeyC'); await sleep(500); await page.screenshot({ path: 'tests/shots/7_bridge.png' }); await page.keyboard.press('KeyC');
await page.evaluate(() => { window.__wc.game.weatherLock = true; const w = window.__wc.game.weather; w.storm = 0.9; w.rain = 0.9; w.tod = 0.78; }); await sleep(1200); await page.screenshot({ path: 'tests/shots/8_storm_night.png' });
const st2 = await page.evaluate(() => ({ fps: window.__wc.game.fps, hp: window.__wc.game.me.you.hp }));
console.log('  fps (SwiftShader software GL):', st2.fps);
// pause + leave
await page.keyboard.press('Escape'); await page.waitForSelector('.modal #pz-leave'); await page.click('#pz-leave'); await page.waitForSelector('#menu', { timeout: 8000 }); ok(true, 'leave battle returns to menu');
// other panels render
for (const p of ['missions', 'alliance', 'board', 'profile', 'settings']) { await page.click(`#nav button[data-p=${p}]`); let len = 0; try { await page.waitForFunction((n) => document.querySelector('#panel h2')?.innerText.toLowerCase().includes(n) || document.querySelector('#panel')?.innerText.length > 60, p, { timeout: 8000 }); } catch {} len = await page.evaluate(() => document.querySelector('#panel').innerText.length); ok(len > 40, `panel "${p}" renders`); }
await page.screenshot({ path: 'tests/shots/9_settings.png' });
const real = errors.filter((e) => !/favicon|ERR_|net::|WebGL.*(swiftshader|performance)|GPU stall|GL Driver Message/i.test(e)); ok(real.length === 0, 'no JS runtime errors' + (real.length ? '\n' + real.slice(0, 5).join('\n') : ''));
console.log(`\n${pass} passed, ${fail} failed`); await browser.close(); srv.kill(); if (fail) { console.log('--- server log ---\n' + slog.slice(-1500)); } process.exit(fail ? 1 : 0);
