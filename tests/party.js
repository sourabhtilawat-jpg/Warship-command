// Room-code (serverless) mode: host browser runs the game server; guest joins by code over WebRTC; both deploy into one battle.
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✘ ') + m); };
const broker = spawn('npx', ['peerjs', '--port', '9111', '--host', '127.0.0.1'], { stdio: 'ignore' }); await sleep(2500);
const html = fs.readFileSync('client/dist-party/index.html');
const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3199);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-features=WebRtcHideLocalIpsWithMdns', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
const URL_ = 'http://localhost:3199/?broker=127.0.0.1:9111';
async function open(name) { const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }); const p = await ctx.newPage(); await ctx.addInitScript(() => { localStorage.setItem('wc_tut', '1'); if (!localStorage.getItem('wc_settings')) localStorage.setItem('wc_settings', JSON.stringify({ preset: 'low' })); }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.goto(URL_); await p.waitForSelector('#pg-host', { timeout: 120000 }); return p; }
async function register(p, name) { await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', name); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 20000 }); await p.click('#dl-go'); await p.waitForSelector('.modal', { state: 'detached' }); await p.waitForSelector('#home-play'); }
try {
  const H = await open('host'); await H.click('.gdc summary'); await H.fill('#pg-dc', 'https://discord.gg/wctest'); await H.click('#pg-host'); await H.waitForSelector('#party-badge', { timeout: 30000 });
  const code = (await H.textContent('#party-badge')).match(/CODE ([A-Z0-9]{5})/)?.[1]; ok(!!code, 'host got a room code: ' + code);
  await register(H, 'hosty'); ok(true, 'host registered an account against its in-browser database');
  const G = await open('guest'); await G.fill('#pg-code', code); await G.click('#pg-join'); await G.waitForSelector('#party-badge', { timeout: 30000 }); ok(true, 'guest joined by code over WebRTC');
  await register(G, 'guesty'); ok(true, 'guest registered through the host');
  { const me = await G.evaluate(() => window.__wc.api('/me')); const total = await G.evaluate(() => window.__wc.api('/shop/ships').then((x) => x.length).catch(() => 0)); ok(me.owned.length >= 26 && me.gold >= 2000000, `party room: guest owns all ships (${me.owned.length}) and has ${me.gold} gold`); }
  for (const p of [H, G]) { await p.locator('#home-play').click({ timeout: 30000 }); await p.fill('#d-fleet', 'crew').catch(() => {}); await p.click('#d-go'); }
  await Promise.all([H, G].map((p) => p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 40000 })));
  ok(true, 'both players deployed into a live battle');
  await sleep(2500);
  const srv = await H.evaluate(() => { const h = globalThis.__wcHub; const out = []; for (const r of h.rooms.values()) for (const sh of r.ships.values()) if (sh.kind !== 'ai') out.push({ room: r.id, name: sh.name, x: Math.round(sh.s.x), z: Math.round(sh.s.z) }); return out; });
  ok(srv.length === 2 && srv[0].room === srv[1].room, 'host server has both players in the same battle room ' + JSON.stringify(srv));
  const g0 = srv.find((x) => x.name === 'guesty'); const z0 = g0 && { x: g0.x, z: g0.z }; await G.keyboard.down('KeyW'); await sleep(3000); console.log('  [diag] guest thr', await G.evaluate(() => window.__wc.game.controls.s.thr), 'spd', await G.evaluate(() => window.__wc.game.me.S.spd)); await G.keyboard.up('KeyW'); await sleep(500); console.log('  [diag] host sees guest inp', await H.evaluate(() => { for (const r of globalThis.__wcHub.rooms.values()) for (const sh of r.ships.values()) if (sh.name === 'guesty') return JSON.stringify([sh.inp, sh.s.spd]); }));
  const z1 = await H.evaluate(() => { for (const r of globalThis.__wcHub.rooms.values()) for (const sh of r.ships.values()) if (sh.name === 'guesty') return { x: Math.round(sh.s.x), z: Math.round(sh.s.z) }; });
  ok(!!z0 && Math.hypot(z1.x - z0.x, z1.z - z0.z) > 5, `guest input over WebRTC moves the guest ship on the host (${JSON.stringify(z0)} → ${JSON.stringify(z1)})`);
  const gme = await G.evaluate(() => { const m = window.__wc.game.me?.S; return m ? [Math.round(m.x), Math.round(m.z)] : null; }); ok(!!gme && Math.hypot(gme[0] - z1.x, gme[1] - z1.z) < 120, 'guest client state matches host authority ' + JSON.stringify(gme));
  await G.evaluate(() => window.__wc.ui.showMenu('deploy')).catch(() => {}); await sleep(1200);
  console.log('  [diag] cfg', JSON.stringify(await G.evaluate(() => window.__wc.api('/voice/config').catch((e) => e.message))), await H.evaluate(() => process.env.DISCORD_INVITE));
  ok((await G.evaluate(() => window.__wc.Net.discord)) === 'https://discord.gg/wctest', 'guest received the host Discord invite link through the host config');
  ok(await G.evaluate(() => [...document.querySelectorAll('#menu button')].some((b) => b.textContent.includes('Discord'))), 'Discord voice button shown in the menu');
  // ---- single player (fully offline, no peer/broker)
  const S = await open('solo'); await S.click('#pg-solo'); await S.waitForSelector('#party-badge', { timeout: 90000 }); ok((await S.textContent('#party-badge')).includes('SINGLE PLAYER'), 'single-player starts with no room code');
  await register(S, 'loner'); await S.locator('#home-play').click({ timeout: 30000 }); await S.click('#d-go'); await S.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 40000 }); await S.waitForFunction(() => { let n = 0; for (const r of globalThis.__wcHub.rooms.values()) for (const sh of r.ships.values()) if (sh.kind === 'ai') n++; return n > 0; }, null, { timeout: 150000 }).catch(() => {});
  const solo = await S.evaluate(() => { const h = globalThis.__wcHub; let ai = 0, humans = 0; for (const r of h.rooms.values()) for (const sh of r.ships.values()) sh.kind === 'ai' ? ai++ : humans++; return { ai, humans }; });
  ok(solo.humans === 1 && solo.ai > 0, 'solo battle is populated with AI fleets ' + JSON.stringify(solo));
  ok(H.errs.length + G.errs.length + S.errs.length === 0, 'no page errors ' + JSON.stringify([...H.errs, ...G.errs].slice(0, 3)));
} catch (e) { ok(false, 'exception: ' + e.message.split('\n').slice(0,3).join(' ')); }
console.log(`\n${pass} passed, ${fail} failed`); await browser.close(); web.close(); broker.kill(); process.exit(fail ? 1 : 0);
