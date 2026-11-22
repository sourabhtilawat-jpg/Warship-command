// Reports render cost (draw calls / triangles / geometries / textures) per preset in a live battle frame. Device independent numbers.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3196);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const preset of (process.argv[2] || 'low,medium,high,ultra').split(',')) {
  const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript((pr) => { localStorage.setItem('wc_tut', '1'); localStorage.setItem('wc_settings', JSON.stringify({ preset: pr, autoQuality: false })); }, preset);
  try {
    await p.goto('http://localhost:3196/'); await p.waitForSelector('#pg-solo'); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
    await p.click('.tabs button[data-m=register]'); await p.fill('#au-u', 'Perf' + preset); await p.fill('#au-p', 'secret1'); await p.click('#au-go'); await p.waitForSelector('#dl-go', { timeout: 40000 }).then(() => p.click('#dl-go')).catch(() => {});
    await p.waitForSelector('.modal', { state: 'detached', timeout: 20000 }).catch(() => {}); await p.locator('#home-play').click({ timeout: 30000 });
    await p.evaluate(() => window.__wc.api('/ships/select', { shipId: 'hornet' })); await p.click('#d-go'); await p.waitForFunction(() => window.__wc?.game?.ready, null, { timeout: 90000 }); await new Promise((r) => setTimeout(r, 6000));
    const r = await p.evaluate(() => { const g = window.__wc.game, i = g.renderer.info; return { calls: i.render.calls, tris: i.render.triangles, geos: i.memory.geometries, tex: i.memory.textures, pr: g.renderer.getPixelRatio(), shadows: g.renderer.shadowMap.enabled, post: !!g.post }; });
    if (preset === 'high') { const d = await p.evaluate(() => { const g = window.__wc.game; g.degrade(); const a = !g.post; g.degrade(); const b = !g.renderer.shadowMap.enabled; g.degrade(); return { a, b, busy: g.perfBusy }; }); console.log('degrade steps', JSON.stringify(d), d.a && d.b && d.busy ? 'OK' : 'FAIL'); await new Promise((r) => setTimeout(r, 1500)); const e = await p.evaluate(() => window.__wc.game.renderer.info.render.calls); console.log('still renders after degrade, calls', e, e > 10 ? 'OK' : 'FAIL'); }
    console.log(preset.padEnd(7), JSON.stringify(r), errs.length ? 'ERR ' + errs[0] : '');
  } catch (e) { console.log(preset, 'fail', e.message.slice(0, 120)); }
  await p.context().close();
}
await b.close(); process.exit(0);
