// Living reef for the underwater view (cosmetic, client-only, never networked).
//  - coral (branching, brain, table, tube), seagrass, kelp and boulders, seated ON the sea floor via the shared seabed maths
//  - animated life: reef fish (user GLB), sharks (user GLB), sea turtles, octopus, manta rays, jellyfish (procedural)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Models } from './models.js';
import { h21, fbm, vn, shelfAt, floorY } from './seabed.js';

const PAL = [[.95, .36, .58], [.66, .30, .74], [1, .56, .18], [.98, .84, .30], [.18, .78, .78], [.95, .82, .68], [.46, .80, .34], [.90, .22, .26], [.38, .52, .95]];
const GREEN = [[.18, .62, .24], [.36, .74, .28], [.55, .78, .32], [.28, .55, .22]], KELP = [[.48, .50, .14], [.36, .46, .12], [.58, .52, .18]], STONE = [[.42, .44, .45], [.50, .46, .40], [.34, .38, .40], [.55, .52, .48]];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + Math.random() * (b - a);

function prep(g) { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; }
function branching() {
  const parts = [];
  for (let i = 0; i < 8; i++) {
    const h = 0.7 + Math.random() * 0.8, tilt = i === 0 ? 0 : 0.3 + Math.random() * 0.55, az = i * 2.4;
    const g = new THREE.CylinderGeometry(0.05, 0.14, h, 5, 1); g.translate(0, h / 2, 0); g.rotateZ(tilt); g.rotateY(az); parts.push(prep(g));
    if (i) { const h2 = h * 0.55, g2 = new THREE.CylinderGeometry(0.03, 0.08, h2, 4, 1); g2.translate(0, h2 / 2, 0); g2.rotateZ(tilt + 0.7); g2.translate(-0.6 * h * Math.sin(tilt), 0.6 * h * Math.cos(tilt), 0); g2.rotateY(az); parts.push(prep(g2)); }
  }
  return mergeGeometries(parts);
}
function boulder(det, flat, grooves) {
  const g = prep(new THREE.IcosahedronGeometry(1, det)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let k = 1 + (vn(x * 2.2 + 9, z * 2.2 + y * 2) - 0.5) * 0.4; if (grooves) k += 0.045 * Math.sin(x * 15 + Math.sin(z * 9 + y * 5) * 2.2); p.setXYZ(i, x * k, Math.max(y, -0.25) * k * flat, z * k); }
  g.computeVertexNormals(); return g;
}
function table() {
  const top = new THREE.CylinderGeometry(1, 0.78, 0.13, 11, 1); const p = top.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + (vn(p.getX(i) * 2 + 3, p.getZ(i) * 2) - 0.5) * 0.35; p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); } top.translate(0, 0.6, 0);
  const stem = new THREE.CylinderGeometry(0.14, 0.22, 0.6, 6, 1); stem.translate(0, 0.3, 0); return mergeGeometries([prep(top), prep(stem)]);
}
function tubes() {
  const parts = []; for (let i = 0; i < 7; i++) { const h = 0.4 + Math.random() * 0.6, r = 0.09 + Math.random() * 0.05, g = new THREE.CylinderGeometry(r * 1.25, r, h, 7, 1, true); g.translate(Math.cos(i * 2.1) * 0.35 * (i ? 1 : 0), h / 2, Math.sin(i * 2.1) * 0.35 * (i ? 1 : 0)); parts.push(prep(g)); } return mergeGeometries(parts);
}
function weedGeo() {
  const parts = []; for (let i = 0; i < 6; i++) { const g = new THREE.PlaneGeometry(0.16, 1, 1, 4); g.translate(0, 0.5, 0); const p = g.attributes.position; for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) * (1 - p.getY(k) * 0.85)); g.rotateY(i * 1.05); g.translate(Math.cos(i * 2.4) * 0.12, 0, Math.sin(i * 2.4) * 0.12); parts.push(prep(g)); }
  return mergeGeometries(parts);
}
const CAUS_FRAG = `uniform float uTime; uniform float uCaus; varying vec3 vWp;
float cz(vec2 p){ vec2 q = p; float a = 0.; for (int i = 0; i < 3; i++) { q += vec2(sin(q.y * 1.3 + uTime * 0.9), cos(q.x * 1.1 - uTime * 0.7)) * 0.55; a += abs(sin(q.x * 1.6) * sin(q.y * 1.8)); } return pow(1. - clamp(a / 2.2, 0., 1.), 3.); }`;
function anemoneGeo() {
  const parts = []; for (let i = 0; i < 34; i++) { const a = i * 2.4, rr = 0.08 + (i % 5) * 0.06, h = 0.5 + (i % 4) * 0.12, g = new THREE.CylinderGeometry(0.012, 0.045, h, 4, 1); g.translate(0, h / 2, 0); g.rotateZ(0.2 + rr * 1.6); g.rotateY(a); g.translate(Math.cos(a) * rr, 0, Math.sin(a) * rr); parts.push(prep(g)); }
  const base = new THREE.CylinderGeometry(0.34, 0.4, 0.2, 10, 1); base.translate(0, 0.08, 0); parts.push(prep(base)); return mergeGeometries(parts);
}
const lam = (o = {}) => new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, ...o });

