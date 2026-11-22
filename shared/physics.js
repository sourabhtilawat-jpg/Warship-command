// Ship physics shared by the server (authoritative) and the client (prediction).
import { ISLANDS, WORLD } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapAngle = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

// Arcade pacing: hull speeds in data are "realistic-ish"; the game runs them faster so crossing the map is fun.
const bigBoost = (def) => (def.len > 400 ? 1.3 : def.len > 250 ? 1.25 : def.len > 120 ? 1.2 : 1.1); // everything is quicker; the bigger the hull the bigger the boost
export const speedMul = (def) => bigBoost(def) * (def.design?.cargo || def.design?.tanker ? 2.6 : 1.6 * Math.max(1.6, Math.min(4, 7.5 * Math.pow(def.speed, -0.4))));  // slower hulls get a bigger boost: final speeds ~30-60 m/s
export const turnMul = (def) => (def.design?.cargo || def.design?.tanker ? 1.6 : 2.0);
/** Derive effective stats from ship def + upgrade levels + damage state. */
export function effectiveStats(def, up = {}, dmg = {}) {
  const B = [0, 0.08, 0.18, 0.30, 0.46];
  const u = (c) => B[up[c] || 0];
  const hpFrac = dmg.hpFrac ?? 1;
  const engine = dmg.engine ?? 1;   // 0..1 engine component health
  let speed = def.speed * speedMul(def) * (1 + u('engine') * 0.6);
  speed *= 0.75 + 0.25 * hpFrac;                // damage-dependent speed reduction (mild: crippled ships still move)
  const engineFail = engine <= 0;
  if (engineFail) speed *= 0.3; else speed *= 0.8 + 0.2 * engine;
  return {
    maxSpeed: speed,
    accel: def.accel * speedMul(def) * (def.len > 250 ? 2.6 : def.len > 120 ? 1.9 : 1.3) * (1 + u('engine')) * (engineFail ? 0.4 : 1),
    turn: def.turn * turnMul(def),
    maxHp: def.hp * (1 + u('armor') * 0.8),
    armor: def.armor * (1 + u('armor')),
    radar: def.radar * (1 + u('radar')) * (1 - 0.35 * (1 - (dmg.radar ?? 1))),
    stealth: def.stealth - u('radar') * 0.3,
    gunMul: 1 + u('guns'), gunReloadMul: 1 - u('guns') * 0.35,
    missMul: 1 + u('missiles'), ammoMul: 1 + u('missiles') * 0.6,
    defMul: 1 + u('defense') * 1.2, fireRes: u('defense') * 1.6,
    engineFail,
  };
}

/**
 * Advance one ship by dt. s = {x,z,hdg,spd,slip,omega,depth, boost}
 * inp = {thr:-1..1, rud:-1..1, boost:bool, dive:0/1 (target depth fraction)}
 * st = effectiveStats result, def = ship def, env = {sea, windDir, windSpeed}
 */
