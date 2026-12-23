// Scene environment: sky dome (day/night, clouds, stars), ocean shader (waves identical to shared/world.js),
// islands + structures, rain, lightning, fog, underwater mode, seafloor ruins.
import { SkyLife } from './skylife.js';
import { Underwater } from './underwater.js';
import * as THREE from 'three';
import { Models } from './models.js';
import { Perf } from './perf.js';
import { Marine } from './marine.js';
import { SUB_UNI } from './submerge.js';
import { ISLANDS, REGIONS, WORLD, waveParams, localWeather, nightFactor, tideLevel, WAYPOINTS } from '../../shared/world.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
function vnoise(x, y, s) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); return lerp(lerp(hash(xi, yi, s), hash(xi + 1, yi, s), u), lerp(hash(xi, yi + 1, s), hash(xi + 1, yi + 1, s), u), v); }
function fbm(x, y, s) { let a = 0.5, f = 1, sum = 0; for (let i = 0; i < 5; i++) { sum += a * vnoise(x * f, y * f, s); f *= 2; a *= 0.5; } return sum; }

const SKY_FN = `
vec3 skyCol(vec3 d, vec3 top, vec3 hor, vec3 sunDir, vec3 sunCol, float night){
  float h = clamp(d.y, 0., 1.);
  vec3 c = mix(hor, top, pow(h, 0.45));
  float sd = max(dot(d, sunDir), 0.);
  c += sunCol * (pow(sd, 6.) * 0.25 + pow(sd, 400.) * 3.0) * (1. - night * 0.9);
  c += sunCol * pow(sd, 2.) * 0.12 * (1. - smoothstep(0.0, 0.5, h)) * (1. - night);
  return c;
}`;

