// Sea-monster attack visuals: Godzilla-style breath ray (charge orb, layered additive beam, boiling impact, steam line)
// and body strikes (rear-up wind-up, lunge, slam shockwave). Purely cosmetic: damage is decided by the server.
import * as THREE from 'three';

const COL = { kraken: 0xb06bff, sea_serpent: 0x45d6ff, abyssal_angler: 0xffc83a, ghost_leviathan: 0xa8ffe8, titan_crab: 0xff8a3a };
// per-monster breath character: width, shimmer, how far the ray sweeps, and pulsed (stuttering) delivery
const STY = { kraken: { w: 1.55, sweep: 0.02, pulse: 0 }, sea_serpent: { w: 1, sweep: 0.04, pulse: 0 }, abyssal_angler: { w: 0.55, sweep: 0.012, pulse: 0 }, ghost_leviathan: { w: 1.1, sweep: 0.16, pulse: 0 }, titan_crab: { w: 1.25, sweep: 0.03, pulse: 9 } };
export const monsterColor = (id) => COL[id] || 0x4fd0ff;
const CYL = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);   // along +Z, from 0 to 1
const ORB = new THREE.SphereGeometry(1, 16, 12);
const mat = (c, o) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });

export class MonsterFx {
  constructor(game) { this.g = game; this.beams = []; }
  /** ev: {id,x,y,z,tx,tz,n}; E: the monster entity; called when the 'beam' event arrives */
  beam(ev, E) {
    const g = this.g, def = E?.def, col = monsterColor(def?.id), R = Math.max(1, Math.min(3.4, (def?.len || 100) * 0.011)), grp = new THREE.Group(), n = Math.min(4, ev.n || 1);
    const core = new THREE.Mesh(CYL, mat(0xffffff, 0.95)), mid = new THREE.Mesh(CYL, mat(col, 0.7)), out = new THREE.Mesh(CYL, mat(col, 0.28)), orb = new THREE.Mesh(ORB, mat(col, 0.9)), orb2 = new THREE.Mesh(ORB, mat(0xffffff, 0.9));
    for (const m of [core, mid, out, orb, orb2]) { m.frustumCulled = false; m.renderOrder = 6; grp.add(m); } g.scene.add(grp);
    this.beams.push({ sty: STY[def?.id] || STY.sea_serpent, ev, E, def, col, c3: [0.35 + 0.65 * ((col >> 16) & 255) / 255, 0.35 + 0.65 * ((col >> 8) & 255) / 255, 0.35 + 0.65 * (col & 255) / 255], R, n, grp, core, mid, out, orb, orb2, t: 0, hit: 0, steam: 0, ox: ev.x, oy: ev.y, oz: ev.z, tx: ev.tx, tz: ev.tz });
    if (E?.mesh?.parts?.monster) E.mesh.parts.monster.atk = { kind: 'beam', t0: g.t, dur: 2.0, col };
    g.flashAt(ev.x, ev.y + 4, ev.z, 900);
  }
  update(dt) {
    const g = this.g, fx = g.fx, cam = g.camera.position;
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i]; b.t += dt; const t = b.t, E = b.E, L = b.def?.len || 100;
      if (E && E.last && !E.dead) { b.ox = E.x + Math.sin(E.h) * L * 0.42; b.oz = E.z - Math.cos(E.h) * L * 0.42; }
      const CH = 0.55, FIRE = 1.15, FADE = 0.3;
      if (t > CH + FIRE + FADE) { g.scene.remove(b.grp); for (const m of b.grp.children) m.material.dispose(); this.beams.splice(i, 1); continue; }
      const ox = b.ox, oy = b.oy, oz = b.oz, R = b.R * (cam.y < 0 ? 0.45 : 1);   // seen from below the surface the ray is a dim, soft glow
      if (t < CH) { // charge: glowing orb swells at the mouth while light is sucked inward
        const k = t / CH; b.orb.visible = b.orb2.visible = true; b.orb.position.set(ox, oy, oz); b.orb2.position.copy(b.orb.position); b.orb.scale.setScalar(R * (1 + 5 * k) * (0.9 + 0.1 * Math.sin(t * 60))); b.orb2.scale.setScalar(R * 2.2 * k);
        b.core.visible = b.mid.visible = b.out.visible = false;
        for (let j = 0; j < 3; j++) { const a = Math.random() * 6.283, r = R * (12 + Math.random() * 10); fx.add.add(ox + Math.cos(a) * r, oy + (Math.random() - 0.3) * r * 0.6, oz + Math.sin(a) * r, -Math.cos(a) * r * 2.2, -(Math.random() - 0.3) * r * 1.3, -Math.sin(a) * r * 2.2, 0.45, R * 0.9, 0.2, [0.8, 0.95, 1, 0.9], [b.c3[0], b.c3[1], b.c3[2], 0], 0, 0); }
        g.flashAt(ox, oy + 2, oz, 500 + 1700 * k); continue;
      }
      const f = t - CH, grow = Math.min(1, f / 0.12), fade = f > FIRE ? 1 - (f - FIRE) / FADE : 1;
      b.orb.visible = b.orb2.visible = true; b.orb.position.set(ox, oy, oz); b.orb2.position.copy(b.orb.position); b.orb.scale.setScalar(R * 4.5 * fade); b.orb2.scale.setScalar(R * 2.4 * fade);
      // the ray sweeps a little across the target while it burns
      const sw = Math.sin(f * 3.2) * b.sty.sweep, dx0 = b.tx - ox, dz0 = b.tz - oz, dl = Math.hypot(dx0, dz0) || 1, ang = Math.atan2(dx0, dz0) + sw;
      const ex = ox + Math.sin(ang) * dl, ez = oz + Math.cos(ang) * dl, ey = 1.5, len = Math.hypot(ex - ox, ez - oz, ey - oy) * grow;
      const flick = (0.85 + 0.15 * Math.sin(t * 70) + 0.1 * Math.sin(t * 131)) * (b.sty.pulse ? (Math.sin(f * b.sty.pulse * 6.283) > -0.2 ? 1 : 0.25) : 1) * b.sty.w;
      for (const [m, w, o] of [[b.core, 0.42, 0.95], [b.mid, 1.05, 0.7], [b.out, 2.3, 0.28]]) { m.visible = true; m.position.set(ox, oy, oz); m.lookAt(ex, ey, ez); m.scale.set(R * w * flick * fade, R * w * flick * fade, len); m.material.opacity = o * fade * (cam.y < 0 ? 0.35 : 1); }
      b.hit += dt; b.steam += dt;
      const ix = ox + (ex - ox) * grow, iz = oz + (ez - oz) * grow;
      if (grow >= 1) {
        if (b.hit > 0.3) { b.hit = 0; fx.explosion(ix + fx.rnd(8), 2, iz + fx.rnd(8), 1.1 + b.n * 0.15); fx.splash(ix, iz, 2.4); fx.addRing(ix, iz, 6, 70, 0.9, b.col); g.flashAt(ix, 8, iz, 2200); }
        for (let j = 0; j < 4; j++) { const u = Math.random(), px = ox + (ex - ox) * u, pz = oz + (ez - oz) * u, py = oy + (ey - oy) * u; fx.nrm.add(px + fx.rnd(R * 2), Math.max(py, 1) * 0.5, pz + fx.rnd(R * 2), fx.rnd(4), 4 + Math.random() * 6, fx.rnd(4), 1.2, R * 1.2, R * 4, [0.95, 0.98, 1, 0.5], [0.9, 0.95, 1, 0], 2, 0.6); }   // water flash-boiling under the ray
        for (let j = 0; j < 3; j++) fx.add.add(ix, 2, iz, fx.rnd(30), 8 + Math.random() * 30, fx.rnd(30), 0.6, 2.5, 0.4, [1, 0.9, 0.6, 1], [b.c3[0], b.c3[1], b.c3[2], 0], 20, 0.2);
        if (Math.hypot(ix - cam.x, iz - cam.z) < 1600 || Math.hypot(ox - cam.x, oz - cam.z) < 1600) fx.shake = Math.max(fx.shake || 0, 0.22 * fade);
      }
      g.flashAt(ox, oy + 2, oz, 900 * fade);
    }
  }
}