export function stepShip(s, inp, st, def, dt, env) {
  const thr = clamp(inp.thr ?? 0, -0.4, 1);
  const rud = clamp(inp.rud ?? 0, -1, 1);
  let vmax = st.maxSpeed;
  if (def.sub) {
    const submerged = s.depth > 3;
    vmax *= submerged ? def.subSpeed : 1;
  }
  // sea state drag (surface only)
  const surface = !def.sub || s.depth < 3;
  if (surface) vmax *= 1 - 0.14 * (env?.sea || 0) * (def.len < 60 ? 1.2 : def.len < 150 ? 0.7 : 0.35);
  const boosting = inp.boost && s.boost > 0 && !st.engineFail && thr > 0.2;
  if (boosting) vmax *= 1.28;
  const target = thr >= 0 ? thr * vmax : thr * vmax * 1.0; // thr already clipped to -0.4
  const rate = (target > s.spd && s.spd >= 0 ? st.accel : st.accel * 1.4);
  s.spd += clamp(target - s.spd, -rate * dt, rate * dt);
  // handbrake drift: brake + hard rudder at speed = controlled power-slide instead of a hard stop
  const drifting = !!inp.brake && Math.abs(rud) > 0.25 && s.spd > vmax * 0.35 && surface;
  if (inp.brake) s.spd += clamp(-s.spd, -rate * (drifting ? 0.35 : 2.2) * dt, rate * (drifting ? 0.35 : 2.2) * dt);

  // turning with inertia: bigger ships have more inertia, need speed to steer
  const spdFactor = clamp(Math.abs(s.spd) / (vmax * 0.35 + 0.001), 0.15, 1) * Math.sign(s.spd || 1);
  const targetOmega = rud * st.turn * (drifting ? 1.45 : 1) * (def.sub && s.depth > 3 ? 0.85 : 1) * (s.spd < 0 ? -0.7 : 1) * Math.abs(spdFactor);
  const inertia = clamp(2.8 - Math.log10(def.len) * 0.9, 0.5, 2.2);
  s.omega += (targetOmega - s.omega) * clamp(dt * inertia, 0, 1);
  s.hdg = wrapAngle(s.hdg + s.omega * dt);
  // lateral slip (drift in turns) - gives momentum feel
  s.slip += (-s.omega * s.spd * (drifting ? 0.45 : 0.14) - s.slip * (drifting ? 0.55 : 1.4)) * dt; s.drift = drifting ? 1 : 0;
  const fx = Math.sin(s.hdg), fz = -Math.cos(s.hdg);   // heading 0 = north = -z
  const rx = -fz, rz = fx;
  s.x += (fx * s.spd + rx * s.slip) * dt;
  s.z += (fz * s.spd + rz * s.slip) * dt;

  // boost energy
  if (boosting) s.boost = Math.max(0, s.boost - 22 * dt); else s.boost = Math.min(100, s.boost + 7 * dt);

  // submarine depth control
  if (def.sub) {
    const want = clamp(inp.depthTarget ?? 0, 0, def.maxDepth);
    const vr = 7;
    s.depth += clamp(want - s.depth, -vr * dt, vr * dt);
  } else s.depth = 0;

  // island collision (circle) - returns collision impact speed if any
  let hit = 0;
  for (const i of ISLANDS) {
    const rr = i.r * (i.kind === 'oil' ? 1.0 : 0.82) + def.beam * 0.5;
    const dx = s.x - i.x, dz = s.z - i.z; const d = Math.hypot(dx, dz);
    if (d < rr) {
      if (def.sub && s.depth > i.r * 0.0 + 28 && i.kind !== 'oil') continue; // deep subs pass below shallow shelves
      const nx = dx / (d || 1), nz = dz / (d || 1);
      s.x = i.x + nx * rr; s.z = i.z + nz * rr;
      const vn = (fx * s.spd) * nx + (fz * s.spd) * nz; // speed into the island
      if (vn < 0) { hit = Math.max(hit, -vn); s.spd *= 0.35; }
    }
  }
  // world border
  const lim = WORLD.half - 40;
  if (Math.abs(s.x) > lim) { s.x = clamp(s.x, -lim, lim); s.spd *= 0.8; }
  if (Math.abs(s.z) > lim) { s.z = clamp(s.z, -lim, lim); s.spd *= 0.8; }
  return hit;
}

export function newShipState(x = 0, z = 0, hdg = 0) {
  return { x, z, hdg, spd: 0, slip: 0, omega: 0, depth: 0, boost: 100 };
}

/** Launch elevation so a shell fired from height y0 at speed v is at height yt after horizontal range R (low-arc solution). */
export function ballisticElevation(R, v, g, y0 = 0, yt = 0) {
  const yAt = (el) => { const t = R / (v * Math.cos(el)); return y0 + v * Math.sin(el) * t - 0.5 * g * t * t; };
  let lo = -0.05, hi = Math.min(0.78, 0.5 * Math.asin(Math.min(1, (g * R) / (v * v))) + 0.25);
  for (let i = 0; i < 22; i++) { const mid = (lo + hi) / 2; if (yAt(mid) < yt) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
export function shellSpeed(range, g) { return 1.6 * Math.sqrt(range * g); }
