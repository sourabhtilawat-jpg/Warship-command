// Rewarded-ad endpoints: server owns the reward (ticket -> watch time -> single-use claim, cooldown, daily cap).
import { spawn } from 'node:child_process'; import { DatabaseSync } from 'node:sqlite'; import fs from 'node:fs';
const PORT = 3131, BASE = `http://localhost:${PORT}`, DBP = '/tmp/wc-ads.db';
for (const f of [DBP, DBP + '-wal', DBP + '-shm']) fs.rmSync(f, { force: true });
const srv = spawn('node', ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, PORT, DB_PATH: DBP }, stdio: ['ignore', 'inherit', 'inherit'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const api = async (p, body, tok) => { const r = await fetch(BASE + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
try {
  for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/api/health'); break; } catch { await sleep(250); } }
  let r = await api('/register', { username: 'adguy', password: 'secret1' }); const T = r.j.token; ok(!!T, 'register');
  r = await api('/ads/status'); ok(r.s === 401, 'status needs login');
  r = await api('/ads/status', null, T); ok(r.s === 200 && r.j.gold === 300 && r.j.wait === 0 && r.j.left === 8, 'fresh account can watch (8 left)');
  const g0 = (await api('/me', null, T)).j.gold;
  r = await api('/ads/claim', { nonce: 'deadbeef' }, T); ok(r.s === 400, 'forged ticket rejected');
  r = await api('/ads/ticket', {}, T); const n1 = r.j.nonce; ok(r.s === 200 && n1?.length === 24, 'ticket issued');
  r = await api('/ads/claim', { nonce: n1 }, T); ok(r.s === 400 && /not finished/i.test(r.j.error), 'instant claim rejected (ad not watched long enough)');
  const db = new DatabaseSync(DBP); db.exec(`UPDATE ad_rewards SET issued=issued-30`);
  r = await api('/ads/claim', { nonce: n1 }, T); ok(r.s === 200 && r.j.gold === 300 && r.j.left === 7, 'claim after watch time pays 300 gold');
  ok((await api('/me', null, T)).j.gold === g0 + 300, 'gold balance +300 (server side)');
  r = await api('/ads/claim', { nonce: n1 }, T); ok(r.s === 400, 'ticket is single use');
  r = await api('/ads/ticket', {}, T); ok(r.s === 400 && /next ad/i.test(r.j.error), 'cooldown blocks the next ticket: ' + r.j.error);
  db.exec(`UPDATE ad_rewards SET claimed=claimed-400`); r = await api('/ads/ticket', {}, T); ok(r.s === 200, 'after cooldown a new ticket is issued');
  // another player cannot claim this ticket
  const r2 = await api('/register', { username: 'adthief', password: 'secret1' }); db.exec(`UPDATE ad_rewards SET issued=issued-30 WHERE claimed IS NULL`);
  r = await api('/ads/claim', { nonce: r.j.nonce }, r2.j.token); ok(r.s === 400, "another player cannot claim someone else's ticket");
  // daily cap
  db.exec(`DELETE FROM ad_rewards WHERE claimed IS NULL`); const pid = db.prepare(`SELECT id FROM players WHERE username='adguy'`).get().id; const now = Math.floor(Date.now() / 1000);
  for (let i = 0; i < 7; i++) db.prepare('INSERT INTO ad_rewards(player_id,nonce,issued,claimed) VALUES(?,?,?,?)').run(pid, 'x' + i, now - 1000, now - 500 - i);
  db.exec(`UPDATE ad_rewards SET claimed=claimed-400 WHERE nonce LIKE 'x%'`);
  r = await api('/ads/status', null, T); ok(r.j.left <= 0 || r.j.left === 0, `daily cap reached (left ${r.j.left})`);
  r = await api('/ads/ticket', {}, T); ok(r.s === 400 && /today|next/i.test(r.j.error), 'no ticket once the daily cap is hit: ' + r.j.error);
} catch (e) { fail++; console.log('ERR', e); }
console.log(`\n${pass} passed, ${fail} failed`); srv.kill(); process.exit(fail ? 1 : 0);
