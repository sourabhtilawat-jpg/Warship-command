// Ambient sea life (cosmetic, client-only, never networked): sharks cruising with the fin out of the water,
// dolphin pods leaping, and schools of fish skimming the surface. Uses the user-supplied animated GLBs.
import * as THREE from 'three';
import { Models } from './models.js';
import { ISLANDS } from '../../shared/world.js';

const SPEC = { shark: { n: 2, s: 1.3, v: [4, 7], y: -0.65 }, dolphin: { n: 4, s: 0.85, v: [7, 11], y: -0.2 }, fish: { n: 9, s: 0.55, v: [5, 8], y: -0.1 } };
const rnd = (a, b) => a + Math.random() * (b - a);
const onLand = (x, z, m = 0) => ISLANDS.some((i) => Math.hypot(x - i.x, z - i.z) < i.r * 1.0 + m);

export class Marine {
  constructor(world, q) {
    this.world = world; this.group = new THREE.Group(); this.group.name = 'marine'; world.scene.add(this.group); this.list = [];
    const k = q >= 2 ? 1 : q === 1 ? 0.6 : 0.35;
    for (const [kind, sp] of Object.entries(SPEC)) {
      if (!Models.has(kind)) continue;
      for (let i = 0; i < Math.max(1, Math.round(sp.n * k)); i++) this.add(kind, sp);
    }
  }
  add(kind, sp) {
    const made = Models.make(kind); if (!made) return;
    const o = new THREE.Group(); o.rotation.order = 'YZX'; const s = sp.s * rnd(0.85, 1.15); made.scene.scale.setScalar(s); o.add(made.scene);
    const mixer = new THREE.AnimationMixer(made.scene); for (const c of made.clips) { const a = mixer.clipAction(c); a.play(); a.time = rnd(0, c.duration); a.timeScale = rnd(0.9, 1.25); }
    o.visible = false; this.group.add(o);
    this.list.push({ kind, sp, o, mixer, x: 0, z: 0, hdg: 0, spd: 0, jump: -1, next: rnd(2, 9), placed: false, turn: 0 });
  }
  place(c, cam) {
    for (let t = 0; t < 12; t++) {
      const a = Math.random() * 6.283, d = rnd(160, 420), x = cam.position.x + Math.cos(a) * d, z = cam.position.z + Math.sin(a) * d;
      if (onLand(x, z, 60)) continue;
      c.x = x; c.z = z; c.hdg = Math.random() * 6.283; c.spd = rnd(...c.sp.v); c.placed = true; c.o.visible = true; return;
    }
  }
  update(dt, t, cam) {
    if (!this.list.length) return;
    for (const c of this.list) {
      if (!c.placed || Math.hypot(c.x - cam.position.x, c.z - cam.position.z) > 520) this.place(c, cam);
      if (!c.placed) continue;
      c.mixer.update(dt);
      c.turn += (Math.random() - 0.5) * dt * 0.8; c.turn *= 1 - Math.min(1, dt * 0.6); c.hdg += c.turn * dt;
      const nx = c.x + Math.sin(c.hdg) * c.spd * dt, nz = c.z - Math.cos(c.hdg) * c.spd * dt;
      if (onLand(nx, nz, 25)) { c.hdg += 2.2 * dt * 4; c.turn = 0; } else { c.x = nx; c.z = nz; }
      let y = c.sp.y, pitch = 0;
      const wh = this.world.waveH ? this.world.waveH(c.x, c.z, t) : 0;
      if (c.kind !== 'shark') {   // dolphins leap, fish hop
        c.next -= dt; if (c.next <= 0 && c.jump < 0) { c.jump = 0; c.next = c.kind === 'dolphin' ? rnd(5, 11) : rnd(3, 8); }
        if (c.jump >= 0) {
          const dur = c.kind === 'dolphin' ? 1.9 : 0.9, amp = c.kind === 'dolphin' ? 3.4 : 1.0; c.jump += dt; const u = Math.min(1, c.jump / dur);
          y += Math.sin(Math.PI * u) * amp + (c.kind === 'dolphin' ? 0.6 : 0.2); pitch = Math.cos(Math.PI * u) * (c.kind === 'dolphin' ? 0.8 : 0.5); if (u >= 1) c.jump = -1;
        }
      }
      c.o.position.set(c.x, y + wh, c.z); c.o.rotation.set(0, Math.PI / 2 - c.hdg, pitch);
    }
  }
  dispose() { this.world.scene.remove(this.group); }
}
