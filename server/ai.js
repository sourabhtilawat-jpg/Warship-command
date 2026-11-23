// AI controllers: pirates, enemy fleets, convoy ships, boss.
import { WEAPONS } from '../shared/data.js';
import { wrapAngle } from '../shared/physics.js';
import { ISLANDS, WORLD, inSafeZone, visibility } from '../shared/world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function islandBlocked(x, z, margin) {
  for (const i of ISLANDS) if (Math.hypot(x - i.x, z - i.z) < i.r * 0.85 + margin) return i;
  return null;
}
/** Steer a desired heading around islands: probe ahead, deflect if blocked. */
function avoid(ship, want) {
  const s = ship.s, look = 90 + ship.def.len * 1.6 + Math.abs(s.spd) * 4;
  const probe = (h) => { const fx = Math.sin(h), fz = -Math.cos(h); for (const f of [0.35, 0.7, 1]) { const px = s.x + fx * look * f, pz = s.z + fz * look * f; if (islandBlocked(px, pz, ship.def.beam) || Math.abs(px) > WORLD.half - 60 || Math.abs(pz) > WORLD.half - 60) return true; } return false; };
  if (!probe(want)) return want;
  const pref = ship.ai?.sg || 1;   // keep going round the same side of an island instead of flip-flopping (monsters used to circle for ever)
  for (let k = 1; k <= 6; k++) for (const sg of [pref, -pref]) { const h = want + sg * k * 0.4; if (!probe(h)) { if (ship.ai) ship.ai.sg = sg; return h; } }
  return want + Math.PI * 0.5;
}
function steerTo(ship, hdgWant, thr, dt) {
  const s = ship.s; const diff = wrapAngle(avoid(ship, hdgWant) - s.hdg);
  ship.inp.rud = clamp(diff * 2.2, -1, 1);
  ship.inp.thr = Math.abs(diff) > 1.2 ? thr * 0.4 : thr;
  ship.inp.boost = false;
}

export function aiThink(room, ship, dt) {
  if (!ship.alive) return;
  const ai = ship.ai, s = ship.s;
  if (ship.team === 'lifeboat') { ship.inp.thr = 0; return; }
  if (ship.team === 'convoy') return convoyThink(room, ship, dt);
  ai.scan -= dt;
  if (ai.scan <= 0) { ai.scan = 0.6 + Math.random() * 0.5; ai.target = pickTarget(room, ship); }
  const t = ai.target ? room.ships.get(ai.target) : null;
  if (!t || !t.alive) return patrol(room, ship, dt);
  const dx = t.s.x - s.x, dz = t.s.z - s.z, dist = Math.hypot(dx, dz);
  const toT = Math.atan2(dx, -dz);
  // weapon ranges
  let maxR = 0; for (const w of ship.weapons) { const d = WEAPONS[w.id]; if (!d.auto && d.kind !== 'drone' && d.kind !== 'depth') maxR = Math.max(maxR, d.range); }
  maxR = Math.min(maxR || 800, ship.def.sub ? 1100 : 2000);
  const mon = !!ship.def.monster, desired = mon ? ship.def.len * 0.4 : ship.def.sub ? 650 : maxR * (ship.team === 'boss' ? 0.6 : 0.55);
  const boss = ship.team === 'boss';
  ai.phaseT -= dt;
  if (boss && ai.phaseT <= 0) { ai.phaseT = 10 + Math.random() * 8; ai.mode = ai.mode === 'chase' ? 'broadside' : 'chase'; }
  if (ship.def.sub) { ship.inp.depthTarget = dist < 1500 ? 25 : 40; }
  let hd;
  if (mon) { const wp = dist > 200 ? detourPoint(s, t.s.x, t.s.z) : null; hd = wp ? Math.atan2(wp[0] - s.x, -(wp[1] - s.z)) : toT; }   // monsters charge: breath from afar, then claw / bite / slam
  else if (dist > desired * 1.15) hd = toT;
  else if (dist < desired * 0.6) hd = toT + Math.PI;
  else hd = toT + Math.PI / 2 * (ai.circle || (ai.circle = Math.random() < 0.5 ? 1 : -1));
  if (boss && !mon && ai.mode === 'broadside' && dist < desired * 1.4) hd = toT + Math.PI / 2;
  steerTo(ship, hd, ship.def.sub ? 0.6 : mon ? (dist < desired * 1.5 ? 0.25 : 0.9) : dist < desired * 0.7 ? 0.4 : 0.85, dt);
  // fire
  const lead = (WEAPONS.cannon_main.range ? 0 : 0);
  const spdT = t.s.spd, tx = t.s.x + Math.sin(t.s.hdg) * spdT * (dist / 300) * 0.9, tz = t.s.z - Math.cos(t.s.hdg) * spdT * (dist / 300) * 0.9;
  ship.aim = [tx, tz];
  ai.fireDelay -= dt;
  if (ai.fireDelay > 0) return;
  const hpFrac = ship.hp / ship.maxHp;
  let fired = false;
  ship.lock = dist < 2400 ? t.id : 0;
  for (let i = 0; i < ship.weapons.length; i++) {
    const w = ship.weapons[i], d = WEAPONS[w.id];
    if (d.auto || d.kind === 'aircraft') continue;
    if (dist > d.range * 0.95) continue;
    if (mon && d.kind === 'beam' && room.blocked(s, t.s)) continue;   // no breathing through an island
    if (d.kind === 'depth' && !(t.def.sub && t.s.depth > 3 && dist < 220)) continue;
    if (d.kind === 'torpedo' && (dist < 250)) continue;
    if (d.kind === 'drone') continue;
    if (boss && !mon) { const ph = hpFrac > 0.66 ? 1 : hpFrac > 0.33 ? 2 : 3; if (ph === 1 && d.kind !== 'gun') continue; if (ph === 2 && w.id === 'cruise') continue; }
    if (room.fireWeapon(ship, i, ship.aim)) fired = true;
  }
  if (fired) ai.fireDelay = 0.2 + (1 - ship.aiLevel) * 0.8;
}

