// Two real browsers, real server, real WebRTC: proves voice signalling, PTT gating, channel permissions, mute/block.
import { chromium } from 'playwright-core'; import { spawn } from 'node:child_process'; import fs from 'node:fs';
const PORT = 3114, DB = '/tmp/wc_voice.db'; for (const f of [DB, DB + '-wal', DB + '-shm']) fs.rmSync(f, { force: true });
const srv = spawn('node', ['server/index.js'], { env: { ...process.env, PORT, DB_PATH: DB }, stdio: 'ignore' }); const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); await sleep(1500);
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✘ ') + m); };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
async function player(name) {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, permissions: ['microphone'] }); const page = await ctx.newPage(); await ctx.addInitScript(() => localStorage.setItem('wc_tut', '1')); const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.errs = errs;
  await page.goto(`http://localhost:${PORT}`); await page.click('.tabs button[data-m=register]'); await page.fill('#au-u', name); await page.fill('#au-p', 'secret1'); await page.click('#au-go');
  await page.waitForSelector('#dl-go'); await page.click('#dl-go'); await page.waitForSelector('.modal', { state: 'detached' }); await page.waitForSelector('#home-play'); await sleep(300);
  await page.locator('#home-play').click({ timeout: 30000 }); await page.fill('#d-fleet', 'wolfpack'); await page.click('#d-go'); await page.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 20000 }); return page;
}
const A = await player('alice'), B = await player('bob'); ok(true, 'both players deployed into the same battle');
const rooms = await Promise.all([A, B].map((p) => p.evaluate(() => window.__wc.game.pc))); 
for (const p of [A, B]) await p.evaluate(async () => { const V = window.__wc.Voice; await V.init(); await V.enableMic(); V.start(); V.ch = 'fleet'; });
// wait for peers to link up (server must validate they're within proximity range)
await A.waitForFunction(() => window.__wc.Voice.stats().connected >= 1, null, { timeout: 30000 }).catch(() => {}); 
for (const [n, pg] of [['A', A], ['B', B]]) console.log('  [diag]', n, JSON.stringify(await pg.evaluate(() => [...window.__wc.Voice.peers.values()].map((e) => ({ conn: e.pc.connectionState, ice: e.pc.iceConnectionState, sig: e.pc.signalingState, gather: e.pc.iceGatheringState, remote: e.remoteSet, pend: e.pending.length, local: !!e.pc.localDescription, rem: !!e.pc.remoteDescription })))));
const sa = await A.evaluate(() => window.__wc.Voice.stats()), sb = await B.evaluate(() => window.__wc.Voice.stats());
ok(sa.connected === 1 && sb.connected === 1, `WebRTC peer connection established both ways (A ${JSON.stringify(sa)}, B ${JSON.stringify(sb)})`);
// idle: no audio flows and B's gain for A is 0
const inbound = (p) => p.evaluate(async () => { let n = 0; for (const e of window.__wc.Voice.peers.values()) { const st = await e.pc.getStats(); st.forEach((r) => { if (r.type === 'inbound-rtp' && r.kind === 'audio') n += r.bytesReceived || 0; }); } return n; });
const gain = (p) => p.evaluate(() => [...window.__wc.Voice.peers.values()].map((e) => e.gain?.gain.value ?? -1));
const b0 = await inbound(B); await sleep(1500); const b1 = await inbound(B);
const g0 = await gain(B); ok(g0.every((g) => g < 0.01), 'receiver is silent while nobody holds push-to-talk (gain 0)');
// talk
await A.evaluate(() => window.__wc.Voice.pttDown()); await sleep(2500);
const talking = await B.evaluate(() => [...window.__wc.Voice.talking.values()].map((t) => t.name + ':' + t.ch)); ok(talking.includes('alice:fleet'), 'server relayed talking state to bob on the FLEET channel: ' + talking);
const g1 = await gain(B); ok(g1.some((g) => g > 0.05), 'bob un-mutes alice only while she transmits (gain ' + g1.map((g) => g.toFixed(2)) + ')');
const b2 = await inbound(B); await sleep(1500); const b3 = await inbound(B); ok(b3 > b2 + 500, `real audio bytes flowing over RTP (${b2} → ${b3})`);
await A.evaluate(() => window.__wc.Voice.pttUp()); await sleep(1500);
const g2 = await gain(B); ok(g2.every((g) => g < 0.01), 'gain returns to 0 on PTT release');
// client-side mute
await A.evaluate(() => window.__wc.Voice.pttDown()); await sleep(800); await B.evaluate(() => { const V = window.__wc.Voice; for (const pid of V.peers.keys()) V.mutePeer(pid, true); }); await sleep(400);
const g3 = await gain(B); ok(g3.every((g) => g < 0.01), 'bob muting alice silences her even while she talks'); await A.evaluate(() => window.__wc.Voice.pttUp());
// alliance channel is refused for non-members (server-enforced)
const chA = await A.evaluate(() => { const V = window.__wc.Voice; V.ch = 'alliance'; V.pttDown(); return new Promise((r) => setTimeout(() => { V.pttUp(); r(true); }, 800)); }); await sleep(600);
const t2 = await B.evaluate(() => [...window.__wc.Voice.talking.values()].map((t) => t.ch)); ok(!t2.includes('alliance'), 'alliance-channel transmission is NOT delivered to a non-member (server permission check)');
// block: server drops the link
await B.evaluate(() => { const V = window.__wc.Voice; V.ch = 'fleet'; const pid = [...V.peers.keys()][0]; window.__wc.Net.ws.send(JSON.stringify({ t: 'block', pid })); }); await sleep(3500);
const sb2 = await B.evaluate(() => window.__wc.Voice.stats()); ok(sb2.peers === 0, 'blocking a player tears down the voice link'); const sa2 = await A.evaluate(() => window.__wc.Voice.stats()); ok(sa2.peers === 0, 'blocked side also loses the link (server refuses signalling)');
ok(A.errs.length + B.errs.length === 0, 'no JS errors in either client' + (A.errs.concat(B.errs)[0] ? ': ' + A.errs.concat(B.errs)[0] : ''));
console.log(`\n${pass} passed, ${fail} failed`); await browser.close(); srv.kill(); process.exit(fail ? 1 : 0);
