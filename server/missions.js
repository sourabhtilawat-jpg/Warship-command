// Server-side mission engine: 14 mission kinds, spawns AI, tracks objectives, pays rewards.
import { MISSION_BY_ID, MISSIONS, MISSION_KINDS, SHIP_BY_ID, CAMPAIGN } from '../shared/data.js';
import { WORLD, ISLANDS, ISLAND_BY_ID, TERRITORIES, WAYPOINTS, inSafeZone, ARCTIC_ESCORT_ROUTE, ARCTIC_SPAWN } from '../shared/world.js';
import * as DB from './db.js';
import { track } from './progress.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr, n) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n); };

const CONVOY_ROUTE = [[-700, 1700], [-1250, 1250], [-1500, 350], [-1500, -650], [-1850, -1060]];

// AI composition per difficulty
const POOLS = {
  pirates: { 1: ['pirate_skiff'], 2: ['pirate_skiff', 'pirate_gunboat'], 3: ['pirate_gunboat', 'pirate_frigate'], 4: ['pirate_frigate'], 5: ['pirate_frigate'] },
  fleet:   { 1: ['pirate_gunboat'], 2: ['pirate_frigate'], 3: ['enemy_destroyer'], 4: ['enemy_destroyer', 'enemy_cruiser'], 5: ['enemy_cruiser', 'enemy_destroyer', 'enemy_battleship'] },
};

export class MissionManager {
  constructor(room) { this.room = room; this.active = new Map(); }

  list() { return MISSIONS; }

  start(c, missionId) {
    const def = MISSION_BY_ID[missionId];
    if (!def) return { ok: false, err: 'Unknown mission' };
    if (this.active.has(c.p.id)) return { ok: false, err: 'You already have an active mission' };
    if (DB.gateLevel(c.p) < def.minLevel) return { ok: false, err: `Requires level ${def.minLevel}` };
    const ship = c.ship;
    if (!ship || !ship.alive) return { ok: false, err: 'Deploy a ship first' };
    if (def.needsSub && !ship.def.sub) return { ok: false, err: 'Requires a submarine' };
    if (def.needsShip && ship.def.id !== def.needsShip) return { ok: false, err: 'Requires the ' + (SHIP_BY_ID[def.needsShip]?.name || def.needsShip) };
    if (def.needsAlliance && !ship.ally) return { ok: false, err: 'Requires an alliance' };
    const m = { id: def.id, def, pid: c.p.id, t: 0, limit: def.time, status: 'active', progress: 0, total: 1, wps: [], ents: new Set(), data: {}, ally: def.needsAlliance ? ship.ally : 0, contrib: new Set([c.p.id]), msg: '' };
    this.active.set(c.p.id, m);
    // mission = clean sea: clear every ambient hostile (pirates, enemy fleets, roaming raiders) before spawning the mission's own
    for (const e of [...this.room.ships.values()]) if (e.kind === 'ai' && (e.team === 'pirate' || e.team === 'enemy') && !e.missionId && !e.def.monster) this.room.removeShip(e);
    this.setup(m, c);
    this.room.hub.send(c, { t: 'toast', msg: `Mission started: ${def.title}` });
    const ch = CAMPAIGN.chapters.find((x) => x.m === def.id); if (ch) this.room.hub.send(c, { t: 'toast', msg: '📖 ' + ch.story });
    return { ok: true };
  }

  nearPlayerSpawn(cx, cz, minR, maxR, defId, team, m, extra = {}) {
    for (let k = 0; k < 40; k++) {
      const a = Math.random() * 6.28, d = rnd(minR, maxR);
      const x = cx + Math.sin(a) * d, z = cz - Math.cos(a) * d;
      if (Math.abs(x) > WORLD.half - 200 || Math.abs(z) > WORLD.half - 200) continue;
      if (ISLANDS.some((i) => Math.hypot(x - i.x, z - i.z) < i.r + 120)) continue;
      if (inSafeZone(x, z)) continue;
      const s = this.room.spawnAI(defId, team, x, z, { missionId: m.id + ':' + m.pid, aiLevel: 0.45 + m.def.diff * 0.1, patrolR: 350, home: [x, z], ...extra });
      s.mission = m; m.ents.add(s.id); return s;
    }
    return null;
  }

