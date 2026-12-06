// Client ad flow with a mocked native AdMob plugin: banner only on home, rewarded tile -> server ticket/claim -> gold.
import { chromium } from 'playwright-core'; import http from 'node:http'; import fs from 'node:fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const html = fs.readFileSync('client/dist-party/index.html'); http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(html); }).listen(3198);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 900, height: 420 }, hasTouch: true, isMobile: true }); const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
await ctx.addInitScript(() => { localStorage.setItem('wc_tut', '1'); window.__calls = []; const L = {}; const c = (n, a) => window.__calls.push([n, a && a.adId ? a.adId : '']);
  window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: { AdMob: {
    requestConsentInfo: async () => ({ status: 'NOT_REQUIRED', canRequestAds: true, isConsentFormAvailable: false }), showConsentForm: async () => ({ canRequestAds: true }), initialize: async (o) => { c('init:' + o.initializeForTesting); },
    showBanner: async (o) => { c('showBanner', o); }, removeBanner: async () => { c('removeBanner'); }, addListener: async (n, f) => { L[n] = f; return { remove() { delete L[n]; } }; },
    prepareRewardVideoAd: async (o) => { c('prepare', o); }, showRewardVideoAd: async () => { c('show'); await new Promise((r) => setTimeout(r, 13000)); L['onRewardedVideoAdReward']?.({ type: 'gold', amount: 1 }); return { type: 'gold', amount: 1 }; } } } }; });
await p.goto('http://localhost:3198/'); await p.waitForSelector('#pg-solo', { state: 'attached', timeout: 60000 }); await p.click('#pg-solo'); await p.waitForSelector('.tabs button[data-m=register]', { timeout: 30000 });
await p.tap('.tabs button[data-m=register]'); await p.fill('#au-u', 'adui' + (Date.now() % 9999)); await p.fill('#au-p', 'secret1'); await p.tap('#au-go'); await p.waitForSelector('#dl-go', { timeout: 30000 }); await p.tap('#dl-go');
await p.waitForSelector('.modal', { state: 'detached' }).catch(() => {}); await p.waitForSelector('#home-play'); await sleep(1500);
const calls = () => p.evaluate(() => window.__calls.map((x) => x.join(' ').trim()));
ok(!!(await p.$('#home-ad')), 'rewarded tile shown on native'); let c = await calls(); ok(c.some((x) => x.startsWith('showBanner ca-app-pub-3940256099942544/6300978111')), 'banner uses the TEST unit on home'); ok(c.includes('init:true'), 'SDK initialised in testing mode');
ok(await p.evaluate(() => document.body.classList.contains('adbanner')), 'menu makes room for the banner');
await p.locator('.nav button[data-p=deploy]').click(); await sleep(800); c = await calls(); ok(c.includes('removeBanner') && !(await p.evaluate(() => document.body.classList.contains('adbanner'))), 'banner removed outside the home panel');
await p.locator('.nav button[data-p=home]').click(); await sleep(800);
const g0 = await p.evaluate(() => window.__wc.api('/me').then((m) => m.gold)); await p.locator('#home-ad').click(); await sleep(15500); const g1 = await p.evaluate(() => window.__wc.api('/me').then((m) => m.gold));
c = await calls(); ok(c.some((x) => x.startsWith('prepare ca-app-pub-3940256099942544/5224354917')) && c.includes('show'), 'rewarded ad prepared (test unit) and shown'); ok(g1 === g0 + 300, `server paid +300 gold (${g0} -> ${g1})`);
ok(/Next in/.test(await p.locator('#home-ad-h').textContent()), 'tile shows the cooldown after a reward');
console.log('errors:', errs.slice(0, 3).join(' | ').slice(0, 300)); console.log(`\n${pass} passed, ${fail} failed`); await b.close(); process.exit(fail ? 1 : 0);
