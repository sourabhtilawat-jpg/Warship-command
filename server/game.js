// Authoritative game simulation: one Room = one ocean server instance.
import { collideShips } from './collide.js';
import { Supply } from './supply.js';
import { WEAPONS, ARMOR_TYPES, G, BEGINNER_LEVEL, levelFromXp, slotLoadout } from '../shared/data.js';
import { DEF_BY_ID } from '../shared/ai_defs.js';
import { stepShip, effectiveStats, newShipState, ballisticElevation, shellSpeed, wrapAngle } from '../shared/physics.js';
import { ISLANDS, TERRITORIES, DAY_SECONDS, visibility, localWeather, inSafeZone, inPvpZone, regionAt, WORLD, ISLAND_BY_ID } from '../shared/world.js';
import * as DB from './db.js';
import { track } from './progress.js';
import { MissionManager } from './missions.js';
import { Hazards } from './hazards.js';
import { aiThink } from './ai.js';

export const TICK = 20, DT = 1 / TICK, SNAP_EVERY = 2, MAX_PLAYERS = 40;
let NEXT_ID = 1;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const r1 = (v) => Math.round(v * 10) / 10;
const r2 = (v) => Math.round(v * 100) / 100;

const PLAYER_SEE = 14000;
export class Room {
  constructor(id, name, hub) {
    this.id = id; this.name = name; this.hub = hub;
    this.clients = new Map();          // pid -> client
    this.ships = new Map();            // id -> ship
    this.projs = new Map();            // id -> projectile
    this.events = [];
    this.time = 0; this.tickN = 0;
    this.weather = { storm: 0.06, rain: 0, fog: 0.05, bliz: 0, windDir: Math.random() * 6.28, windSpeed: 8, tod: 0.3 };
    this.wtarget = { storm: 0.06, rain: 0, fog: 0.05, bliz: 0, windSpeed: 8 }; this.wtimer = 90; this.lightT = 8;
    this.missions = new MissionManager(this);
    this.hazards = new Hazards(this); this.supply = new Supply(this);
    this.terr = new Map(TERRITORIES.map((t) => [t.id, { owner: 0, prog: 0, who: 0 }]));
    this.pending = new Map();          // pid -> { ship, expires }  (disconnect recovery)
    this.ambientT = 0; this.bossT = 30; this.terrDbT = 0; this.lastSnapW = 0;
    this.visCache = null;
  }
  get playerCount() { return this.clients.size; }

  // ------------------------------------------------------------------ ships
  spawnShip(o) {
    const def = DEF_BY_ID[o.defId];
    if (!def) throw new Error('bad def ' + o.defId);
    const up = o.up || {};
    const st = effectiveStats(def, up, {});
    const s = newShipState(o.x, o.z, o.hdg || 0);
    if (def.sub) s.depth = o.depth || 0;
    const ship = {
      id: NEXT_ID++, defId: def.id, def, kind: o.kind || 'ai', team: o.team || 'player', name: o.name || def.name,
      pid: o.pid || 0, level: o.level || 1, ally: o.ally || 0, tag: o.tag || '', fleet: '',
      up, paint: o.paint || null, flag: o.flag || null, st, s,
      inp: { thr: 0, rud: 0, boost: false, brake: false, depthTarget: 0 }, aim: [o.x, o.z - 400], firing: false, sel: 0,
      hp: 1, maxHp: st.maxHp, comps: { engine: 1, weapons: 1, radar: 1 }, fireT: 0, fireDps: 0,
      weapons: slotLoadout(def, up).map(([id, m]) => {
        const w = WEAPONS[id]; let ammo = w.ammo;
        if (w.kind === 'missile' || w.kind === 'torpedo') ammo = Math.round(ammo * st.ammoMul);
        if (id === 'aircraft') ammo = def.hangar || 6;
        return { id, m, ammo, max: ammo, ready: 0 };
      }),
      lock: 0, alive: true, sinkT: 0, dead: false, lastFire: -99, lastHit: -99, dmgBy: new Map(), killer: 0,
      sonarUntil: 0, sonarCd: 0, missionId: o.missionId || 0, ai: null, homeX: o.x, homeZ: o.z, aiLevel: o.aiLevel ?? 0.7,
      zones: def.zones ? def.zones.map((z) => ({ ...z, hp: def.hp * 0.12, max: def.hp * 0.12, dead: false })) : null,
      sailAcc: 0, patrolR: o.patrolR || 600, route: o.route || null, routeI: 0, arrived: false, bounty: def.bounty || null,
    };
    ship.hp = ship.maxHp * (o.hpFrac ?? 1);
    ship.sel = Math.max(0, ship.weapons.findIndex((w) => !WEAPONS[w.id].auto));
    if (ship.kind === 'ai') ship.ai = { target: 0, scan: Math.random(), wp: null, phaseT: 0, mode: 'chase', fireDelay: 0 };
    this.ships.set(ship.id, ship);
    if (o.kind === 'player' && inSafeZone(o.x ?? 0, o.z ?? 0)) { // never deploy into the pirates that killed you: clear hostile AI camping the harbour
      for (const t of [...this.ships.values()]) if (t.kind === 'ai' && (t.team === 'pirate' || t.team === 'enemy') && !t.missionId && Math.hypot(t.s.x - ship.s.x, t.s.z - ship.s.z) < 1800) this.removeShip(t);
    }
    return ship;
  }
  removeShip(ship) { this.ships.delete(ship.id); for (const p of this.projs.values()) if (p.tgt === ship.id) p.tgt = 0; }

  refreshStats(ship) {
    ship.st = effectiveStats(ship.def, ship.up, { hpFrac: ship.hp / ship.maxHp, engine: ship.comps.engine, radar: ship.comps.radar });
    if (ship.zones && ship.zones.find((z) => z.id === 'engine')?.dead) ship.st.maxSpeed *= 0.3;
    if (ship.iceMul !== undefined && ship.iceMul < 1) ship.st.maxSpeed *= ship.iceMul; // ice floes + hull icing
  }

  rel(viewer, t) {
    if (viewer === t) return 's';
    if (t.team === 'convoy' || t.team === 'lifeboat') return 'a';
    if (viewer.team === 'player' && t.team === 'player') {
      if ((viewer.ally && viewer.ally === t.ally) || (viewer.fleet && viewer.fleet === t.fleet)) return 'a';
    }
    return 'e';
  }
  friendly(a, b) { return this.rel(a, b) !== 'e' || (a.team !== 'player' && b.team !== 'player' && a.team === b.team); }

  canDamage(a, t) {
    if (!a || !t || a === t || !t.alive) return false;
    if (t.team === 'lifeboat' || a.team === 'lifeboat') return false;
    const aAI = a.team !== 'player' && a.team !== 'convoy', tAI = t.team !== 'player' && t.team !== 'convoy';
    if (a.team === 'convoy') return false;
    if (a.team === 'player' && t.team === 'player') {
      if (a.ally && a.ally === t.ally) return false;
      if (a.fleet && a.fleet === t.fleet) return false;
      if (inSafeZone(a.s.x, a.s.z) || inSafeZone(t.s.x, t.s.z)) return false;     // safe naval bases
      if (this.hub.party && !this.hub.noPvp) return true;                          // room-code games: everyone outside harbours is a free-for-all (friends can duel; /pvp off disables)
      if (a.level < BEGINNER_LEVEL || t.level < BEGINNER_LEVEL) return false;      // beginner protection
      if (inPvpZone(t.s.x, t.s.z)) return true;
      return this.hub.atWar(a.ally, t.ally);
    }
    if (a.team === 'player' && t.team === 'convoy') return false;
    if (aAI && tAI) return false;
    if (t.team === 'player' && inSafeZone(t.s.x, t.s.z)) return false;
    return true;
  }

  // ------------------------------------------------------------------ events
  ev(e) { this.events.push(e); if (this.events.length > 400) this.events.shift(); }

