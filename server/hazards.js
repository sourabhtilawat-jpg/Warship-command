// Environmental hazards & ship roles (server-authoritative): drifting ice floes, icing, rogue waves, blizzards,
// lightning that strikes ships, glacier calving, and the hospital-ship repair aura.
import { ISLANDS, FLOE_FIELDS, localWeather, inSafeZone, waveParams } from '../shared/world.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ENV = (s) => ({ id: 0, team: 'env', s, st: { gunMul: 1 }, level: 99, name: 'Nature' });
export const FLOE_CAP = 64;
let NEXT_FLOE = 1;

export function makeFloes() {
  const out = [];
  for (const [cx, cz, R, n] of FLOE_FIELDS) for (let k = 0, got = 0; got < n && k < n * 60; k++) {
    const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * R, r = rnd(22, 70), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
    if (ISLANDS.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + r + 60) || Math.abs(x) > 5600 || z > -3200 || z < -5700) continue;
    if (out.some((f) => Math.hypot(x - f.x, z - f.z) < f.r + r + 40)) continue;
    out.push({ id: NEXT_FLOE++, x, z, r, vx: 0, vz: 0, nx: rnd(-0.3, 0.3), nz: rnd(-0.3, 0.3), alive: true, back: 0, field: [cx, cz, R] }); got++;
  }
  return out;
}

export class Hazards {
  constructor(room) {
    this.room = room; this.floes = makeFloes(); this.rogue = null; this.rogueN = 0;
    this.rogueT = rnd(90, 200); this.blizT = rnd(120, 300); this.bliz = null; this.calveT = rnd(30, 70); this.healT = 0; this.fogHold = 0;
  }
  get w() { return this.room.weather; }

