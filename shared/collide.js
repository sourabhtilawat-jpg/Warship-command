// Shared hull-capsule geometry: used by the server (authority) and by the client (prediction, so your own ship stops against
// other hulls instead of visibly sliding through them and snapping back).
export const segDist = (a1x, a1z, a2x, a2z, b1x, b1z, b2x, b2z) => { // closest points between two segments (2D)
  const dx = a2x - a1x, dz = a2z - a1z, ex = b2x - b1x, ez = b2z - b1z, fx = a1x - b1x, fz = a1z - b1z;
  const A = dx * dx + dz * dz, E = ex * ex + ez * ez, F = ex * fx + ez * fz, C = dx * fx + dz * fz, B = dx * ex + dz * ez, den = A * E - B * B;
  let s = den > 1e-6 ? Math.max(0, Math.min(1, (B * F - C * E) / den)) : 0, t = (B * s + F) / (E || 1);
  if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -C / (A || 1))); } else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (B - C) / (A || 1))); }
  const px = a1x + dx * s, pz = a1z + dz * s, qx = b1x + ex * t, qz = b1z + ez * t; return { d: Math.hypot(px - qx, pz - qz), nx: px - qx, nz: pz - qz, px, pz, qx, qz };
};
export const capsule = (s, def) => { const  h = def.len * 0.38, fx = Math.sin(s.hdg), fz = -Math.cos(s.hdg); return { x1: s.x - fx * h, z1: s.z + fz * h, x2: s.x + fx * h, z2: s.z - fz * h, r: def.beam * 0.42 }; };

// Push a predicted ship out of other hulls. others: [{ x, z, h, d, def }]. Returns the number of contacts (speed is bled off).
export function pushOut(S, def, others) {
  let n = 0; const ca = capsule(S, def);
  for (const o of others) {
    if ((S.depth > 4) !== (o.d > 4) && Math.abs(S.depth - o.d) > 3) continue;
    if (Math.abs(S.x - o.x) > (def.len + o.def.len) * 0.6 || Math.abs(S.z - o.z) > (def.len + o.def.len) * 0.6) continue;
    const cb = capsule({ x: o.x, z: o.z, hdg: o.h }, o.def), c = segDist(ca.x1, ca.z1, ca.x2, ca.z2, cb.x1, cb.z1, cb.x2, cb.z2), rr = ca.r + cb.r; if (c.d >= rr) continue;
    let nx = c.nx, nz = c.nz, d = c.d; if (d < 1e-3) { nx = S.x - o.x; nz = S.z - o.z; d = Math.hypot(nx, nz) || 1; } nx /= d; nz /= d;
    const mS = def.len * def.beam, mO = o.def.len * o.def.beam, f = mO / (mS + mO), pen = rr - c.d;
    S.x += nx * pen * f; S.z += nz * pen * f; S.spd *= 1 - 0.4 * f; n++;
  }
  return n;
}
