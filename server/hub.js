// Hub: room management, matchmaking, WebSocket protocol, voice signalling, moderation hooks.
import { Room, TICK, MAX_PLAYERS } from './game.js';
import { SHIP_BY_ID, levelFromXp, REGION_UNLOCK } from '../shared/data.js';
import { ISLAND_BY_ID, ISLANDS, WORLD, inSafeZone } from '../shared/world.js';
import * as DB from './db.js';
import * as AL from './alliance.js';
import { track } from './progress.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BAD = /\b(fuck|shit|bitch|nigg\w*|cunt|fag\w*)\b/gi;
export const SPAWNS = { spawn: { min: 1 }, port: { min: 5 }, fort: { min: 8 }, drydock: { min: 5 } };
const ROOM_NAMES = ['Atlantic', 'Pacific', 'Indian', 'Arctic', 'Mediterranean', 'Caribbean'];

export class Hub {
  constructor() {
    this.rooms = new Map(); this.byPid = new Map(); this.roomSeq = 0;
    this.warCache = { t: 0, set: new Set() }; this.terrCache = { t: 0, map: new Map() };
    this.createRoom(); this.createRoom();
    this.last = Date.now();
    this.timer = setInterval(() => this.loop(), 1000 / TICK);
    setInterval(() => this.slow(), 60000);
  }
  createRoom() { const n = this.roomSeq++; const r = new Room('r' + n, `${ROOM_NAMES[n % ROOM_NAMES.length]}-${Math.floor(n / ROOM_NAMES.length) + 1}`, this); this.rooms.set(r.id, r); return r; }
  loop() { // real-time catch-up: a late timer (busy browser tab / slow host) runs extra ticks instead of slowing the game down
    const now = Date.now(); this._acc = Math.min((this._acc || 0) + (now - (this._last || now)), 300); this._last = now; const step = 1000 / TICK;
    while (this._acc >= step) { this._acc -= step; for (const r of this.rooms.values()) { try { r.tick(); } catch (e) { console.error('room tick error', r.id, e); } } }
  }
  slow() { // alliance income from territories, weekly tournament payout, cleanup empty extra rooms
    const owned = DB.q.all('SELECT owner, COUNT(*) AS n FROM territories WHERE owner>0 GROUP BY owner');
    for (const o of owned) { DB.q.run('UPDATE alliances SET gold=gold+?, territory_points=territory_points+? WHERE id=?', 300 * o.n, o.n, o.owner); }
    const wk = DB.weekKey(); const last = DB.q.get(`SELECT value FROM meta WHERE key='tournament_week'`);
    if (!last) DB.q.run(`INSERT INTO meta(key,value) VALUES('tournament_week',?)`, wk);
    else if (last.value !== wk) {
      const top = AL.standings().slice(0, 3); const prize = [100000, 50000, 25000];
      top.forEach((a, i) => DB.q.run('UPDATE alliances SET gold=gold+?, tokens=tokens+? WHERE id=?', prize[i], [30, 15, 8][i], a.id));
      DB.q.run('UPDATE alliances SET war_score=0, territory_points=0, kills=0'); DB.q.run(`UPDATE meta SET value=? WHERE key='tournament_week'`, wk);
    }
    for (const [id, r] of this.rooms) if (this.rooms.size > 2 && r.playerCount === 0 && id !== 'r0' && id !== 'r1') this.rooms.delete(id);
  }