/** First island that blocks the straight line to the target: returns a waypoint just off its coast so a monster swims round it. */
function detourPoint(s, tx, tz) {
  const dx = tx - s.x, dz = tz - s.z, L2 = dx * dx + dz * dz || 1, L = Math.sqrt(L2); let best = null, bd = 1e9;
  for (const i of ISLANDS) { const k = ((i.x - s.x) * dx + (i.z - s.z) * dz) / L2; if (k <= 0 || k >= 1) continue; const px = s.x + dx * k, pz = s.z + dz * k; if (Math.hypot(i.x - px, i.z - pz) < i.r * 0.95 + 80 && k * L < bd) { bd = k * L; best = i; } }
  if (!best) return null; const nx = -dz / L, nz = dx / L, k = ((best.x - s.x) * dx + (best.z - s.z) * dz) / L2, side = ((s.x + dx * k - best.x) * nx + (s.z + dz * k - best.z) * nz) >= 0 ? 1 : -1;
  return [best.x + nx * side * (best.r * 1.4 + 160), best.z + nz * side * (best.r * 1.4 + 160)];
}

function pickTarget(room, ship) {
  let best = 0, bd = 1e9;
  const range = ship.team === 'boss' ? 3200 : Math.min(ship.st.radar, 2400);
  const s = ship.s;
  for (const t of room.ships.values()) {
    if (!t.alive || t === ship) continue;
    if (t.team !== 'player' && t.team !== 'convoy') continue;
    if (ship.team === 'convoy') continue;
    if (inSafeZone(t.s.x, t.s.z) && t.team === 'player') continue;
    const d = Math.hypot(t.s.x - s.x, t.s.z - s.z);
    const seeK = ship.def.hunter ? 1 : visibility(room.weather, s.x, s.z); // the Fog Wraith ignores fog
    if (d > range * seeK * (1 - Math.max(0, Math.min(0.8, t.st.stealth)) * 0.5)) continue;
    if (t.def.sub && t.s.depth > 4 && !(ship.def.sonar > 0 && d < ship.def.sonar * 0.35) && !(ship.def.monster && d < 1100)) continue;   // monsters feel a submarine's wake and hunt it below the surface
    if (room.blocked(s, t.s) && !ship.def.monster) continue;   // monsters go round islands (see detourPoint)
    if (t.team === 'convoy' && d > 1500) continue;
    const score = d * (t.team === 'convoy' ? 0.8 : 1);
    if (score < bd) { bd = score; best = t.id; }
  }
  return best;
}

function patrol(room, ship, dt) {
  const ai = ship.ai, s = ship.s;
  if (!ai.wp || Math.hypot(ai.wp[0] - s.x, ai.wp[1] - s.z) < 80 + ship.def.len * 0.4 || (ai.wpT -= dt) < 0) {
    for (let k = 0; k < 12; k++) {
      const a = Math.random() * 6.28, d = 150 + Math.random() * ship.patrolR;
      const x = ship.homeX + Math.sin(a) * d, z = ship.homeZ - Math.cos(a) * d;
      if (!islandBlocked(x, z, 40) && Math.abs(x) < WORLD.half - 100 && Math.abs(z) < WORLD.half - 100) { ai.wp = [x, z]; break; }
    }
    ai.wpT = 90;
    if (!ai.wp) ai.wp = [ship.homeX, ship.homeZ];
  }
  const hd = Math.atan2(ai.wp[0] - s.x, -(ai.wp[1] - s.z));
  steerTo(ship, hd, ship.def.sub ? 0.35 : 0.45, dt);
  ship.firing = false; ship.lock = 0;
}

function convoyThink(room, ship, dt) {
  const s = ship.s;
  if (ship.arrived && ship.loop && ship.route) { ship.route.reverse(); ship.routeI = 1; ship.arrived = false; }
  if (!ship.route || ship.arrived) { ship.inp.thr = 0; return; }
  const wp = ship.route[ship.routeI];
  const d = Math.hypot(wp[0] - s.x, wp[1] - s.z);
  if (d < 120) { ship.routeI++; if (ship.routeI >= ship.route.length) { ship.arrived = true; ship.inp.thr = 0; return; } }
  steerTo(ship, Math.atan2(wp[0] - s.x, -(wp[1] - s.z)), 0.9, dt);
}