  // ------------------------------------------------------------------ weapons
  fireWeapon(ship, wi, aim) {
    const w = ship.weapons[wi]; if (!w || !ship.alive) return false;
    const def = WEAPONS[w.id];
    if (def.auto) return false;
    if (w.ready > this.time || w.ammo <= 0) return false;
    if (ship.comps.weapons <= 0 && def.kind === 'gun') return false;
    if (ship.zones) {
      const zd = (id) => ship.zones.find((z) => z.id === id)?.dead;
      if (zd('fore') && def.kind === 'gun' && w.id === 'cannon_main') return false;
      if (zd('aft') && (def.kind === 'missile')) return false;
    }
    const sub = ship.def.sub, depth = ship.s.depth;
    if (sub && depth > 8 && (def.kind === 'gun' || def.kind === 'missile' || def.kind === 'aircraft' || def.kind === 'drone' || def.kind === 'depth')) return false;
    if (!sub && def.kind === 'torpedo' && ship.s.depth > 0) return false;
    const s = ship.s;
    const fx = Math.sin(s.hdg), fz = -Math.cos(s.hdg);
    let ax = aim[0] - s.x, az = aim[1] - s.z; let dist = Math.hypot(ax, az) || 1;
    ax /= dist; az /= dist;
    const reach = Math.min(dist, def.range);
    const st = ship.st;
    const dmgMul = (def.kind === 'gun' ? st.gunMul : (def.kind === 'missile' || def.kind === 'torpedo' || def.kind === 'aircraft' ? st.missMul : 1)) * (ship.kind === 'ai' ? (0.6 + 0.5 * ship.aiLevel) : 1);
    const reloadMul = (def.kind === 'gun' ? st.gunReloadMul : 1) * (1 + (1 - ship.comps.weapons) * 1.2) * (ship.kind === 'ai' ? 1.4 : 1);
    const spreadMul = ship.kind === 'ai' ? (1.6 - ship.aiLevel) : 1;
    let n = w.m, used = 1;
    const mk = (type, extra) => {
      const p = Object.assign({ id: NEXT_ID++, type, owner: ship.id, w: w.id, x: s.x, y: 4, z: s.z, vx: 0, vy: 0, vz: 0, life: 10, tgt: 0, dmg: def.dmg * dmgMul, pen: def.pen, cls: def.cls, aoe: def.aoe, age: 0, ax: aim[0], az: aim[1] }, extra);
      this.projs.set(p.id, p); return p;
    };
    const lockT = ship.lock ? this.ships.get(ship.lock) : null;
    switch (def.kind) {
      case 'gun': {
        n = Math.min(n, def.reload < 0.5 ? 2 : 4); used = n;
        if (w.ammo < n) { n = w.ammo; used = n; }
        const v = shellSpeed(def.range, G);
        for (let i = 0; i < n; i++) {
          const off = (i - (n - 1) / 2) * (ship.def.beam * 0.12);
          const ox = s.x + fx * ship.def.len * 0.28 - fz * off, oz = s.z + fz * ship.def.len * 0.28 + fx * off;   // muzzle position: aim from HERE, not from the hull centre (big hulls overshot by up to 125 m)
          let bx = aim[0] - ox, bz = aim[1] - oz; const bd = Math.hypot(bx, bz) || 1; bx /= bd; bz /= bd;
          const el = ballisticElevation(Math.min(bd, def.range), v, G, ship.def.height * 0.55, 4);
          const sp = (Math.random() - 0.5) * 2 * def.spread * spreadMul;
          const hd = Math.atan2(bx, -bz) + sp; // heading of shot
          const el2 = el + (Math.random() - 0.5) * def.spread * 0.8 * spreadMul;
          const hx = Math.sin(hd), hz = -Math.cos(hd);
          mk('shell', { x: ox, z: oz, y: ship.def.height * 0.55, vx: hx * v * Math.cos(el2), vz: hz * v * Math.cos(el2), vy: v * Math.sin(el2), life: 12 });
        }
        break;
      }
      case 'missile': {
        n = Math.min(n, 3, w.ammo); used = n;
        for (let i = 0; i < n; i++) {
          const a0 = Math.atan2(ax, -az) + (i - (n - 1) / 2) * 0.12;
          mk('missile', { y: ship.def.height * 0.7, vx: Math.sin(a0) * def.speed * 0.4, vz: -Math.cos(a0) * def.speed * 0.4, vy: 40, tgt: lockT && lockT.alive ? lockT.id : 0, life: def.range / def.speed + 6, delay: 0.25 * i });
        }
        break;
      }
      case 'torpedo': {
        n = Math.min(n, 3, w.ammo); used = n;
        for (let i = 0; i < n; i++) {
          const a0 = Math.atan2(ax, -az) + (i - (n - 1) / 2) * 0.07;
          mk('torp', { y: -3 - s.depth * 0.5, x: s.x + fx * ship.def.len * 0.4, z: s.z + fz * ship.def.len * 0.4, vx: Math.sin(a0) * def.speed, vz: -Math.cos(a0) * def.speed, tgt: lockT && lockT.alive ? lockT.id : 0, life: def.range / def.speed + 3 });
        }
        break;
      }
      case 'depth': {
        n = Math.min(n, 2, w.ammo); used = n;
        for (let i = 0; i < n; i++) mk('depth', { x: s.x - fx * ship.def.len * (0.3 + 0.1 * i) + (Math.random() - 0.5) * 20, z: s.z - fz * ship.def.len * (0.3 + 0.1 * i) + (Math.random() - 0.5) * 20, y: 1, vy: -9, life: 12 });
        break;
      }
      case 'drone': {
        const a0 = Math.atan2(ax, -az);
        mk('drone', { y: 60, vx: Math.sin(a0) * def.speed, vz: -Math.cos(a0) * def.speed, life: def.dur, ax: s.x + ax * reach, az: s.z + az * reach });
        break;
      }
      case 'aircraft': {
        const a0 = Math.atan2(ax, -az);
        mk('air', { y: 20, vx: Math.sin(a0) * def.speed, vz: -Math.cos(a0) * def.speed, life: 80, tgt: lockT && lockT.alive ? lockT.id : 0, state: 'out', ax: s.x + ax * reach, az: s.z + az * reach });
        break;
      }
      case 'beam': case 'melee': { if (!this.monsterStrike(ship, w, def, aim, dmgMul)) return false; break; }
      default: return false;
    }
    w.ammo -= used; if (w.ammo <= 0 && ship.kind !== 'ai') w.refillAt = this.time + 1.0;   // instant-ish resupply: empty magazines refill 1 s later
    w.ready = this.time + def.reload * reloadMul * (ship.kind === 'ai' ? 1 : 0.7);
    ship.lastFire = this.time;
    this.ev({ k: 'fire', id: ship.id, w: w.id, x: r1(s.x + fx * ship.def.len * 0.28), y: ship.def.height * 0.55, z: r1(s.z + fz * ship.def.len * 0.28), hd: r2(Math.atan2(ax, -az)) });
    return true;
  }