// user-supplied high-detail harbour scenes (Z-up, vertex-coloured, 130 x 130 m footprint), one per naval/port island
const HARBOUR = { spawn: 'harbour_carrier', fort: 'harbour_hq', port: 'harbour_cargo', drydock: 'harbour_yard', frost: 'harbour_sub' };
export class World {
  constructor(renderer, quality = 2) {
    this.r = renderer; this.q = quality; this.scene = new THREE.Scene(); this.t = 0;
    this.sunDir = new THREE.Vector3(0, 1, 0); this.flash = 0; this.bolt = null; this.underwater = false;
    this.uniforms = {
      uTime: { value: 0 }, uCenter: { value: new THREE.Vector3() }, uCam: { value: new THREE.Vector3() }, uW: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] }, uS: { value: [9.5, 7, 5, 3.5] },
      uSunDir: { value: this.sunDir }, uSunCol: { value: new THREE.Color(1, 0.95, 0.85) }, uTop: { value: new THREE.Color(0.2, 0.45, 0.85) }, uHor: { value: new THREE.Color(0.62, 0.78, 0.92) },
      uFogCol: { value: new THREE.Color(0.6, 0.72, 0.85) }, uIslO: { value: Array.from({ length: 12 }, () => new THREE.Vector4(0, 0, 0, 0)) }, uFogDen: { value: 0.00035 }, uNight: { value: 0 }, uFoam: { value: 0.3 }, uFlash: { value: 0 }, uAmp: { value: 1 }, uTide: { value: 0 }, uCold: { value: 0 }, uRg: { value: new THREE.Vector4(0, 0, 1, 0) }, uRg2: { value: new THREE.Vector3(-1e6, 0, 700) }, uStorm: { value: 0 }, uCloud: { value: 0.3 }, uWind: { value: new THREE.Vector2(1, 0) },
    };
    this.buildSky(); this.buildOcean(); this.buildLights(); this.buildIslands(); this.buildGlbScenery(); this.marine = Perf.on ? null : new Marine(this, this.q); this.buildRain(); this.buildFloes(); this.buildSeafloor(); this.uw = new Underwater(this); this.floor.visible = false; if (!Perf.on) this.buildAurora(); this.buildBorder();
    this.scene.fog = new THREE.FogExp2(0x9fb8cc, 0.00035);
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envT = 0;
  }
  // ----------------------------------------------------------------------- sky
  buildSky() {
    const U = this.uniforms;
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { uTime: U.uTime, uTop: U.uTop, uHor: U.uHor, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uNight: U.uNight, uFlash: U.uFlash, uStorm: U.uStorm, uCloud: U.uCloud, uWind: U.uWind, uFogCol: U.uFogCol },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
      fragmentShader: `varying vec3 vD; uniform float uTime,uNight,uFlash,uStorm,uCloud; uniform vec3 uTop,uHor,uSunDir,uSunCol,uFogCol; uniform vec2 uWind;
      ${SKY_FN}
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p*=2.03; a*=.5; } return s; }
      void main(){
        vec3 d = normalize(vD);
        vec3 c = skyCol(d, uTop, uHor, uSunDir, uSunCol, uNight);
        // stars + moon
        if (uNight > 0.05 && d.y > 0.) { vec2 sp = d.xz / (d.y + 0.3) * 60.; vec2 si = floor(sp), sf = fract(sp) - 0.5; float sb = h21(si + 3.); vec2 so = (vec2(h21(si + 7.), h21(si + 11.)) - 0.5) * 0.7; float s = step(0.9, h21(si)) * smoothstep(0.05 + 0.07 * sb * sb, 0.0, length(sf - so)) * smoothstep(0., 0.3, d.y); c += mix(vec3(1., 0.86, 0.7), vec3(0.75, 0.87, 1.), h21(si + 5.)) * s * uNight * (0.35 + 1.5 * sb * sb);
          vec3 md = -uSunDir; float m = smoothstep(0.9988, 0.9993, dot(d, md)); c += vec3(0.85,0.9,1.0) * m * uNight; c += vec3(0.2,0.25,0.4) * pow(max(dot(d, md),0.), 60.) * uNight * 0.4; }
        // clouds
        if (d.y > 0.0) {
          vec2 uv = d.xz / (d.y + 0.12) * 1.4 + uWind * uTime * 0.004;
          float n = fbm(uv) * 0.75 + fbm(uv * 2.7 + 7.) * 0.25;
          float cov = 1.0 - uCloud; float cl = smoothstep(cov, cov + 0.28, n) * smoothstep(0.0, 0.22, d.y);
          vec3 lit = mix(vec3(1.0), uSunCol, 0.35) * (0.55 + 0.45 * clamp(uSunDir.y + 0.4, 0., 1.));
          vec3 cc = mix(lit, vec3(0.18, 0.19, 0.22), uStorm * 0.85);
          cc = mix(cc, uHor * 0.5, 0.25) * (1. - uNight * 0.88);
          cc += vec3(0.7,0.75,1.0) * uFlash;
          c = mix(c, cc, cl * 0.95);
        }
        c = mix(c, uFogCol, smoothstep(0.12, 0.0, d.y) * 0.85);
        c += vec3(0.55, 0.6, 0.8) * uFlash * 0.4;
        gl_FragColor = vec4(c, 1.);
      }`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(6000, 32, 16), mat); this.sky.renderOrder = -10; this.sky.frustumCulled = false; this.scene.add(this.sky);
    // env scene for PBR reflections
    this.envScene = new THREE.Scene(); this.envSky = new THREE.Mesh(this.sky.geometry, mat); this.envScene.add(this.envSky);
  }
  // ----------------------------------------------------------------------- ocean
  buildOcean() {
    const seg = this.q >= 2 ? 200 : this.q === 1 ? 140 : 90, rings = this.q >= 2 ? 120 : this.q === 1 ? 90 : 60, R0 = 3, R1 = 7000, g = Math.pow(R1 / R0, 1 / rings);
    const pos = [], idx = [];
    for (let i = 0; i <= rings; i++) { const r = i === 0 ? 0.001 : R0 * Math.pow(g, i); for (let j = 0; j < seg; j++) { const a = (j / seg) * Math.PI * 2; pos.push(Math.cos(a) * r, 0, Math.sin(a) * r); } }
    for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = (i + 1) * seg + j, d = (i + 1) * seg + (j + 1) % seg; idx.push(a, c, b, b, c, d); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    const U = this.uniforms;
    this.oceanMat = new THREE.ShaderMaterial({
      uniforms: U, transparent: true, side: THREE.DoubleSide, depthWrite: true,
      vertexShader: `uniform float uTime; uniform vec3 uCenter; uniform vec4 uW[4]; uniform float uS[4]; uniform float uAmp; uniform float uTide; uniform vec4 uRg; uniform vec3 uRg2;
        varying vec3 vWorld; varying vec3 vN; varying float vH;
        void main(){ vec3 w = vec3(position.x + uCenter.x, 0., position.z + uCenter.z); float h = 0.; vec2 g = vec2(0.);
          for(int i=0;i<4;i++){ float ph = uW[i].z * (dot(w.xz, uW[i].xy) - uS[i] * uTime); h += uW[i].w * sin(ph); g += uW[i].w * uW[i].z * cos(ph) * uW[i].xy; }
          if (uRg2.y > 0.01) { vec2 rp = w.xz - uRg.xy; float pr = dot(rp, uRg.zw), lt = dot(rp, vec2(-uRg.w, uRg.z)); float e = (pr - uRg2.x) / 60.; float l = lt / uRg2.z; float rg = uRg2.y * exp(-e * e - l * l * l * l); h += rg; g += rg * (-2. * e / 60.) * uRg.zw; }
          w.y = h + uTide; vN = normalize(vec3(-g.x, 1., -g.y)); vWorld = w; vH = h; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `varying vec3 vWorld; varying vec3 vN; varying float vH; uniform float uTime,uNight,uFoam,uFlash,uFogDen,uAmp,uCold; uniform vec3 uCam,uSunDir,uSunCol,uTop,uHor,uFogCol; uniform vec4 uIslO[12];
        ${SKY_FN}
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
        float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }
        void main(){
          vec3 V = uCam - vWorld; float dist = length(V); V /= dist;
          vec3 N = normalize(vN); vec2 p = vWorld.xz;
          float lod = 1. / (1. + dist * 0.012);
          N.xz += lod * 0.09 * vec2(vn(p * 0.55 + uTime * 0.35) + vn(p * 1.7 - uTime * 0.5) - 1., vn(p * 0.6 - uTime * 0.3 + 9.) + vn(p * 1.9 + uTime * 0.45) - 1.);
          N.xz += lod * 0.035 * vec2(vn(p * 4.3 + uTime * 0.9) + vn(p * 7.9 - uTime * 1.1) - 1., vn(p * 4.7 - uTime * 0.8 + 3.) + vn(p * 8.3 + uTime * 1.2) - 1.);
          N = normalize(N);
          float fres = clamp(0.03 + 0.97 * pow(1. - max(dot(N, V), 0.), 4.5), 0., 1.);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          vec3 sky = skyCol(R, uTop, uHor, uSunDir, uSunCol, uNight);
          vec3 deep = mix(vec3(0.008, 0.075, 0.2), vec3(0.008, 0.04, 0.085), uCold), shallow = mix(vec3(0.03, 0.30, 0.40), vec3(0.03, 0.15, 0.22), uCold);
          float k = clamp(0.5 + vH * 0.35 / max(uAmp, 0.3), 0., 1.);
          vec3 body = mix(deep, shallow, k * 0.8) * (0.25 + 0.75 * clamp(uSunDir.y * 1.5 + 0.35, 0., 1.)) * (1. - uNight * 0.42);
          body += vec3(0.0, 0.12, 0.1) * pow(max(dot(N, uSunDir), 0.), 2.) * clamp(uSunDir.y, 0., 1.);  // subsurface scatter
          { float sh = 0.; for (int i = 0; i < 12; i++) { vec4 I = uIslO[i]; if (I.z < 1.) continue; sh = max(sh, 1. - smoothstep(I.z * 0.9, I.z * 3.4, length(vWorld.xz - I.xy))); }
            float sunK = 0.3 + 0.7 * clamp(uSunDir.y * 1.5 + 0.35, 0., 1.); float bed = vn(p * 0.045 + 3.) * 0.6 + vn(p * 0.2) * 0.4;
            vec3 lag = mix(vec3(0.02, 0.42, 0.58), vec3(0.16, 0.80, 0.76), smoothstep(0.35, 0.95, sh));      // turquoise lagoon
            lag = mix(lag, vec3(0.42, 0.86, 0.72), smoothstep(0.8, 1., sh) * smoothstep(0.35, 0.7, bed));      // pale sand flats
            lag = mix(lag, vec3(0.03, 0.32, 0.36), smoothstep(0.5, 0.75, bed) * smoothstep(0.3, 0.8, sh) * 0.6); // dark reef patches
            body = mix(body, lag * sunK * (1. - uNight * 0.55), sh * 0.9 * (1. - uCold)); }
          vec3 col = mix(body, sky, fres * 0.9);
          float spec = pow(max(dot(R, uSunDir), 0.), 700.) * 5.; col += uSunCol * spec * (1. - uNight * 0.8);
          float glit = smoothstep(0.80, 0.92, vn(p * 5. + uTime * 1.3) * 0.55 + vn(p * 11. - uTime * 1.7) * 0.45); col += uSunCol * pow(max(dot(R, uSunDir), 0.), 60.) * glit * 3.2 * lod * (1. - uNight * 0.85);   // sun glitter
          float spec2 = pow(max(dot(R, -uSunDir * vec3(1.,-1.,1.)), 0.), 500.) * uNight * 1.2; col += vec3(0.5,0.6,0.9) * spec2;
          // foam on crests
          float f = smoothstep(0.55, 1.0, (vH / max(uAmp, 0.3)) * 0.55 + 0.35 * vn(p * 0.8 + uTime * 0.2) + 0.25 * vn(p * 3. - uTime * 0.4) - 0.2) * uFoam;
          col = mix(col, vec3(0.92, 0.96, 1.0) * (0.35 + 0.65 * clamp(uSunDir.y + 0.5, 0., 1.)) * (1. - uNight * 0.5), clamp(f, 0., 0.9));
          col += vec3(0.6, 0.65, 0.85) * uFlash * 0.5;
          float ff = 1. - exp(-uFogDen * uFogDen * dist * dist); col = mix(col, uFogCol, clamp(ff, 0., 1.));
          float a = clamp(0.80 + 0.2 * fres + dist * 0.0008, 0., 1.);
          gl_FragColor = vec4(col, a);
        }`,
    });
    this.ocean = new THREE.Mesh(geo, this.oceanMat); this.ocean.frustumCulled = false; this.ocean.renderOrder = 1; this.scene.add(this.ocean);
    // deep-water floor: what you see through the translucent sea from above (instead of the pale sky/fog behind it); follows the camera
    this.deep = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: SUB_UNI.uSubCol.value, fog: false })); this.deep.position.y = -46; this.deep.frustumCulled = false; this.deep.renderOrder = -2; this.scene.add(this.deep);
  }
  buildLights() {
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = this.q >= 2;
    const sh = this.sun.shadow; sh.mapSize.set(this.q >= 3 ? 4096 : 2048, this.q >= 3 ? 4096 : 2048); const c = sh.camera; c.near = 10; c.far = 2500; c.left = c.bottom = -300; c.right = c.top = 300; sh.bias = -0.0004; sh.normalBias = 0.6;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfd8ff, 0x1a3a50, 0.9); this.scene.add(this.hemi);
    this.flashLight = new THREE.DirectionalLight(0xaabbff, 0); this.flashLight.position.set(0, 100, 0); this.scene.add(this.flashLight);
  }
  // ----------------------------------------------------------------------- islands
  terrainHeight(i, x, z) { // local coords relative to island centre
    const d = Math.hypot(x, z) / i.r, k = Math.max(0, 1 - Math.pow(d / 0.95, 2));
    let n = fbm(x / 70 + i.seed, z / 70 + i.seed * 1.7, i.seed);
    let h = i.h * Math.pow(k, 1.15) * (0.55 + 0.9 * n);
    if (i.kind === 'base' || i.kind === 'port' || i.kind === 'shipyard') { const flat = 1 - smooth(0.32, 0.72, d); h = lerp(h, HARBOUR[i.id] && Models.has(HARBOUR[i.id]) ? 5.5 : 5.5, flat); }
    if (i.kind === 'oil') return -50;
    return h - 6 * (1 - k) * (1 - k) - 3 * (1 - k);
  }
  buildIslands() {
    this.islandGroup = new THREE.Group(); this.scene.add(this.islandGroup); this.nightMats = []; this.flames = [];
    const mats = { rock: new THREE.MeshStandardMaterial({ color: 0x6b6f72, roughness: 0.95 }), conc: new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.85, metalness: 0.1 }), dark: new THREE.MeshStandardMaterial({ color: 0x2a2f34, roughness: 0.8, metalness: 0.3 }), steel: new THREE.MeshStandardMaterial({ color: 0x9aa4ad, roughness: 0.5, metalness: 0.6 }), wood: new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.95 }), red: new THREE.MeshStandardMaterial({ color: 0xa83232, roughness: 0.6 }), rad: new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 0.4 }), road: new THREE.MeshStandardMaterial({ color: 0x33373b, roughness: 0.95 }), lamp: new THREE.MeshBasicMaterial({ color: 0x555544 }), warn: new THREE.MeshBasicMaterial({ color: 0x550000 }) };
    this.nightMats.push([mats.lamp, 0x555544, 0xffe9a0], [mats.warn, 0x550000, 0xff2020]);
    this.rotors = [];
    const box = (w, h, l, m, x, y, z, p) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), m); o.position.set(x, y + h / 2, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    const cyl = (r, h, m, x, y, z, p, s = 10) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, s), m); o.position.set(x, y + h / 2, z); o.castShadow = true; p.add(o); return o; };
    for (const isl of ISLANDS) {
      const g = new THREE.Group(); g.position.set(isl.x, 0, isl.z); g.name = isl.id; this.islandGroup.add(g);
      if (isl.kind === 'oil') { this.buildOil(g, mats, box, cyl); continue; }
      if (isl.kind === 'berg') { this.buildBerg(isl, g); continue; }
      if (isl.kind === 'wreck') { this.buildWreck(isl, g); continue; }
      const size = isl.r * 2.5, seg = this.q >= 2 ? 96 : this.q === 1 ? 72 : 48;
      const geo = new THREE.PlaneGeometry(size, size, seg, seg); geo.rotateX(-Math.PI / 2);
      const p = geo.attributes.position, col = new Float32Array(p.count * 3); const C = new THREE.Color();
      for (let v = 0; v < p.count; v++) {
        const x = p.getX(v), z = p.getZ(v), h = this.terrainHeight(isl, x, z); p.setY(v, h);
        const d = Math.hypot(x, z) / isl.r, n = fbm(x / 25 + 3, z / 25, isl.seed);
        if (isl.ice && !(isl.kind === 'base' && d < 0.45)) C.setRGB(0.84 + n * 0.1, 0.9 + n * 0.06, 0.97 - n * 0.02); else if (HARBOUR[isl.id] && Models.has(HARBOUR[isl.id])) { if (d < 0.8) C.setRGB(0.13 + n * 0.03, 0.14 + n * 0.03, 0.14 + n * 0.03); else C.setRGB(0.55, 0.5, 0.36); } else if (h < 1.5) C.setRGB(0.78, 0.7, 0.5); else if (isl.kind === 'base' || isl.kind === 'port' || isl.kind === 'shipyard') C.setRGB(0.45 + n * 0.1, 0.48 + n * 0.1, 0.46); else if (h < 8) C.setRGB(0.32 + n * 0.1, 0.5 + n * 0.12, 0.2); else if (h < isl.h * 0.55) C.setRGB(0.22 + n * 0.1, 0.38 + n * 0.1, 0.16); else if (h < isl.h * 0.8 || isl.h < 120) C.setRGB(0.42 + n * 0.1, 0.4 + n * 0.08, 0.38); else C.setRGB(0.92, 0.94, 0.97);
        if (isl.kind === 'enemy' && h > 3 && h < 25) C.multiplyScalar(0.7);
        col[v * 3] = C.r; col[v * 3 + 1] = C.g; col[v * 3 + 2] = C.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals();
      const t = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 })); t.receiveShadow = true; t.castShadow = true; g.add(t);
      this.populate(isl, g, mats, box, cyl);
    }
  }
  /** User-supplied GLB mountains + substations, placed over the procedural islands (collision still uses the island radius). */
  buildGlbScenery() {
    this.mixers = []; if (!Models.enabled) return;
    const MT = { tempest: 'single', twin: 'twin', redoubt: 'mesa' };
    const put = (key, parent, x, y, z, sx, sy, sz, ry = 0) => {
      const m = Models.make(key); if (!m) return null; const o = new THREE.Group(); o.add(m.scene); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.y = ry; parent.add(o);
      if (m.clips.length) { const mx = new THREE.AnimationMixer(m.scene); for (const c of m.clips) { const a = mx.clipAction(c); a.play(); a.time = Math.random() * c.duration; } this.mixers.push(mx); }
      return o;
    };
    for (const isl of ISLANDS) {
      const g = this.islandGroup.getObjectByName(isl.id); if (!g) continue;
      const hk = HARBOUR[isl.id];
      if (hk && Models.has(hk)) { // swap the procedural boxes for the detailed harbour, sitting on a flattened, low island
        for (const c of [...g.children]) g.remove(c);                       // no island disc: the harbour is a free-standing quay complex on the water
        const sc = (isl.r * 4.6) / 130, a0 = isl.seed * 0.9; const o = put(hk, g, 0, -3.2, 0, sc, sc, sc, a0); if (o) { const m = o.children[0]; m.rotation.x = -Math.PI / 2; m.traverse((c) => { if (c.name === 'ocean') c.visible = false; if (c.isMesh && c.material) { c.material.vertexColors = true; c.material.roughness = 0.85; c.material.metalness = 0.1; c.material.color.setScalar(0.62); c.material.needsUpdate = true; } });
          // quay lamps: glowing bulbs on poles dropped onto upward-facing surfaces (lit at night via nightMats)
          const hm = m.getObjectByName('harbour_merged'); if (hm) { const pa = hm.geometry.attributes.position, na = hm.geometry.attributes.normal, cand = []; for (let i = 0; i < pa.count; i += 3) if (na.getZ(i) > 0.92) cand.push(i);
            let seed = isl.seed * 7 + 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const picks = [];
            for (let tries = 0; tries < 900 && picks.length < 44 && cand.length; tries++) { const i = cand[(rnd() * cand.length) | 0], x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i); if (picks.every((q) => Math.hypot(q[0] - x, q[1] - y) > 9)) picks.push([x, y, z]); }
            if (picks.length) { const poleG = new THREE.CylinderGeometry(0.035, 0.05, 0.62, 5).rotateX(Math.PI / 2).translate(0, 0, 0.31), bulbG = new THREE.SphereGeometry(0.24, 8, 6).translate(0, 0, 0.7);
              const poles = new THREE.InstancedMesh(poleG, new THREE.MeshStandardMaterial({ color: 0x2a2f33, roughness: 0.7, metalness: 0.5 }), picks.length), bulbs = new THREE.InstancedMesh(bulbG, this.harbLamp || (this.harbLamp = new THREE.MeshBasicMaterial({ color: 0x3a3320 })), picks.length), mt = new THREE.Matrix4();
              picks.forEach((q, k) => { mt.setPosition(q[0], q[1], q[2]); poles.setMatrixAt(k, mt); bulbs.setMatrixAt(k, mt); }); poles.frustumCulled = bulbs.frustumCulled = false; m.add(poles, bulbs);
              if (!this._harbLampReg) { this._harbLampReg = true; this.nightMats.push([this.harbLamp, 0x3a3320, 0xffd98a]); } } }
        }
        continue;
      }
      const key = MT[isl.id] || (isl.kind === 'glacier' ? (isl.seed % 2 ? 'single' : 'twin') : null);
      if (key && Models.has(key)) {
        const bb = Models.box(key), w = bb.max.x - bb.min.x, hgt = bb.max.y - bb.min.y; const sx = (isl.r * 1.7) / w, sy = isl.h / hgt;
        const terr = g.children.find((c) => c.isMesh); if (terr) terr.scale.y = 0.28;       // low beach skirt under the GLB peak
        for (const c of [...g.children]) if (c !== terr) g.remove(c);                         // procedural props were placed for the old heights; the GLB carries its own
        const o = put(key, g, 0, -bb.min.y * sy - 0.5, 0, sx, sy, sx, isl.seed);
        if (o && isl.kind === 'glacier') o.traverse((c) => { if (/Pine|Wind_Sway/.test(c.name)) c.visible = false; if (c.isMesh && c.material) { if (/Grass/.test(c.material.name)) c.material.color.setRGB(0.88, 0.94, 1); else if (/Rock/.test(c.material.name)) c.material.color.setRGB(0.55, 0.68, 0.8); } });
      }
      if ((isl.kind === 'base' || isl.kind === 'port' || isl.kind === 'shipyard') && Models.has('substation')) {
        const bb = Models.box('substation'), sc = Math.max(1.6, isl.r / 110), a = isl.seed * 0.37;
        const x = Math.cos(a) * isl.r * 0.3, z = Math.sin(a) * isl.r * 0.3; put('substation', g, x, this.terrainHeight(isl, x, z) - bb.min.y * sc + 0.1, z, sc, sc, sc, a);
      }
    }
  }
  /** Iceberg: faceted white/cyan ice, mostly submerged (the waterline hides the rest). One of four shared shapes per quality. */
  buildBerg(isl, g) {
    this.bergGeo = this.bergGeo || [0, 1, 2, 3].map((v) => {
      const geo = new THREE.IcosahedronGeometry(1, this.q >= 2 ? 3 : 2); const p = geo.attributes.position, col = new Float32Array(p.count * 3); const C = new THREE.Color();
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = fbm(x * 2.2 + v * 7, z * 2.2 + y * 1.3, 17 + v);
        const k = 0.72 + n * 0.55; x *= k; z *= k; y = y > 0 ? y * (0.5 + n * 1.1 + (v % 2) * 0.35) : y * 0.3; p.setXYZ(i, x, y, z);
        const t = Math.max(0, Math.min(1, (y + 0.05) / 0.6)); C.setRGB(0.55 + 0.45 * t, 0.78 + 0.22 * t, 0.92 + 0.08 * t); col[i * 3] = C.r; col[i * 3 + 1] = C.g; col[i * 3 + 2] = C.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); geo.computeVertexNormals(); return geo;
    });
    this.bergMat = this.bergMat || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.02, flatShading: true, envMapIntensity: 1.3 });
    const m = new THREE.Mesh(this.bergGeo[isl.seed % 4], this.bergMat); m.scale.set(isl.r * 0.98, isl.h, isl.r * 0.98); m.rotation.y = isl.seed; m.position.y = -isl.h * 0.12; m.castShadow = m.receiveShadow = true; g.add(m);
  }
  /** Wreck of a Titanic-style liner, bow high out of the water, four buff funnels, ice all around. */
  buildWreck(isl, g) {
    const w = new THREE.Group(); const hullM = new THREE.MeshStandardMaterial({ color: 0x14171c, roughness: 0.6, metalness: 0.4 }), redM = new THREE.MeshStandardMaterial({ color: 0x7a1f1a, roughness: 0.7 }), whiteM = new THREE.MeshStandardMaterial({ color: 0xe7e2d6, roughness: 0.75 }), buffM = new THREE.MeshStandardMaterial({ color: 0xd8a84a, roughness: 0.6 }), blackM = new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.8 }), glowM = new THREE.MeshBasicMaterial({ color: 0x302a20 });
    this.nightMats.push([glowM, 0x302a20, 0xffc864]);
    const L = 150, add = (geo, mat, x, y, z, ry = 0) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; w.add(o); return o; };
    add(new THREE.BoxGeometry(19, 17, L * 0.9), hullM, 0, 5, 0); add(new THREE.BoxGeometry(19.2, 3, L * 0.9), redM, 0, -3.8, 0);
    const bow = add(new THREE.CylinderGeometry(0.1, 9.6, 30, 4, 1).rotateX(Math.PI / 2).rotateY(Math.PI / 4), hullM, 0, 5, -L * 0.45 - 12); bow.scale.set(0.9, 1.0, 1);
    add(new THREE.BoxGeometry(17, 5, L * 0.82), whiteM, 0, 15.5, 0); add(new THREE.BoxGeometry(15, 5, L * 0.55), whiteM, 0, 20.5, 6); add(new THREE.BoxGeometry(12, 4, 26), whiteM, 0, 25, -8);
    for (let i = 0; i < 4; i++) { const f = add(new THREE.CylinderGeometry(3.3, 3.6, 17, 14), buffM, 0, 31, -30 + i * 17); f.rotation.x = -0.1; add(new THREE.CylinderGeometry(3.4, 3.4, 3.4, 14), blackM, 0, 40, -30 + i * 17 - 1.8); }
    for (let i = 0; i < 28; i++) add(new THREE.BoxGeometry(0.1, 1.2, 1.6), glowM, 8.55 * (i % 2 ? 1 : -1), 15.5, -L * 0.38 + i * 4.2);
    for (let i = 0; i < 8; i++) add(new THREE.BoxGeometry(1.8, 1, 6), whiteM, 8 * (i % 2 ? 1 : -1), 24, 10 + (i >> 1) * 8);
    add(new THREE.CylinderGeometry(0.3, 0.4, 36, 6), blackM, 0, 40, -L * 0.3);
    w.rotation.x = 0.30; w.rotation.z = 0.10; w.rotation.y = 0.5; w.position.y = -4; g.add(w);
    this.wreck = w;
    for (let i = 0; i < 14; i++) { const d = new THREE.Mesh(new THREE.BoxGeometry(2 + hash(i, 1, 3) * 3, 0.25, 0.7), whiteM); d.position.set((hash(i, 2, 3) - 0.5) * 220, 0.1, (hash(i, 3, 3) - 0.5) * 220); d.rotation.y = hash(i, 4, 3) * 6; g.add(d); (this.debris = this.debris || []).push(d); }
  }
  populate(isl, g, mats, box, cyl) {
    const R = (a, b, s) => a + (b - a) * hash(s, isl.seed, 5.5);
    // trees
    if (!isl.ice && ['mountain', 'island', 'enemy', 'restricted', 'base'].includes(isl.kind)) {
      const n = Math.round((isl.kind === 'mountain' ? 320 : 150) * (this.q + 1) / 3);
      const geo = new THREE.ConeGeometry(2.2, 9, 6); geo.translate(0, 4.5, 0);
      const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: 0x1f4a26, roughness: 1 }), n); const m4 = new THREE.Matrix4(); let k = 0;
      for (let i = 0; i < n * 2 && k < n; i++) { const a = hash(i, isl.seed, 1) * 6.283, d = Math.sqrt(hash(i, isl.seed, 2)) * isl.r * 0.88; const x = Math.cos(a) * d, z = Math.sin(a) * d, h = this.terrainHeight(isl, x, z); if (h < 3 || h > isl.h * 0.6) continue; if ((isl.kind === 'base') && Math.hypot(x, z) < isl.r * 0.55) continue; const s = 0.6 + hash(i, isl.seed, 3) * 1.1; m4.compose(new THREE.Vector3(x, h - 0.5, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s)); im.setMatrixAt(k++, m4); }
      im.count = k; im.castShadow = this.q >= 2; g.add(im);
    }
    const flat = 5.5;
    if (isl.kind === 'base') {
      box(isl.r * 0.9, 0.3, 26, mats.road, 0, flat, isl.r * 0.1, g); // runway
      for (let i = 0; i < 3; i++) box(34, 12, 22, mats.conc, -isl.r * 0.35 + i * 44, flat, -isl.r * 0.28, g);
      box(10, 30, 10, mats.conc, isl.r * 0.3, flat, -isl.r * 0.1, g); box(14, 5, 14, mats.rad, isl.r * 0.3, flat + 30, -isl.r * 0.1, g);
      const rad = cyl(1, 24, mats.steel, -isl.r * 0.1, flat, -isl.r * 0.05, g); const dish = new THREE.Mesh(new THREE.SphereGeometry(9, 12, 6, 0, 6.283, 0, 0.9), mats.rad); dish.scale.set(1, 0.4, 1); dish.rotation.x = -1.2; dish.position.set(-isl.r * 0.1, flat + 25, -isl.r * 0.05); g.add(dish); this.rotors.push(dish);
      box(isl.r * 0.9, 2, 14, mats.dark, 0, 0, isl.r * 0.82, g); // pier
      for (let i = 0; i < 4; i++) cyl(1.4, 28, mats.steel, -isl.r * 0.3 + i * 40, flat, isl.r * 0.35, g);
      for (let i = 0; i < 8; i++) cyl(0.35, 9, mats.lamp, -isl.r * 0.45 + i * 24, flat, isl.r * 0.2, g, 6);
      cyl(0.4, 36, mats.steel, isl.r * 0.5, flat, isl.r * 0.1, g, 6); box(10, 6, 0.3, mats.red, isl.r * 0.5 + 5, flat + 30, isl.r * 0.1, g);
    } else if (isl.kind === 'port') {
      const geo = new THREE.BoxGeometry(12, 2.6, 2.4), im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.3 }), 420), m4 = new THREE.Matrix4(), c = new THREE.Color(); let k = 0; const cols = [0xb03a2e, 0x2e86c1, 0xd4ac0d, 0x1e8449, 0xe67e22, 0x7f8c8d, 0xeeeeee];
      for (let gx = 0; gx < 5; gx++) for (let gz = 0; gz < 6; gz++) for (let h = 0; h < 4; h++) { if (hash(gx + h, gz, isl.seed) < 0.15) continue; m4.setPosition(-isl.r * 0.45 + gx * 14, flat + 1.3 + h * 2.7, -isl.r * 0.4 + gz * 3.2); im.setMatrixAt(k, m4); c.setHex(cols[Math.floor(hash(gx * 7 + h, gz, 3) * cols.length)]); im.setColorAt(k++, c); }
      im.count = k; g.add(im);
      for (let i = 0; i < 3; i++) { const cr = new THREE.Group(); box(1.6, 50, 1.6, mats.red, -14, 0, -14, cr); box(1.6, 50, 1.6, mats.red, 14, 0, -14, cr); box(36, 2.5, 3, mats.red, 0, 50, -14, cr); box(3, 2, 70, mats.red, 0, 52, 14, cr); cr.position.set(-isl.r * 0.2 + i * 70, flat, isl.r * 0.38); cr.rotation.y = 0; g.add(cr); }
      box(isl.r * 1.2, 2, 18, mats.dark, 0, 0, isl.r * 0.72, g); box(40, 16, 70, mats.conc, isl.r * 0.35, flat, -isl.r * 0.1, g); box(30, 12, 50, mats.conc, isl.r * 0.35, flat, isl.r * 0.2, g);
      for (let i = 0; i < 10; i++) cyl(0.35, 9, mats.lamp, -isl.r * 0.5 + i * 22, flat, isl.r * 0.55, g, 6);
    } else if (isl.kind === 'shipyard') {
      for (const s of [-1, 1]) { box(30, 1.5, 110, mats.dark, s * 55, flat - 1, 0, g); box(2, 9, 110, mats.conc, s * 55 - 15, flat - 1, 0, g); box(2, 9, 110, mats.conc, s * 55 + 15, flat - 1, 0, g); }
      const hull = new THREE.Mesh(new THREE.BoxGeometry(18, 7, 80), mats.red); hull.position.set(-55, flat + 3, 0); g.add(hull);
      for (let i = 0; i < 2; i++) { const cr = new THREE.Group(); box(2, 55, 2, mats.steel, -40, 0, 0, cr); box(2, 55, 2, mats.steel, 40, 0, 0, cr); box(84, 3, 3, mats.steel, 0, 55, 0, cr); cr.position.set(i ? 55 : -55, flat, -20 + i * 40); g.add(cr); }
      box(60, 18, 36, mats.conc, 0, flat, -isl.r * 0.45, g); box(36, 8, 28, mats.conc, 70, flat, -isl.r * 0.45, g);
      for (let i = 0; i < 6; i++) cyl(0.35, 9, mats.lamp, -isl.r * 0.4 + i * 28, flat, isl.r * 0.35, g, 6);
    } else if (isl.kind === 'enemy') {
      for (let i = 0; i < 9; i++) { const a = i * 0.7, d = isl.r * (0.2 + 0.4 * hash(i, isl.seed, 8)); const x = Math.cos(a) * d, z = Math.sin(a) * d, h = this.terrainHeight(isl, x, z); box(9, 5, 9, mats.wood, x, h, z, g); }
      box(8, 34, 8, mats.wood, 0, this.terrainHeight(isl, 0, 0), 0, g); box(18, 1, 18, mats.wood, 0, this.terrainHeight(isl, 0, 0) + 34, 0, g); const f = box(10, 6, 0.3, mats.dark, 0, this.terrainHeight(isl, 0, 0) + 40, 0, g);
      const sk = new THREE.Mesh(new THREE.SphereGeometry(2.5, 8, 6), mats.rad); sk.position.set(0, this.terrainHeight(isl, 0, 0) + 43, 0); g.add(sk);
      for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.4, x = Math.cos(a) * isl.r * 0.7, z = Math.sin(a) * isl.r * 0.7, h = this.terrainHeight(isl, x, z); cyl(0.6, 5, mats.dark, x, h, z, g); box(3, 1, 3, mats.warn, x, h + 5, z, g); }
    } else if (isl.kind === 'restricted') {
      for (let i = 0; i < 6; i++) { const a = i * 1.05, d = isl.r * 0.5, x = Math.cos(a) * d, z = Math.sin(a) * d, h = this.terrainHeight(isl, x, z); box(14, 5, 14, mats.dark, x, h, z, g); cyl(1.4, 6, mats.steel, x, h + 5, z, g); }
      const rad = new THREE.Mesh(new THREE.SphereGeometry(14, 14, 10), mats.rad); rad.position.set(0, this.terrainHeight(isl, 0, 0) + 20, 0); g.add(rad);
      for (let i = 0; i < 8; i++) { const a = i * 0.785, x = Math.cos(a) * isl.r * 0.82, z = Math.sin(a) * isl.r * 0.82, h = this.terrainHeight(isl, x, z); cyl(0.4, 8, mats.warn, x, h, z, g, 6); }
    }
    if (isl.kind === 'mountain') {
      for (let i = 0; i < 24; i++) { const a = hash(i, isl.seed, 9) * 6.283, d = hash(i, isl.seed, 10) * isl.r * 0.8, x = Math.cos(a) * d, z = Math.sin(a) * d, h = this.terrainHeight(isl, x, z); if (h < 6) continue; const r = new THREE.Mesh(new THREE.DodecahedronGeometry(3 + hash(i, isl.seed, 11) * 6, 0), mats.rock); r.position.set(x, h, z); r.castShadow = true; g.add(r); }
    }
  }
  buildOil(g, mats, box, cyl) {
    for (const [x, z] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) cyl(2, 62, mats.steel, x, -34, z, g, 10);
    box(48, 4, 48, mats.dark, 0, 18, 0, g); box(40, 8, 20, mats.conc, -2, 22, -8, g); box(10, 6, 10, mats.rad, 12, 30, 12, g);
    const dr = new THREE.Group(); box(1.2, 56, 1.2, mats.red, -4, 0, -4, dr); box(1.2, 56, 1.2, mats.red, 4, 0, -4, dr); box(1.2, 56, 1.2, mats.red, -4, 0, 4, dr); box(1.2, 56, 1.2, mats.red, 4, 0, 4, dr); dr.position.set(0, 22, 14); g.add(dr);
    cyl(0.8, 40, mats.steel, -18, 22, 18, g); const fl = new THREE.Mesh(new THREE.ConeGeometry(2, 7, 6), new THREE.MeshBasicMaterial({ color: 0xff8a20 })); fl.position.set(-18, 66, 18); g.add(fl); this.flames.push(fl);
    const hp = new THREE.Mesh(new THREE.CircleGeometry(9, 20), new THREE.MeshStandardMaterial({ color: 0x41464c })); hp.rotation.x = -Math.PI / 2; hp.position.set(0, 22.2, -20); g.add(hp);
    cyl(0.3, 9, mats.lamp, 20, 22, 20, g, 6);
  }
  buildAurora() {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: { uT: { value: 0 }, uK: { value: 0 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vU; uniform float uT, uK; void main(){ float w = sin(vU.x * 18. + uT * 0.35) * 0.5 + sin(vU.x * 7. - uT * 0.2) * 0.5; float band = smoothstep(0., 0.25, vU.y) * smoothstep(1., 0.35, vU.y); float rays = 0.5 + 0.5 * sin(vU.x * 90. + w * 3. + uT * 0.6); vec3 c = mix(vec3(0.1, 1., 0.5), vec3(0.6, 0.2, 0.9), smoothstep(0.35, 1., vU.y + w * 0.1)); gl_FragColor = vec4(c, band * rays * (0.35 + 0.25 * w) * uK); }' });
    const geo = new THREE.CylinderGeometry(3800, 3800, 1100, 64, 1, true, -0.9, 1.8); const m = new THREE.Mesh(geo, mat); m.renderOrder = -5; m.frustumCulled = false; m.visible = false; m.position.y = 700; m.rotation.y = Math.PI; this.aurora = m; this.scene.add(m);
  }
  buildSeafloor() {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(7000, 7000, 1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2f3f46, roughness: 1 })); g.position.y = -160; this.scene.add(g);
    this.floor = g; this.abyss = new THREE.Group(); this.scene.add(this.abyss);
    const m = new THREE.MeshStandardMaterial({ color: 0x4d5c63, roughness: 0.9 }), glow = new THREE.MeshBasicMaterial({ color: 0x40ffd0 });
    for (const [x, z] of WAYPOINTS.vault) { const v = new THREE.Group(); v.position.set(x, -60, z); const c = new THREE.Mesh(new THREE.CylinderGeometry(9, 11, 18, 10), m); const r = new THREE.Mesh(new THREE.TorusGeometry(10, 0.7, 6, 20), glow); r.rotation.x = Math.PI / 2; r.position.y = 9; v.add(c, r); for (let i = 0; i < 5; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2, 22, 6), m); p.position.set(Math.cos(i * 1.3) * 22, 3, Math.sin(i * 1.3) * 22); v.add(p); } this.abyss.add(v); }
  }
  buildBorder() {
    const c = document.createElement('canvas'); c.width = 4; c.height = 128; const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,40,40,0)'); gr.addColorStop(1, 'rgba(255,40,40,.6)'); x.fillStyle = gr; x.fillRect(0, 0, 4, 128);
    const tex = new THREE.CanvasTexture(c); const H = WORLD.half; this.borders = []; for (const [px, pz, ry] of [[0, -H, 0], [0, H, 0], [-H, 0, Math.PI / 2], [H, 0, Math.PI / 2]]) { const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false, opacity: 0 }); const p = new THREE.Mesh(new THREE.PlaneGeometry(2 * H, 260), mat); this.borders.push({ mat, px, pz }); p.position.set(px, 130, pz); p.rotation.y = ry; this.scene.add(p); }
  }
  // ----------------------------------------------------------------------- weather particles
  buildRain() {
    this.rainN = [0, 1200, 3000, 6000][this.q] || 1200; const n = this.rainN;
    const pos = new Float32Array(n * 6); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rainSeed = new Float32Array(n * 3); for (let i = 0; i < n; i++) { this.rainSeed[i * 3] = Math.random(); this.rainSeed[i * 3 + 1] = Math.random(); this.rainSeed[i * 3 + 2] = Math.random(); }
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xaac4d8, transparent: true, opacity: 0.22, depthWrite: false, fog: false })); this.rain.frustumCulled = false; this.rain.visible = false; this.scene.add(this.rain);
  }
  strike(x, z) { // lightning bolt
    if (this.bolt) { this.scene.remove(this.bolt.line); this.bolt.line.geometry.dispose(); this.bolt = null; } // never leak an overlapping bolt
    const pts = []; let px = x, py = 700, pz = z; while (py > 0) { pts.push(new THREE.Vector3(px, py, pz)); py -= 40 + Math.random() * 50; px += (Math.random() - 0.5) * 70; pz += (Math.random() - 0.5) * 70; } pts.push(new THREE.Vector3(x, 0, z));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xe8f0ff, fog: false })); this.scene.add(line); this.bolt = { line, t: 0.22 }; this.flash = 1;
  }
  // ----------------------------------------------------------------------- per frame
  update(dt, t, cam, w, tod, windVec) {
    const U = this.uniforms; this.t = t; U.uTime.value = t; this.marine?.update(dt, t, cam); for (const mx of this.mixers || []) mx.update(dt);
    const lw = localWeather(w, cam.position.x, cam.position.z), night = nightFactor(tod);
    if (this.deep) { this.deep.position.x = cam.position.x; this.deep.position.z = cam.position.z; this.deep.visible = cam.position.y > -0.5; }
    if (this.borders) for (const B of this.borders) { const d = B.pz ? Math.abs(B.pz - cam.position.z) : Math.abs(B.px - cam.position.x); B.mat.opacity = clamp(1 - Math.abs(d) / 900, 0, 1); B.mat.visible = B.mat.opacity > 0.01; } // world-edge wall only shows when you are near it
    const sunA = (tod - 0.25) * Math.PI * 2; this.sunDir.set(Math.cos(sunA) * 0.85, Math.sin(sunA), -0.4).normalize(); const sy = this.sunDir.y;
    // colour grading by sun height
    const day = smooth(0.12, 0.4, sy), gold = smooth(-0.12, 0.05, sy) * (1 - smooth(0.12, 0.35, sy));
    const top = new THREE.Color(0.01, 0.015, 0.045).lerp(new THREE.Color(0.2, 0.28, 0.5), smooth(-0.2, 0.05, sy)).lerp(new THREE.Color(0.18, 0.43, 0.85), day);
    const hor = new THREE.Color(0.03, 0.05, 0.1).lerp(new THREE.Color(0.95, 0.5, 0.22), smooth(-0.2, 0.0, sy) * (1 - day)).lerp(new THREE.Color(0.62, 0.78, 0.92), day);
    const grey = new THREE.Color(0.32, 0.35, 0.4).multiplyScalar(0.25 + 0.75 * day + 0.1); const st = clamp(lw.storm * 0.8 + lw.rain * 0.3, 0, 0.9);
    if (!this.skylife) this.skylife = new SkyLife(this.scene, this.q); this.skylife?.update(dt, t, cam, { day, night, storm: st, tint: new THREE.Color(1, 1 - gold * 0.25, 1 - gold * 0.5), islands: ISLANDS });
    top.lerp(grey, st); hor.lerp(grey.clone().multiplyScalar(1.15), st * 0.8);
    const fogMix = lw.fog; const fogGrey = new THREE.Color(0.62, 0.68, 0.74).multiplyScalar(0.15 + 0.85 * clamp(day + gold * 0.5 + 0.08, 0, 1));
    hor.lerp(fogGrey, fogMix * 0.8); top.lerp(fogGrey, fogMix * 0.35);
    U.uTop.value.copy(top); U.uHor.value.copy(hor); U.uNight.value = night; U.uStorm.value = st; U.uCloud.value = clamp(0.25 + lw.storm * 0.55 + lw.rain * 0.2 + lw.fog * 0.2, 0.1, 0.95);
    U.uSunCol.value.setRGB(1, 0.62 + 0.33 * day + 0.05, 0.38 + 0.5 * day).multiplyScalar(1);
    U.uWind.value.set(Math.sin(w.windDir), -Math.cos(w.windDir)).multiplyScalar(1 + w.windSpeed * 0.2);
    const fogCol = hor.clone().lerp(new THREE.Color(0.02, 0.04, 0.08), night * 0.4); U.uFogCol.value.copy(fogCol);
    if (lw.cold > 0.01) { const ice = new THREE.Color(0.62, 0.76, 0.9).multiplyScalar(0.2 + 0.8 * clamp(day + gold * 0.4 + 0.1, 0, 1)); hor.lerp(ice, lw.cold * 0.3); top.lerp(ice, lw.cold * 0.15); fogCol.lerp(ice, lw.cold * 0.3); U.uCold.value += (lw.cold - U.uCold.value) * Math.min(1, dt * 1.5); U.uTop.value.copy(top); U.uHor.value.copy(hor); U.uFogCol.value.copy(fogCol); }
    if (this.aurora) { const av = lw.cold * smooth(0.45, 0.9, night) * (1 - lw.storm * 0.7); this.aurora.visible = av > 0.02; this.aurora.material.uniforms.uK.value = av; this.aurora.material.uniforms.uT.value = t; this.aurora.position.set(cam.position.x, 0, cam.position.z); }
    const dens = 0.00013 + lw.fog * 0.0021 + lw.rain * 0.0007 + lw.storm * 0.0004 + lw.cold * 0.0005 + lw.bliz * 0.0016; U.uFogDen.value = dens; this.scene.fog.color.copy(fogCol); this.scene.fog.density = dens;
    this.tide = tideLevel(t, lw.storm); U.uTide.value = this.tide; const P = waveParams(w.windDir, lw.sea); this.wp = P; for (let i = 0; i < 4; i++) { U.uW.value[i].set(P[i].dx, P[i].dz, P[i].k, P[i].amp); U.uS.value[i] = P[i].spd; }
    U.uAmp.value = P[0].amp + P[1].amp; U.uFoam.value = clamp(0.1 + lw.sea * 0.55, 0.1, 0.7);
    this.flash = Math.max(0, this.flash - dt * 3.5); U.uFlash.value = this.flash;
    if (this.bolt) { this.bolt.t -= dt; this.bolt.line.visible = this.bolt.t > 0 && Math.random() > 0.2; if (this.bolt.t <= 0) { this.scene.remove(this.bolt.line); this.bolt.line.geometry.dispose(); this.bolt = null; } }
    // lights
    const sunI = clamp(sy * 3.2 + 0.4, 0, 3.4) * (1 - st * 0.55) * (1 - fogMix * 0.3); this.sun.color.setRGB(1, 0.78 + 0.22 * day, 0.6 + 0.4 * day);
    const moon = night > 0.5; const ldir = moon ? this.sunDir.clone().negate() : this.sunDir; this.sun.intensity = moon ? 0.9 * night : Math.max(0.04, sunI); if (moon) this.sun.color.setRGB(0.55, 0.65, 1);
    this.sun.position.copy(cam.userData.focus || cam.position).addScaledVector(ldir, 900); this.sun.target.position.copy(cam.userData.focus || cam.position);
    this.hemi.intensity = 0.25 + 0.75 * day + 0.15 * (1 - night) - st * 0.1 + 0.08 + 0.22 * night; this.hemi.color.copy(top).lerp(new THREE.Color(1, 1, 1), 0.5); this.hemi.groundColor.setRGB(0.1 + 0.08 * night, 0.2 + 0.1 * night, 0.28 + 0.12 * night);
    this.flashLight.intensity = this.flash * 6;
    // ocean follows camera
    U.uCenter.value.set(cam.position.x, 0, cam.position.z); U.uCam.value.copy(cam.position);
    this.sky.position.copy(cam.position); this.envSky.position.set(0, 0, 0);
    // underwater mode
    const under = cam.position.y < 0.15; if (under !== this.underwater) { this.underwater = under; this.sky.visible = !under; this.ocean.visible = !under; this.floor.visible = false; this.scene.background = under ? new THREE.Color(0x06324a) : null; document.body.classList.toggle('underwater', under); }
    if (!under) { this.islT = (this.islT || 0) - dt; if (this.islT <= 0) { this.islT = 0.5; const l = this.islNear || (this.islNear = ISLANDS.filter((i) => !['berg', 'oil'].includes(i.kind))); const s = l.map((i) => [Math.hypot(i.x - cam.position.x, i.z - cam.position.z) - i.r * 3.4, i]).sort((a, b) => a[0] - b[0]).slice(0, 12); U.uIslO.value.forEach((v, k) => { const i = s[k]?.[1]; if (i) v.set(i.x, i.z, i.r, 0); else v.set(0, 0, 0, 0); }); } }
    const uwi = this.uw.update(dt, t, cam, under, lw);
    if (under && uwi) { this.scene.background.copy(uwi.fogCol); this.scene.fog.color.copy(uwi.fogCol); this.scene.fog.density = uwi.den; this.sun.intensity *= 0.35 + 0.2 * (1 - uwi.dk); this.hemi.intensity = (0.9 + 0.5 * (1 - uwi.dk)) * (0.25 + 0.75 * uwi.day); this.hemi.color.setRGB(0.55, 0.85, 1); this.hemi.groundColor.setRGB(0.22, 0.5, 0.58); }
    // rain
    const rainK = lw.rain; if (this.rainN) {
      this.rain.visible = rainK > 0.05 && !under; const cold = lw.cold; this.rain.material.opacity = (0.2 + rainK * 0.45) * (1 - cold * 0.25); this.rain.material.color.setRGB(0.67 + 0.33 * cold, 0.77 + 0.23 * cold, 0.85 + 0.15 * cold);
      if (this.rain.visible) { const a = this.rain.geometry.attributes.position.array, n = this.rainN, vis = Math.floor(n * clamp(rainK * 1.2, 0, 1)); const wx = Math.sin(w.windDir) * (w.windSpeed + lw.bliz * 16) * (0.3 + 0.2 * rainK); const fall = 78 * (1 - cold * 0.88), len = 1.5 * (1 - cold) + 0.25 * cold; const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
        for (let i = 0; i < n; i++) { const s = this.rainSeed; let y = ((s[i * 3 + 1] * 90 - t * fall * (0.8 + s[i * 3 + 2] * 0.4)) % 90 + 90) % 90; const x = cx + (s[i * 3] - 0.5) * 160 + wx * (y / 55), z = cz + (s[i * 3 + 2] - 0.5) * 160; if (i >= vis) { a[i * 6 + 1] = a[i * 6 + 4] = -999; continue; } a[i * 6] = x; a[i * 6 + 1] = cy - 20 + y; a[i * 6 + 2] = z; a[i * 6 + 3] = x + wx * 0.06 * (1 + cold * 3); a[i * 6 + 4] = cy - 20 + y + len; a[i * 6 + 5] = z; }
        this.rain.geometry.attributes.position.needsUpdate = true; }
    }
    this.updateRogue(); this.updateFloes(dt, t);
    for (const r of this.rotors) r.rotation.y += dt * 1.4;
    for (const f of this.flames) { f.scale.set(1 + Math.sin(t * 17) * 0.15, 1 + Math.sin(t * 23) * 0.3, 1); }
    for (const [m, off, on] of this.nightMats) m.color.setHex(night > 0.35 ? on : off);
    // env map refresh (PBR reflections from the live sky)
    this.envT -= dt; if (this.envT <= 0 && this.q >= 2) { this.envT = 6; const old = this.envRT; this.envRT = this.pmrem.fromScene(this.envScene, 0.04); this.scene.environment = this.envRT.texture; this.scene.environmentIntensity = 0.55 + 0.4 * day; if (old) old.dispose(); }
    return { night, lw, day };
  }
  waveH(x, z, t) { const P = this.wp; if (!P) return 0; let h = 0; for (let i = 0; i < 4; i++) { const w = P[i]; h += w.amp * Math.sin(w.k * (x * w.dx + z * w.dz) - w.k * w.spd * t); }
    const R = this.rogue; if (R && R.amp > 0.01) { const px = x - R.ox, pz = z - R.oz, pr = px * R.dx + pz * R.dz, lt = -px * R.dz + pz * R.dx, e = (pr - R.front) / 60, l = lt / R.w; h += R.amp * Math.exp(-e * e - l * l * l * l); }
    return h + (this.tide || 0); }
  // ---- rogue wave (server event): a huge crest travelling down-wind; same function in the ocean shader and waveH()
  startRogue(ev) { this.rogue = { ox: ev.ox, oz: ev.oz, dx: ev.dx, dz: ev.dz, v: ev.v, w: ev.w, t0: this.t, front: 0, amp: 12 }; this.uniforms.uRg.value.set(ev.ox, ev.oz, ev.dx, ev.dz); }
  updateRogue() {
    const R = this.rogue, U = this.uniforms; if (!R) { U.uRg2.value.y = 0; return; }
    R.front = R.v * (this.t - R.t0); if (R.front > 5400) { this.rogue = null; U.uRg2.value.y = 0; return; }
    U.uRg2.value.set(R.front, R.amp, R.w);
  }
  // ---- drifting ice floes: positions come from the server (tuples [id,x,z,r,vx*10,vz*10]); extrapolated between snapshots
  buildFloes() {
    const geo = new THREE.CylinderGeometry(1, 0.88, 1.5, 7, 1); const mat = new THREE.MeshStandardMaterial({ color: 0xcfe6f2, roughness: 0.35, metalness: 0.05, flatShading: true, emissive: 0x16303c, emissiveIntensity: 0.25 });
    this.floeCap = 64; this.floeMesh = new THREE.InstancedMesh(geo, mat, this.floeCap); this.floeMesh.count = 0; this.floeMesh.frustumCulled = false; this.floeMesh.receiveShadow = true; this.scene.add(this.floeMesh); this.floes = new Map(); this._fm = new THREE.Matrix4(); this._fq = new THREE.Quaternion(); this._fp = new THREE.Vector3(); this._fs = new THREE.Vector3(); this._fe = new THREE.Euler();
  }
  setFloes(list) { if (!list) return; const seen = new Set(); for (const [id, x, z, r, vx, vz] of list) { seen.add(id); const f = this.floes.get(id); if (f) { f.x = x; f.z = z; f.r = r; f.vx = vx / 10; f.vz = vz / 10; } else this.floes.set(id, { x, z, r, vx: vx / 10, vz: vz / 10 }); } for (const id of [...this.floes.keys()]) if (!seen.has(id)) this.floes.delete(id); }
  updateFloes(dt, t) {
    const m = this.floeMesh; if (!m) return; let n = 0;
    for (const [id, f] of this.floes) { if (n >= this.floeCap) break; f.x += f.vx * dt; f.z += f.vz * dt; const h = this.waveH(f.x, f.z, t); const yaw = id * 2.399; this._fe.set(Math.sin(t * 0.4 + id) * 0.03, yaw, Math.cos(t * 0.33 + id) * 0.03); this._fq.setFromEuler(this._fe); this._fp.set(f.x, h + 0.05, f.z); this._fs.set(f.r, 1, f.r * (0.8 + (id % 5) * 0.05)); this._fm.compose(this._fp, this._fq, this._fs); m.setMatrixAt(n++, this._fm); }
    m.count = n; m.instanceMatrix.needsUpdate = true; m.visible = n > 0;
  }
}