  // ---- called once per tick
  tick(dt) {
    const R = this.room, w = this.w, t = R.wtarget; const players = R.clients.size > 0;
    // floes drift with the wind (+ individual noise) and bounce off land / their field edge
    const wx = Math.sin(w.windDir) * w.windSpeed * 0.035, wz = -Math.cos(w.windDir) * w.windSpeed * 0.035;
    for (const f of this.floes) {
      if (!f.alive) { if ((f.back -= dt) <= 0) this.respawn(f); continue; }
      f.vx = wx + f.nx; f.vz = wz + f.nz; f.x += f.vx * dt; f.z += f.vz * dt;
      const [cx, cz, FR] = f.field; if (Math.hypot(f.x - cx, f.z - cz) > FR) { f.nx = -f.nx + (cx - f.x) * 0.0006; f.nz = -f.nz + (cz - f.z) * 0.0006; f.x -= f.vx * dt * 2; f.z -= f.vz * dt * 2; }
      for (const o of ISLANDS) if (Math.hypot(f.x - o.x, f.z - o.z) < o.r * 0.9 + f.r) { f.nx = (f.x - o.x) * 0.002; f.nz = (f.z - o.z) * 0.002; f.x += f.nx * dt * 30; f.z += f.nz * dt * 30; }
    }
    // blizzard: a timed target the weather smoother eases towards
    if (this.bliz) { this.bliz.t -= dt; t.bliz = 1; if (this.bliz.t <= 0) { this.bliz = null; this.blizT = rnd(240, 480); t.bliz = 0; } }
    else if (players && (this.blizT -= dt) <= 0) {
      if (Math.random() < 0.55) { this.bliz = { t: rnd(70, 130) }; t.bliz = 1; R.hub.broadcastRoom(R, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: '❄ BLIZZARD over the Arctic: visibility collapsing, ice is building on hulls.' }); }
      else this.blizT = rnd(120, 240);
    }
    w.bliz = (w.bliz || 0) + ((t.bliz || 0) - (w.bliz || 0)) * Math.min(1, dt * 0.08);
    if (this.fogHold > 0) { this.fogHold -= dt; t.fog = Math.max(t.fog, 0.85); }
    // rogue waves: a fast crest sweeping down-wind through a player's area during a heavy storm
    if (this.rogue) this.stepRogue(dt);
    else if (players && w.storm > 0.6 && (this.rogueT -= dt) <= 0) this.spawnRogue();
    // glacier calving
    if (players && (this.calveT -= dt) <= 0) this.calve();
    // hospital ship aura
    if ((this.healT -= dt) <= 0) { this.healT = 0.5; this.healAura(0.5); }
  }

  respawn(f) {
    for (let k = 0; k < 20; k++) {
      const [cx, cz, FR] = f.field, a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * FR, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (ISLANDS.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + f.r + 60) || z > -3200 || z < -5700 || Math.abs(x) > 5600) continue;
      f.x = x; f.z = z; f.alive = true; return;
    }
    f.back = 20;
  }

  // ---- per ship, called before refreshStats: sets ship.iceMul (speed multiplier) and ship.icing (0..1)
  shipTick(ship, dt) {
    const s = ship.s; let mul = 1; const sub = ship.def.sub && s.depth > 3; const ice = ship.def.id === 'frostbreaker';
    if (!sub) {
      for (const f of this.floes) {
        if (!f.alive) continue; if (Math.abs(f.x - s.x) > f.r + 80 || Math.abs(f.z - s.z) > f.r + 80) continue;
        if (Math.hypot(f.x - s.x, f.z - s.z) > f.r + ship.def.beam * 0.5) continue;
        if (ice) { if (Math.abs(s.spd) > 3) { f.alive = false; f.back = 150; this.room.ev({ k: 'crack', x: Math.round(f.x), z: Math.round(f.z), r: Math.round(f.r) }); } }
        else {
          mul = Math.min(mul, 0.45);
          if (Math.abs(s.spd) > 6 && !inSafeZone(s.x, s.z)) { ship.hp -= ship.maxHp * 0.0012 * dt * Math.min(1, Math.abs(s.spd) / 14); if (ship.hp <= 0) { ship.hp = 0; this.room.sinkShip(ship, { id: 0, name: 'Ice', team: 'env', s: ship.s, tag: '' }); return; } }
        }
      }
    }
    // hull icing in cold storms (ice-class hulls are immune; harbours thaw you quickly)
    const lw = localWeather(this.w, s.x, s.z); let ic = ship.icing || 0;
    if (!ice && !sub && lw.cold && lw.storm > 0.5 && !inSafeZone(s.x, s.z)) ic += dt * 0.006 * lw.storm * (1 + lw.bliz);
    else ic -= dt * (inSafeZone(s.x, s.z) ? 0.05 : 0.008);
    ship.icing = clamp(ic, 0, 1);
    ship.iceMul = mul * (1 - 0.35 * ship.icing);
  }

  // ---- rogue wave
  spawnRogue() {
    const R = this.room, cs = [...R.clients.values()].filter((c) => c.ship?.alive); this.rogueT = rnd(120, 260);
    if (!cs.length) return; const c = cs[Math.floor(Math.random() * cs.length)], s = c.ship.s;
    const P = waveParams(this.w.windDir, 1), dx = P[0].dx, dz = P[0].dz, v = 55;
    this.rogue = { id: ++this.rogueN, ox: Math.round(s.x - dx * 2200), oz: Math.round(s.z - dz * 2200), dx, dz, v, w: 700, front: 0, hit: new Set() };
    R.ev({ k: 'rogue', rid: this.rogue.id, ox: this.rogue.ox, oz: this.rogue.oz, dx: +dx.toFixed(3), dz: +dz.toFixed(3), v, w: 700 });
    R.hub.broadcastRoom(R, { t: 'chat', ch: 'sys', from: 'SYSTEM', text: '⚠ ROGUE WAVE detected! Turn bow-on and brace.' });
  }
  stepRogue(dt) {
    const g = this.rogue, R = this.room; g.front += g.v * dt;
    for (const ship of R.ships.values()) {
      if (!ship.alive || g.hit.has(ship.id) || (ship.def.sub && ship.s.depth > 12)) continue;
      const px = ship.s.x - g.ox, pz = ship.s.z - g.oz, proj = px * g.dx + pz * g.dz, lat = -px * g.dz + pz * g.dx;
      if (Math.abs(lat) > g.w || Math.abs(proj - g.front) > g.v * dt + 40) continue;
      g.hit.add(ship.id);
      const dmg = ship.maxHp * (0.03 + 0.09 * clamp(1 - ship.def.len / 300, 0, 1)) * (ship.def.id === 'frostbreaker' ? 0.6 : 1);
      R.applyDamage(ship, ENV(ship.s), dmg, 'kinetic', 9999, { x: ship.s.x, z: ship.s.z });
      R.ev({ k: 'rhit', id: ship.id, x: Math.round(ship.s.x), z: Math.round(ship.s.z) });
    }
    if (g.front > 5200) this.rogue = null;
  }

  // ---- lightning (replaces the old purely cosmetic bolt): sometimes strikes a ship in a storm
  strike() {
    const R = this.room; let x, z, hit = 0;
    if (Math.random() < 0.4) {
      const c = [...R.ships.values()].filter((s) => s.alive && s.def.height > 6 && !(s.def.sub && s.s.depth > 3) && localWeather(this.w, s.s.x, s.s.z).storm > 0.55);
      if (c.length) {
        const t = c[Math.floor(Math.random() * c.length)]; x = t.s.x; z = t.s.z; hit = t.id;
        R.applyDamage(t, ENV(t.s), t.maxHp * rnd(0.025, 0.05), 'kinetic', 9999, { x, z });
        if (t.alive && Math.random() < 0.5) { t.fireT = Math.max(t.fireT, 8); t.fireDps = Math.max(t.fireDps, t.maxHp * 0.0015); }
      }
    }
    if (!hit) { const a = Math.random() * 6.28, d = rnd(400, 2500); x = Math.sin(a) * d; z = -Math.cos(a) * d; }
    R.ev({ k: 'lt', x: Math.round(x), z: Math.round(z), hit });
  }

  // ---- glacier calving: a big splash + a fresh drifting floe
  calve() {
    this.calveT = rnd(40, 90); const gl = ISLANDS.filter((i) => i.kind === 'glacier'); const g = gl[Math.floor(Math.random() * gl.length)];
    const a = rnd(-0.9, 0.9), x = g.x + Math.sin(a) * g.r * 0.95, z = g.z + Math.cos(a) * g.r * 0.95;
    this.room.ev({ k: 'calve', x: Math.round(x), z: Math.round(z) });
    const dead = this.floes.find((f) => !f.alive) || (this.floes.length < FLOE_CAP ? (this.floes.push({ id: NEXT_FLOE++, x, z, r: 30, vx: 0, vz: 0, nx: rnd(-0.3, 0.3), nz: rnd(-0.3, 0.3), alive: false, back: 0, field: [g.x, g.z + g.r, 1500] }), this.floes[this.floes.length - 1]) : null);
    if (dead) { dead.x = x; dead.z = z + 50; dead.r = rnd(26, 50); dead.alive = true; dead.field = [g.x, g.z + g.r, 1500]; }
  }

  // ---- hospital ship repair aura (MV Mercy): repairs friendly ships and clears fires within 300 m
  healAura(dt) {
    const R = this.room;
    for (const m of R.ships.values()) {
      if (!m.alive || m.def.id !== 'mercy') continue;
      for (const t of R.ships.values()) {
        if (t === m || !t.alive || t.team === 'boss' || t.team === 'lifeboat') continue;
        const ally = R.friendly(m, t) || (m.team === 'convoy' && (t.team === 'player' || t.team === 'convoy'));
        if (!ally || Math.hypot(t.s.x - m.s.x, t.s.z - m.s.z) > 300) continue;
        if (t.hp < t.maxHp) { t.hp = Math.min(t.maxHp, t.hp + t.maxHp * 0.012 * dt); t.fireT = Math.max(0, t.fireT - dt * 3); for (const k of ['engine', 'weapons', 'radar']) t.comps[k] = Math.min(1, t.comps[k] + 0.04 * dt); t.icing = Math.max(0, (t.icing || 0) - dt * 0.02); m.healFx = (m.healFx || 0) + dt; }
      }
      if (m.healFx > 1.5) { m.healFx = 0; R.ev({ k: 'heal', id: m.id, x: Math.round(m.s.x), z: Math.round(m.s.z) }); }
    }
  }

  // ---- snapshot payload: floes within range of this ship, [id,x,z,r,vx*10,vz*10]
  nearFloes(s, range = 1600) {
    const out = []; for (const f of this.floes) if (f.alive && Math.abs(f.x - s.x) < range && Math.abs(f.z - s.z) < range) out.push([f.id, Math.round(f.x), Math.round(f.z), Math.round(f.r), Math.round(f.vx * 10), Math.round(f.vz * 10)]);
    return out.slice(0, 48);
  }
}
