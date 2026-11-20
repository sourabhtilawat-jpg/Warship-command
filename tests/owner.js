// Owner / full-open access: reserved owner name (OWNER_KEY), grant + revoke, server-enforced unlocks. Boots the real server.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
import { SHIPS, MISSIONS } from '../shared/data.js';
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function boot(port, env) { const db = `/tmp/wc-owner-${port}.db`; for (const f of [db, db + '-wal', db + '-shm']) fs.rmSync(f, { force: true });
  const srv = spawn('node', ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, PORT: port, DB_PATH: db, ...env }, stdio: 'ignore' }); const base = `http://localhost:${port}/api`;
  for (let i = 0; i < 40; i++) { try { await fetch(base + '/health'); break; } catch { await sleep(250); } }
  const api = async (p, body, tok) => { const r = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
  return { srv, api }; }
let A, B;
try {
  console.log('— owner key configured');
  A = await boot(3121, { OWNER_KEY: 'k3y-s3cret' }); const { api } = A;
  let r = await api('/register', { username: 'Sourabhtilawat', password: 'secret1' }); ok(r.s >= 400 && /reserved/.test(r.j.error), 'owner name cannot be registered without the key');
  r = await api('/register', { username: 'Sourabhtilawat', password: 'secret1', ownerKey: 'wrong' }); ok(r.s >= 400, 'wrong owner key rejected');
  r = await api('/register', { username: 'Sourabhtilawat', password: 'secret1', ownerKey: 'k3y-s3cret' }); ok(r.s === 200 && r.j.token, 'owner registers with the right key'); const ot = r.j.token;
  let me = (await api('/me', null, ot)).j; ok(me.access === 2, 'owner has access level 2'); ok(me.owned.length === SHIPS.length, `owner owns every ship (${me.owned.length}/${SHIPS.length})`); ok(me.slots >= SHIPS.length, 'owner has unlimited ship slots');
  r = await api('/register', { username: 'SOURABHTILAWAT', password: 'secret1', ownerKey: 'k3y-s3cret' }); ok(r.s >= 400, 'owner name is case-insensitively unique');
  let ms = (await api('/missions', null, ot)).j.missions; ok(ms.every((m) => !m.locked) && ms.length === MISSIONS.length, 'every mission unlocked for the owner');
  r = await api('/register', { username: 'bob', password: 'secret1' }); const bt = r.j.token; let bme = (await api('/me', null, bt)).j; ok(bme.access === 0 && bme.owned.length === 1, 'normal player: access 0, starter ship only');
  ms = (await api('/missions', null, bt)).j.missions; ok(ms.some((m) => m.locked), 'normal player still has locked missions');
  r = await api('/admin/access', { username: 'bob', on: true }, bt); ok(r.s >= 400, 'normal player cannot grant access'); r = await api('/admin/access', null, bt); ok(r.s >= 400, 'normal player cannot list access');
  r = await api('/ships/buy', { shipId: SHIPS[SHIPS.length - 1].id }, bt); ok(r.s >= 400, 'normal player cannot buy a high-level ship');
  r = await api('/admin/access', { username: 'bob', on: true }, ot); ok(r.s === 200 && r.j.access === 1 && r.j.shipsAdded === SHIPS.length - 1, 'owner grants full game to bob (+' + r.j.shipsAdded + ' ships)');
  bme = (await api('/me', null, bt)).j; ok(bme.access === 1 && bme.owned.length === SHIPS.length, 'bob now owns every ship'); ms = (await api('/missions', null, bt)).j.missions; ok(ms.every((m) => !m.locked), 'bob has every mission unlocked');
  r = await api('/admin/access', null, ot); ok(r.j.users.some((u) => u.username === 'bob') && r.j.users.some((u) => u.access === 2), 'owner list shows bob and the owner');
  r = await api('/admin/access', { username: 'bob', on: true }, bt); ok(r.s >= 400, 'full-open player still cannot grant others');
  r = await api('/admin/access', { username: 'nobody_here', on: true }, ot); ok(r.s >= 400, 'granting to an unknown username fails');
  r = await api('/admin/access', { username: 'bob', on: false }, ot); ok(r.s === 200 && r.j.access === 0, 'owner revokes bob'); ms = (await api('/missions', null, bt)).j.missions; ok(ms.some((m) => m.locked), 'bob’s missions are locked again after revoke');
  r = await api('/admin/access', { username: 'Sourabhtilawat', on: false }, ot); ok(r.s >= 400, 'owner account cannot be revoked');
  const lg = await api('/login', { username: 'sourabhtilawat', password: 'secret1' }); ok(lg.s === 200, 'owner can log in (case-insensitive)');
  A.srv.kill();
  console.log('— no OWNER_KEY configured (first registration claims the name)');
  B = await boot(3122, {}); r = await B.api('/register', { username: 'Sourabhtilawat', password: 'secret1' }); ok(r.s === 200, 'first registration of the owner name succeeds'); me = (await B.api('/me', null, r.j.token)).j; ok(me.access === 2, 'and becomes owner');
  r = await B.api('/register', { username: 'sourabhtilawat', password: 'x123456' }); ok(r.s >= 400, 'nobody else can take the name afterwards');
} catch (e) { fail++; console.log('  ✗ FAIL: exception', e.message); }
A?.srv.kill(); B?.srv.kill(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