  setup(m, c) {
    const R = this.room, ship = c.ship, d = m.def, s = ship.s, diff = d.diff;
    const kinds = POOLS.pirates[diff] || POOLS.pirates[1];
    switch (d.kind) {
      case 'recon': case 'patrol': case 'rescue': case 'treasure': {
        const key = d.wp || (d.kind === 'treasure' && d.needsSub ? 'vault' : d.kind);
        const n = d.n || (d.kind === 'recon' ? (d.id === 'recon2' ? 4 : 3) : d.kind === 'patrol' ? (d.id === 'patrol2' ? 6 : 4) : d.kind === 'rescue' ? (d.id === 'rescue2' ? 3 : 2) : 3);
        let pts = pick(WAYPOINTS[key], Math.min(n, WAYPOINTS[key].length));
        // order by nearest neighbour from the player
        const ordered = []; let cx = s.x, cz = s.z; while (pts.length) { pts.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cz) - Math.hypot(b[0] - cx, b[1] - cz)); const p = pts.shift(); ordered.push(p); cx = p[0]; cz = p[1]; }
        m.wps = ordered.map(([x, z]) => ({ x, z, r: key === 'vault' ? 90 : key === 'arctic_ice' ? 150 : 130, done: false }));
        m.total = m.wps.length;
        if (d.kind === 'rescue') for (const w of m.wps) { const b = R.spawnAI('lifeboat', 'lifeboat', w.x, w.z, { missionId: m.id + ':' + m.pid }); b.name = 'Lifeboat'; b.mission = m; m.ents.add(b.id); w.ent = b.id; }
        if (d.kind === 'recon' || d.kind === 'rescue') for (const w of m.wps.slice(1)) this.nearPlayerSpawn(w.x, w.z, 150, 450, d.kind === 'recon' && diff >= 3 ? 'enemy_destroyer' : 'pirate_gunboat', d.kind === 'recon' && diff >= 3 ? 'enemy' : 'pirate', m);
        if (d.kind === 'patrol') this.nearPlayerSpawn(s.x, s.z, 1200, 1800, 'pirate_skiff', 'pirate', m);
        break;
      }
      case 'explore': {
        const ids = pick(WAYPOINTS.explore, 3).map((id) => ISLAND_BY_ID[id]);
        m.wps = ids.map((i) => ({ x: i.x, z: i.z, r: i.r + 260, done: false, site: i.id, name: i.name })); m.total = 3; break;
      }
      case 'pirates': case 'fleet': case 'allianceop': case 'subdetect': {
        const isSub = d.kind === 'subdetect';
        const pool = d.kind === 'pirates' ? (POOLS.pirates[diff] || kinds) : POOLS.fleet[Math.min(5, d.kind === 'allianceop' ? 3 : diff)];
        m.total = isSub ? 1 : (d.id === 'pirates1' ? 4 : d.id === 'pirates2' ? 8 : d.id === 'fleet1' ? 5 : d.id === 'fleet2' ? 7 : 8);
        const base = this.nearPlayerSpawn(s.x, s.z, 1300, 2000, isSub ? 'enemy_sub' : pool[0], d.kind === 'pirates' ? 'pirate' : 'enemy', m, isSub ? { depth: 35 } : {});
        const cx = base ? base.s.x : s.x, cz = base ? base.s.z : s.z;
        for (let i = 1; i < m.total && !isSub; i++) this.nearPlayerSpawn(cx, cz, 60, 320, pool[i % pool.length], d.kind === 'pirates' ? 'pirate' : 'enemy', m);
        m.wps = [{ x: cx, z: cz, r: 0, done: false, hint: true }];
        break;
      }
      case 'boss': {
        const bd = d.monster || d.boss || 'iron_colossus';
        if (d.monster) { const old = [...R.ships.values()].find((x) => x.def.monster && x.alive); if (old) R.removeShip(old); R.monsterT = 1200; const mb = this.nearPlayerSpawn(s.x, s.z, 2600, 3400, bd, 'boss', m, { patrolR: 900, aiLevel: 0.85 }); if (mb) { m.data.bossId = mb.id; m.total = 1; m.wps = [{ x: mb.s.x, z: mb.s.z, r: 0, done: false, hint: true }]; R.hub.send(c, { t: 'toast', msg: `☠ ${mb.def.name} is ${Math.round(Math.hypot(mb.s.x - s.x, mb.s.z - s.z))} m away - follow the purple marker` }); break; } }
        let b = [...R.ships.values()].find((x) => x.team === 'boss' && x.alive && x.defId === bd);
        if (!b) b = bd === 'fog_wraith' ? R.spawnAI(bd, 'boss', ARCTIC_SPAWN.wraith[0], ARCTIC_SPAWN.wraith[1], { patrolR: 700, aiLevel: 0.9 }) : R.spawnAI(bd, 'boss', -2300, -2300, { patrolR: 500, aiLevel: 0.9 });
        if (bd === 'fog_wraith') { R.hazards.fogHold = Math.max(R.hazards.fogHold, d.time); R.hub.send(c, { t: 'toast', msg: '🌫 Fog is rolling in. The Wraith is hunting.' }); }
        m.data.bossId = b.id; m.total = 1; m.wps = [{ x: b.s.x, z: b.s.z, r: 0, done: false, hint: true }]; break;
      }
      case 'salvage': m.total = 60; m.data.next = 20; m.wps = [{ x: ARCTIC_SPAWN.salvage.x, z: ARCTIC_SPAWN.salvage.z, r: ARCTIC_SPAWN.salvage.r, done: false }]; break;
      case 'survival': m.total = d.time; m.data.next = 5; m.data.wave = 0; break;
      case 'basedef': {
        const f = ISLAND_BY_ID.fort; m.data.fort = f; m.wps = [{ x: f.x, z: f.z, r: 0, done: false, hint: true }]; m.total = 3; m.data.wave = 0; m.data.next = 8; m.data.out = 0; break;
      }
      case 'convoy': {
        if (d.route === 'arctic') {
          const [x0, z0] = ARCTIC_SPAWN.escort;
          [['mercy', 'MV Mercy', 0], ['cargo', 'Relief Freighter', 1]].forEach(([id, nm, i]) => { const sh = R.spawnAI(id, 'convoy', x0 + i * 130, z0 + i * 40, { missionId: m.id + ':' + m.pid, route: ARCTIC_ESCORT_ROUTE.map((p) => [p[0] + (i ? 50 : 0), p[1]]) }); sh.mission = m; sh.name = nm; sh.s.hdg = 0; m.ents.add(sh.id); });
          m.total = 2; m.data.ambush = [0.25, 0.5, 0.75]; m.data.spawned = 0; m.data.route = ARCTIC_ESCORT_ROUTE;
          const last = ARCTIC_ESCORT_ROUTE[ARCTIC_ESCORT_ROUTE.length - 1]; m.wps = [{ x: last[0], z: last[1], r: 150, done: false, hint: true }];
          R.hazards.fogHold = Math.max(R.hazards.fogHold, 240); break;
        }
        const type = d.id === 'convoy2' ? 'tanker' : 'cargo';
        for (let i = 0; i < 2; i++) { const sh = R.spawnAI(type, 'convoy', -250 + i * 120, 2050 + i * 40, { missionId: m.id + ':' + m.pid, route: CONVOY_ROUTE.map((p) => [p[0] + (i ? 40 : 0), p[1]]) }); sh.mission = m; sh.name = (type === 'cargo' ? 'Cargo ' : 'Tanker ') + (i + 1); sh.hdg = 0; sh.s.hdg = -Math.PI / 2; m.ents.add(sh.id); }
        m.total = 2; m.data.ambush = [0.25, 0.5, 0.72]; m.data.spawned = 0;
        m.wps = [{ x: -1850, z: -1060, r: 150, done: false, hint: true }];
        break;
      }
      case 'domination': {
        const open = TERRITORIES.map((t) => ({ t, d: Math.hypot(t.x - s.x, t.z - s.z) })).sort((a, b) => a.d - b.d)[0].t;
        m.data.zone = open; m.total = 120; m.wps = [{ x: open.x, z: open.z, r: open.r, done: false }]; m.data.next = 20; break;
      }
    }
  }

  hud(c) {
    const m = this.active.get(c.p.id); if (!m) return null;
    return { id: m.id, title: m.def.title, obj: m.def.obj, p: Math.floor(m.progress), n: m.total, tl: Math.max(0, Math.round(m.limit - m.t)), wps: m.wps.map((w) => [Math.round(w.x), Math.round(w.z), w.done ? 1 : 0, w.hint ? 1 : 0, Math.round(w.r || 0)]), st: m.status, kind: m.def.kind };
  }

  onKill(victim, attackerIds) {
    for (const m of this.active.values()) {
      if (m.status !== 'active') continue;
      const k = m.def.kind;
      if (victim.mission === m || victim.missionId === m.id + ':' + m.pid) {
        const credited = attackerIds.some((id) => { const a = this.room.ships.get(id); return a && (a.pid === m.pid || (m.ally && a.ally === m.ally && a.pid)); });
        if (['pirates', 'fleet', 'allianceop', 'subdetect'].includes(k) && credited) { m.progress++; { const cc = this.room.clients.get(m.pid); if (cc && m.progress < m.total) this.room.hub.send(cc, { t: 'toast', msg: `🎯 ${m.progress} / ${m.total} down - ${m.total - m.progress} to go` }); } if (m.def.kind === 'allianceop') for (const id of attackerIds) { const a = this.room.ships.get(id); if (a?.pid) m.contrib.add(a.pid); } }
        if (victim.team === 'convoy') this.checkConvoy(m);
      }
      if (k === 'boss' && victim.id === m.data.bossId) { m.progress = 1; for (const id of attackerIds) { const a = this.room.ships.get(id); if (a?.pid) m.contrib.add(a.pid); } }
    }
  }
  onPlayerDeath(c) { const m = this.active.get(c.p.id); if (m && m.status === 'active') this.finish(m, false, 'Your ship was sunk.'); }
  onLeave(c) { const m = this.active.get(c.p.id); if (m) this.cleanup(m); }

  checkConvoy(m) {
    const ships = [...m.ents].map((id) => this.room.ships.get(id)).filter((s) => s && s.team === 'convoy');
    const alive = ships.filter((s) => s.alive), arrived = ships.filter((s) => s.arrived && s.alive);
    m.progress = arrived.length;
    if (alive.length === 0) this.finish(m, false, 'The convoy was destroyed.');
  }

  tick(dt) {
    for (const m of [...this.active.values()]) {
      if (m.status !== 'active') continue;
      const c = this.room.clients.get(m.pid); if (!c || !c.ship) continue;
      const ship = c.ship, s = ship.s; m.t += dt;
      if (m.t > m.limit && m.def.kind !== 'survival') { this.finish(m, false, 'Time ran out.'); continue; }
      const k = m.def.kind;
      if (['recon', 'patrol', 'rescue', 'treasure', 'explore'].includes(k)) {
        const w = m.wps.find((x) => !x.done);
        if (w && Math.hypot(s.x - w.x, s.z - w.z) < w.r && (!m.def.needsSub || s.depth >= 8)) {
          w.done = true; m.progress++;
          if (w.ent) { const b = this.room.ships.get(w.ent); if (b) { this.room.ev({ k: 'ex', x: b.s.x, y: 3, z: b.s.z, r: 1, w: 1 }); this.room.removeShip(b); } }
          if (w.site) { const r = DB.q.run('INSERT OR IGNORE INTO discoveries(player_id,site_id,ts) VALUES(?,?,?)', m.pid, w.site, DB.nowSec()); if (r.changes) { this.room.hub.reward(c, { gold: 1500, tokens: 0, xp: 120, reason: 'discovery:' + w.site }); this.room.hub.notifyAch(c, track(m.pid, 'discoveries', 1)); } }
          if (k === 'treasure') this.room.hub.reward(c, { gold: 1500 + m.def.diff * 800, tokens: 0, xp: 60, reason: 'treasure' });
          this.room.hub.send(c, { t: 'toast', msg: k === 'rescue' ? 'Survivors rescued!' : k === 'treasure' ? 'Treasure found!' : 'Waypoint reached' });
        }
      }
      if (k === 'survival') {
        m.progress = m.t; m.data.next -= dt;
        if (m.data.next <= 0) { m.data.wave++; m.data.next = Math.max(12, 28 - m.data.wave); const n = 1 + Math.floor(m.data.wave / 2); const pool = POOLS.pirates[Math.min(5, m.def.diff)] ; for (let i = 0; i < n; i++) this.nearPlayerSpawn(s.x, s.z, 900, 1400, pool[i % pool.length], m.def.diff >= 5 ? 'enemy' : 'pirate', m, { patrolR: 100 }); this.room.hub.send(c, { t: 'toast', msg: `Wave ${m.data.wave}!` }); }
        if (m.t >= m.limit) this.finish(m, true);
        for (const id of m.ents) { const e = this.room.ships.get(id); if (e && e.alive && e.team !== 'convoy') e.ai.target = ship.id; }
      }
      if (k === 'basedef') {
        const f = m.data.fort; const d = Math.hypot(s.x - f.x, s.z - f.z);
        if (d > 1300) { m.data.out += dt; if (m.data.out > 25) { this.finish(m, false, 'You abandoned the base.'); continue; } } else m.data.out = Math.max(0, m.data.out - dt);
        m.data.next -= dt;
        if (m.data.wave < 3 && m.data.next <= 0) { m.data.wave++; m.data.next = 40; for (let i = 0; i < 3 + m.data.wave; i++) this.nearPlayerSpawn(f.x, f.z, 1300, 1700, i % 3 === 2 ? 'pirate_frigate' : 'pirate_gunboat', 'pirate', m, { patrolR: 100 }); this.room.hub.send(c, { t: 'toast', msg: `Attack wave ${m.data.wave}/3 inbound!` }); }
        for (const id of m.ents) { const e = this.room.ships.get(id); if (e && e.alive && (e.ai.target === 0)) { e.homeX = f.x; e.homeZ = f.z; } }
        m.progress = m.data.wave - [...m.ents].filter((id) => this.room.ships.get(id)?.alive).length * 0; // shows wave count
        const alive = [...m.ents].filter((id) => this.room.ships.get(id)?.alive).length;
        if (m.data.wave >= 3 && alive === 0) { m.progress = 3; this.finish(m, true); }
      }
      if (k === 'convoy') {
        const ships = [...m.ents].map((id) => this.room.ships.get(id)).filter((x) => x && x.team === 'convoy');
        const cur = ships.filter((x) => x.alive); m.progress = ships.filter((x) => x.arrived && x.alive).length;
        const avg = cur.length ? cur.reduce((a, b) => a + b.routeI + (b.arrived ? 5 : 0), 0) / cur.length / (m.data.route || CONVOY_ROUTE).length : 0;
        while (m.data.ambush.length && avg > m.data.ambush[0]) { m.data.ambush.shift(); const lead = cur[0]; if (lead) for (let i = 0; i < 2 + m.def.diff; i++) { const sp = this.nearPlayerSpawn(lead.s.x, lead.s.z, 700, 1100, i % 3 === 2 ? 'pirate_frigate' : 'pirate_gunboat', 'pirate', m, { patrolR: 100 }); if (sp) sp.ai.target = lead.id; } this.room.hub.send(c, { t: 'toast', msg: 'Pirates are ambushing the convoy!' }); }
        for (const id of m.ents) { const e = this.room.ships.get(id); if (e && e.alive && e.team === 'pirate' && !e.ai.target) { const lead = cur[0]; if (lead && Math.hypot(lead.s.x - e.s.x, lead.s.z - e.s.z) < 1800) e.ai.target = lead.id; } }
        if (cur.length === 0) this.finish(m, false, 'The convoy was destroyed.');
        else if (cur.every((x) => x.arrived)) this.finish(m, true);
        else if (ships.length - cur.length > 0 && m.def.diff >= 4 && cur.length < 2) { /* tankers lost: keep going */ }
      }
      if (k === 'salvage') {
        const z = ARCTIC_SPAWN.salvage, inZ = Math.hypot(s.x - z.x, s.z - z.z) < z.r && Math.abs(s.spd) < 4;
        if (inZ) m.progress = Math.min(m.total, m.progress + dt); else m.progress = Math.max(0, m.progress - dt * 0.5);
        m.data.next -= dt; if (m.data.next <= 0) { m.data.next = 22; for (let i = 0; i < 2 + Math.floor(m.def.diff / 2); i++) { const sp = this.nearPlayerSpawn(z.x, z.z, 800, 1200, i % 3 === 2 ? 'pirate_frigate' : 'pirate_gunboat', 'pirate', m, { patrolR: 100 }); if (sp) sp.ai.target = ship.id; } this.room.hub.send(c, { t: 'toast', msg: 'Raiders closing on the wreck!' }); }
        if (m.progress >= m.total) { DB.q.run('INSERT INTO salvage_runs(player_id,secs,ts) VALUES(?,?,?)', m.pid, m.t, DB.nowSec()); this.finish(m, true); }
      }
      if (k === 'domination') {
        const z = m.data.zone; const inZ = Math.hypot(s.x - z.x, s.z - z.z) < z.r;
        if (inZ) m.progress = Math.min(m.total, m.progress + dt);
        m.data.next -= dt; if (m.data.next <= 0) { m.data.next = 25; for (let i = 0; i < 2 + Math.floor(m.def.diff / 2); i++) { const sp = this.nearPlayerSpawn(z.x, z.z, 800, 1100, 'pirate_gunboat', 'pirate', m, { patrolR: 100 }); if (sp) sp.ai.target = ship.id; } }
        if (m.progress >= m.total) this.finish(m, true);
      }
      if (['pirates', 'fleet', 'allianceop', 'subdetect'].includes(k)) {
        const live = [...m.ents].map((id) => this.room.ships.get(id)).find((e) => e && e.alive);
        if (live) m.wps[0] = { x: Math.round(live.s.x), z: Math.round(live.s.z), r: 0, done: false, hint: true };
        if (m.progress >= m.total) this.finish(m, true);
      }
      if (k === 'boss') { if (m.def.boss === 'fog_wraith') this.room.hazards.fogHold = Math.max(this.room.hazards.fogHold, 30); const b = this.room.ships.get(m.data.bossId); if (b && b.alive) m.wps[0] = { x: Math.round(b.s.x), z: Math.round(b.s.z), r: 0, done: false, hint: true }; if (m.progress >= 1) this.finish(m, true); }
      if (['recon', 'patrol', 'rescue', 'treasure', 'explore'].includes(k) && m.progress >= m.total) this.finish(m, true);
    }
  }

  finish(m, success, reason = '') {
    if (m.status !== 'active') return;
    m.status = success ? 'done' : 'failed';
    const c = this.room.clients.get(m.pid);
    if (success) {
      const rewardTo = m.def.kind === 'allianceop' || m.def.kind === 'boss' ? [...m.contrib] : [m.pid];
      for (const pid of rewardTo) {
        const cc = this.room.clients.get(pid); if (!cc) continue;
        const fast = m.def.kind !== 'survival' && m.t < m.limit * 0.5, bonus = fast ? Math.round(m.def.gold * 0.25) : 0;
        this.room.hub.reward(cc, { gold: m.def.gold + bonus, tokens: m.def.tokens, xp: m.def.xp, reason: 'mission:' + m.id });
        if (bonus) this.room.hub.send(cc, { t: 'toast', msg: `⚡ Speed bonus +${bonus} gold` });
        DB.q.run('INSERT INTO mission_progress(player_id,mission_id,completions,last_ts) VALUES(?,?,1,?) ON CONFLICT(player_id,mission_id) DO UPDATE SET completions=completions+1,last_ts=?', pid, m.id, DB.nowSec(), DB.nowSec());
        this.room.hub.notifyAch(cc, track(pid, 'missions', 1)); track(pid, 'wins', 1);
      }
      let camp = null; const ci = CAMPAIGN.chapters.findIndex((x) => x.m === m.id);
      if (ci >= 0) { const done = CAMPAIGN.chapters.filter((x) => DB.q.get('SELECT completions FROM mission_progress WHERE player_id=? AND mission_id=?', m.pid, x.m)?.completions > 0).length; camp = { n: done, of: CAMPAIGN.chapters.length, title: CAMPAIGN.title, next: CAMPAIGN.chapters.find((x) => !(DB.q.get('SELECT completions FROM mission_progress WHERE player_id=? AND mission_id=?', m.pid, x.m)?.completions > 0))?.story || '' };
        if (done >= CAMPAIGN.chapters.length && c) { const r = DB.q.run('INSERT OR IGNORE INTO achievements(player_id,ach_id,ts) VALUES(?,?,?)', m.pid, 'camp_' + CAMPAIGN.id, DB.nowSec()); if (r.changes > 0) { this.room.hub.reward(c, { ...CAMPAIGN.bonus, reason: 'campaign:' + CAMPAIGN.id }); camp.done = 1; } } }
      if (c) this.room.hub.send(c, { t: 'missionEnd', ok: true, title: m.def.title, gold: m.def.gold, tokens: m.def.tokens, xp: m.def.xp, camp });
    } else if (c) this.room.hub.send(c, { t: 'missionEnd', ok: false, title: m.def.title, reason });
    setTimeout(() => this.cleanup(m), 15000);
    this.active.delete(m.pid);
    m.ending = true;
  }
  cleanup(m) {
    for (const id of m.ents) { const s = this.room.ships.get(id); if (s) this.room.removeShip(s); }
    this.active.delete(m.pid);
  }
  abort(pid) { const m = this.active.get(pid); if (m) this.finish(m, false, 'Mission abandoned.'); }
}
