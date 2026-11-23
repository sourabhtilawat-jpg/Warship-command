// Cinematic stills (1080x1920) captured from the real game engine for the promo reel. HUD hidden.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const OUT = '/tmp/reel/st/';
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3194);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }); const p = await ctx.newPage(); await ctx.addInitScript(() => localStorage.setItem('wc_tut', '1'));
await p.goto('http://localhost:3194/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'reel' + (Date.now() % 9999)); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 20000 }); await p.click('#dl-go'); await p.waitForSelector('.modal', { state: 'detached' }); await sleep(1500);
// 1) ship showcases (yard viewer) at different light
await p.evaluate(() => { document.querySelector('#menu')?.remove(); const g = window.__wc.game; g.mode = 'yard'; });
const yard = [['poseidon', 0.95, 0.07, 0.95, 0.68, 'carrier'], ['leviathan', -0.75, 0.06, 0.95, 0.7, 'battleship'], ['titan', 0.55, 0.06, 1.0, 0.3, 'destroyer'], ['corsair', 1.25, 0.06, 1.0, 0.72, 'corvette'], ['atomic', -1.05, 0.07, 0.95, 0.66, 'cruiser'], ['valkyrie', 2.3, 0.06, 1.0, 0.3, 'valk']];
for (const [id, yaw, pitch, dist, tod, name] of yard) { await p.evaluate(([id, yaw, pitch, dist, tod]) => { const g = window.__wc.game; g.weather.tod = tod; g.setShowcase({ id }); g.yard.yaw = yaw; g.yard.pitch = pitch; g.yard.dist = dist; }, [id, yaw, pitch, dist, tod]); await sleep(2600); await p.screenshot({ path: OUT + name + '.png' }); console.log(name); }
await b.close(); process.exit(0);
