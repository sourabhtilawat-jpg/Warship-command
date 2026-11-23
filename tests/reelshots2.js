// Promo-reel stills: landscape yard hero shots (cropped to 9:16 later) + portrait battle shots with fire/explosions. HUD hidden.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const OUT = '/tmp/reel/st/';
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3193);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
async function boot(w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); const p = await ctx.newPage(); await ctx.addInitScript(() => localStorage.setItem('wc_tut', '1'));
  await p.goto('http://localhost:3193/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
  await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'reel' + (Date.now() % 99999)); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 20000 }); await p.click('#dl-go'); await p.waitForSelector('.modal', { state: 'detached' }); await sleep(1200); return [ctx, p];
}
if (process.argv[2] !== 'battle') {
  const [ctx, p] = await boot(960, 540); await p.evaluate(() => { document.querySelector('#menu')?.remove(); window.__wc.game.mode = 'yard'; window.__wc.game.weather.rain = 0; });
  const yard = [['poseidon', 0.9, 0.08, 0.7, 0.68, 'carrier'], ['leviathan', -0.7, 0.07, 0.7, 0.7, 'battleship'], ['titan', 0.55, 0.07, 0.8, 0.3, 'destroyer'], ['corsair', 1.2, 0.07, 0.8, 0.72, 'corvette'], ['atomic', -1.0, 0.08, 0.7, 0.66, 'cruiser'], ['valkyrie', 2.2, 0.07, 0.8, 0.3, 'valk']];
  for (const [id, yaw, pitch, dist, tod, name] of yard) { await p.evaluate(([id, yaw, pitch, dist, tod]) => { const g = window.__wc.game; g.weather.tod = tod; g.setShowcase({ id }); g.yard.yaw = yaw; g.yard.pitch = pitch; g.yard.dist = dist; document.querySelectorAll('#app > *:not(canvas)').forEach(() => {}); }, [id, yaw, pitch, dist, tod]); await sleep(2400); await p.screenshot({ path: OUT + 'L_' + name + '.png' }); console.log('L_' + name); }
  await ctx.close();
} else {
  const [ctx, p] = await boot(540, 960); await p.click('#home-play', { timeout: 30000 }); await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 60000 }); await sleep(2500);
  const act = (a) => p.evaluate((x) => window.__wc.controls.h.onAction(x), a); await act('hudToggle'); await p.addStyleTag({ content: '#touch,.tb,#h-banner,#h-cross,#h-compass,.pill,#h-mode,#threat,#h-top{display:none!important} body > div:not(#app):not(.cine){display:none!important}' }); console.log(await p.evaluate(() => [...document.body.children].map((e) => e.tagName + '#' + e.id + '.' + e.className).join(' | ')));
  await p.evaluate(() => { const g = window.__wc.game; g.weather.tod = 0.7; g.weather.rain = 0; }); await sleep(1500); await p.screenshot({ path: OUT + 'B_chase_dusk.png' });
  await act('cam'); await sleep(1200); await p.screenshot({ path: OUT + 'B_tactical_dusk.png' }); await act('cam'); await act('cam'); await sleep(500);
  await p.evaluate(() => { window.__wc.game.myBurnT = 14; }); await sleep(2500); await p.evaluate(() => { window.__wc.game.myBurnT = 14; }); await sleep(800); await p.screenshot({ path: OUT + 'B_burning.png' });
  await p.evaluate(() => { const g = window.__wc.game, S = g.me.S; for (let i = 0; i < 6; i++) { const a = S.hdg + (Math.random() - 0.5) * 0.9; g.fx.explosion(S.x + Math.sin(a) * (120 + i * 40), 12, S.z - Math.cos(a) * (120 + i * 40), 1.3, true); } }); await sleep(450); await p.screenshot({ path: OUT + 'B_explosions.png' });
  await p.evaluate(() => { window.__wc.game.weather.tod = 0.92; }); await sleep(1800); await p.screenshot({ path: OUT + 'B_night.png' });
  await ctx.close();
}
await b.close(); process.exit(0);
