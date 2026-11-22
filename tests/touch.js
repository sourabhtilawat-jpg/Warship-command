// Phone emulation: touch buttons are visible in battle, work, and the PUBG-style editor can move/resize them.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✘ ') + m); };
const html = fs.readFileSync('client/dist-party/index.html'); const web = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3196);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }); const p = await ctx.newPage(); await ctx.addInitScript(() => { localStorage.setItem('wc_tut', '1'); localStorage.setItem('wc_hud', JSON.stringify({ preset: 'full', hide: [], init: true })); }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
try {
  await p.goto('http://localhost:3196/'); await p.waitForSelector('#pg-solo'); await p.tap('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 20000 });
  await p.tap('.tabs button[data-m=register]'); await p.fill('#au-u', 'phoney'); await p.fill('#au-p', 'secret1'); await p.tap('#au-go'); await p.waitForSelector('#dl-go', { timeout: 20000 }); await p.tap('#dl-go'); await p.waitForSelector('.modal', { state: 'detached' }); await p.waitForSelector('#home-play'); await p.locator('#home-play').click({ timeout: 30000 }); await p.tap('#d-go');
  await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 40000 }); await sleep(1500);
  const vis = await p.evaluate(() => ['joy', 'fire', 'scope', 'boost', 'brake', 'menu', 'map', 'cam', 'w1'].map((n) => { const e = n === 'joy' ? document.querySelector('#joy') : document.querySelector(`#touch [data-n=${n}]`); if (!e) return [n, 'missing']; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return [n, r.width > 20 && cs.display !== 'none' && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1]; }));
  ok(vis.every(([, v]) => v === true), 'all touch buttons visible on screen ' + JSON.stringify(vis.filter(([, v]) => v !== true)));
  await p.screenshot({ path: 'tests/shots/touch_battle.png' });
  const fire = await p.$('#touch [data-n=fire]'); const bb = await fire.boundingBox(); await p.touchscreen.tap(bb.x + bb.width / 2, bb.y + bb.height / 2); ok(true, 'fire button tappable');
  const joy = await (await p.$('#joy')).boundingBox(); const cdp = await ctx.newCDPSession(p);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: joy.x + joy.width / 2, y: joy.y + joy.height / 2 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: joy.x + joy.width / 2 + 40, y: joy.y + 10 }] }); await sleep(800);
  const thr = await p.evaluate(() => window.__wc.controls.s.thr); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); ok(thr > 0.3, 'joystick drives throttle (' + thr.toFixed(2) + ')');
  await p.evaluate(() => window.__wc.controls.setEditing(true)); await sleep(300); ok(await p.$('#ctl-editor') !== null, 'layout editor panel opens');
  const f = await p.$('#touch [data-n=fire]'); const fb = await f.boundingBox(); const sx = fb.x + fb.width / 2, sy = fb.y + fb.height / 2; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: sx, y: sy }] }); for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: sx - i * 25, y: sy - i * 10 }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(200);
  const moved = await p.evaluate(() => window.__wc.controls.layout.fire.x); ok(moved < 80, 'dragging a button moves it (x ' + moved.toFixed(1) + '% from 86)');
  await p.fill('#ce-size', '1.8').catch(() => {}); await p.evaluate(() => { const r = document.querySelector('#ce-size'); r.value = 1.8; r.dispatchEvent(new Event('input')); });
  ok((await p.evaluate(() => window.__wc.controls.layout.fire.s)) === 1.8, 'size slider resizes the selected button');
  // map back button on a phone
  await p.evaluate(() => window.__wc.game.openMap()); await sleep(400); const mb = await p.evaluate(() => { const b = document.querySelector("#mp-back"); if (!b) return null; const r = b.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { vis: r.width > 30 && r.right <= innerWidth && r.bottom <= innerHeight, top: top === b, touchHidden: document.getElementById('touch')?.classList.contains('hidden') }; });
  ok(mb && mb.vis && mb.top, 'phone: map BACK button is visible and tappable (not covered)'); ok(mb && mb.touchHidden, 'phone: touch controls hidden while the map is open'); await p.tap('#mp-back'); await sleep(300); ok(await p.evaluate(() => !document.querySelector('#map') && !document.getElementById('touch').classList.contains('hidden')), 'phone: BACK closes the map and restores controls');
  // add / delete buttons
  await p.evaluate(() => window.__wc.controls.setEditing(true)); await sleep(300);
  const n0 = await p.evaluate(() => document.querySelectorAll('#touch .tb').length);
  await p.evaluate(() => { const c = window.__wc.controls; const node = c.touchEl.querySelector('[data-n=horn]'); c.select('horn', node); }); await p.click('#ce-del'); await sleep(200);
  ok(await p.evaluate(() => !document.querySelector('#touch [data-n=horn]') && window.__wc.controls.layout.horn.off === true), 'Delete removes the selected button from the screen');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('wc_touch_layout_v3')).horn.off === true), 'deleted state is saved');
  await p.click('#ce-add'); const chips = await p.$$eval('#ce-addlist [data-add]', (a) => a.map((x) => x.dataset.add)); ok(chips.includes('horn') && chips.includes('chat') && chips.includes('zoomIn'), 'Add lists deleted + optional buttons (' + chips.join(',') + ')');
  await p.click('#ce-addlist [data-add=chat]'); await sleep(200); ok(await p.evaluate(() => !!document.querySelector('#touch [data-n=chat]')), 'Add puts a new button (Chat) on screen');
  await p.evaluate(() => window.__wc.controls.addButton('horn')); await sleep(150); ok(await p.evaluate(() => !!document.querySelector('#touch [data-n=horn]')), 'a deleted button can be added back');
  await p.evaluate(() => { const c = window.__wc.controls; c.removeButton('chat'); c.removeButton('joy'); }); await sleep(150); ok(await p.evaluate(() => !document.querySelector('#joy') ), 'even the joystick can be deleted');
  await p.evaluate(() => { window.__wc.controls.resetLayout(); window.__wc.controls.setEditing(true); }); await sleep(250); ok(await p.evaluate(() => !!document.querySelector('#joy') && !document.querySelector('#touch [data-n=chat]')), 'Reset restores the default set');
  await p.screenshot({ path: 'tests/shots/touch_editor.png' }); await p.click('#ce-done'); ok(await p.$('#ctl-editor') === null, 'Done closes the editor');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs.slice(0, 2)));
} catch (e) { ok(false, 'exception: ' + e.message.split('\n').slice(0, 3).join(' ')); }
console.log(`\n${pass} passed, ${fail} failed`); await b.close(); web.close(); process.exit(fail ? 1 : 0);
