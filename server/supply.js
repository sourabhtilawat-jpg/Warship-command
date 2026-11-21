// Floating ammo crates. A few are always scattered on open water; when a player's ammo runs low a supply drop appears
// 500-900 m away (at most one per player per 40 s). Driving through a crate refills every weapon magazine by 60% (hull is untouched).
import { ISLANDS, WORLD } from '../shared/world.js';
const rnd = (a, b) => a + Math.random() * (b - a);
let NEXT = 1;
export class Supply {
  constructor(room) { this.room = room; this.crates = []; this.cd = new Map(); this.t = 0; }
  openWater(x, z) { for (const i of ISLANDS) if (Math.hypot(x - i.x, z - i.z) < i.r * 1.15 + 80) return false; return Math.abs(x) < WORLD.half - 400 && Math.abs(z) < WORLD.half - 400; }
  spawnNear(s, rmin, rmax, drop) {
    for (let k = 0; k < 14; k++) { const a = Math.random() * 6.283, d = rnd(rmin, rmax), x = s.x + Math.sin(a) * d, z = s.z - Math.cos(a) * d;
      if (!this.openWater(x, z)) continue; const c = { id: NEXT++, x, z, drop: !!drop, life: drop ? 240 : 900 }; this.crates.push(c); return c; }
    return null;
  }
  lowAmmo(ship) { let low = false, n = 0; for (const w of ship.weapons) { if (w.max <= 0 || (w.max < 5 && w.id !== 'torpedo')) continue; n++; if (w.ammo <= w.max * 0.18) low = true; } return n > 0 && low; }
  tick(dt) {
    const R = this.room; this.t += dt; if (R.clients.size === 0) return;
    for (let i = this.crates.length - 1; i >= 0; i--) { const c = this.crates[i]; if ((c.life -= dt) <= 0) this.crates.splice(i, 1); }
    for (const c of R.clients.values()) { const sh = c.ship; if (!sh || !sh.alive) continue;
      for (let i = this.crates.length - 1; i >= 0; i--) { const k = this.crates[i];
        if (Math.hypot(k.x - sh.s.x, k.z - sh.s.z) < Math.max(40, sh.def.len * 0.6)) { let any = false;
          for (const w of sh.weapons) { if (WEAPON_AUTO(w)) { w.ammo = w.max; continue; } const add = Math.ceil(w.max * 0.6); if (w.ammo < w.max) { w.ammo = Math.min(w.max, w.ammo + add); any = true; } }
          this.crates.splice(i, 1); R.ev({ k: 'crate', id: sh.id, x: Math.round(k.x), z: Math.round(k.z), ok: any ? 1 : 0 }); if (any) track0(R, sh); } }
      if (this.lowAmmo(sh) && (this.cd.get(sh.id) ?? 0) < this.t && !this.crates.some((k) => k.drop && Math.hypot(k.x - sh.s.x, k.z - sh.s.z) < 1500)) { this.cd.set(sh.id, this.t + 40); this.spawnNear(sh.s, 500, 900, true); R.ev({ k: 'drop', id: sh.id }); } }
    if ((this.t | 0) % 20 === 0 && this.crates.filter((k) => !k.drop).length < 10) { const anchor = [...R.clients.values()].map((c) => c.ship).find((s) => s?.alive); if (anchor) this.spawnNear(anchor.s, 700, 3200, false); }
  }
  near(s, range = 4500) { const out = []; for (const k of this.crates) if (Math.abs(k.x - s.x) < range && Math.abs(k.z - s.z) < range) out.push([k.id, Math.round(k.x), Math.round(k.z), k.drop ? 1 : 0]); return out; }
}
const WEAPON_AUTO = () => false; // air-defence mounts are refilled by the same rule (kept separate so it is easy to change)
const track0 = () => {};
