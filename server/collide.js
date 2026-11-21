// Ship-to-ship collisions: hulls are capsules along their heading; overlapping hulls are pushed apart, both lose speed and
// take impact damage that scales with closing speed and the OTHER ship's share of the mass (a viper rammed by a tanker loses
// far more than the tanker). Ships that cannot damage each other (friendly / traffic vs player) still bounce, with no damage.
const segDist = (a1x, a1z, a2x, a2z, b1x, b1z, b2x, b2z) => { // closest points between two segments (2D)
  const dx = a2x - a1x, dz = a2z - a1z, ex = b2x - b1x, ez = b2z - b1z, fx = a1x - b1x, fz = a1z - b1z;
  const A = dx * dx + dz * dz, E = ex * ex + ez * ez, F = ex * fx + ez * fz, C = dx * fx + dz * fz, B = dx * ex + dz * ez, den = A * E - B * B;
  let s = den > 1e-6 ? Math.max(0, Math.min(1, (B * F - C * E) / den)) : 0, t = (B * s + F) / (E || 1);
  if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -C / (A || 1))); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (B - C) / (A || 1))); }
  const px = a1x + dx * s, pz = a1z + dz * s, qx = b1x + ex * t, qz = b1z + ez * t; return { d: Math.hypot(px - qx, pz - qz), nx: px - qx, nz: pz - qz, px, pz, qx, qz };
};
const cap = (sh) => { const s = sh.s, h = sh.def.len * 0.38, fx = Math.sin(s.hdg), fz = -Math.cos(s.hdg); return { x1: s.x - fx * h, z1: s.z + fz * h, x2: s.x + fx * h, z2: s.z - fz * h, r: sh.def.beam * 0.42 }; };
const mass = (sh) => sh.def.len * sh.def.beam * Math.max(4, sh.def.height) * (sh.def.cargo || sh.def.design?.cargo ? 1.4 : 1);
export function collideShips(room, dt) {
  const list = [...room.ships.values()].filter((s) => s.alive && s.def.len > 0);
  for (let i = 0; i < list.length; i++) {
    const A = list[i], ca = cap(A);
    for (let j = i + 1; j < list.length; j++) {
      const B = list[j]; if (A.s.depth > 4 !== B.s.depth > 4 && Math.abs(A.s.depth - B.s.depth) > 3) continue; // a submerged sub passes under
      if (Math.abs(A.s.x - B.s.x) > (A.def.len + B.def.len) * 0.6 || Math.abs(A.s.z - B.s.z) > (A.def.len + B.def.len) * 0.6) continue;
      const cb = cap(B), c = segDist(ca.x1, ca.z1, ca.x2, ca.z2, cb.x1, cb.z1, cb.x2, cb.z2), rr = ca.r + cb.r; if (c.d >= rr) continue;
      let nx = c.nx, nz = c.nz, d = c.d; if (d < 1e-3) { nx = A.s.x - B.s.x; nz = A.s.z - B.s.z; d = Math.hypot(nx, nz) || 1; } nx /= d; nz /= d;
      const mA = mass(A), mB = mass(B), tot = mA + mB, pen = rr - c.d;
      A.s.x += nx * pen * (mB / tot); A.s.z += nz * pen * (mB / tot); B.s.x -= nx * pen * (mA / tot); B.s.z -= nz * pen * (mA / tot);
      const vAx = Math.sin(A.s.hdg) * A.s.spd, vAz = -Math.cos(A.s.hdg) * A.s.spd, vBx = Math.sin(B.s.hdg) * B.s.spd, vBz = -Math.cos(B.s.hdg) * B.s.spd;
      const closing = -((vAx - vBx) * nx + (vAz - vBz) * nz); // >0 when approaching
      if (closing > 0.5) { A.s.spd *= 1 - 0.55 * (mB / tot); B.s.spd *= 1 - 0.55 * (mA / tot); A.s.omega += (Math.random() - 0.5) * 0.2 * (mB / tot); B.s.omega += (Math.random() - 0.5) * 0.2 * (mA / tot); }
      const key = A.id < B.id ? A.id + ':' + B.id : B.id + ':' + A.id; room.ramCd ||= new Map(); if ((room.ramCd.get(key) ?? 0) > room.time) continue;
      if (closing < 3) continue; room.ramCd.set(key, room.time + 1.2);
      const dmg = closing * closing * 0.07; const hit = { x: c.px, z: c.pz, y: 4 }; // impact energy: v² scaled by the other ship's mass share
      room.applyDamage(A, B, dmg * (mB / tot) * 2, 'kinetic', 9999, hit); room.applyDamage(B, A, dmg * (mA / tot) * 2, 'kinetic', 9999, hit);
      room.ev({ k: 'ram', x: Math.round(c.px), z: Math.round(c.pz), v: Math.round(closing), a: A.id, b: B.id });
    }
  }
}
