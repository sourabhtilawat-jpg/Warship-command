// GPU-friendly particle system (ring-buffer pools). Two layers: additive (fire/flash/sparks) and normal (smoke/splash/debris).
import * as THREE from 'three';

function softTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}
const VS = `attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale;
void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*scale/ -mv.z; gl_Position=projectionMatrix*mv; }`;
const FS = `uniform sampler2D map; varying vec4 vC; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC.rgb,vC.a*t.a); if(gl_FragColor.a<0.01) discard; }`;

class Layer {
  constructor(scene, cap, additive, tex) {
    this.cap = cap; this.n = 0; this.head = 0;
    this.pos = new Float32Array(cap * 3); this.vel = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.size = new Float32Array(cap);
    this.life = new Float32Array(cap); this.max = new Float32Array(cap); this.s0 = new Float32Array(cap); this.s1 = new Float32Array(cap);
    this.c0 = new Float32Array(cap * 4); this.c1 = new Float32Array(cap * 4); this.grav = new Float32Array(cap); this.drag = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage); this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage); this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('color', this.aCol); g.setAttribute('size', this.aSize);
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { map: { value: tex }, scale: { value: 600 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = additive ? 11 : 10; scene.add(this.pts);
    this.life.fill(0);
  }
  add(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, grav = 0, drag = 0) {
    const i = this.head; this.head = (this.head + 1) % this.cap;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1; for (let k = 0; k < 4; k++) { this.c0[i * 4 + k] = c0[k]; this.c1[i * 4 + k] = c1[k]; }
    this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    const N = this.cap;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      this.life[i] -= dt; const f = 1 - Math.max(0, this.life[i]) / this.max[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[i * 3] *= d; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * d - this.grav[i] * dt; this.vel[i * 3 + 2] *= d;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * f;
      for (let k = 0; k < 4; k++) this.col[i * 4 + k] = this.c0[i * 4 + k] + (this.c1[i * 4 + k] - this.c0[i * 4 + k]) * f;
    }
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = true;
  }
}

