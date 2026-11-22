// Campaign screen renders chapters with progress and a Launch button.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3197);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.addInitScript(() => localStorage.setItem('wc_tut', '1'));
try {
  await p.goto('http://localhost:3197/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
  await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'Campqa'); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 40000 }).then(() => p.click('#dl-go')).catch(() => {});
  await p.waitForSelector('.modal', { state: 'detached', timeout: 20000 }).catch(() => {}); await p.waitForSelector('#home-play', { timeout: 30000 });
  await p.evaluate(() => window.__wc.ui.showMenu('missions')); await p.waitForSelector('.tabs button[data-t=campaign]', { timeout: 20000 });
  const r = await p.evaluate(() => ({ tiles: document.querySelectorAll('.grid .tile').length, launch: document.querySelectorAll('[data-m]').length, head: document.querySelector('.tile.sel')?.textContent || '' }));
  ok(r.tiles === 6 && r.launch === 6, `6 chapters shown with Launch buttons (${r.tiles}/${r.launch})`); ok(/Operation Tidebreaker/.test(r.head) && /0 \/ 6/.test(r.head), 'header shows 0 / 6');
  await p.screenshot({ path: 'tests/shots/campaign.png' });
} catch (e) { ok(false, 'exception: ' + e.message); }
ok(!errs.length, 'no page errors ' + errs.slice(0, 2)); console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