export class Reef {
  constructor(uw, q) {
    this.uw = uw; this.q = q; this.group = new THREE.Group(); this.group.name = 'reef'; uw.group.add(this.group);
    this.uTime = { value: 0 }; this.uCaus = { value: 1 }; this.built = null; this.dm = new THREE.Object3D(); this.col = new THREE.Color();
    const k = q >= 2 ? 1 : 0.55; const cap = (n) => Math.round(n * k);
    const mk = (name, geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; m.name = name; m.setColorAt(0, new THREE.Color(1, 1, 1)); this.group.add(m); return m; };
    const coral = () => this.caus(lam({ roughness: 0.7, emissive: 0x20c0d0, emissiveIntensity: 0.02 }));
    this.T = {
      branch: mk('branch', branching(), coral(), cap(1100)), brain: mk('brain', boulder(2, 0.62, true), coral(), cap(800)), table: mk('table', table(), coral(), cap(380)),
      tube: mk('tube', tubes(), this.caus(lam({ side: THREE.DoubleSide, emissive: 0x20c0d0, emissiveIntensity: 0.02 })), cap(500)), stone: mk('stone', boulder(1, 0.7, false), this.caus(lam({ roughness: 1 })), cap(260)),
      anem: mk('anem', anemoneGeo(), this.swayMat(lam({ roughness: 0.6, emissive: 0x401030, emissiveIntensity: 0.25 })), cap(260)),
      grass: mk('grass', weedGeo(), this.swayMat(lam({ side: THREE.DoubleSide, roughness: 0.9 })), cap(2200)), kelp: mk('kelp', weedGeo(), this.swayMat(lam({ side: THREE.DoubleSide, roughness: 0.9 })), cap(160)),
    };
    this.R = q >= 2 ? 150 : 100; this.life = []; this.buildLife();
  }
  caus(m) {
    m.onBeforeCompile = (sh) => { sh.uniforms.uTime = this.uTime; sh.uniforms.uCaus = this.uCaus;
      sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWp = (modelMatrix * (instanceMatrix * vec4(transformed, 1.))).xyz;');
      sh.fragmentShader = CAUS_FRAG + '\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `{ vec3 wn = inverseTransformDirection(normal, viewMatrix); float up = clamp(wn.y * 0.6 + 0.5, 0., 1.); float fade = exp(-length(vViewPosition) * 0.011) * (0.35 + 0.65 * smoothstep(-70., -3., vWp.y));
        gl_FragColor.rgb += vec3(0.55, 0.95, 1.0) * cz(vWp.xz * 0.5 + vWp.y * 0.12) * up * uCaus * fade * 0.9; }
      #include <dithering_fragment>`); };
    return m;
  }
  swayMat(m) {
    m.onBeforeCompile = (sh) => { sh.uniforms.uTime = this.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = vec3(position); float sw = position.y; float ph = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.5;
      transformed.x += sin(uTime * 1.3 + ph + position.y * 2.) * sw * sw * 0.35; transformed.z += cos(uTime * 1.1 + ph * 1.3) * sw * sw * 0.25;`); };
    return m;
  }
  // ---------------------------------------------------------------- static scenery: deterministic per world cell
  rebuild(cx, cz) {
    const isl = this.uw.islU, C = 12, n = Math.ceil(this.R / C), cnt = {}; for (const k in this.T) cnt[k] = 0;
    const put = (type, x, y, z, s, sy, pal, tilt = 0) => {
      const m = this.T[type]; if (cnt[type] >= m.instanceMatrix.count) return; const d = this.dm; d.position.set(x, y - 0.12 * s, z); d.rotation.set(tilt, h21(x * 3.1, z * 1.7) * 6.28, 0); d.scale.set(s, sy, s); d.updateMatrix();
      m.setMatrixAt(cnt[type], d.matrix); const c = pal[Math.floor(h21(x * 1.3, z * 2.9) * pal.length) % pal.length], j = 0.85 + h21(z, x) * 0.3; this.col.setRGB(c[0] * j, c[1] * j, c[2] * j); m.setColorAt(cnt[type], this.col); cnt[type]++;
    };
    const gx0 = Math.floor(cx / C), gz0 = Math.floor(cz / C);
    for (let gx = -n; gx <= n; gx++) for (let gz = -n; gz <= n; gz++) {
      const x0 = (gx0 + gx) * C, z0 = (gz0 + gz) * C;
      for (let k = 0; k < 12; k++) {
        const x = x0 + h21(x0 + k * 3.1, z0 + 1.3) * C, z = z0 + h21(x0 + 2.7, z0 + k * 5.3) * C; if (Math.hypot(x - cx, z - cz) > this.R) continue;
        const sh = shelfAt(x, z, isl); if (sh < 0.06) continue; const y = floorY(x, z, sh); if (y < -80) continue;
        const patch = fbm(x * 0.022 + 3, z * 0.022 + 7), reef = ss(0.33, 0.50, patch) * ss(0.08, 0.45, sh), r = h21(x * 1.7, z * 2.3), r2 = h21(z * 1.1 + 4, x * 0.7);
        if (r < reef * 0.95 && y > -50) {
          const t = r2, s = 2.6 + h21(x, z * 3) * 3.4;
          if (t < 0.36) put('branch', x, y, z, s, s * (0.9 + r2), PAL); else if (t < 0.62) put('brain', x, y, z, s * 0.9, s * 0.9, PAL); else if (t < 0.8) put('table', x, y, z, s * 1.2, s, PAL); else put('tube', x, y, z, s, s, PAL);
        } else if (r2 < 1.3 * (1 - reef * 0.8) * ss(0.1, 0.35, sh) && y > -45) {
          if (y < -11 && patch < 0.42 && h21(x + 9, z) < 0.35) put('kelp', x, y, z, 1.4, 7 + h21(x, z * 2) * 6, KELP); else put('grass', x, y, z, 1.6 + h21(z, x * 2) * 1.4, 1.8 + h21(x * 2, z) * 1.6, GREEN);
        }
        if (reef > 0.3 && h21(x * 1.9 + 2, z * 0.8) < 0.1) put('anem', x, y, z, 2 + h21(x, z) * 2, 2 + h21(z, x) * 2, [[.95, .45, .7], [.7, .5, .95], [.5, .9, .6], [1, .7, .4]]);
        if (h21(x * 0.9 + 5, z * 1.9) < 0.07) { const s = 1.2 + h21(x, z) * 4; put('stone', x, y, z, s, s * 0.8, STONE); }
      }
    }
    for (const k in this.T) { const m = this.T[k]; m.count = cnt[k]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    this.built = { x: cx, z: cz, v: this.uw.islVer };
  }
  spot(cam, d0, d1, reefOnly) {
    let best = null; for (let i = 0; i < 16; i++) { const a = Math.random() * 6.283, d = rnd(d0, d1), x = cam.position.x + Math.cos(a) * d, z = cam.position.z + Math.sin(a) * d, sh = shelfAt(x, z, this.uw.islU); const y = floorY(x, z, sh); best = { x, z, y, sh }; if (!reefOnly || (sh > 0.2 && y > -45)) return best; } return best;
  }
  // ---------------------------------------------------------------- animated life
  buildLife() {
    const q = this.q, hi = q >= 2;
    const glb = (kind, len, n, extra) => { if (!Models.has(kind)) return; for (let i = 0; i < n; i++) {
      const made = Models.make(kind); if (!made) continue; const o = new THREE.Group(), box = new THREE.Box3().setFromObject(made.scene), sz = box.getSize(new THREE.Vector3()), L = Math.max(sz.x, sz.z, 0.001), s = len * rnd(0.85, 1.2) / L;
      made.scene.scale.multiplyScalar(s); o.rotation.order = 'YZX'; o.add(made.scene); o.visible = false; this.group.add(o);
      const mixer = new THREE.AnimationMixer(made.scene); for (const c of made.clips) { const a = mixer.clipAction(c); a.play(); a.time = rnd(0, c.duration); a.timeScale = rnd(0.9, 1.2); }
      this.life.push({ kind, o, mixer, ...extra(), placed: false }); } };
    glb('fish', 1.5, hi ? 30 : 10, () => ({ r: rnd(5, 16), a: rnd(0, 6.28), w: rnd(0.12, 0.3) * (Math.random() < 0.5 ? -1 : 1), hy: rnd(2, 7), reef: true }));
    glb('shark', 8, hi ? 2 : 1, () => ({ r: rnd(70, 110), a: rnd(0, 6.28), w: rnd(0.025, 0.04), hy: 0 }));
    for (let i = 0; i < (hi ? 3 : 1); i++) this.addTurtle();
    for (let i = 0; i < (hi ? 2 : 1); i++) this.addRay();
    for (let i = 0; i < (hi ? 2 : 1); i++) this.addOctopus();
    for (let i = 0; i < (hi ? 6 : 3); i++) this.addJelly();
  }
  addTurtle() {
    const g = new THREE.Group(), mat = (c, o = {}) => lam({ color: c, roughness: 0.55, ...o });
    const shellG = prep(new THREE.SphereGeometry(1, 18, 12)), p = shellG.attributes.position, cl = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), pl = Math.abs(Math.sin(x * 7) * Math.sin(z * 7)), c = y < 0 ? [0.86, 0.78, 0.55] : [0.30 + 0.2 * vn(x * 4, z * 4) - pl * 0.1, 0.34 + 0.14 * vn(z * 3, x * 3) - pl * 0.1, 0.14]; cl[i * 3] = c[0]; cl[i * 3 + 1] = c[1]; cl[i * 3 + 2] = c[2]; p.setXYZ(i, x * 0.6, y * 0.24 * (y > 0 ? 1 : 0.6), z * 0.46); }
    shellG.setAttribute('color', new THREE.BufferAttribute(cl, 3)); shellG.computeVertexNormals(); g.add(new THREE.Mesh(shellG, lam({ vertexColors: true, roughness: 0.5 })));
    const skin = mat(0x8a9a58), head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), skin); head.scale.set(1.5, 1, 1); head.position.set(0.68, 0.03, 0); g.add(head);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.3, 8), skin); neck.rotation.z = Math.PI / 2; neck.position.set(0.52, 0.02, 0); g.add(neck);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), mat(0x050505)); e.position.set(0.78, 0.07, 0.09 * s); g.add(e); }
    const flip = (x, z, len, w) => { const pv = new THREE.Group(), m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), skin); m.scale.set(w, 0.06, len); m.position.z = len * Math.sign(z); pv.add(m); pv.position.set(x, -0.02, Math.sign(z) * 0.3); pv.userData.s = Math.sign(z); g.add(pv); return pv; };
    const fl = [flip(0.35, -1, 0.5, 0.2), flip(0.35, 1, 0.5, 0.2), flip(-0.4, -1, 0.22, 0.14), flip(-0.4, 1, 0.22, 0.14)];
    g.scale.setScalar(2.6); g.visible = false; this.group.add(g); this.life.push({ kind: 'turtle', o: g, fl, r: rnd(25, 55), a: rnd(0, 6.28), w: rnd(0.04, 0.08) * (Math.random() < 0.5 ? -1 : 1), hy: rnd(5, 13), placed: false });
  }
  addRay() {
    const sh = new THREE.Shape(); sh.moveTo(1, 0); sh.lineTo(0.4, 0.7); sh.lineTo(-0.15, 2.5); sh.lineTo(-0.55, 0.8); sh.lineTo(-0.7, 0.2); sh.lineTo(-0.7, 0); sh.lineTo(1, 0);
    const half = new THREE.ShapeGeometry(sh); half.rotateX(-Math.PI / 2); const o = new THREE.Group(), top = lam({ color: 0x141c26, roughness: 0.5 }), bel = lam({ color: 0xe8eef0, roughness: 0.6, side: THREE.BackSide });
    const wings = [];
    for (const s of [1, -1]) { const pv = new THREE.Group(), a = new THREE.Mesh(half, top), b = new THREE.Mesh(half, bel); b.position.y = -0.012; pv.add(a, b); pv.scale.z = s; wings.push(pv); o.add(pv); }
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.05, 2.6, 5), top); tail.rotation.z = Math.PI / 2; tail.position.x = -1.9; o.add(tail);
    o.scale.setScalar(3.4); o.visible = false; this.group.add(o); this.life.push({ kind: 'ray', o, wings, r: rnd(55, 100), a: rnd(0, 6.28), w: rnd(0.03, 0.05), hy: rnd(6, 16), placed: false });
  }
  addOctopus() {
    const o = new THREE.Group(), body = lam({ color: 0xc4552f, roughness: 0.55, emissive: 0x1a0803 }), arms = [];
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), body); head.scale.set(1, 1.3, 1); head.position.y = 1.0; o.add(head);
    const mantle = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 9), body); mantle.position.set(-0.1, 1.55, 0); mantle.scale.set(0.9, 1.25, 0.9); o.add(mantle);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), lam({ color: 0xe8d890 })); e.position.set(0.4, 1.2, 0.26 * s); const pu = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), lam({ color: 0x050505 })); pu.position.set(0.08, 0, 0); e.add(pu); o.add(e); }
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 6.283, root = new THREE.Group(); root.position.set(Math.cos(a) * 0.3, 0.7, Math.sin(a) * 0.3); root.rotation.y = -a; o.add(root); let par = root; const segs = [];
      for (let k = 0; k < 6; k++) { const len = 0.62 - k * 0.04, sg = new THREE.Group(), m = new THREE.Mesh(new THREE.CylinderGeometry(0.12 - k * 0.017, 0.14 - k * 0.017, len, 6, 1), body); m.rotation.z = -Math.PI / 2; m.position.x = len / 2; sg.add(m); if (k) sg.position.x = 0.62 - (k - 1) * 0.04; par.add(sg); par = sg; segs.push(sg); }
      arms.push(segs);
    }
    o.scale.setScalar(2.4); o.visible = false; this.group.add(o); this.life.push({ kind: 'octo', o, arms, placed: false, ph: rnd(0, 6) });
  }
  addJelly() {
    const o = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xe9d6ff, transparent: true, opacity: 0.5, emissive: 0x6a4a9a, emissiveIntensity: 0.5, roughness: 0.3, side: THREE.DoubleSide, depthWrite: false });
    const bell = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8, 0, 6.283, 0, Math.PI / 2), m); o.add(bell);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, t = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.01, 1.8 + (i % 3) * 0.4, 4), m); t.position.set(Math.cos(a) * 0.55, -0.9, Math.sin(a) * 0.55); o.add(t); }
    o.scale.setScalar(rnd(1.4, 2.6)); o.visible = false; this.group.add(o); this.life.push({ kind: 'jelly', o, bell, placed: false, ph: rnd(0, 6) });
  }
  // ---------------------------------------------------------------- per frame
  update(dt, t, cam, day) {
    this.uTime.value = t; const cp = cam.position;
    if (!this.built || this.built.v !== this.uw.islVer || Math.hypot(cp.x - this.built.x, cp.z - this.built.z) > 35) this.rebuild(cp.x, cp.z);
    this.uCaus.value = 0.25 + 0.75 * day; for (const k of ['branch', 'brain', 'table', 'tube']) this.T[k].material.emissiveIntensity = 0.02 + 0.55 * (1 - day);
    for (const c of this.life) {
      const far = c.placed && Math.hypot(c.o.position.x - cp.x, c.o.position.z - cp.z) > (c.kind === 'octo' ? 190 : 260);
      if (!c.placed || far) {
        const sp = this.spot(cam, c.kind === 'shark' ? 40 : 25, c.kind === 'octo' ? 110 : 130, c.kind === 'octo' || c.reef); c.ax = sp.x; c.az = sp.z; c.fy = sp.y; c.placed = true; c.o.visible = true;
        if (c.kind === 'octo') { c.o.position.set(sp.x, Math.max(sp.y, -60), sp.z); }
      }
      c.mixer?.update(dt);
      if (c.kind === 'octo') {
        const dx = cp.x - c.o.position.x, dz = cp.z - c.o.position.z; c.o.rotation.y += (Math.atan2(dx, dz) - Math.PI / 2 - c.o.rotation.y + 0.0) * Math.min(1, dt * 0.3); c.o.position.y = c.fy;
        c.arms.forEach((segs, i) => segs.forEach((sg, k) => { sg.rotation.z = Math.sin(t * 1.4 + i * 0.8 + k * 0.7 + c.ph) * 0.32 - 0.12 * k; sg.rotation.x = Math.cos(t * 1.1 + i * 1.3 + k * 0.5) * 0.18; }));
        c.o.children[0].scale.y = 1.3 + Math.sin(t * 1.8 + c.ph) * 0.04; continue;
      }
      if (c.kind === 'jelly') {
        const k = 1 + 0.18 * Math.sin(t * 2.2 + c.ph); c.bell.scale.set(k, 1.1 - 0.35 * (k - 1) / 0.18 * 0.5, k); const a = t * 0.05 + c.ph; c.o.position.set(c.ax + Math.cos(a) * 8, clamp(c.fy + 9 + Math.sin(t * 0.2 + c.ph) * 5, -70, -4), c.az + Math.sin(a) * 8); continue;
      }
      c.a += c.w * dt; const x = c.ax + Math.cos(c.a) * c.r, z = c.az + Math.sin(c.a) * c.r, sgn = Math.sign(c.w) || 1, vx = -Math.sin(c.a) * sgn, vz = Math.cos(c.a) * sgn, hdg = Math.atan2(vx, -vz);
      const fl = floorY(x, z, shelfAt(x, z, this.uw.islU)); let y;
      if (c.kind === 'shark') y = clamp(cp.y * 0.5 - 14 + Math.sin(t * 0.07 + c.a) * 6, Math.max(fl + 10, -60), -8);
      else if (c.kind === 'turtle' || c.kind === 'ray') y = clamp(Math.max(fl + 6, -4 - c.hy + Math.sin(t * 0.3 + c.a) * 2), -45, -3.5);
      else y = clamp(fl + c.hy + Math.sin(t * 1.3 + c.a * 3) * 0.6, -80, -2);
      c.o.position.set(x, y, z); c.o.rotation.set(0, Math.PI / 2 - hdg, c.kind === 'ray' ? -sgn * 0.12 : Math.sin(t * 0.8 + c.a) * 0.04);
      if (c.kind === 'turtle') c.fl.forEach((f, i) => { f.rotation.x = f.userData.s * Math.sin(t * 1.7 + (i > 1 ? 1 : 0)) * (i > 1 ? 0.25 : 0.7); });
      if (c.kind === 'ray') c.wings.forEach((wg, i) => { wg.rotation.x = (i ? -1 : 1) * Math.sin(t * 1.5 + c.a) * 0.38; });
    }
  }
}