export class FX {
  constructor(scene, quality = 1) {
    const tex = softTex(); const cap = Math.round(2500 * quality);
    this.add = new Layer(scene, cap, true, tex); this.nrm = new Layer(scene, cap, false, tex); this.q = quality; this.scene = scene;
    this.rings = []; this.shake = 0; this.flashes = [];
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 48); this.ringGeo.rotateX(-Math.PI / 2);
  }
  setScale(h) { this.add.mat.uniforms.scale.value = this.nrm.mat.uniforms.scale.value = h * 0.9; }
  rnd(a) { return (Math.random() - 0.5) * 2 * a; }
  explosion(x, y, z, size = 1, air = false) {
    const q = this.q, n = (k) => Math.max(1, Math.round(k * q));
    this.add.add(x, y, z, 0, 0, 0, 0.18, 14 * size, 36 * size, [1, 0.95, 0.7, 1], [1, 0.5, 0.1, 0], 0, 0);
    for (let i = 0; i < n(14 * size); i++) this.add.add(x, y, z, this.rnd(14 * size), 4 + Math.random() * 14 * size, this.rnd(14 * size), 0.5 + Math.random() * 0.6, 5 * size, 10 * size, [1, 0.75, 0.25, 1], [0.8, 0.15, 0.02, 0], 6, 1.2);
    for (let i = 0; i < n(10 * size); i++) this.nrm.add(x + this.rnd(2), y + 1, z + this.rnd(2), this.rnd(5 * size), 3 + Math.random() * 6 * size, this.rnd(5 * size), 2.5 + Math.random() * 2.5, 5 * size, 18 * size, [0.18, 0.17, 0.16, 0.7], [0.05, 0.05, 0.05, 0], -1.5, 0.5);
    for (let i = 0; i < n(12 * size); i++) this.add.add(x, y, z, this.rnd(40 * size), Math.random() * 35 * size, this.rnd(40 * size), 0.4 + Math.random() * 0.4, 1.2, 0.3, [1, 0.9, 0.5, 1], [1, 0.3, 0, 0], 25, 0.2); // sparks
    if (!air && y < 6) { this.addRing(x, z, 6 * size, 40 * size, 0.9, 0xffffff); if (size >= 1.2) this.addRing(x, z, 3 * size, 70 * size, 1.5, 0xffd9a0); }
    if (size >= 1.2) for (let i = 0; i < n(18 * size); i++) this.nrm.add(x + this.rnd(4 * size), y + i * 1.6 * size, z + this.rnd(4 * size), this.rnd(3 * size), 14 + Math.random() * 14 * size, this.rnd(3 * size), 3.5 + Math.random() * 3, 4 * size, 22 * size, [0.22, 0.2, 0.18, 0.75], [0.07, 0.07, 0.07, 0], -0.6, 0.4); // rising black smoke column
    if (size >= 1.2) { // fireball: huge slow additive blobs rolling upward, then a dark smoke dome (reads as a real blast, blooms on High/Ultra)
      for (let i = 0; i < n(5 * size); i++) { const a = Math.random() * 6.28, r = Math.random() * 3 * size; this.add.add(x + Math.cos(a) * r, y + 1 + Math.random() * 3 * size, z + Math.sin(a) * r, this.rnd(6 * size), 6 + Math.random() * 10 * size, this.rnd(6 * size), 0.9 + Math.random() * 0.9, 10 * size, 26 * size, [1, 0.8, 0.35, 0.95], [0.85, 0.2, 0.03, 0], 0, 0.6); }
      for (let i = 0; i < n(4 * size); i++) this.nrm.add(x + this.rnd(3 * size), y + 4 * size, z + this.rnd(3 * size), this.rnd(8 * size), 8 + Math.random() * 10 * size, this.rnd(8 * size), 4 + Math.random() * 3, 14 * size, 40 * size, [0.1, 0.09, 0.09, 0.85], [0.22, 0.22, 0.24, 0], 0, 0.35);
    }
    this.shakeAt(x, y, z, size);
  }
  splash(x, z, size = 1) {
    const n = Math.max(1, Math.round(16 * size * this.q));
    for (let i = 0; i < n; i++) this.nrm.add(x + this.rnd(1.5), 0.5, z + this.rnd(1.5), this.rnd(3 * size), 10 + Math.random() * 14 * size, this.rnd(3 * size), 1.1 + Math.random() * 0.8, 2.2 * size, 5 * size, [0.95, 0.98, 1, 0.8], [0.9, 0.95, 1, 0], 22, 0.3);
    this.addRing(x, z, 2 * size, 18 * size, 1.4, 0xcfe9ff);
  }
  addRing(x, z, r0, r1, life, color) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
    m.position.set(x, 0.4, z); m.scale.setScalar(r0); m.userData = { t: 0, life, r0, r1 }; this.scene.add(m); this.rings.push(m);
  }
  muzzle(x, y, z, dx, dz, size = 1) {
    this.add.add(x + dx * 3, y, z + dz * 3, dx * 4, 0, dz * 4, 0.09, 4 * size, 9 * size, [1, 0.9, 0.6, 1], [1, 0.5, 0.1, 0]);
    for (let i = 0; i < Math.max(1, Math.round(4 * this.q)); i++) this.nrm.add(x + dx * 3, y, z + dz * 3, dx * (10 + Math.random() * 20) + this.rnd(2), 2 + Math.random() * 3, dz * (10 + Math.random() * 20) + this.rnd(2), 1.3, 1.5 * size, 7 * size, [0.7, 0.7, 0.7, 0.45], [0.5, 0.5, 0.5, 0], -0.5, 1.2);
  }
  smokeTrail(x, y, z, size = 1) { this.nrm.add(x, y, z, this.rnd(.5), this.rnd(.5), this.rnd(.5), 1.6, 0.9 * size, 3.5 * size, [0.9, 0.9, 0.92, 0.55], [0.6, 0.6, 0.6, 0], 0, 1); this.add.add(x, y, z, 0, 0, 0, 0.12, 1.4 * size, 0.4, [1, 0.8, 0.4, 1], [1, 0.4, 0.1, 0]); }
  // missile / rocket launch: blinding flash, backblast jets, a rolling white smoke cloud on deck and a rising exhaust plume
  missileLaunch(x, y, z, hdg, size = 1) {
    const fx = Math.sin(hdg), fz = -Math.cos(hdg), q = this.q;
    this.add.add(x, y + 2, z, 0, 3, 0, 0.18, 6 * size, 22 * size, [1, 0.95, 0.75, 1], [1, 0.55, 0.15, 0]);                                  // flash
    for (let i = 0; i < Math.max(3, Math.round(10 * q)); i++) { const sp = 18 + Math.random() * 26; this.add.add(x - fx * 3, y + 1, z - fz * 3, -fx * sp + this.rnd(5), 2 + Math.random() * 5, -fz * sp + this.rnd(5), 0.28 + Math.random() * 0.2, 2.6 * size, 0.6, [1, 0.85, 0.4, 1], [1, 0.25, 0, 0]); } // backblast jets
    for (let i = 0; i < Math.max(4, Math.round(16 * q)); i++) { const a = Math.random() * 6.28, sp = 5 + Math.random() * 14; this.nrm.add(x + this.rnd(2), y, z + this.rnd(2), Math.cos(a) * sp - fx * 6, 1 + Math.random() * 5, Math.sin(a) * sp - fz * 6, 2.6 + Math.random() * 1.6, 3 * size, 15 * size, [0.95, 0.95, 0.97, 0.7], [0.75, 0.75, 0.78, 0], 0, 1.1); } // deck smoke
    for (let i = 0; i < Math.max(3, Math.round(12 * q)); i++) this.nrm.add(x + this.rnd(1), y + i * 2.2, z + this.rnd(1), this.rnd(2), 16 + Math.random() * 10, this.rnd(2), 2.2 + Math.random(), 2 * size, 9 * size, [0.9, 0.9, 0.92, 0.6], [0.55, 0.55, 0.58, 0], 0, 0.7); // rising plume
  }
  bubble(x, y, z) { this.nrm.add(x, y, z, this.rnd(.3), 1.5, this.rnd(.3), 1.4, 0.12, 0.3, [0.85, 1, 1, 0.45], [0.8, 0.95, 1, 0]); }
  fire(x, y, z, size = 1) { this.add.add(x + this.rnd(size * 3), y, z + this.rnd(size * 3), this.rnd(1), 3 + Math.random() * 4, this.rnd(1), 0.7 + Math.random() * 0.4, 2.5 * size, 5 * size, [1, 0.6, 0.15, 0.9], [0.8, 0.1, 0, 0], -2, 0.6); this.nrm.add(x + this.rnd(size * 3), y + 3, z + this.rnd(size * 3), this.rnd(1.5), 5, this.rnd(1.5), 3.2, 3 * size, 12 * size, [0.12, 0.12, 0.12, 0.65], [0.03, 0.03, 0.03, 0], -1, 0.3); }
  spray(x, y, z, vx, vz) { this.nrm.add(x, y, z, vx * 0.25 + this.rnd(2), 3 + Math.random() * 4, vz * 0.25 + this.rnd(2), 0.9, 1.1, 2.6, [0.95, 0.98, 1, 0.55], [0.95, 0.98, 1, 0], 9, 0.8); }
  debris(x, y, z, n = 8, size = 1) { for (let i = 0; i < Math.round(n * this.q); i++) this.nrm.add(x, y, z, this.rnd(25 * size), 10 + Math.random() * 25 * size, this.rnd(25 * size), 1.6 + Math.random(), 1.1, 0.8, [0.1, 0.1, 0.1, 1], [0.08, 0.08, 0.08, 0], 30, 0.1); }
  shakeAt(x, y, z, size) { this.pendingShake = this.pendingShake || []; this.pendingShake.push([x, y, z, size]); }
  update(dt, camPos) {
    this.add.update(dt); this.nrm.update(dt);
    for (let i = this.rings.length - 1; i >= 0; i--) { const m = this.rings[i], u = m.userData; u.t += dt; const f = u.t / u.life; if (f >= 1) { this.scene.remove(m); m.material.dispose(); this.rings.splice(i, 1); continue; } m.scale.setScalar(u.r0 + (u.r1 - u.r0) * f); m.material.opacity = 0.7 * (1 - f); }
    if (this.pendingShake) { for (const [x, y, z, s] of this.pendingShake) { const d = Math.hypot(camPos.x - x, camPos.y - y, camPos.z - z); this.shake = Math.max(this.shake, Math.min(1.6, (s * 90) / (d + 40))); } this.pendingShake = null; }
    this.shake = Math.max(0, this.shake - dt * 2.2);
  }
}