  // ---- shared state helpers
  atWar(a, b) {
    if (!a || !b || a === b) return false;
    const t = Date.now();
    if (t - this.warCache.t > 4000) { const n = DB.nowSec(); this.warCache = { t, set: new Set(DB.q.all(`SELECT a_id,b_id FROM alliance_wars WHERE status='war' AND ends>? AND cf_until<?`, n, n).flatMap((w) => [w.a_id + '-' + w.b_id, w.b_id + '-' + w.a_id])) }; }
    return this.warCache.set.has(a + '-' + b);
  }
  onPvpKill(att, vic) {
    if (att.ally && vic.ally && this.atWar(att.ally, vic.ally)) {
      DB.q.run('UPDATE alliances SET war_score=war_score+1 WHERE id=?', att.ally);
      DB.q.run(`UPDATE alliance_wars SET score_a=score_a+(a_id=?), score_b=score_b+(b_id=?) WHERE status='war' AND ((a_id=? AND b_id=?) OR (a_id=? AND b_id=?))`, att.ally, att.ally, att.ally, vic.ally, vic.ally, att.ally);
    }
  }
  territoryOwner(id) {
    const t = Date.now(); if (t - this.terrCache.t > 4000) this.terrCache = { t, map: new Map(DB.q.all('SELECT id,owner FROM territories').map((r) => [r.id, r.owner])) };
    return this.terrCache.map.get(id) || 0;
  }
  setTerritoryOwner(id, aid) { DB.q.run('INSERT INTO territories(id,owner,since) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET owner=?, since=?', id, aid, DB.nowSec(), aid, DB.nowSec()); this.terrCache.map.set(id, aid); DB.q.run('UPDATE alliances SET xp=xp+200 WHERE id=?', aid); }
  allianceName(id) { return DB.q.get('SELECT name FROM alliances WHERE id=?', id)?.name || 'Unknown'; }
  onlinePids() { return new Set(this.byPid.keys()); }