/** Body-strike animation state, read by animateShip(): returns {rear, lunge, glow} for time since the attack began. */
export function strikePose(atk, now) {
  if (!atk) return null; const e = now - atk.t0;
  if (atk.kind === 'melee') { // 0-0.45 rear back and rise, 0.45-0.6 slam forward, then recover
    if (e > atk.dur) return null;
    const up = e < 0.45 ? Math.sin(e / 0.45 * Math.PI / 2) : 1 - Math.min(1, (e - 0.45) / 0.15) * 1.0, slam = e >= 0.45 && e < 0.7 ? Math.sin((e - 0.45) / 0.25 * Math.PI) : 0, rec = e > 0.7 ? 1 - Math.min(1, (e - 0.7) / (atk.dur - 0.7)) : 1;
    return { rear: (e < 0.45 ? up : Math.max(0, up)) * rec, lunge: slam, glow: 0.35 * (e < 0.6 ? 1 : 0), slam: e >= 0.45 && e < 0.6 };
  }
  if (e > atk.dur) return null; const c = Math.min(1, e / 0.55), hold = e < 1.7 ? 1 : 1 - (e - 1.7) / (atk.dur - 1.7);
  return { rear: 0.45 * c * hold, lunge: 0, glow: (e < 0.55 ? c : 1) * hold };
}
