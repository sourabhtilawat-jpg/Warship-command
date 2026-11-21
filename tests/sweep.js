// Error sweep: deploys several ship classes, opens every panel, collects console errors / page errors.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
import { SHIPS } from '../shared/data.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3196);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 1000, height: 560 } }); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push('PAGEERR ' + e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.type() + ' ' + m.text().slice(0, 200)); });
await ctx.addInitScript(() => localStorage.setItem('wc_tut', '1'));
await p.goto('http://localhost:3196/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'Sourabhtilawat'); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }).catch(() => {});
await p.evaluate(() => document.querySelector('#dl-go')?.click()); await p.waitForSelector('#home-play', { timeout: 30000 });
const ids = SHIPS.map((s) => s.id); const picks = [...new Set([ids[0], ids[Math.floor(ids.length / 3)], ids[Math.floor(2 * ids.length / 3)], ids[ids.length - 1], ...SHIPS.filter((s) => s.sub || s.design?.carrier || s.design?.cargo).map((s) => s.id).slice(0, 4)])];
let n = 0;
for (const id of picks) {
  const before = errs.length;
  if (n++) { await p.evaluate(() => window.__wc.game?.ready && document.querySelector('#b-menu')?.click()); }
  await p.evaluate((i) => window.__wc.api('/ships/select', { shipId: i }).catch(() => {}), id);
  if (await p.$('#home-play')) await p.click('#home-play'); else await p.evaluate(() => document.querySelector('#h-quit')?.click());
  await p.waitForSelector('#d-go', { timeout: 30000 }).catch(() => {}); await p.click('#d-go').catch(() => {});
  await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }).catch(() => errs.push('NOT READY ' + id));
  await p.evaluate(() => { const c = window.__wc.controls.s; c.thr = 1; c.fire = true; }); await sleep(3500);
  await p.evaluate(() => { const c = window.__wc.controls.s; c.fire = false; c.dive = 0.2; }); await sleep(3000);
  await p.evaluate(() => { const c = window.__wc.controls.s; c.dive = 0; c.thr = 0; window.__wc.game.markers?.setScope(2); }); await sleep(1500);
  for (const sel of ['#b-map', '#b-miss', '#b-menu']) { await p.evaluate((s) => document.querySelector(s)?.click(), sel); await sleep(700); await p.keyboard.press('Escape'); await sleep(300); }
  console.log(id, errs.length - before, 'new msgs');
  await p.evaluate(() => document.querySelector('#h-quit')?.click()); await sleep(1200); await p.evaluate(() => document.querySelector('.modal button')?.click()); await sleep(800);
}
const uniq = [...new Set(errs)]; console.log('UNIQUE ISSUES', uniq.length); uniq.forEach((e) => console.log(' -', e));
await b.close(); process.exit(0);
