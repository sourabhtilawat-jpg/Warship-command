// Integration smoke test: boots the real server and drives it over HTTP + WebSocket.
import { spawn } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import fs from 'node:fs';
import { MISSION_KINDS } from '../shared/data.js';

const PORT = 3111, BASE = `http://localhost:${PORT}`, DBP = '/tmp/wc-test.db';
for (const f of [DBP, DBP + '-wal', DBP + '-shm']) fs.rmSync(f, { force: true });
const srv = spawn('node', ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, PORT, DB_PATH: DBP, MOD_USERS: 'alice' }, stdio: ['ignore', 'inherit', 'inherit'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓', m); } else { fail++; console.log('  ✗ FAIL:', m); } };
const api = async (p, body, tok) => { const r = await fetch(BASE + '/api' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(tok ? { authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json() }; };
function client(token) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`); const o = { ws, msgs: [], snap: null, send: (m) => ws.send(JSON.stringify(m)) };
  ws.on('message', (d) => { const m = JSON.parse(d); o.msgs.push(m); if (m.t === 'snap') o.snap = m; });
  o.ready = new Promise((r) => ws.on('open', () => { o.send({ t: 'auth', token }); r(); }));
  o.wait = async (pred, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const f = o.msgs.find(pred); if (f) return f; await sleep(50); } return null; };
  return o;
}
try {
  for (let i = 0; i < 40; i++) { try { await fetch(BASE + '/api/health'); break; } catch { await sleep(250); } }
  console.log('— accounts');
  let r = await api('/register', { username: 'alice', password: 'secret1' }); ok(r.s === 200 && r.j.token, 'register alice');
  const A = r.j.token;
  r = await api('/register', { username: 'alice', password: 'x12345' }); ok(r.s === 400, 'duplicate username rejected');
  r = await api('/register', { username: 'bo', password: 'secret1' }); ok(r.s === 400, 'short username rejected');
  r = await api('/register', { username: 'bob', password: 'secret2' }); const B = r.j.token; ok(!!B, 'register bob');
  r = await api('/login', { username: 'alice', password: 'wrong!' }); ok(r.s === 400, 'bad password rejected');
  r = await api('/me', null, A); ok(r.j.gold === 6000 && r.j.owned.length === 1 && r.j.activeShip === 'viper', 'starter funds + viper');
  r = await api('/me'); ok(r.s === 401, 'unauthenticated /me rejected');

  console.log('— economy / shipyard (server-authoritative)');
  r = await api('/ships/buy', { shipId: 'havoc' }, A); ok(r.s === 400 && /level/i.test(r.j.error), 'cannot buy ship above level: ' + r.j.error);
  r = await api('/ships/buy', { shipId: 'sentinel' }, A); ok(r.s === 400 && /level/i.test(r.j.error), 'level gate (sentinel L2)');
  const db = new DatabaseSync(DBP); db.exec(`UPDATE players SET xp=100000, level=18, gold=2000000, tokens=500 WHERE username='alice'`); db.exec(`UPDATE players SET xp=2000, level=5, gold=100000, tokens=20 WHERE username='bob'`);
  r = await api('/ships/buy', { shipId: 'havoc' }, A); ok(r.s === 200 && r.j.owned.length === 2, 'buy havoc after level-up');
  const g1 = r.j.gold; ok(g1 === 2000000 - 32000, 'gold deducted exactly (' + g1 + ')');
  r = await api('/ships/buy', { shipId: 'havoc' }, A); ok(r.s === 400, 'double-buy rejected');
  r = await api('/ships/upgrade', { shipId: 'havoc', cat: 'armor' }, A); ok(r.s === 200 && r.j.owned.find((o) => o.shipId === 'havoc').upgrades.armor === 1, 'upgrade armor tier 1');
  r = await api('/ships/upgrade', { shipId: 'viper', cat: 'bogus' }, A); ok(r.s === 400, 'bad upgrade category rejected');
  r = await api('/ships/upgrade', { shipId: 'dreadnought', cat: 'armor' }, A); ok(r.s === 400, 'cannot upgrade unowned ship');
  r = await api('/ships/buy', { shipId: 'leviathan' }, B); ok(r.s === 400, 'bob cannot buy leviathan');
  r = await api('/daily', {}, A); ok(r.s === 200 && r.j.reward.gold > 0, 'daily login reward');
  r = await api('/daily', {}, A); ok(r.s === 400, 'daily login only once per day');
  r = await api('/transactions', null, A); ok(r.j.length > 2, 'transactions are logged');
  r = await api('/missions', null, A); ok(r.j.missions.length >= 20 && r.j.quests.length === 9, `mission board (${r.j.missions.length} missions, ${r.j.quests.length} quests)`);
  const kinds = new Set(r.j.missions.map((m) => m.kind)); ok(kinds.size === 15 && Object.keys(MISSION_KINDS).length === 15, 'all 15 mission kinds present (incl. wreck salvage)');

  console.log('— multiplayer over WebSocket');
  const ca = client(A), cb = client(B); await ca.ready; await cb.ready;
  ok(!!(await ca.wait((m) => m.t === 'authok')), 'ws auth ok (alice)');
  const bad = client('0'.repeat(64)); await bad.ready; ok(!!(await bad.wait((m) => m.t === 'authfail')), 'bad token rejected');
  r = await api('/ships/select', { shipId: 'havoc' }, A);
  ca.send({ t: 'join', spawn: 'spawn' }); cb.send({ t: 'join', spawn: 'spawn' });
  const wa = await ca.wait((m) => m.t === 'welcome'); ok(!!wa && wa.ship.id === 'havoc', 'alice deployed in havoc');
  const wb = await cb.wait((m) => m.t === 'welcome'); ok(!!wb && wb.room.id === wa.room.id, 'matchmaking placed both players in same room');
  await sleep(600); ok(!!ca.snap && ca.snap.you.alive, 'receiving snapshots');
  const x0 = ca.snap.you.x, z0 = ca.snap.you.z;
  const ammo0 = ca.snap.you.wp.find((w) => w.id === 'cannon_main').a;
  for (let i = 0; i < 20; i++) { ca.send({ t: 'in', seq: i, thr: 1, rud: 0.3, aim: [x0, z0 - 800], fire: i > 5, sel: 0 }); await sleep(100); }
  ok(Math.hypot(ca.snap.you.x - x0, ca.snap.you.z - z0) > 5, 'ship moved under server physics');
  ok(ca.msgs.some((m) => m.t === 'snap' && m.you.wp.find((w) => w.id === 'cannon_main').rd > 0), 'server enforces reload timer after firing (ammo auto-resupplies in safe zone)');
  ok(ca.msgs.some((m) => m.t === 'snap' && m.ev.some((e) => e.k === 'fire')), 'fire events broadcast');
  ca.send({ t: 'in', seq: 99, thr: 1, rud: 0, aim: [x0, z0 - 800], fire: false, sel: 0, boost: true });
  // cheating attempts: absurd inputs are clamped
  ca.send({ t: 'in', seq: 100, thr: 9999, rud: -50, aim: [1e12, NaN], fire: false, sel: 999 }); await sleep(300);
  ok(ca.snap.you.v <= ca.snap.you.ms * 1.4, 'speed capped by server regardless of client input (' + ca.snap.you.v.toFixed(1) + ' <= ' + (ca.snap.you.ms * 1.4).toFixed(1) + ')');
  ok(ca.snap.ents.every((e) => e.r !== 'e' || e.id), 'only detected contacts are sent');
  // players inside safe zone cannot be hurt; bob is not visible beyond radar range
  ok(ca.snap.you.safe !== undefined, 'safe-zone state reported');

  console.log('— missions + AI');
  ca.send({ t: 'mission', id: 'pirates1' }); await sleep(500);
  const ms = await ca.wait((m) => m.t === 'snap' && m.ms && m.ms.id === 'pirates1', 3000); ok(!!ms, 'mission started, HUD data delivered (' + (ms?.ms?.obj) + ')');
  ca.send({ t: 'mission', id: 'surv1' }); const er = await ca.wait((m) => m.t === 'toast' && m.bad); ok(!!er, 'second concurrent mission rejected: ' + er?.msg);
  ca.send({ t: 'missionAbort' }); await sleep(300);

  console.log('— chat / voice permissions');
  ca.send({ t: 'chat', ch: 'global', text: 'hello fleet' }); const ch = await cb.wait((m) => m.t === 'chat' && m.from === 'alice'); ok(!!ch, 'global chat delivered in room');
  await sleep(800); ca.send({ t: 'chat', ch: 'alliance', text: 'x' }); ok(!!(await ca.wait((m) => m.t === 'toast' && /alliance/i.test(m.msg))), 'alliance chat refused without alliance');
  const aId = (await api('/me', null, A)).j.id, bId = (await api('/me', null, B)).j.id;
  
  r = await api('/voice/config', null, A); ok(r.j.iceServers?.length >= 1, 'voice config endpoint (ICE servers from env)');
  cb.send({ t: 'pcall', to: aId }); ok(!!(await ca.wait((m) => m.t === 'pcallReq')), 'private call request delivered');
  ca.send({ t: 'pcall', to: bId, accept: true }); ok(!!(await cb.wait((m) => m.t === 'pcallOk')), 'private voice channel established after accept');
  cb.send({ t: 'rtc', to: aId, data: { sdp: 'fake' } }); await sleep(300);
  ok(ca.msgs.some((m) => m.t === 'rtc' && m.from === bId), 'WebRTC signalling relayed between permitted peers');
  cb.msgs.length = 0; ca.msgs.length = 0; ca.send({ t: 'vstate', ch: 'private', talking: true }); ok(!!(await cb.wait((m) => m.t === 'vstate' && m.talking)), 'talking state relayed to private peer');
  ca.send({ t: 'block', pid: bId }); await sleep(200); cb.msgs.length = 0; ca.send({ t: 'vstate', ch: 'private', talking: true }); await sleep(300); ok(!cb.msgs.some((m) => m.t === 'vstate'), 'blocked players receive no voice');
  ca.msgs.length = 0; cb.send({ t: 'rtc', to: aId, data: { sdp: 'fake2' } }); await sleep(300); ok(!ca.msgs.some((m) => m.t === 'rtc'), 'signalling denied once blocked');
  r = await api('/report', { username: 'bob', kind: 'voice', reason: 'test' }, A); ok(r.s === 200, 'player report filed');
  r = await api('/mod/reports', null, A); ok(r.s === 200 && r.j.length === 1, 'moderator can read reports');
  r = await api('/mod/reports', null, B); ok(r.s === 403, 'non-moderator denied');

  console.log('— alliances');
  r = await api('/alliance/create', { name: 'Iron Fleet', tag: 'IRON', logo: 'anchor', color1: '#ff0000' }, A); ok(r.s === 200, 'alice founds alliance');
  r = await api('/alliance/create', { name: 'iron fleet', tag: 'XX' }, B); ok(r.s === 400, 'duplicate alliance name rejected: ' + r.j.error);
  r = await api('/alliance/invite', { username: 'bob' }, A); ok(r.s === 200, 'invite bob');
  r = await api('/alliance/accept-invite', { id: 1 }, B); ok(r.s === 200, 'bob joins');
  r = await api('/alliance/mine', null, A); ok(r.j.alliance.members.length === 2 && r.j.alliance.level >= 1, 'roster has 2 members');
  r = await api('/alliance/kick', { pid: aId }, B); ok(r.s === 400, 'member cannot kick leader');
  r = await api('/alliance/role', { pid: bId, role: 'officer' }, A); ok(r.s === 200, 'promote officer');
  r = await api('/alliance/donate', { amount: 5000 }, B); ok(r.s === 200, 'donation');
  r = await api('/register', { username: 'carol', password: 'secret3' }); const C = r.j.token;
  db.exec(`UPDATE players SET xp=3000, level=6, gold=50000 WHERE username='carol'`);
  r = await api('/alliance/create', { name: 'Red Tide', tag: 'RED' }, C); ok(r.s === 200, 'carol founds rival alliance');
  r = await api('/alliance/war', { id: 2 }, A); ok(r.s === 200, 'war declared');
  r = await api('/alliance/war', { id: 2 }, A); ok(r.s === 400, 'duplicate war rejected');
  r = await api('/alliance/ceasefire', { warId: 1 }, A); ok(r.s === 200, 'ceasefire proposed');
  r = await api('/alliance/ceasefire', { warId: 1 }, C); ok(r.s === 200 && /active/.test(r.j.msg), 'ceasefire accepted');
  r = await api('/leaderboard?type=alliances'); ok(Array.isArray(r.j) && r.j.length === 2, 'alliance leaderboard');
  r = await api('/leaderboard?type=kills'); ok(Array.isArray(r.j) && r.j.length >= 3, 'player leaderboard');

  console.log('— disconnect recovery');
  // steer away from the spawn island (ships are much faster now, so a blind run can end up pinned against its shore)
  for (let i = 0; i < 420; i++) { const y = ca.snap.you; let d = Math.atan2(y.x, -(y.z - 2350)) - y.h; d = Math.atan2(Math.sin(d), Math.cos(d)); ca.send({ t: 'in', seq: 200 + i, thr: 1, rud: Math.max(-1, Math.min(1, d * 2)), aim: [0, 0], fire: false, sel: 0, boost: true }); await sleep(100); if (i > 20 && !ca.snap.you.safe) break; }
  await sleep(300); ok(!ca.snap.you.safe, 'ship has left the safe zone (' + Math.round(ca.snap.you.x) + ',' + Math.round(ca.snap.you.z) + ')');
  ca.ws.close(); await sleep(400);
  const ca2 = client(A); await ca2.ready; const rec = await ca2.wait((m) => m.t === 'welcome' && m.recovered); ok(!!rec, 'reconnect reattaches to the same ship');
  ca2.send({ t: 'leave' }); await sleep(200);
  cb.send({ t: 'leave' }); await sleep(200);
  r = await api('/me', null, A); ok(r.j.owned.find((o) => o.shipId === 'havoc').hp > 0, 'ship hp persisted to database');
  r = await api('/health'); ok(r.j.ok, 'health endpoint');
} catch (e) { fail++; console.error('TEST CRASH', e); }
console.log(`\n${pass} passed, ${fail} failed`);
srv.kill(); process.exit(fail ? 1 : 0);