  // ------------------------------------------------------------------ damage
  applyDamage(target, attacker, dmg, cls, pen, hit) {
    if (!target.alive || !this.canDamage(attacker, target)) return 0;
    const at = ARMOR_TYPES[target.def.armorType] || ARMOR_TYPES.steel;
    const armor = target.st.armor * (at[cls] ?? 1);
    const ratio = pen / Math.max(1, armor);
    let mult = ratio >= 1 ? 1 : Math.max(0.15, Math.pow(ratio, 1.15));
    if (cls === 'torpedo' || cls === 'depth') mult = Math.max(mult, 0.55);
    const crit = Math.random() < 0.06 + (ratio >= 1.4 ? 0.05 : 0);
    let d = dmg * mult * (crit ? 2 : 1) * (target.kind === 'ai' && target.team === 'boss' && !target.def.monster ? 0.85 : 1);
    if (target.zones) {
      let best = null, bd = 1e9;
      const s = target.s, fx = Math.sin(s.hdg), fz = -Math.cos(s.hdg);
      const along = ((hit?.x ?? s.x) - s.x) * fx + ((hit?.z ?? s.z) - s.z) * fz;
      for (const z of target.zones) { const dd = Math.abs(along / target.def.len - z.at); if (dd < bd) { bd = dd; best = z; } }
      if (best && !best.dead) {
        best.hp -= d * 0.55 * (target.def.monster ? 0.5 : 1); if (best.hp <= 0) { best.dead = true; best.hp = 0; this.ev({ k: 'zone', id: target.id, z: best.id, name: best.name }); this.hub.broadcastRoom(this, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: `${best.name} of ${target.name} destroyed!` }); }
        d *= target.def.monster ? 0.9 : 0.55;
      } else if (target.zones.every((z) => z.dead)) d *= 1.8;
    }
    d = Math.max(1, d);
    target.hp -= d; target.lastHit = this.time;
    target.dmgBy.set(attacker.id, (target.dmgBy.get(attacker.id) || 0) + d);
    if ((cls === 'explosive' || dmg > 100) && Math.random() < (0.07 + (crit ? 0.3 : 0)) * (1 - Math.min(0.8, target.st.fireRes))) {
      target.fireT = 9 + Math.random() * 7; target.fireDps = Math.max(target.fireDps, target.maxHp * 0.0035);
    }
    if (crit || Math.random() < 0.1) {
      const c = ['engine', 'weapons', 'radar'][Math.floor(Math.random() * 3)];
      target.comps[c] = Math.max(0, target.comps[c] - clamp((d / target.maxHp) * 7, 0.06, crit ? 0.6 : 0.3));
    }
    this.ev({ k: 'hit', t: target.id, a: attacker.id, d: Math.round(d), c: crit ? 1 : 0, x: r1(hit?.x ?? target.s.x), y: hit?.y ?? 5, z: r1(hit?.z ?? target.s.z) });
    if (attacker.pid) { const c = this.clients.get(attacker.pid); if (c) c.dmgAcc = (c.dmgAcc || 0) + d; }
    if (target.hp <= 0) this.sinkShip(target, attacker);
    return d;
  }

  explode(x, y, z, aoe, dmg, cls, pen, owner, hitShip) {
    this.ev({ k: 'ex', x: r1(x), y: r1(y), z: r1(z), r: aoe, w: y < 2 && !hitShip ? 1 : 0 });
    if (!aoe) return;
    for (const t of this.ships.values()) {
      if (!t.alive || t === hitShip) continue;
      const dd = Math.hypot(t.s.x - x, t.s.z - z, (y - (t.def.sub ? -t.s.depth : 4)));
      const reach = aoe + t.def.len * 0.25;
      if (dd > reach) continue;
      let f = 1 - (dd / reach) * 0.6;
      if (cls === 'depth') f *= t.def.sub && t.s.depth > 3 ? 1 : 0.25;
      else if (y < 1) f *= 0.5;
      this.applyDamage(t, owner, dmg * f, cls, pen, { x, z, y });
    }
  }

  sinkShip(target, killer) {
    if (!target.alive) return;
    target.alive = false; target.sinkT = 0; target.firing = false; target.inp.thr = 0;
    this.ev({ k: 'sink', id: target.id, x: r1(target.s.x), z: r1(target.s.z) });
    if (target.pid) { // player death
      const c = this.clients.get(target.pid);
      if (c) { c.deadAt = this.time; c.deaths++; DB.bumpStat(target.pid, 'defeats', 1); this.persistShip(c, 0.3); this.missions.onPlayerDeath(c); }
    }
    const total = [...target.dmgBy.values()].reduce((a, b) => a + b, 0) || 1;
    const killerShip = killer;
    this.hub.broadcastRoom(this, { t: 'kill', killer: killerShip?.name || '?', victim: target.name, weapon: '', kt: killerShip?.tag || '', vt: target.tag || '' });
    const isPvp = target.team === 'player' && killerShip?.team === 'player';
    for (const [aid, dmg] of target.dmgBy) {
      const a = this.ships.get(aid); if (!a || !a.pid) continue;
      const c = this.clients.get(a.pid); if (!c) continue;
      const share = dmg / total; const isKiller = a === killerShip;
      if (share < 0.08 && !isKiller) continue;
      let gold = 0, tokens = 0, xp = 0;
      if (isPvp) { const tr = target.def.tierRank; const k = isKiller ? 1 : 0.4; gold = (500 + tr * 330) * k; tokens = tr >= 4 && isKiller ? 1 + Math.floor(tr / 4) : 0; xp = (80 + tr * 40) * k; }
      else if (target.bounty) { const b = target.bounty; const f = target.team === 'boss' ? share : (isKiller ? Math.max(share, 0.6) : share); gold = b.gold * f; tokens = b.tokens * f; xp = b.xp * f; if (target.team === 'boss') tokens = Math.round(tokens) + (Math.random() < 0.5 ? 2 : 0); }
      gold = Math.round(gold); tokens = Math.round(tokens); xp = Math.round(xp);
      if (gold || tokens || xp) this.hub.reward(c, { gold, tokens, xp, reason: 'kill:' + target.defId });
      if (isKiller && !isPvp) { // kill-streak combo: chain kills within 30 s, bonus is paid by the server and capped
        c.streak = (this.time - (c.streakT ?? -99) < 30) ? (c.streak || 0) + 1 : 1; c.streakT = this.time;
        if (c.streak >= 2) { const k = Math.min(c.streak, 10), bg = Math.round(gold * 0.1 * k), bx = Math.round(xp * 0.1 * k); this.hub.reward(c, { gold: bg, tokens: 0, xp: bx, reason: 'streak' });
          const nm = ['', '', 'DOUBLE KILL', 'TRIPLE KILL', 'QUAD KILL', 'RAMPAGE', 'UNSTOPPABLE', 'DOMINATING', 'GODLIKE', 'LEGENDARY', 'MYTHIC'][k]; this.hub.send(c, { t: 'toast', msg: `🔥 ${nm} x${c.streak}  +${bg} gold +${bx} XP` }); }
      }
      if (isKiller || share >= 0.25) {
        const ach = track(a.pid, 'kills', 1); this.hub.notifyAch(c, ach);
        if (isPvp) { track(a.pid, 'pvpKills', 1); track(a.pid, 'wins', 1); this.hub.onPvpKill(a, target); }
        if (target.team === 'boss') { track(a.pid, 'bossKills', 1); }
      }
      if (a.ally) DB.q.run('UPDATE alliances SET kills=kills+1, xp=xp+?, gold=gold+? WHERE id=?', isPvp ? 40 : 10, Math.round(gold * 0.05), a.ally);
    }
    this.missions.onKill(target, [...target.dmgBy.keys()]);
    if (target.team === 'boss' && target.def.monster) { // weekly community hunt: the whole room shares the goal (kept in memory; resets each week / restart)
      const wk = DB.weekKey(); if (!this.huntEv || this.huntEv.wk !== wk) this.huntEv = { wk, kills: 0, goal: 3, paid: false }; this.huntEv.kills++;
      const he = this.huntEv; this.hub.broadcastRoom(this, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: `🌊 Weekly Monster Hunt: ${Math.min(he.kills, he.goal)} / ${he.goal} monsters slain by the fleet` });
      if (he.kills >= he.goal && !he.paid) { he.paid = true; for (const cc of this.clients.values()) if (cc.ship) { this.hub.reward(cc, { gold: 20000, tokens: 6, xp: 1200, reason: 'hunt_event' }); this.hub.send(cc, { t: 'toast', msg: '🏆 WEEKLY HUNT COMPLETE! +20000 gold +6 tokens' }); } }
    }
    if (target.team === 'boss' && target.def.monster) { this.monsterT = 300 + Math.random() * 240; this.hub.broadcastRoom(this, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: `⚓ The ${target.def.name.toUpperCase()} has been slain! Rewards distributed.` }); }
    else if (target.team === 'boss') { this.bossT = 420; this.hub.broadcastRoom(this, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: '⚓ The IRON COLOSSUS has been destroyed! Rare rewards distributed.' }); }
  }

  persistShip(c, hpFrac) {
    if (!c.ship || !c.shipRowId) return;
    DB.q.run('UPDATE ships_owned SET hp=? WHERE id=?', clamp(hpFrac ?? c.ship.hp / c.ship.maxHp, 0.05, 1), c.shipRowId);
  }

  // ------------------------------------------------------------------ main tick
  later(sec, fn) { (this._later || (this._later = [])).push({ at: this.time + sec, fn }); }
  /** Sea-monster attacks: Atomic Breath (a hit-scan energy ray with a short charge-up) and Crushing Strike (the body slams / bites everything in reach). No projectiles. */
  monsterStrike(ship, w, def, aim, dmgMul) {
    const s = ship.s, L = ship.def.len, mult = Math.min(w.m || 1, 4), fx = Math.sin(s.hdg), fz = -Math.cos(s.hdg), y = ship.def.height * 0.7;
    const hostiles = (cx, cz, R, subOk) => { const out = []; for (const t of this.ships.values()) { if (!t.alive || t === ship || !this.canDamage(ship, t)) continue; if (!subOk && t.def.sub && t.s.depth > 8) continue; if (Math.hypot(t.s.x - cx, t.s.z - cz) < R + t.def.len * 0.4) out.push(t); } return out; };
    if (def.kind === 'melee') {
      const reach = L * 0.62 + 40, cx = s.x + fx * L * 0.3, cz = s.z + fz * L * 0.3; const first = hostiles(cx, cz, reach, true); if (!first.length) return false;
      const tg = first[0]; this.ev({ k: 'melee', id: ship.id, w: w.id, x: r1(tg.s.x), z: r1(tg.s.z), hd: r2(s.hdg), n: mult });
      this.later(0.5, () => { if (!ship.alive) return; const px = ship.s.x + Math.sin(ship.s.hdg) * L * 0.3, pz = ship.s.z - Math.cos(ship.s.hdg) * L * 0.3;
        for (const t of hostiles(px, pz, reach, true)) this.applyDamage(t, ship, def.dmg * dmgMul * (1 + 0.12 * (mult - 1)), def.cls, def.pen, { x: t.s.x, z: t.s.z, y: 4 }); });
      return true;
    }
    const mx = s.x + fx * L * 0.42, mz = s.z + fz * L * 0.42, lockT = ship.lock ? this.ships.get(ship.lock) : null;
    if (Math.hypot(aim[0] - mx, aim[1] - mz) > def.range) return false;
    const tx0 = lockT?.alive ? lockT.s.x : aim[0], tz0 = lockT?.alive ? lockT.s.z : aim[1];
    this.ev({ k: 'beam', id: ship.id, w: w.id, x: r1(mx), y: r1(y), z: r1(mz), tx: r1(tx0), tz: r1(tz0), n: mult });
    this.later(0.55, () => { if (!ship.alive) return; const a = ship.s, ox = a.x + Math.sin(a.hdg) * L * 0.42, oz = a.z - Math.cos(a.hdg) * L * 0.42, tg = lockT?.alive ? lockT : null; let ex = tg ? tg.s.x : tx0, ez = tg ? tg.s.z : tz0;
      let dx = ex - ox, dz = ez - oz; const dl = Math.hypot(dx, dz) || 1; if (dl > def.range) { ex = ox + dx / dl * def.range; ez = oz + dz / dl * def.range; dx = ex - ox; dz = ez - oz; }
      const len2 = dx * dx + dz * dz || 1;
      for (const t of this.ships.values()) { if (!t.alive || t === ship || !this.canDamage(ship, t) || (t.def.sub && t.s.depth > 45)) continue;   // the ray punches through ~45 m of water
        const k = Math.max(0, Math.min(1, ((t.s.x - ox) * dx + (t.s.z - oz) * dz) / len2)), px = ox + dx * k, pz = oz + dz * k;
        if (Math.hypot(t.s.x - px, t.s.z - pz) < t.def.beam * 0.5 + 16) this.applyDamage(t, ship, def.dmg * dmgMul * (1 + 0.35 * (mult - 1)), def.cls, def.pen, { x: px, z: pz, y: 5 }); }
      this.explode(ex, 3, ez, def.aoe, def.dmg * dmgMul * 0.3, def.cls, def.pen, ship); });
    return true;
  }

  tick() {
    const dt = DT; this.time += dt; this.tickN++;
    if (this._later?.length) { const due = this._later.filter((e) => e.at <= this.time); if (due.length) { this._later = this._later.filter((e) => e.at > this.time); for (const e of due) e.fn(); } }
    this.updateWeather(dt);
    for (const ship of this.ships.values()) this.stepOne(ship, dt);
    collideShips(this, dt); this.supply.tick(dt);
    this.stepProjectiles(dt);
    this.missions.tick(dt);
    this.hazards.tick(dt);
    this.ambient(dt);
    this.territories(dt);
    if (this.tickN % SNAP_EVERY === 0) this.sendSnapshots();
    // disconnect recovery expiry
    for (const [pid, p] of this.pending) if (p.expires < this.time) { this.persistPending(pid, p); this.pending.delete(pid); }
  }
  persistPending(pid, p) {
    const ship = p.ship; if (ship) { DB.q.run('UPDATE ships_owned SET hp=? WHERE id=?', clamp(ship.hp / ship.maxHp, 0.05, 1), p.shipRowId); this.removeShip(ship); }
  }

  updateWeather(dt) {
    const w = this.weather, t = this.wtarget;
    w.tod = (w.tod + dt / DAY_SECONDS) % 1;
    this.wtimer -= dt;
    if (this.wtimer <= 0) {
      this.wtimer = 100 + Math.random() * 160;
      const r = Math.random();
      if (r < 0.26) Object.assign(t, { storm: rnd(0, 0.15), rain: 0, fog: rnd(0, 0.15), windSpeed: rnd(4, 11) });
      else if (r < 0.5) Object.assign(t, { storm: rnd(0.2, 0.45), rain: rnd(0.55, 0.9), fog: rnd(0.1, 0.3), windSpeed: rnd(10, 18) });
      else if (r < 0.86) Object.assign(t, { storm: rnd(0.7, 1), rain: rnd(0.85, 1), fog: rnd(0.1, 0.3), windSpeed: rnd(20, 34) });
      else Object.assign(t, { storm: rnd(0, 0.2), rain: rnd(0, 0.2), fog: rnd(0.55, 0.95), windSpeed: rnd(2, 7) });
    }
    const k = Math.min(1, dt * 0.05);
    for (const key of ['storm', 'rain', 'fog', 'windSpeed']) w[key] += (t[key] - w[key]) * k;
    w.windDir = wrapAngle(w.windDir + dt * 0.004 * Math.sin(this.time * 0.01));
    this.lightT -= dt;
    if (w.storm > 0.55 && this.lightT <= 0) {
      this.lightT = rnd(5, 14); const a = Math.random() * 6.28, d = rnd(400, 2500);
      this.hazards.strike();
    }
  }

  stepOne(ship, dt) {
    const s = ship.s;
    if (!ship.alive) {
      ship.sinkT += dt;
      s.spd *= 0.995; s.x += Math.sin(s.hdg) * s.spd * dt; s.z -= Math.cos(s.hdg) * s.spd * dt;
      if (ship.sinkT > (ship.def.len > 150 ? 14 : 9)) {
        if (ship.pid) { ship.dead = true; } else this.removeShip(ship);
      }
      return;
    }
    if (ship.kind === 'ai') aiThink(this, ship, dt);
    // player input is applied in handleInput; here we just integrate
    this.hazards.shipTick(ship, dt); if (!ship.alive) return;
    this.refreshStats(ship);
    const lw = localWeather(this.weather, s.x, s.z);
    const px = s.x, pz = s.z;
    const hit = stepShip(s, ship.inp, ship.st, ship.def, dt, { sea: lw.sea });
    if (hit > 2) { // ramming an island
      // icebergs gash hulls (Titanic rules): 2.5x damage; ice-class icebreakers barely notice them
      const berg = ISLANDS.some((i) => i.kind === 'berg' && Math.hypot(s.x - i.x, s.z - i.z) < i.r * 0.82 + ship.def.beam * 0.5 + 8);
      const mul = berg ? (ship.def.id === 'frostbreaker' ? 0.15 : 2.5) : 1;
      this.applyDamage(ship, { id: 0, team: 'env', s, st: { gunMul: 1 }, level: 99 }, hit * ship.def.hp * 0.004 * mul, 'kinetic', 9999, { x: s.x, z: s.z });
    }
    const moved = Math.hypot(s.x - px, s.z - pz);
    if (ship.pid) { ship.sailAcc += moved; if (ship.sailAcc > 500) { track(ship.pid, 'sailed', Math.round(ship.sailAcc)); ship.sailAcc = 0; } }
    // fire damage
    if (ship.fireT > 0) { ship.fireT -= dt; const d = ship.fireDps * dt; ship.hp -= d; if (ship.hp <= 0) this.sinkShip(ship, this.lastAttacker(ship)); if (ship.fireT <= 0) ship.fireDps = 0; }
    if (ship.kind !== 'ai') for (const w of ship.weapons) { if (w.refillAt && this.time >= w.refillAt) { w.ammo = w.max; w.refillAt = 0; if (ship.pid) this.hub.send(this.clients.get(ship.pid), { t: 'toast', msg: '♻ ' + WEAPONS[w.id].name + ' resupplied' }); } else if (w.ammo < w.max) w.ammo = Math.min(w.max, w.ammo + w.max * 0.012 * dt); }
    // safe zone: repair + resupply (free, slow)
    if (ship.team === 'player' && inSafeZone(s.x, s.z)) {
      ship.hp = Math.min(ship.maxHp, ship.hp + ship.maxHp * 0.04 * dt); ship.fireT = 0;
      for (const k of ['engine', 'weapons', 'radar']) ship.comps[k] = Math.min(1, ship.comps[k] + 0.05 * dt);
      for (const w of ship.weapons) if (w.id !== 'aircraft') w.ammo = Math.min(w.max, w.ammo + w.max * 0.04 * dt);
    }
    // firing
    if (ship.firing && ship.kind === 'player-input') {} // placeholder
    if (ship.firing) this.fireWeapon(ship, ship.sel, ship.aim);
    // auto defence (CIWS / AA)
    this.autoDefence(ship, dt);
    // lock validity
    if (ship.lock) { const t = this.ships.get(ship.lock); if (!t || !t.alive || Math.hypot(t.s.x - s.x, t.s.z - s.z) > 5000) ship.lock = 0; }
    // sonar cooldown handled via timestamps
  }
  lastAttacker(ship) { let best = null, bd = 0; for (const [id, d] of ship.dmgBy) if (d > bd) { bd = d; best = this.ships.get(id); } return best || { id: 0, name: 'Fire', team: 'env', s: ship.s, tag: '' }; }

  autoDefence(ship, dt) {
    const s = ship.s;
    for (const w of ship.weapons) {
      const def = WEAPONS[w.id]; if (!def.auto || w.ammo <= 0) continue;
      const rate = (def.kind === 'ciws' ? 1.1 : 0.7) * w.m * ship.st.defMul * (1 - (1 - ship.comps.weapons) * 0.7);
      for (const p of this.projs.values()) {
        if (p.type !== 'missile' && p.type !== 'air' && p.type !== 'drone') continue;
        if (p.type === 'drone' && def.kind === 'ciws') continue;
        if (p.type === 'missile' && def.kind === 'aa' && Math.random() > 0.5) continue;
        const o = this.ships.get(p.owner);
        if (!o || this.friendly(ship, o)) continue;
        const d = Math.hypot(p.x - s.x, p.z - s.z, p.y - 10);
        if (d > def.range) continue;
        if (Math.random() < 1 - Math.exp(-rate * dt * 0.8)) {
          w.ammo = Math.max(0, w.ammo - 3);
          p.dead = true;
          this.ev({ k: 'ex', x: r1(p.x), y: r1(p.y), z: r1(p.z), r: 8, w: 0, air: 1 });
          this.ev({ k: 'ciws', id: ship.id, x: r1(p.x), y: p.y, z: r1(p.z) });
          if (p.type === 'air') { const o2 = this.ships.get(p.owner); if (o2) { /* aircraft lost */ } }
          break;
        }
      }
    }
  }

  // ------------------------------------------------------------------ projectiles
  segHit(p0x, p0y, p0z, p1x, p1y, p1z, ship, margin = 1.5) {
    const s = ship.s, hs = Math.sin(s.hdg), hc = -Math.cos(s.hdg);
    // to local (along = forward, across = right)
    const lx0 = (p0x - s.x) * hs + (p0z - s.z) * hc, lz0 = (p0x - s.x) * (-hc) + (p0z - s.z) * hs;
    const lx1 = (p1x - s.x) * hs + (p1z - s.z) * hc, lz1 = (p1x - s.x) * (-hc) + (p1z - s.z) * hs;
    const hl = ship.def.len / 2 + margin, hb = ship.def.beam / 2 + margin;
    let t0 = 0, t1 = 1; const dx = lx1 - lx0, dz = lz1 - lz0;
    const clip = (p, q) => { if (p === 0) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
    if (!(clip(-dx, lx0 + hl) && clip(dx, hl - lx0) && clip(-dz, lz0 + hb) && clip(dz, hb - lz0))) return null;
    const y = p0y + (p1y - p0y) * t0;
    const submerged = ship.def.sub && ship.s.depth > 3;
    const top = submerged ? -ship.s.depth + ship.def.height * 0.5 : ship.def.height + 4;
    const bot = submerged ? -ship.s.depth - ship.def.height * 0.5 : -ship.def.height * 0.4;
    if (y > top || y < bot) return null;
    return { t: t0, x: p0x + (p1x - p0x) * t0, y, z: p0z + (p1z - p0z) * t0 };
  }
  terrainAt(x, z) {
    for (const i of ISLANDS) {
      const d = Math.hypot(x - i.x, z - i.z);
      if (d < i.r * 0.9) { const k = 1 - Math.pow(d / (i.r * 0.9), 2); return i.h * Math.max(0, k) * (i.kind === 'oil' ? 0.6 : 0.9); }
    }
    return -1;
  }

  stepProjectiles(dt) {
    for (const p of this.projs.values()) {
      p.age += dt; p.life -= dt;
      if (p.dead || p.life <= 0) {
        if (!p.dead && (p.type === 'missile' || p.type === 'torp')) this.explode(p.x, Math.max(p.y, 0), p.z, 0, 0, '', 0, null);
        this.projs.delete(p.id); continue;
      }
      const owner = this.ships.get(p.owner);
      const ox = p.x, oy = p.y, oz = p.z;
      switch (p.type) {
        case 'shell': p.vy -= G * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; break;
        case 'missile': this.guideMissile(p, dt); break;
        case 'torp': this.guideTorp(p, dt); break;
        case 'depth': p.vy = Math.max(p.vy - 3 * dt, -14); p.y += p.vy * dt; break;
        case 'drone': this.moveDrone(p, dt, owner); break;
        case 'air': this.moveAircraft(p, dt, owner); continue;
      }
      if (p.dead) continue;
      // terrain
      const th = this.terrainAt(p.x, p.z);
      if (th > 0 && p.y < th && p.type !== 'torp' && p.type !== 'depth') { this.explode(p.x, p.y, p.z, p.aoe * 0.5, p.dmg * 0.0, p.cls, 0, owner); this.projs.delete(p.id); continue; }
      if (th > -0.5 && (p.type === 'torp') && this.terrainAt(p.x, p.z) > -1) { this.explode(p.x, -1, p.z, 10, 0, '', 0, owner); this.projs.delete(p.id); continue; }
      // ship collisions
      if (p.type === 'shell' || p.type === 'missile' || p.type === 'torp') {
        let best = null, bt = 2;
        for (const t of this.ships.values()) {
          if (!t.alive || t.id === p.owner) continue;
          if (owner && this.friendly(owner, t) && t.team !== 'boss') continue;
          if (Math.abs(t.s.x - p.x) > t.def.len + 60 || Math.abs(t.s.z - p.z) > t.def.len + 60) continue;
          if (p.type === 'torp' && !(t.def.sub && t.s.depth > 3) && t.def.height < 3) { /* lifeboat */ }
          const h = this.segHit(ox, oy, oz, p.x, p.y, p.z, t, p.type === 'missile' ? 5 : 1.5);
          if (h && h.t < bt) { bt = h.t; best = { t, h }; }
        }
        if (best) {
          const { t, h } = best;
          if (owner && this.canDamage(owner, t)) this.applyDamage(t, owner, p.dmg, p.cls, p.pen, h);
          this.explode(h.x, h.y, h.z, p.aoe, p.dmg * 0.55, p.cls, p.pen, owner, t);
          this.projs.delete(p.id); continue;
        }
      }
      // water impact
      if (p.type === 'shell' && p.y <= 0 && p.vy < 0) {
        this.ev({ k: 'sp', x: r1(p.x), z: r1(p.z), s: p.aoe > 10 ? 2 : 1 });
        if (owner) this.explode(p.x, 0, p.z, p.aoe, p.dmg * 0.5, p.cls, p.pen, owner);
        this.projs.delete(p.id); continue;
      }
      if (p.type === 'missile' && p.y <= 0.5 && p.age > 0.6) { this.ev({ k: 'sp', x: r1(p.x), z: r1(p.z), s: 2 }); if (owner) this.explode(p.x, 0.5, p.z, p.aoe, p.dmg * 0.6, p.cls, p.pen, owner); this.projs.delete(p.id); continue; }
      if (p.type === 'depth') {
        let boom = p.y < -30;
        if (!boom) for (const t of this.ships.values()) if (t.alive && t.def.sub && t.s.depth > 3 && Math.hypot(t.s.x - p.x, t.s.z - p.z, -t.s.depth - p.y) < 22 && this.canDamage(owner, t)) boom = true;
        if (boom) { this.explode(p.x, p.y, p.z, p.aoe, p.dmg, 'depth', p.pen, owner); this.projs.delete(p.id); }
      }
    }
  }

  steer(p, dx, dy, dz, speed, turn, dt) {
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let cx = p.vx, cy = p.vy, cz = p.vz; const cl = Math.hypot(cx, cy, cz) || 1; cx /= cl; cy /= cl; cz /= cl;
    const dot = clamp(cx * dx + cy * dy + cz * dz, -1, 1); const ang = Math.acos(dot); const maxA = turn * dt;
    let nx = dx, ny = dy, nz = dz;
    if (ang > maxA && ang > 1e-4) { const t = maxA / ang; const sa = Math.sin(ang); const a = Math.sin((1 - t) * ang) / sa, b = Math.sin(t * ang) / sa; nx = cx * a + dx * b; ny = cy * a + dy * b; nz = cz * a + dz * b; }
    const sp = Math.min(speed, cl + speed * 1.2 * dt); // accelerate to cruise speed
    p.vx = nx * sp; p.vy = ny * sp; p.vz = nz * sp;
  }
  guideMissile(p, dt) {
    if (p.delay > 0) { p.delay -= dt; p.y += 0; p.vy = 30; p.y += p.vy * dt * 0.3; return; }
    const def = WEAPONS[p.w];
    let tx = p.ax, tz = p.az, ty = 2;
    const t = p.tgt ? this.ships.get(p.tgt) : null;
    if (t && t.alive) { tx = t.s.x + Math.sin(t.s.hdg) * t.s.spd * 0.3; tz = t.s.z - Math.cos(t.s.hdg) * t.s.spd * 0.3; ty = t.def.sub ? 0 : t.def.height * 0.45; }
    else if (p.tgt) p.tgt = 0;
    const d = Math.hypot(tx - p.x, tz - p.z);
    const cruiseAlt = p.w === 'cruise' ? 60 : 40;
    let wantY = d > 300 ? cruiseAlt : ty; // sea-skim then terminal dive
    if (this.terrainAt(p.x + p.vx * 0.8, p.z + p.vz * 0.8) > 0) wantY = Math.max(wantY, this.terrainAt(p.x + p.vx * 0.8, p.z + p.vz * 0.8) + 25);
    const dy = d > 300 ? (wantY - p.y) * 0.6 : (ty - p.y);
    this.steer(p, tx - p.x, dy * (d > 300 ? 1 : 1) + (d > 300 ? 0 : 0), tz - p.z, def.speed, def.turn, dt);
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (t && t.alive && Math.hypot(t.s.x - p.x, t.s.z - p.z) < t.def.len * 0.2 + 8 && Math.abs(p.y - ty) < 14) { // proximity fuse
      const owner = this.ships.get(p.owner);
      if (owner && this.canDamage(owner, t)) this.applyDamage(t, owner, p.dmg, p.cls, p.pen, { x: p.x, y: p.y, z: p.z });
      this.explode(p.x, p.y, p.z, p.aoe, p.dmg * 0.5, p.cls, p.pen, owner, t); p.dead = true;
    }
  }
  guideTorp(p, dt) {
    const def = WEAPONS[p.w];
    let t = p.tgt ? this.ships.get(p.tgt) : null;
    if (!t || !t.alive) { p.tgt = 0; t = null; let bd = 600; const o = this.ships.get(p.owner); for (const s of this.ships.values()) { if (!s.alive || !o || this.friendly(o, s) || s.id === p.owner) continue; const d = Math.hypot(s.s.x - p.x, s.s.z - p.z); if (d < bd && !(s.def.height < 3)) { bd = d; t = s; } } }
    if (t) { const dx = t.s.x - p.x, dz = t.s.z - p.z; const want = Math.atan2(dx, -dz); const cur = Math.atan2(p.vx, -p.vz); const diff = wrapAngle(want - cur); const nh = cur + clamp(diff, -def.turn * dt, def.turn * dt); p.vx = Math.sin(nh) * def.speed; p.vz = -Math.cos(nh) * def.speed; p.y += ((t.def.sub ? -t.s.depth : -3) - p.y) * Math.min(1, dt * 0.8); }
    p.x += p.vx * dt; p.z += p.vz * dt;
  }
  moveDrone(p, dt, owner) {
    if (!owner || !owner.alive) { p.dead = true; return; }
    const dx = p.ax - p.x, dz = p.az - p.z; const d = Math.hypot(dx, dz); const sp = WEAPONS.drone.speed;
    if (d > 60) { p.vx = (dx / d) * sp; p.vz = (dz / d) * sp; } else { const a = p.age * 0.35; p.vx = Math.cos(a) * sp * 0.6; p.vz = Math.sin(a) * sp * 0.6; }
    p.x += p.vx * dt; p.z += p.vz * dt;
  }
  moveAircraft(p, dt, owner) {
    const w = owner?.weapons.find((x) => x.id === 'aircraft');
    const sp = WEAPONS.aircraft.speed;
    if (p.state === 'out') {
      let tx = p.ax, tz = p.az; const t = p.tgt ? this.ships.get(p.tgt) : null;
      if (t && t.alive) { tx = t.s.x; tz = t.s.z; }
      const d = Math.hypot(tx - p.x, tz - p.z);
      p.vx = ((tx - p.x) / (d || 1)) * sp; p.vz = ((tz - p.z) / (d || 1)) * sp; p.y += (70 - p.y) * dt;
      if (d < 70) { // bombing run: pick nearest hostile near the target point
        let tgt = t && t.alive ? t : null, bd = 180;
        if (!tgt && owner) for (const s of this.ships.values()) { if (!s.alive || this.friendly(owner, s)) continue; const dd = Math.hypot(s.s.x - tx, s.s.z - tz); if (dd < bd) { bd = dd; tgt = s; } }
        if (tgt && owner && this.canDamage(owner, tgt)) { this.applyDamage(tgt, owner, p.dmg, p.cls, p.pen, { x: tgt.s.x, z: tgt.s.z, y: 8 }); this.explode(tgt.s.x, 8, tgt.s.z, p.aoe, p.dmg * 0.5, p.cls, p.pen, owner, tgt); }
        else this.ev({ k: 'sp', x: r1(tx), z: r1(tz), s: 2 });
        p.state = 'ret';
      }
    } else {
      if (!owner || !owner.alive) { p.dead = true; return; }
      const dx = owner.s.x - p.x, dz = owner.s.z - p.z; const d = Math.hypot(dx, dz);
      p.vx = (dx / (d || 1)) * sp; p.vz = (dz / (d || 1)) * sp; p.y += (18 - p.y) * dt;
      if (d < 50) { if (w) w.ammo = Math.min(w.max, w.ammo + 1); this.ev({ k: 'recov', id: owner.id }); p.dead = true; }
    }
    p.x += p.vx * dt; p.z += p.vz * dt;
    if (p.dead) this.projs.delete(p.id);
  }

  // ------------------------------------------------------------------ ambient AI, boss, territories
  ambient(dt) {
    this.ambientT -= dt; this.bossT -= dt; this.monsterT = (this.monsterT ?? 90) - dt;
    if (this.ambientT > 0) return; this.ambientT = 6;
    const count = (pred) => { let n = 0; for (const s of this.ships.values()) if (s.alive && pred(s)) n++; return n; };
    const inMission = this.missions.active.size > 0;   // free roam only: no ambient pirates / enemy fleets / bosses while a mission runs
    const pirates = count((s) => s.team === 'pirate' && !s.missionId && !s.roam);
    if (pirates < 5 && this.clients.size > 0 && !inMission) {
      const sk = ISLAND_BY_ID.skull; const topLv = Math.max(1, ...[...this.clients.values()].map((c) => c.p?.level || 1)); const kinds = topLv >= 5 ? ['pirate_skiff', 'pirate_gunboat', 'pirate_gunboat', 'pirate_frigate'] : ['pirate_skiff', 'pirate_gunboat']; // starter captains do not meet raider frigates yet
      const a = Math.random() * 6.28, d = sk.r + rnd(120, 500);
      this.spawnAI(kinds[Math.floor(Math.random() * kinds.length)], 'pirate', sk.x + Math.sin(a) * d, sk.z - Math.cos(a) * d, { patrolR: 900, home: [sk.x, sk.z], aiLevel: 0.55 });
    }
    // --- living sea: merchant traffic + friendly patrols near the start bay, and pirate raiders roaming open water
    if (this.clients.size > 0) {
      const R = [
        ['cargo', [[-1000, 1500], [-400, 2100], [600, 2700], [1400, 2500], [600, 1500], [-400, 1200]]],
        ['tanker', [[-2500, 0], [-2000, -600], [-1200, -1800], [-200, -1500], [-1200, 200]]],
        ['cargo', [[2300, -1200], [2900, -300], [2600, 700], [1700, 300], [1400, -900]]],
        ['tanker', [[-300, 2800], [900, 1700], [-300, 900], [-1300, 1700]]],
      ];
      const have = count((s) => s.traffic); if (have < R.length + 2) {
        R.forEach(([k, route], i) => { if (count((s) => s.traffic === 'm' + i)) return; const st = route[0]; const sh = this.spawnAI(k, 'convoy', st[0], st[1], { route: route.map((r) => [...r]), loop: true }); sh.traffic = 'm' + i; sh.name = (k === 'cargo' ? 'Merchant ' : 'Tanker ') + ['Aurora', 'Meridian', 'Kestrel', 'Polaris'][i]; });
        [['sentinel', [[600, 2000], [-600, 2000], [-400, 2900], [500, 2900]]], ['havoc', [[1200, 1200], [200, 1700], [-1500, 1300], [-200, 600]]]].forEach(([k, route], i) => { if (count((s) => s.traffic === 'p' + i)) return; const sh = this.spawnAI(k, 'convoy', route[0][0], route[0][1], { route: route.map((r) => [...r]), loop: true }); sh.traffic = 'p' + i; sh.name = 'Coast Guard ' + (i + 1); });
      }
      if (!inMission && count((s) => s.team === 'pirate' && s.roam) < 3) {
        const spots = [[3300, 2400], [-3300, 2300], [2800, 3800], [-2600, 3800]]; const sp = spots[Math.floor(Math.random() * spots.length)];
        const sh = this.spawnAI(Math.random() < 0.5 ? 'pirate_skiff' : 'pirate_gunboat', 'pirate', sp[0] + rnd(-200, 200), sp[1] + rnd(-200, 200), { patrolR: 900, home: sp, aiLevel: 0.5 }); sh.roam = true;
      }
    }
    const redoubt = ISLAND_BY_ID.redoubt;
    if (this.clients.size > 0 && !inMission && count((s) => s.team === 'enemy' && !s.missionId) < 3) {
      const a = Math.random() * 6.28, d = redoubt.r + rnd(150, 400);
      this.spawnAI(Math.random() < 0.3 ? 'enemy_cruiser' : 'enemy_destroyer', 'enemy', redoubt.x + Math.sin(a) * d, redoubt.z - Math.cos(a) * d, { patrolR: 700, aiLevel: 0.75 });
    }
    if (this.clients.size > 0 && !inMission && count((s) => s.team === 'enemy' && s.def.sub && !s.missionId) < 1 && Math.random() < 0.3) {
      this.spawnAI('enemy_sub', 'enemy', 1500 + rnd(-300, 300), -2400 + rnd(-200, 200), { patrolR: 600, aiLevel: 0.7, depth: 35 });
    }
    // sea monsters: one roams the open ocean at a time, far from harbours; it hunts captains that stray close
    if (this.clients.size > 0 && this.monsterT <= 0 && !count((s) => s.def.monster && s.alive)) {
      const ids = ['abyssal_angler', 'titan_crab', 'sea_serpent', 'kraken', 'ghost_leviathan']; const defId = ids[Math.floor(Math.random() * ids.length)];
      const ps = [...this.clients.values()].map((c) => c.ship).filter((s) => s && s.alive);
      for (let k = 0; k < 60; k++) {
        const x = (Math.random() * 2 - 1) * (WORLD.half - 1500), z = (Math.random() * 2 - 1) * (WORLD.half - 1500);
        if (ISLANDS.some((i) => Math.hypot(x - i.x, z - i.z) < i.r + 600) || inSafeZone(x, z) || ps.some((p) => Math.hypot(p.s.x - x, p.s.z - z) < 3800)) continue;
        if (ps.length && Math.min(...ps.map((p) => Math.hypot(p.s.x - x, p.s.z - z))) > 9000) continue;     // keep it reasonably close to the action
        const m = this.spawnAI(defId, 'boss', x, z, { patrolR: 1100, aiLevel: 0.85 }); this.monsterT = 600 + Math.random() * 300;
        this.hub.broadcastRoom(this, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: `⚠ A ${m.def.name.toUpperCase()} rises from the deep near (${Math.round(x)}, ${Math.round(z)})! Hunt it together for ${m.bounty?.gold ?? 0} gold.` }); break;
      }
      if (this.monsterT <= 0) this.monsterT = 30;
    }
    if (this.clients.size > 0 && !inMission && this.bossT <= 0 && !count((s) => s.team === 'boss' && s.defId === 'iron_colossus')) {
      const b = this.spawnAI('iron_colossus', 'boss', -2300, -2300, { patrolR: 500, aiLevel: 0.9 });
      this.hub.broadcastRoom(this, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: '⚠ The IRON COLOSSUS has appeared in the Dread Trench! Alliances: attack it together.' });
      this.bossT = 9999;
    }
  }
  spawnAI(defId, team, x, z, o = {}) {
    const def = DEF_BY_ID[defId];
    const ship = this.spawnShip({ defId, kind: 'ai', team, name: '[AI] ' + def.name, x, z, hdg: Math.random() * 6.28, aiLevel: o.aiLevel ?? 0.7, patrolR: o.patrolR, missionId: o.missionId, route: o.route, depth: o.depth });
    if (o.loop) ship.loop = true;
    if (o.home) { ship.homeX = o.home[0]; ship.homeZ = o.home[1]; }
    if (def.sub) ship.inp.depthTarget = o.depth || 30;
    if (team === 'boss') { ship.name = '☠ ' + def.name.toUpperCase(); }
    return ship;
  }

  territories(dt) {
    for (const T of TERRITORIES) {
      const st = this.terr.get(T.id);
      const present = new Map(); // alliance -> member count
      for (const c of this.clients.values()) {
        const sh = c.ship; if (!sh || !sh.alive || !sh.ally) continue;
        if (Math.hypot(sh.s.x - T.x, sh.s.z - T.z) < T.r) present.set(sh.ally, (present.get(sh.ally) || 0) + 1);
      }
      const owner = this.hub.territoryOwner(T.id);
      st.owner = owner;
      if (present.size === 1) {
        const [aid, n] = [...present.entries()][0];
        const rate = dt * Math.sqrt(n) / 45; // ~45 s for one ship
        if (owner === aid) { st.prog = Math.min(1, st.prog + rate); st.who = aid; for (const c of this.clients.values()) if (c.ship?.ally === aid && Math.hypot(c.ship.s.x - T.x, c.ship.s.z - T.z) < T.r) c.terrAcc = (c.terrAcc || 0) + dt; }
        else if (st.who === aid || st.prog <= 0.01) { st.who = aid; st.prog += rate; if (st.prog >= 1) { st.prog = 1; this.hub.setTerritoryOwner(T.id, aid); this.hub.broadcastRoom(this, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: `🚩 ${T.name} captured by ${this.hub.allianceName(aid)}!` }); } }
        else { st.prog = Math.max(0, st.prog - rate * 1.5); }
        for (const c of this.clients.values()) if (c.ship?.ally === aid && Math.hypot(c.ship.s.x - T.x, c.ship.s.z - T.z) < T.r) { c.terrAcc = (c.terrAcc || 0) + dt; if (c.terrAcc >= 30) { track(c.p.id, 'territory', Math.round(c.terrAcc)); c.terrAcc = 0; } }
      } else if (present.size === 0) { st.prog = Math.max(0, st.prog - dt * 0.02); }
    }
  }

  // ------------------------------------------------------------------ detection + snapshots
  blocked(a, b) { // terrain line-of-sight for radar
    const ax = a.x, az = a.z, bx = b.x, bz = b.z; const dx = bx - ax, dz = bz - az; const L2 = dx * dx + dz * dz || 1;
    for (const i of ISLANDS) {
      if (i.h < 55) continue;
      const t = clamp(((i.x - ax) * dx + (i.z - az) * dz) / L2, 0, 1);
      const px = ax + dx * t, pz = az + dz * t;
      if (Math.hypot(px - i.x, pz - i.z) < i.r * 0.8 && Math.hypot(ax - i.x, az - i.z) > i.r * 0.9 && Math.hypot(bx - i.x, bz - i.z) > i.r * 0.9) return true;
    }
    return false;
  }
  detect(o, t) {
    if (o === t) return 2;
    const dx = t.s.x - o.s.x, dz = t.s.z - o.s.z; const d = Math.hypot(dx, dz);
    const vis = visibility(this.weather, o.s.x, o.s.z);
    const stl = clamp(t.st.stealth, -0.5, 0.85);
    if (t.def.sub && t.s.depth > 4) {
      const sr = o.def.sonar; if (sr <= 0) return 0;
      const passive = sr * 0.35 * (1 - stl * 0.6), active = o.sonarUntil > this.time ? sr * (1 - stl * 0.4) : 0;
      const rng = Math.max(passive, active);
      return d <= rng ? (d <= rng * 0.8 ? 2 : 1) : 0;
    }
    let rng = o.st.radar * vis * (1 - stl * 0.55);
    if (t.def.sub) rng *= 0.45;
    if (this.time - t.lastFire < 5) rng *= 1.6;
    if (t.team === 'convoy') rng = Math.max(rng, 1200);
    if (d > rng) return 0;
    if (this.blocked(o.s, t.s)) return 0;
    return d <= rng * 0.62 ? 2 : 1;
  }
  computeVisibility() {
    const players = []; for (const c of this.clients.values()) if (c.ship) players.push(c);
    const maps = new Map();
    for (const c of players) {
      const o = c.ship; const m = new Map();
      if (o.alive) for (const t of this.ships.values()) { if (!t.alive && t.sinkT > 6) continue; const lv = this.detect(o, t); if (lv) m.set(t.id, lv); }
      // own drones act as forward radar
      for (const p of this.projs.values()) if (p.type === 'drone' && p.owner === o.id) {
        for (const t of this.ships.values()) { if (!t.alive || t === o) continue; if (t.def.sub && t.s.depth > 4) continue; const d = Math.hypot(t.s.x - p.x, t.s.z - p.z); if (d < 800 * (1 - clamp(t.st.stealth, -0.5, 0.8) * 0.4)) m.set(t.id, Math.max(m.get(t.id) || 0, d < 500 ? 2 : 1)); }
      }
      maps.set(c, m);
    }
    // share contacts inside alliance / fleet; allies always visible within 3500m
    const out = new Map();
    for (const c of players) {
      const m = new Map(maps.get(c));
      for (const c2 of players) if (c2 !== c && c2.ship.alive && (!c.blocked || !c.blocked.has(c2.p.id)) && Math.hypot(c.ship.s.x - c2.ship.s.x, c.ship.s.z - c2.ship.s.z) < PLAYER_SEE) m.set(c2.ship.id, 2); // other captains in the same room are always on your scope (AIS transponder) so you can find and fight each other
      for (const c2 of players) {
        if (c2 === c) continue;
        const same = (c.ship.ally && c.ship.ally === c2.ship.ally) || (c.ship.fleet && c.ship.fleet === c2.ship.fleet);
        if (!same) continue;
        if (Math.hypot(c.ship.s.x - c2.ship.s.x, c.ship.s.z - c2.ship.s.z) < 3500) m.set(c2.ship.id, 2);
        for (const [id, lv] of maps.get(c2)) if ((m.get(id) || 0) < lv) m.set(id, lv);
      }
      // sea monsters are legends everyone can see on the radar / map (they are huge and announced in chat)
      for (const t of this.ships.values()) if (t.alive && t.def.monster && Math.hypot(c.ship.s.x - t.s.x, c.ship.s.z - t.s.z) < 16000) m.set(t.id, 2);
      // convoy ships under your protection are always known
      out.set(c, m);
    }
    return out;
  }

  sendSnapshots() {
    const visAll = this.computeVisibility();
    const w = this.weather;
    const sendW = this.tickN % 20 === 0;
    for (const c of this.clients.values()) {
      if (!c.ship || c.ws.readyState !== 1) continue;
      const me = c.ship; const vis = visAll.get(c) || new Map();
      const ents = [];
      for (const [id, lv] of vis) {
        const t = this.ships.get(id); if (!t || t === me) continue;
        const r = this.rel(me, t); const known = lv === 2 || r === 'a';
        const e = { id, x: r1(t.s.x), z: r1(t.s.z), h: r2(t.s.hdg), v: r1(t.s.spd), d: r1(t.s.depth), hp: r2(clamp(t.hp / t.maxHp, 0, 1)), r: known ? r : 'u', a: t.alive ? 0 : 1, f: t.fireT > 0 ? 1 : 0 };
        if (known) { if (t.pid) e.pid = t.pid; e.k = t.defId; e.n = t.name; e.tg = t.tag; e.p = t.paint; e.l = t.level; e.tm = t.team; }
        ents.push(e);
      }
      const prs = [];
      const vr = 1700 * visibility(w, me.s.x, me.s.z);
      for (const p of this.projs.values()) {
        if (p.owner !== me.id && Math.hypot(p.x - me.s.x, p.z - me.s.z) > vr + (p.type === 'drone' || p.type === 'air' ? 800 : 0)) continue;
        prs.push([p.id, p.type[0], p.w, r1(p.x), r1(p.y), r1(p.z), r1(p.vx), r1(p.vy), r1(p.vz), p.owner]);
      }
      const evs = [];
      for (const e of this.events) {
        if (e.x === undefined || Math.hypot(e.x - me.s.x, e.z - me.s.z) < 2600 || e.t === me.id || e.a === me.id || e.id === me.id) evs.push(e);
      }
      const s = me.s;
      const you = {
        x: r2(s.x), z: r2(s.z), h: r2(s.hdg), v: r2(s.spd), sl: r2(s.slip), om: r2(s.omega), d: r1(s.depth), bo: r1(s.boost),
        hp: Math.round(me.hp), mhp: Math.round(me.maxHp), ar: Math.round(me.st.armor), cp: me.comps, fire: me.fireT > 0 ? 1 : 0,
        wp: me.weapons.map((x) => ({ id: x.id, a: Math.floor(x.ammo + 1e-6), m: x.max, rd: Math.max(0, r2(x.ready - this.time)) })),
        ic: r2(me.icing || 0), sel: me.sel, lock: me.lock, alive: me.alive, ack: c.ack, ms: Math.round(me.st.maxSpeed * 10) / 10, sonarCd: Math.max(0, r1(me.sonarCd - this.time)),
        safe: inSafeZone(s.x, s.z)?.name || null, pvp: inPvpZone(s.x, s.z), reg: regionAt(s.x, s.z).id,
        rsp: c.deadAt ? Math.max(0, Math.ceil(6 - (this.time - c.deadAt))) : 0,
      };
      const lockT = me.lock ? this.ships.get(me.lock) : null;
      if (lockT) you.lt = { id: lockT.id, hp: r2(lockT.hp / lockT.maxHp), d: Math.round(Math.hypot(lockT.s.x - s.x, lockT.s.z - s.z)), n: lockT.name, k: lockT.defId };
      const msg = { t: 'snap', k: this.tickN, you, ents, pr: prs, ev: evs };
      if (sendW || !c.sentW) { msg.wx = { storm: r2(w.storm), rain: r2(w.rain), fog: r2(w.fog), wd: r2(w.windDir), ws: r1(w.windSpeed), bl: r2(w.bliz || 0), tod: Math.round(w.tod * 10000) / 10000 }; c.sentW = true; }
      if (this.tickN % 10 === 0) { const mm = this.missions.hud(c); if (mm) msg.ms = mm; else if (c.hadMission) { msg.ms = null; } c.hadMission = !!mm; }
      if (this.tickN % 20 === 0) msg.terr = TERRITORIES.map((T) => { const st = this.terr.get(T.id); return [T.id, st.owner, r2(st.prog), st.who]; });
      if (this.tickN % 40 === 0) msg.pc = this.clients.size;
      if (this.tickN % 10 === 0 && me.s.z < -3000) msg.fl = this.hazards.nearFloes(me.s);
      if (this.tickN % 10 === 0) msg.cr = this.supply.near(me.s);
      c.send(msg);
    }
    this.events.length = 0;
  }
}
