// Realistic underwater environment, shown only while the camera is below the surface:
//  - the sea surface seen from below (Snell's window: sky + sun disc through a bright circle, mirror-dark outside it)
//  - god rays (sun shafts), drifting marine snow, schools of fish
//  - relief sea floor: sand shelves around islands dropping to dark silt, animated caustic light, rocks
//  - depth-dependent colour absorption (red disappears first, then green) via fog colour/density
import * as THREE from 'three';
import { ISLANDS } from '../../shared/world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const NOISE = `
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ return vn(p)*0.5 + vn(p*2.03)*0.25 + vn(p*4.1)*0.125 + vn(p*8.3)*0.0625; }
float caustic(vec2 p, float t){ vec2 a = p + vec2(t*0.6, t*0.4); float c = 0.; for(int i=0;i<3;i++){ float s = 1.0 + float(i)*0.9; float n = vn(a*s*0.35 + vec2(float(i)*5.1, t*0.25*s)); c += pow(clamp(1.0 - abs(n*2.0 - 1.0), 0., 1.), 6.0) / s; } return c; }`;

export class Underwater {
  constructor(world) {
    this.w = world; this.scene = world.scene; this.U = world.uniforms; const q = world.q;
    this.group = new THREE.Group(); this.group.visible = false; this.group.name = 'underwater'; this.scene.add(this.group);
    this.t = 0; this.fogCol = new THREE.Color(); this.near = ISLANDS.filter((i) => !['berg', 'oil'].includes(i.kind)); this.islU = Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, 1, 0)); this.lastIsl = new THREE.Vector2(1e9, 1e9);
    this.shared = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uSunDir: this.U.uSunDir, uSunCol: this.U.uSunCol, uTop: this.U.uTop, uHor: this.U.uHor, uNight: this.U.uNight, uDay: { value: 1 }, uFogCol: { value: new THREE.Color(0.04, 0.4, 0.5) }, uFogDen: { value: 0.01 }, uDepth: { value: 0 }, uIsl: { value: this.islU } };
    this.buildSurface(); this.buildFloor(); this.buildRays(q); this.buildSnow(q); this.buildFish(q); this.buildRocks(q);
  }
  // ---- the water surface as seen from below
  buildSurface() {
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, uniforms: this.shared,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vW; uniform float uTime, uNight, uDay, uFogDen; uniform vec3 uCam, uSunDir, uSunCol, uTop, uHor, uFogCol; ${NOISE}
        void main(){
          vec3 d = normalize(vW - uCam); vec2 p = vW.xz;
          vec2 n = vec2(fbm(p*0.12 + uTime*0.15) - 0.5, fbm(p*0.12 - uTime*0.12 + 7.) - 0.5) * 0.55 + vec2(vn(p*0.9 + uTime*0.6) - 0.5, vn(p*0.9 - uTime*0.5 + 3.) - 0.5) * 0.18;
          vec3 dd = normalize(d + vec3(n.x, 0., n.y) * 0.9);
          float s = length(dd.xz);                       // sin of the angle from vertical
          float win = 1. - smoothstep(0.66, 0.76, s);    // Snell's window (~48.6 degrees)
          vec3 hor = uHor, top = uTop;
          vec3 skyAtWin = mix(hor, top, clamp(1. - s / 0.76, 0., 1.)) * (0.5 + 0.9 * uDay);
          vec2 hs = uSunDir.xz / 1.33; vec3 su = normalize(vec3(hs.x, sqrt(max(0.05, 1. - dot(hs, hs))), hs.y));
          float sd = max(dot(dd, su), 0.);
          skyAtWin += uSunCol * (pow(sd, 400.) * 6. + pow(sd, 14.) * 0.5) * uDay;
          vec3 mirror = mix(uFogCol * 1.1, uFogCol * 0.35, smoothstep(0.76, 1., s));   // total internal reflection: looks like more deep water
          float ripple = caustic(p * 0.8, uTime * 0.8) * 0.35;
          vec3 col = mix(mirror + ripple * 0.15, skyAtWin + ripple * 0.25, win);
          col = mix(col, uFogCol * (0.75 + 0.25 * uDay), clamp(1. - exp(-uFogDen * length(vW - uCam) * 1.6), 0., 1.));
          col *= 1. - uNight * 0.75;
          gl_FragColor = vec4(col, 0.97);
        }` });
    this.surf = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000, 1, 1).rotateX(Math.PI / 2), m); this.surf.frustumCulled = false; this.surf.renderOrder = 2; this.group.add(this.surf);
  }
  // ---- relief sea floor with caustics
  buildFloor() {
    const g = new THREE.PlaneGeometry(5000, 5000, 150, 150).rotateX(-Math.PI / 2);
    const m = new THREE.ShaderMaterial({ uniforms: this.shared, fog: false, side: THREE.DoubleSide,
      vertexShader: `uniform vec4 uIsl[16]; varying vec3 vW; varying float vShelf; ${NOISE}
        float floorY(vec2 p){ float sh = 0.; for(int i=0;i<16;i++){ vec4 I = uIsl[i]; if (I.z < 1.) continue; float d = length(p - I.xy); sh = max(sh, (1. - smoothstep(I.z * 0.9, I.z * 4.6, d))); }
          return -172. + 138. * sh * (0.8 + 0.2 * fbm(p * 0.02)) + (fbm(p * 0.004) - 0.5) * 34. + (vn(p * 0.05) - 0.5) * 3. - sh * 0.; }
        void main(){ vec4 w = modelMatrix * vec4(position, 1.); w.y = floorY(w.xz); vW = w.xyz;
          float sh = 0.; for(int i=0;i<16;i++){ vec4 I = uIsl[i]; if (I.z < 1.) continue; sh = max(sh, (1. - smoothstep(I.z * 0.9, I.z * 4.6, length(w.xz - I.xy)))); } vShelf = sh;
          gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW; varying float vShelf; uniform float uTime, uNight, uDay, uFogDen; uniform vec3 uCam, uSunDir, uSunCol, uFogCol; ${NOISE}
        void main(){
          vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); if (N.y < 0.) N = -N;
          float depth = max(0., -vW.y);
          vec3 sand = vec3(0.78, 0.70, 0.52), silt = vec3(0.16, 0.20, 0.22), rock = vec3(0.25, 0.27, 0.27);
          vec3 base = mix(silt, sand, smoothstep(0.1, 0.8, vShelf));
          float rip = sin(vW.x * 0.45 + fbm(vW.xz * 0.08) * 9.) * 0.5 + 0.5; base *= 0.88 + 0.18 * rip * smoothstep(0.2, 0.9, vShelf);
          base = mix(base, rock, smoothstep(0.55, 0.9, 1. - N.y) * 0.8);
          base *= 0.75 + 0.5 * fbm(vW.xz * 0.35);
          float light = (0.35 + 0.65 * clamp(dot(N, normalize(vec3(uSunDir.x * 0.4, 1., uSunDir.z * 0.4))), 0., 1.)) * uDay;
          float att = exp(-depth * 0.028);
          float c = caustic(vW.xz * 0.55, uTime) * att * uDay * 1.7;
          vec3 col = base * (light * 0.7 + 0.12) * vec3(0.45, 0.95, 1.0) * att + sand * c * vec3(0.5, 1., 0.95) * 0.55 * step(0.01, vShelf + 0.2);
          col *= 1. - uNight * 0.7;
          float dist = length(vW - uCam); float f = 1. - exp(-uFogDen * uFogDen * dist * dist * 6.); f = max(f, 1. - exp(-uFogDen * dist));
          gl_FragColor = vec4(mix(col, uFogCol, clamp(f, 0., 1.)), 1.);
        }` });
    this.floor = new THREE.Mesh(g, m); this.floor.frustumCulled = false; this.group.add(this.floor);
  }
  // ---- sun shafts
  buildRays(q) {
    const n = q >= 2 ? 22 : 10; this.rays = [];
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { ...this.shared, uI: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vUv; uniform float uTime, uI; uniform vec3 uSunCol; uniform float uDay;
        void main(){ float x = abs(vUv.x - 0.5) * 2.; float edge = pow(clamp(1. - x, 0., 1.), 2.2); float along = pow(clamp(vUv.y, 0., 1.), 1.5); float fl = 0.75 + 0.25 * sin(uTime * 0.9 + vUv.y * 5. + gl_FragCoord.x * 0.0);
          gl_FragColor = vec4(uSunCol * vec3(0.55, 0.95, 1.0) * edge * along * fl * uI * uDay * 0.35, 1.); }` });
    const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, -0.5, 0);
    for (let i = 0; i < n; i++) { const r = new THREE.Mesh(geo, m); r.frustumCulled = false; r.renderOrder = 3; this.group.add(r); this.rays.push({ m: r, a: Math.random() * 6.283, d: 25 + Math.random() * 190, w: 6 + Math.random() * 16, h: 80 + Math.random() * 90, ph: Math.random() * 6.28, sp: 0.02 + Math.random() * 0.05 }); }
    this.rayMat = m;
  }
  buildSnow(q) {
    const n = q >= 2 ? 700 : 260; const pos = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) pos[i] = (Math.random() - 0.5) * 120;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfeee8, size: 0.28, transparent: true, opacity: 0.55, depthWrite: false, sizeAttenuation: true, fog: false })); this.snow.frustumCulled = false; this.group.add(this.snow); this.snowN = n;
  }
  buildFish(q) {
    // fish: stretched body + tail fin merged into one low-poly geometry, instanced for several schools
    const body = new THREE.SphereGeometry(1, 7, 5); body.scale(1.5, 0.5, 0.26); const tail = new THREE.ConeGeometry(0.5, 0.9, 3); tail.rotateZ(Math.PI / 2); tail.translate(-1.75, 0, 0); tail.scale(1, 1, 0.3);
    const pos = [...body.attributes.position.array, ...tail.attributes.position.array]; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    const idx = [...body.index.array, ...[...tail.index.array].map((i) => i + body.attributes.position.count)]; g.setIndex(idx); g.computeVertexNormals();
    this.schools = []; const per = q >= 2 ? 28 : 12, ns = q >= 2 ? 5 : 3; this.fishMat = new THREE.MeshBasicMaterial({ color: 0x9fc4d4 });
    this.fish = new THREE.InstancedMesh(g, this.fishMat, per * ns); this.fish.frustumCulled = false; this.fish.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(this.fish);
    for (let s = 0; s < ns; s++) this.schools.push({ cx: 0, cz: 0, y: -15, a: Math.random() * 6.28, r: 35 + Math.random() * 90, sp: 0.15 + Math.random() * 0.2, per, off: Array.from({ length: per }, () => ({ x: (Math.random() - 0.5) * 9, y: (Math.random() - 0.5) * 4, z: (Math.random() - 0.5) * 9, p: Math.random() * 6.28 })), col: new THREE.Color().setHSL(0.5 + Math.random() * 0.1, 0.3 + Math.random() * 0.3, 0.55 + Math.random() * 0.25), sz: 0.55 + Math.random() * 0.7 });
    this.ns = ns; this.per = per; this.dm = new THREE.Object3D(); this.fish.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(per * ns * 3), 3);
    this.schools.forEach((sc, i) => { for (let k = 0; k < per; k++) this.fish.setColorAt(i * per + k, sc.col); });
  }
  buildRocks(q) {
    const n = q >= 2 ? 140 : 50; const geo = new THREE.IcosahedronGeometry(1, 1); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = 0.75 + Math.random() * 0.5; p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k); } geo.computeVertexNormals();
    this.rocks = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x4a5558, roughness: 1 }), n); this.rocks.frustumCulled = false; this.group.add(this.rocks); this.rockN = n; this.rockCell = new THREE.Vector2(1e9, 1e9);
  }
  floorHeight(x, z) { // CPU mirror of the shader's coarse height (used only to seat rocks near it)
    let sh = 0; for (const i of this.near) { const d = Math.hypot(x - i.x, z - i.z); const t = clamp((i.r * 4.6 - d) / (i.r * 3.7), 0, 1); sh = Math.max(sh, t * t * (3 - 2 * t)); } return -172 + 138 * sh * 0.9;
  }
  // ----------------------------------------------------------------------------- per frame
  update(dt, t, cam, under, lw) {
    this.group.visible = under; if (!under) return;
    const S = this.shared, depth = clamp(-cam.position.y, 0, 200), dk = clamp(depth / 150, 0, 1);
    const day = clamp(this.U.uSunDir.value.y * 1.6 + 0.35, 0.05, 1) * (1 - this.U.uNight.value * 0.8) * (1 - (lw?.storm || 0) * 0.35);
    S.uTime.value = t; S.uCam.value.copy(cam.position); S.uDay.value = day; S.uDepth.value = depth;
    // colour absorption: bright turquoise at the surface -> deep navy; red fades first
    const shallow = this.tmp1 || (this.tmp1 = new THREE.Color(0.05, 0.46, 0.55)), deep = this.tmp2 || (this.tmp2 = new THREE.Color(0.008, 0.045, 0.1));
    this.fogCol.copy(shallow).lerp(deep, Math.pow(dk, 0.6)).multiplyScalar(0.18 + 0.82 * day); S.uFogCol.value.copy(this.fogCol);
    S.uFogDen.value = 0.0085 + dk * 0.011 + (lw?.rain || 0) * 0.002;
    // surface + floor follow the camera
    this.surf.position.set(cam.position.x, 0.02, cam.position.z);
    this.floor.position.set(Math.round(cam.position.x / 33.33) * 33.33, 0, Math.round(cam.position.z / 33.33) * 33.33);
    if (Math.hypot(cam.position.x - this.lastIsl.x, cam.position.z - this.lastIsl.y) > 150) { this.lastIsl.set(cam.position.x, cam.position.z); const l = this.near.map((i) => [Math.hypot(i.x - cam.position.x, i.z - cam.position.z) - i.r, i]).sort((a, b) => a[0] - b[0]).slice(0, 16); this.islU.forEach((v, k) => { const i = l[k]?.[1]; if (i) v.set(i.x, i.z, i.r, 0); else v.set(0, 0, 0, 0); }); }
    // rays hang from the surface, leaning along the sun direction, always facing the camera
    this.rayMat.uniforms.uI.value = 0.55 + 0.45 * (1 - dk) ; const sd = this.U.uSunDir.value; const lx = -sd.x / Math.max(0.35, sd.y) * 0.5, lz = -sd.z / Math.max(0.35, sd.y) * 0.5;
    for (const r of this.rays) { const a = r.a + Math.sin(t * r.sp + r.ph) * 0.15; const x = cam.position.x + Math.cos(a) * r.d, z = cam.position.z + Math.sin(a) * r.d; const h = r.h * (1 - dk * 0.6) + 20;
      r.m.position.set(x, -0.3, z); r.m.rotation.set(0, Math.atan2(cam.position.x - x, cam.position.z - z), 0); r.m.scale.set(r.w * (0.8 + 0.3 * Math.sin(t * 0.5 + r.ph)), h, 1); }
    // marine snow drifts around the camera
    const p = this.snow.geometry.attributes.position.array; for (let i = 0; i < this.snowN; i++) { const k = i * 3; p[k + 1] += dt * (0.12 + (i % 7) * 0.02); p[k] += Math.sin(t * 0.3 + i) * dt * 0.05; if (p[k + 1] > 60) p[k + 1] -= 120; } this.snow.geometry.attributes.position.needsUpdate = true;
    this.snow.position.set(cam.position.x, cam.position.y, cam.position.z); this.snow.material.opacity = 0.2 + 0.4 * day; this.snow.material.color.copy(this.fogCol).lerp(new THREE.Color(1, 1, 1), 0.6);
    // fish schools
    this.fishMat.color.copy(this.fogCol).lerp(new THREE.Color(0.8, 0.9, 0.95), 0.25 + 0.5 * day);
    const dm = this.dm; this.schools.forEach((sc, si) => {
      sc.a += sc.sp * dt * 0.5; const tx = cam.position.x + Math.cos(sc.a + si * 1.3) * sc.r, tz = cam.position.z + Math.sin(sc.a + si * 1.3) * sc.r; sc.cx += (tx - sc.cx) * Math.min(1, dt * 0.4) + (sc.cx === 0 ? tx : 0); sc.cz += (tz - sc.cz) * Math.min(1, dt * 0.4) + (sc.cz === 0 ? tz : 0);
      const hy = Math.max(this.floorHeight(sc.cx, sc.cz) + 6, -90), cy = Math.min(-6, Math.max(hy, cam.position.y + Math.sin(t * 0.1 + si) * 12 - 6)); sc.y += (cy - sc.y) * Math.min(1, dt * 0.3);
      const hdg = Math.atan2(tz - sc.cz, tx - sc.cx);
      for (let k = 0; k < sc.per; k++) { const o = sc.off[k]; const wob = Math.sin(t * 2 + o.p); dm.position.set(sc.cx + o.x + Math.cos(t * 0.6 + o.p) * 1.2, sc.y + o.y + Math.sin(t * 0.7 + o.p) * 0.8, sc.cz + o.z + Math.sin(t * 0.6 + o.p) * 1.2); dm.rotation.set(0, -hdg + wob * 0.18, wob * 0.05); dm.scale.setScalar(sc.sz); dm.updateMatrix(); this.fish.setMatrixAt(si * sc.per + k, dm.matrix); }
    }); this.fish.instanceMatrix.needsUpdate = true;
    // rocks: deterministic scatter by cell, re-seated when the camera moves
    if (Math.hypot(cam.position.x - this.rockCell.x, cam.position.z - this.rockCell.y) > 120) {
      this.rockCell.set(cam.position.x, cam.position.z); const dm2 = this.dm; for (let i = 0; i < this.rockN; i++) { const a = (i * 2.399) % 6.283, d = 30 + ((i * 97) % 300); const x = cam.position.x + Math.cos(a) * d, z = cam.position.z + Math.sin(a) * d; const s = 1.5 + ((i * 53) % 90) / 10; dm2.position.set(x, this.floorHeight(x, z) + s * 0.1, z); dm2.rotation.set(i, i * 2, 0); dm2.scale.set(s, s * (0.6 + (i % 5) * 0.12), s); dm2.updateMatrix(); this.rocks.setMatrixAt(i, dm2.matrix); } this.rocks.instanceMatrix.needsUpdate = true;
    }
    return { fogCol: this.fogCol, den: S.uFogDen.value, dk, day };
  }
}
