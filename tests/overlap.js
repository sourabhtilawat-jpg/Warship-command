// HUD overlap audit: boots a solo battle at several screen sizes and reports on-screen controls/panels that overlap each other.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3197);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const SIZES = [['phone-844x390', 844, 390, true], ['phone-667x375', 667, 375, true], ['tablet-1024x768', 1024, 768, true], ['desktop-1280x720', 1280, 720, false]];
let bad = 0;
for (const [name, w, h, touch] of SIZES) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: 1 }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(() => localStorage.setItem('wc_tut', '1')); await p.goto('http://localhost:3197/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 20000 });
  await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'ov' + w); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 20000 }); await p.click('#dl-go'); await p.waitForSelector('.modal', { state: 'detached' }); await p.waitForSelector('#home-play'); await p.locator('#home-play').click({ timeout: 30000 }); await p.click('#d-go');
  await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 60000 }); await sleep(2500);
  const res = await p.evaluate(() => {
    const vw = innerWidth, vh = innerHeight; const root = document.querySelector('#hud') || document.body; const els = [];
    const cand = [...document.querySelectorAll('#hud *, #touch *, #joy, #joy *')];
    for (const e of cand) { if (e.closest('.mk') || e.id === 'h-lead' || e.closest('#h-scope')) continue; // transient world markers float over the scene by design
      const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) continue; if (!(cs.position === 'fixed' || cs.position === 'absolute')) continue;
      const r = e.getBoundingClientRect(); if (r.width < 14 || r.height < 14 || r.width > vw * 0.9 && r.height > vh * 0.9) continue; if (cs.pointerEvents === 'none' && !e.textContent.trim() && e.tagName !== 'CANVAS') continue;
      els.push({ e, r, id: e.id ? '#' + e.id : e.dataset.n ? '[' + e.dataset.n + ']' : '.' + String(e.className).split(' ')[0] || e.tagName });
    }
    const out = [], off = [];
    for (const a of els) { if (a.r.left < -2 || a.r.top < -2 || a.r.right > vw + 2 || a.r.bottom > vh + 2) off.push(a.id + ' off-screen'); }
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const A = els[i], B = els[j]; if (A.e.contains(B.e) || B.e.contains(A.e)) continue;
      const ix = Math.min(A.r.right, B.r.right) - Math.max(A.r.left, B.r.left), iy = Math.min(A.r.bottom, B.r.bottom) - Math.max(A.r.top, B.r.top); if (ix <= 2 || iy <= 2) continue;
      const area = ix * iy, small = Math.min(A.r.width * A.r.height, B.r.width * B.r.height); if (area / small > 0.12) out.push(`${A.id} x ${B.id} (${Math.round(area / small * 100)}%)`);
    }
    return { n: els.length, out, off };
  });
  console.log(name, 'elements', res.n, 'overlaps', JSON.stringify(res.out), 'offscreen', JSON.stringify(res.off), 'errors', errs.length); bad += res.out.length + res.off.length;
  await p.screenshot({ path: `tests/shots/ov_${name}.png` }); await ctx.close();
}
console.log(bad ? `OVERLAPS: ${bad}` : 'no overlaps'); await b.close(); process.exit(bad ? 1 : 0);
