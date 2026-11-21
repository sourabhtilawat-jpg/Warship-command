// Living sky: drifting volumetric-looking cloud banks and flocks of gulls that circle islands and follow ships. Purely cosmetic, client-only.
import * as THREE from 'three';

const rnd = (a, b) => a + Math.random() * (b - a);
function softTex(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  if (kind === 'cloud') { // lumpy cumulus puff: several overlapping soft discs, lit from above
    for (let i = 0; i < 9; i++) { const x = 30 + Math.random() * 68, y = 44 + Math.random() * 40, r = 22 + Math.random() * 26; const gr = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.6, 'rgba(235,240,248,0.5)'); gr.addColorStop(1, 'rgba(200,210,225,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
    const sh = g.createLinearGradient(0, 40, 0, 110); sh.addColorStop(0, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(120,135,160,0.35)'); g.globalCompositeOperation = 'source-atop'; g.fillStyle = sh; g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class SkyLife {
  constructor(scene, q = 2) {
    this.scene = scene; this.q = q; this.t = 0;
    const nClouds = [7, 14, 26, 40][q] ?? 20, nFlocks = [1, 2, 3, 5][q] ?? 3;
    this.clouds = new THREE.Group(); this.clouds.frustumCulled = false; scene.add(this.clouds); this.cl = [];
    const texes = [softTex('cloud'), softTex('cloud'), softTex('cloud')];
    for (let i = 0; i < nClouds; i++) {
      const bank = new THREE.Group(); const R = rnd(2500, 11000), a = Math.random() * 6.283, h = rnd(550, 1100);
      for (let k = 0; k < 5; k++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: texes[k % 3], transparent: true, depthWrite: false, fog: false, opacity: 0.0 })); const s = rnd(500, 1100); sp.scale.set(s * 1.5, s * 0.7, 1); sp.position.set(rnd(-700, 700), rnd(-60, 90), rnd(-500, 500)); sp.material.rotation = rnd(-0.1, 0.1); bank.add(sp); }
      bank.userData = { R, a, h, drift: rnd(0.6, 1.4), off: Math.random() * 6.283 }; this.clouds.add(bank); this.cl.push(bank);
    }
    // gulls: two angled wing planes that flap; one shared geometry/material for the whole sky
    const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.5, 2.6, 0.15, 0, 0, 0, -0.5, 0, 0, 0.5, 2.6, -0.1, -0.1, 0, 0, -0.5], 3)); wing.computeVertexNormals();
    const body = new THREE.ConeGeometry(0.28, 1.5, 5).rotateX(Math.PI / 2);
    this.birdMat = new THREE.MeshBasicMaterial({ color: 0xf4f6f8, side: THREE.DoubleSide, fog: true }); const tipMat = new THREE.MeshBasicMaterial({ color: 0x202428 });
    this.flocks = [];
    for (let f = 0; f < nFlocks; f++) {
      const g = new THREE.Group(), birds = [];
      for (let i = 0; i < 5 + Math.floor(Math.random() * 4); i++) {
        const b = new THREE.Group(); const l = new THREE.Mesh(wing, this.birdMat), r = new THREE.Mesh(wing, this.birdMat); r.scale.x = -1; b.add(l, r, new THREE.Mesh(body, this.birdMat)); const tip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.3), tipMat); tip.position.set(2.5, 0.12, 0); b.add(tip); b.scale.setScalar(2.2);
        b.userData = { l, r, ph: Math.random() * 6.28, dx: rnd(-26, 26), dz: rnd(-26, 26), dy: rnd(-8, 8), sp: rnd(0.9, 1.15) }; g.add(b); birds.push(b);
      }
      g.userData = { birds, a: Math.random() * 6.28, R: rnd(160, 420), h: rnd(35, 95), w: rnd(0.12, 0.22) * (Math.random() < 0.5 ? -1 : 1), anchor: null, ax: 0, az: 0 }; g.visible = false; scene.add(g); this.flocks.push(g);
    }
  }
  /** env: { day 0..1, night 0..1, storm 0..1, wind {x,z}, tint THREE.Color, islands: [{x,z,r}] } */
  update(dt, t, cam, env) {
    this.t = t; const vis = Math.max(0, 1 - env.storm * 0.8), dayK = Math.max(0.15, env.day);
    const wx = env.wind?.x ?? 1, wz = env.wind?.z ?? 0;
    for (const b of this.cl) {
      const u = b.userData; u.a += dt * 0.00003 * u.drift * (1 + env.storm * 2);                              // slow drift around the camera
      b.position.set(cam.position.x + Math.cos(u.a + u.off) * u.R + wx * 0, u.h * (1 - env.storm * 0.35), cam.position.z + Math.sin(u.a + u.off) * u.R);
      const o = (0.42 + env.storm * 0.4) * Math.min(1, 0.25 + dayK * 0.9) * (0.35 + 0.65 * (1 - env.night * 0.7)); const grey = 1 - env.storm * 0.55;
      for (const sp of b.children) { sp.material.opacity = Math.min(0.85, o); sp.material.color.setRGB(grey * (0.55 + 0.45 * dayK), grey * (0.58 + 0.42 * dayK), grey * (0.66 + 0.34 * dayK)); if (env.tint) sp.material.color.multiply(env.tint); }
    }
    const show = env.night < 0.6 && env.storm < 0.55 && cam.position.y < 400;
    this.birdMat.color.setScalar(0.55 + 0.45 * dayK);
    for (const g of this.flocks) {
      g.visible = show; if (!show) continue; const u = g.userData;
      if (!u.anchor || Math.hypot(cam.position.x - u.ax, cam.position.z - u.az) > 1800) { // pick a new roost: a nearby island, or the camera's own ship
        const near = (env.islands || []).filter((i) => Math.hypot(i.x - cam.position.x, i.z - cam.position.z) < 3000); const isl = near.length && Math.random() < 0.65 ? near[Math.floor(Math.random() * near.length)] : null;
        u.anchor = isl || { x: cam.position.x, z: cam.position.z, r: 60 }; u.ax = u.anchor.x; u.az = u.anchor.z; u.follow = !isl; u.a = Math.random() * 6.28;
      }
      if (u.follow) { u.ax = cam.position.x + Math.sin(this.t * 0.02) * 40; u.az = cam.position.z; }
      u.a += dt * u.w; const R = u.R + (u.anchor.r || 0) * 0.5, cx = u.ax + Math.cos(u.a) * R, cz = u.az + Math.sin(u.a) * R, hd = Math.atan2(-Math.sin(u.a) * Math.sign(u.w), Math.cos(u.a) * Math.sign(u.w));
      g.position.set(cx, u.h + Math.sin(this.t * 0.3 + u.R) * 8, cz); g.rotation.y = -hd + Math.PI / 2 * 0 + (u.w < 0 ? Math.PI : 0) - Math.PI / 2;
      for (const b of u.birds) { const d = b.userData, f = Math.sin(this.t * 7.5 * d.sp + d.ph); d.l.rotation.z = 0.5 * f + 0.1; d.r.rotation.z = -(0.5 * f + 0.1); b.position.set(d.dx, d.dy + 0.9 * Math.sin(this.t * 2 + d.ph), d.dz); b.rotation.z = 0.12 * Math.sin(this.t * 1.3 + d.ph); }
    }
  }
}