  send(c, msg) { if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); }
  broadcastRoom(room, msg) { for (const c of room.clients.values()) this.send(c, msg); }
  sendToPid(pid, msg) { const c = this.byPid.get(pid); if (c) this.send(c, msg); }
  notifyAch(c, list) { if (list?.length) for (const a of list) this.send(c, { t: 'ach', title: a.title, gold: a.gold, tokens: a.tokens }); }

  reward(c, { gold = 0, tokens = 0, xp = 0, reason }) {
    try {
      if (gold) DB.addCurrency(c.p.id, 'gold', gold, reason);
      if (tokens) DB.addCurrency(c.p.id, 'tokens', tokens, reason);
      const r = xp ? DB.addXp(c.p.id, xp) : null;
      this.refreshPlayer(c.p.id);
      this.send(c, { t: 'reward', gold, tokens, xp, reason, bal: { gold: c.p.gold, tokens: c.p.tokens, xp: c.p.xp, level: c.p.level }, lvl: r?.leveledUp ? r.level : 0 });
    } catch (e) { console.error('reward error', e.message); }
  }
  refreshPlayer(pid) {
    const c = this.byPid.get(pid); const row = DB.q.get('SELECT id,uid,username,gold,tokens,xp,level,is_mod,muted,banned FROM players WHERE id=?', pid);
    if (!row) return;
    if (c) {
      c.p = row; const a = AL.allianceOf(pid);
      if (c.ship) { c.ship.level = row.level; c.ship.ally = a?.id || 0; c.ship.tag = a?.tag || ''; }
    }
  }
  allianceMembersOnline(aid) { const out = []; for (const c of this.byPid.values()) if (c.ship?.ally === aid) out.push(c); return out; }

  // ---- connection lifecycle
  onConnect(ws, ip) {
    const c = { ws, ip, p: null, room: null, ship: null, shipRowId: 0, ack: 0, deaths: 0, bucket: { t: 60, last: Date.now() }, strikes: 0, blocked: new Set(), fleet: '', calls: new Set(), mutedUntil: 0, lastChat: 0, send: (m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); } };
    ws.on('message', (data) => {
      if (data.length > 6000) return;
      const now = Date.now(); c.bucket.t = Math.min(80, c.bucket.t + ((now - c.bucket.last) / 1000) * 45); c.bucket.last = now;
      if (--c.bucket.t < 0) { if (++c.strikes > 200) ws.close(4008, 'rate limit'); return; }
      let msg; try { msg = JSON.parse(data); } catch { return; }
      if (!msg || typeof msg.t !== 'string') return;
      try { this.onMessage(c, msg); } catch (e) { this.send(c, { t: 'err', msg: e.message }); }
    });
    ws.on('close', () => this.onClose(c));
    ws.on('error', () => {});
    c.authTimer = setTimeout(() => { if (!c.p) ws.close(4001, 'auth timeout'); }, 8000);
  }

  onClose(c) {
    clearTimeout(c.authTimer);
    if (!c.p) return;
    if (this.byPid.get(c.p.id) === c) this.byPid.delete(c.p.id);
    DB.q.run('UPDATE players SET online=0,last_seen=? WHERE id=?', DB.nowSec(), c.p.id);
    if (c.room) this.leaveRoom(c, true);
  }

  onMessage(c, m) {
    if (m.t === 'auth') {
      const p = DB.playerByToken(m.token);
      if (!p || p.banned) { c.send({ t: 'authfail' }); return c.ws.close(4003, 'bad token'); }
      clearTimeout(c.authTimer);
      const old = this.byPid.get(p.id); if (old && old !== c) { old.send({ t: 'kicked', msg: 'Logged in from another device' }); old.kicked = true; this.leaveRoom(old, !!old.room); old.ws.close(4004, 'dup'); }
      c.p = p; c.mutedUntil = p.muted || 0; this.byPid.set(p.id, c);
      c.blocked = new Set(DB.q.all('SELECT blocked_id FROM blocks WHERE player_id=?', p.id).map((r) => r.blocked_id));
      DB.q.run('UPDATE players SET online=1,last_seen=? WHERE id=?', DB.nowSec(), p.id);
      this.refreshPlayer(p.id);
      // disconnect recovery: reattach to a living ship
      for (const r of this.rooms.values()) { const pend = r.pending.get(p.id); if (pend) { r.pending.delete(p.id); this.attach(c, r, pend.ship, pend.shipRowId); c.send({ t: 'welcome', ...this.welcomeInfo(c), recovered: true }); return; } }
      return c.send({ t: 'authok', player: this.publicPlayer(c.p) });
    }
    if (!c.p) return;
    switch (m.t) {
      case 'ping': return c.send({ t: 'pong', ts: m.ts });
      case 'join': return this.join(c, m);
      case 'leave': return this.leaveRoom(c, false);
      case 'in': return this.input(c, m);
      case 'lockReq': return this.lock(c, m.id | 0);
      case 'sonar': { const s = c.ship; if (s?.alive && s.def.sonar > 0 && s.sonarCd < c.room.time) { s.sonarUntil = c.room.time + 6; s.sonarCd = c.room.time + 9; c.room.ev({ k: 'ping', id: s.id, x: Math.round(s.s.x), z: Math.round(s.s.z) }); } return; }
      case 'horn': { const s = c.ship; if (s?.alive && (c.hornT || 0) < c.room.time) { c.hornT = c.room.time + 3; c.room.ev({ k: 'horn', id: s.id, x: Math.round(s.s.x), z: Math.round(s.s.z), l: s.def.len }); } return; }
      case 'respawn': return this.respawn(c, m.spawn);
      case 'chat': return this.chat(c, m);
      case 'fleet': { const code = String(m.code || '').slice(0, 16).replace(/[^\w-]/g, ''); c.fleet = code; if (c.ship) c.ship.fleet = code; return c.send({ t: 'fleet', code }); }
      case 'mission': { if (!c.room) return; const r = c.room.missions.start(c, m.id); if (!r.ok) c.send({ t: 'toast', msg: r.err, bad: 1 }); return; }
      case 'missionAbort': if (c.room) c.room.missions.abort(c.p.id); return;
      // ---- voice signalling (server validates every relay) ----
      case 'rtc': return this.relayRtc(c, m);
      case 'vstate': return this.voiceState(c, m);
      case 'vpeers': return c.send({ t: 'vpeers', r: this.proxR(), peers: this.peersFor(c) });
      case 'pcall': return this.privateCall(c, m);
      case 'block': { const id = m.pid | 0; if (id && id !== c.p.id) { c.blocked.add(id); DB.q.run('INSERT OR IGNORE INTO blocks(player_id,blocked_id) VALUES(?,?)', c.p.id, id); c.send({ t: 'voiceDrop', pid: id }); } return; }
      case 'unblock': { const id = m.pid | 0; c.blocked.delete(id); DB.q.run('DELETE FROM blocks WHERE player_id=? AND blocked_id=?', c.p.id, id); return; }
    }
  }

  publicPlayer(p) { const lv = levelFromXp(p.xp); return { id: p.id, uid: p.uid, username: p.username, gold: p.gold, tokens: p.tokens, xp: p.xp, level: p.level, lvInto: lv.into, lvNeed: lv.need, isMod: !!p.is_mod, access: p.access | 0 }; }

  // ---- rooms / matchmaking
  quickRoom(prefId) {
    if (prefId && this.rooms.has(prefId) && this.rooms.get(prefId).playerCount < MAX_PLAYERS) return this.rooms.get(prefId);
    const open = [...this.rooms.values()].filter((r) => r.playerCount < MAX_PLAYERS).sort((a, b) => b.playerCount - a.playerCount);
    return open[0] || this.createRoom();
  }
  listRooms() { return [...this.rooms.values()].map((r) => ({ id: r.id, name: r.name, players: r.playerCount, max: MAX_PLAYERS, storm: +r.weather.storm.toFixed(2), fog: +r.weather.fog.toFixed(2), tod: +r.weather.tod.toFixed(2) })); }

  spawnPoint(key) {
    const isl = ISLAND_BY_ID[key] || ISLAND_BY_ID.spawn;
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * 6.28, d = isl.r + 140 + Math.random() * 220;
      const x = isl.x + Math.sin(a) * d, z = isl.z - Math.cos(a) * d;
      if (Math.abs(x) > WORLD.half - 200 || Math.abs(z) > WORLD.half - 200) continue;
      if (ISLANDS.some((i) => i !== isl && Math.hypot(x - i.x, z - i.z) < i.r + 100)) continue;
      return { x, z, hdg: Math.atan2(isl.x - x, -(isl.z - z)) + Math.PI + (Math.random() - 0.5) * 0.6 };
    }
    return { x: 0, z: 2100, hdg: 0 };
  }

  join(c, m) {
    if (c.room) throw new Error('Already deployed');
    const p = DB.q.get('SELECT * FROM players WHERE id=?', c.p.id);
    const row = DB.q.get('SELECT * FROM ships_owned WHERE player_id=? AND ship_id=?', p.id, p.active_ship);
    if (!row) throw new Error('No active ship selected');
    const def = SHIP_BY_ID[row.ship_id];
    const sp = SPAWNS[m.spawn] ? m.spawn : 'spawn';
    if (DB.gateLevel(p) < SPAWNS[sp].min) throw new Error(`Spawn point unlocks at level ${SPAWNS[sp].min}`);
    const room = this.quickRoom(m.room);
    const pos = this.spawnPoint(sp);
    const a = AL.allianceOf(p.id);
    const ship = room.spawnShip({ defId: def.id, kind: 'player', team: 'player', name: p.username, pid: p.id, level: p.level, ally: a?.id || 0, tag: a?.tag || '', up: JSON.parse(row.upgrades || '{}'), paint: row.paint, flag: row.flag, x: pos.x, z: pos.z, hdg: pos.hdg, hpFrac: Math.max(0.1, row.hp) });
    ship.fleet = c.fleet;
    this.attach(c, room, ship, row.id);
    DB.q.run('UPDATE players SET online=1 WHERE id=?', p.id);
    c.send({ t: 'welcome', ...this.welcomeInfo(c) });
    this.broadcastRoom(room, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: `${p.username} deployed in ${def.name}` });
    if (m.mission) room.missions.start(c, m.mission) || 0;
  }
  attach(c, room, ship, rowId) { c.room = room; c.ship = ship; c.shipRowId = rowId; c.deadAt = 0; c.sentW = false; c.dmgAcc = 0; room.clients.set(c.p.id, c); ship.fleet = c.fleet; }
  welcomeInfo(c) { const r = c.room; return { room: { id: r.id, name: r.name }, you: c.ship.id, ship: { id: c.ship.defId, up: c.ship.up, paint: c.ship.paint, flag: c.ship.flag }, player: this.publicPlayer(c.p), pc: r.playerCount }; }

  leaveRoom(c, disconnected) {
    const room = c.room; if (!room) return;
    room.missions.onLeave(c);
    if (c.dmgAcc > 0) { track(c.p.id, 'damage', Math.round(c.dmgAcc)); c.dmgAcc = 0; }
    if (disconnected && c.ship && c.ship.alive && !inSafeZone(c.ship.s.x, c.ship.s.z) && !c.kicked) {
      // keep the hull in the water for 60s so combat-logging does not save it; owner can reattach
      c.ship.inp = { thr: 0, rud: 0 }; c.ship.firing = false;
      room.pending.set(c.p.id, { ship: c.ship, shipRowId: c.shipRowId, expires: room.time + 60 });
      c.ship.pid = 0; c.ship.pendingFor = c.p.id; c.ship.pid = c.p.id;
    } else if (c.ship) { room.persistShip(c, c.ship.alive ? c.ship.hp / c.ship.maxHp : 0.3); room.removeShip(c.ship); }
    room.clients.delete(c.p.id);
    c.room = null; c.ship = null;
    if (!disconnected) c.send({ t: 'left' });
    // drop voice links
    for (const o of this.byPid.values()) if (o !== c) o.send({ t: 'voiceDrop', pid: c.p.id });
  }

  respawn(c, spawn) {
    const room = c.room; if (!room || !c.ship || c.ship.alive) return;
    if (room.time - c.deadAt < 6) return;
    const p = DB.q.get('SELECT * FROM players WHERE id=?', c.p.id);
    const row = DB.q.get('SELECT * FROM ships_owned WHERE id=?', c.shipRowId);
    if (!row) return;
    const def = SHIP_BY_ID[row.ship_id];
    const fee = Math.min(20000, Math.round(def.cost.gold * 0.01));
    let hp = 1;
    try { if (fee) DB.addCurrency(p.id, 'gold', -fee, 'repair:respawn'); } catch { hp = 0.4; }
    const sp = SPAWNS[spawn] && DB.gateLevel(p) >= SPAWNS[spawn].min ? spawn : 'spawn';
    const pos = this.spawnPoint(sp);
    room.removeShip(c.ship);
    const a = AL.allianceOf(p.id);
    const ship = room.spawnShip({ defId: def.id, kind: 'player', team: 'player', name: p.username, pid: p.id, level: p.level, ally: a?.id || 0, tag: a?.tag || '', up: JSON.parse(row.upgrades || '{}'), paint: row.paint, flag: row.flag, x: pos.x, z: pos.z, hdg: pos.hdg, hpFrac: hp });
    ship.fleet = c.fleet; c.ship = ship; c.deadAt = 0;
    this.refreshPlayer(p.id);
    c.send({ t: 'welcome', ...this.welcomeInfo(c), respawn: true, fee });
  }

  input(c, m) {
    const s = c.ship; if (!s || !s.alive) return;
    const num = (v, a, b, d = 0) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d);
    s.inp.thr = num(m.thr, -0.4, 1); s.inp.rud = num(m.rud, -1, 1); s.inp.boost = !!m.boost; s.inp.brake = !!m.brake;
    s.inp.depthTarget = s.def.sub ? num(m.dive, 0, 1) * s.def.maxDepth : 0;
    if (Array.isArray(m.aim)) s.aim = [num(m.aim[0], -4000, 4000), num(m.aim[1], -4000, 4000)];
    s.firing = !!m.fire;
    const sel = m.sel | 0; if (sel >= 0 && sel < s.weapons.length) s.sel = sel;
    c.ack = m.seq | 0;
  }
  lock(c, id) {
    const s = c.ship; if (!s || !s.alive) return;
    if (!id) { s.lock = 0; return; }
    const t = c.room.ships.get(id); if (!t || !t.alive || c.room.rel(s, t) === 'a') return void (s.lock = 0);
    if (c.room.detect(s, t) < 1) return void (s.lock = 0);   // can only lock what radar/sonar actually sees
    if (Math.hypot(t.s.x - s.s.x, t.s.z - s.s.z) > 4600) return void (s.lock = 0);
    s.lock = id;
  }

  chat(c, m) {
    const now = Date.now(); if (now - c.lastChat < 700) return; c.lastChat = now;
    if (c.mutedUntil > DB.nowSec()) return c.send({ t: 'toast', msg: 'You are muted by moderation.', bad: 1 });
    let text = String(m.text || '').trim().slice(0, 200).replace(BAD, '****'); if (!text) return;
    if (this.party && /^\/pvp\s+(on|off)$/i.test(text)) { if (c.p.username !== [...this.byPid.values()][0]?.p.username) return c.send({ t: 'toast', msg: 'Only the host can change PvP', bad: 1 }); this.noPvp = /off/i.test(text); for (const o of this.byPid.values()) o.send({ t: 'chat', ch: 'sys', from: 'SYSTEM', text: this.noPvp ? '☮ Player-vs-player is OFF' : '⚔ Player-vs-player is ON — captains can fight each other outside harbours' }); return; }
    const ch = ['global', 'alliance', 'fleet'].includes(m.ch) ? m.ch : 'global';
    const out = { t: 'chat', ch, from: c.p.username, pid: c.p.id, tag: c.ship?.tag || '', text };
    const targets = [...this.byPid.values()].filter((o) => {
      if (o.blocked.has(c.p.id) || c.blocked.has(o.p.id)) return false;
      if (ch === 'global') return o.room && o.room === c.room;
      if (ch === 'alliance') return c.ship?.ally && o.ship?.ally === c.ship.ally;
      if (ch === 'fleet') return c.fleet && o.fleet === c.fleet;
    });
    for (const o of targets) o.send(out);
    if (ch === 'alliance' && !c.ship?.ally) c.send({ t: 'toast', msg: 'You are not in an alliance', bad: 1 });
    if (ch === 'fleet' && !c.fleet) c.send({ t: 'toast', msg: 'Join a fleet code first', bad: 1 });
  }

  // ---- voice permissions: who may hear / signal whom on which channel
  canVoice(a, b, ch) {
    if (!a?.p || !b?.p || a === b) return false;
    if (a.blocked.has(b.p.id) || b.blocked.has(a.p.id)) return false;
    if (a.mutedUntil > DB.nowSec() || b.mutedUntil > DB.nowSec()) return false;
    if (!a.ship || !b.ship) return ch === 'private' && a.calls.has(b.p.id) && b.calls.has(a.p.id);
    if (ch === 'prox') return a.room === b.room && Math.hypot(a.ship.s.x - b.ship.s.x, a.ship.s.z - b.ship.s.z) < this.proxR();
    if (ch === 'alliance') return a.ship.ally && a.ship.ally === b.ship.ally;
    if (ch === 'fleet') return a.fleet && a.fleet === b.fleet;
    if (ch === 'private') return a.calls.has(b.p.id) && b.calls.has(a.p.id);
    return false;
  }
  proxR() { return this.party ? 6000 : 900; }
  linked(a, b) { return ['prox', 'alliance', 'fleet', 'private'].some((ch) => this.canVoice(a, b, ch)); }
  relayRtc(c, m) {
    const to = this.byPid.get(m.to | 0); if (!to || !this.linked(c, to)) return;
    { const now = Date.now(); if (!c.rtcWin || now - c.rtcWin > 1000) { c.rtcWin = now; c.rtcCount = 0; } if (++c.rtcCount > 80) return; } // ICE candidates arrive in bursts: allow 80 signalling msgs/s per client
    const data = m.data; if (!data || JSON.stringify(data).length > 5000) return;
    to.send({ t: 'rtc', from: c.p.id, name: c.p.username, data });
  }
  voiceState(c, m) {
    const ch = ['prox', 'alliance', 'fleet', 'private'].includes(m.ch) ? m.ch : null; if (!ch) return;
    for (const o of this.byPid.values()) if (o !== c && this.canVoice(c, o, ch)) o.send({ t: 'vstate', from: c.p.id, name: c.p.username, ch, talking: !!m.talking });
  }
  peersFor(c) { return [...this.byPid.values()].filter((o) => o !== c && this.linked(c, o)).map((o) => ({ pid: o.p.id, name: o.p.username, chs: ['prox', 'alliance', 'fleet', 'private'].filter((ch) => this.canVoice(c, o, ch)) })); }
  privateCall(c, m) {
    const to = this.byPid.get(m.to | 0); if (!to || to === c) return;
    if (to.blocked.has(c.p.id)) return;
    if (m.accept === true) { c.calls.add(to.p.id); to.calls.add(c.p.id); c.send({ t: 'pcallOk', pid: to.p.id, name: to.p.username }); to.send({ t: 'pcallOk', pid: c.p.id, name: c.p.username }); }
    else if (m.accept === false || m.end) { c.calls.delete(to.p.id); to.calls.delete(c.p.id); to.send({ t: 'voiceDrop', pid: c.p.id }); }
    else to.send({ t: 'pcallReq', from: c.p.id, name: c.p.username });
  }
}
