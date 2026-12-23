// Realistic land: rain-eroded mountain heightmaps, triplanar rock/grass/sand/snow shading, Blender-modelled trees, boulders, harbours and oil rigs.
import * as THREE from 'three';
import { Models } from './models.js';
import { Perf } from './perf.js';
import heightsUrl from './models/tex/heights.bin?url';
import rockC from './models/tex/rock_c.webp?url';
import rockN from './models/tex/rock_n.webp?url';
import groundT from './models/tex/ground.webp?url';
import oceanT from './models/tex/ocean.webp?url';

const N = 256, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return n - Math.floor(n); };
export const Land = { h: null, tex: null,
  async load() {
    const TL = new THREE.TextureLoader(), tx = async (u, srgb) => { const t = await TL.loadAsync(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 1; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    try { const [b, c, n, g, o] = await Promise.all([fetch(heightsUrl).then((r) => r.arrayBuffer()), tx(rockC, true), tx(rockN), tx(groundT), tx(oceanT)]); this.h = new Uint16Array(b); this.tex = { c, n, g, o }; } catch (e) { console.warn('land textures failed', e); }
  } };
const MAP = { tempest: 0, twin: 1, redoubt: 2, skull: 1, misty: 0, pine: 3, coral: 3 };
/** Height of an island's ground at local x,z (cosmetic; collisions use the island radius). null = no heightmap available. */
export function landHeight(i, x, z) {
  if (!Land.h || i.kind === 'oil') return null; const m = MAP[i.id] ?? (i.kind === 'glacier' ? (i.seed % 2 ? 3 : 0) : 3), a = i.id === 'tempest' || i.id === 'twin' ? 0 : i.seed * 1.37, ca = Math.cos(a), sa = Math.sin(a), R = i.r * 1.0, d = Math.hypot(x, z) / R;
  const u = clamp(((x * ca - z * sa) / R * 0.5 + 0.5) * N - 0.5, 0, N - 1.001), v = clamp(((x * sa + z * ca) / R * 0.5 + 0.5) * N - 0.5, 0, N - 1.001), X = u | 0, Y = v | 0, fx = u - X, fy = v - Y, o = m * N * N, H = Land.h;
  const h = ((H[o + Y * N + X] * (1 - fx) + H[o + Y * N + X + 1] * fx) * (1 - fy) + (H[o + (Y + 1) * N + X] * (1 - fx) + H[o + (Y + 1) * N + X + 1] * fx) * fy) / 65535;
  return h * i.h * 1.15 + 4.2 * (1 - smooth(0.78, 0.97, d)) - 3.4 * smooth(0.86, 1.02, d) + (d > 1 ? -20 * (d - 1) : 0);
}

const VERT = '#include <common>\nvarying vec3 vWp, vWn;', VERT2 = `#include <project_vertex>
  { vec4 wq = vec4(transformed, 1.0); vec3 wn = objectNormal;
  #ifdef USE_INSTANCING
    wq = instanceMatrix * wq; wn = mat3(instanceMatrix) * wn;
  #endif
  vWp = (modelMatrix * wq).xyz; vWn = normalize(mat3(modelMatrix) * wn); }`;
const TRI = `varying vec3 vWp, vWn; uniform sampler2D tRock, tRockN, tGround; uniform vec4 uL; vec3 triW; float rockW;
#ifdef LITE
vec3 tri3(sampler2D t, float s){ return texture2D(t, triW.x > triW.z ? vWp.zy * s : vWp.xy * s).rgb; }
#else
vec3 tri3(sampler2D t, float s){ return texture2D(t, vWp.zy * s).rgb * triW.x + texture2D(t, vWp.xz * s).rgb * triW.y + texture2D(t, vWp.xy * s).rgb * triW.z; }
#endif`;
/** Ground material. uL = (snow line y, always-snow flag, relief strength, grass amount) */
export function landMaterial(isl, lite = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }); if (!Land.tex) { m.color.set(isl.ice ? 0xdfe9f2 : 0x6f7d4e); return m; }
  const U = { tRock: { value: Land.tex.c }, tRockN: { value: Land.tex.n }, tGround: { value: Land.tex.g }, uL: { value: new THREE.Vector4(isl.h > 130 ? isl.h * 0.74 : 1e4, isl.ice ? 1 : 0, 1, isl.kind === 'enemy' ? 0.45 : isl.id === 'redoubt' ? 0.6 : 1) } };
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT).replace('#include <project_vertex>', VERT2);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + (lite ? '#define LITE\n' : '') + TRI).replace('#include <color_fragment>', `
      vec3 wn0 = normalize(vWn); triW = pow(abs(wn0), vec3(5.0)); triW /= triW.x + triW.y + triW.z;
      vec3 rk = tri3(tRock, 1.0 / 46.0), rk2 = texture2D(tRock, vWp.xz / 210.0 + vWp.y / 330.0).rgb, gA = texture2D(tGround, vWp.xz / 13.0).rgb, gB = texture2D(tGround, vWp.xz / 97.0 + 0.37).rgb; float n1 = gB.b * 0.6 + gB.r * 0.4;
      rk = rk * (0.45 + 1.5 * rk2.g); float slope = wn0.y + (n1 - 0.5) * 0.3 + (gA.r - 0.5) * 0.12, y = vWp.y;
      vec3 grass = mix(vec3(0.050, 0.092, 0.020), vec3(0.125, 0.128, 0.042), smoothstep(0.38, 0.66, n1)) * (0.35 + 1.3 * gA.r); vec3 scree = rk * vec3(1.05, 0.98, 0.88);
      grass = mix(scree, grass, uL.w * smoothstep(0.62, 0.3, y / max(uL.x, 1.0) * step(uL.x, 9000.0) * 0.8 + (n1 - 0.5) * 0.35));
      rockW = smoothstep(0.86, 0.66, slope); vec3 c = mix(grass, rk, rockW);
      vec3 sand = vec3(0.50, 0.40, 0.25) * (0.45 + 1.1 * gA.g); float sw = smoothstep(6.8, 3.6, y + (n1 - 0.5) * 6.0) * (1.0 - rockW * 0.8); c = mix(c, sand, sw * (1.0 - uL.y));
      vec3 snow = vec3(0.80, 0.86, 0.93) * (0.78 + 0.44 * gA.b * gB.b * 2.0); float sn = max(uL.y * smoothstep(0.50, 0.72, slope), smoothstep(uL.x - 12.0, uL.x + 14.0, y + (n1 - 0.5) * 50.0) * smoothstep(0.42, 0.66, slope)); c = mix(uL.y > 0.5 ? c * vec3(0.72, 0.86, 1.0) : c, snow, sn); rockW *= 1.0 - sn;
      float wet = smoothstep(2.6, 0.6, y + (n1 - 0.5) * 1.6); c *= 1.0 - 0.55 * wet; diffuseColor.rgb = c;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(0.94, 0.38, wet); roughnessFactor = mix(roughnessFactor, 0.6, sn);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifndef LITE
      { float s = 1.0 / 46.0, k = (0.25 + 0.95 * rockW) * uL.z; vec3 a = texture2D(tRockN, vWp.zy * s).xyz * 2.0 - 1.0, b = texture2D(tRockN, vWp.xz * s).xyz * 2.0 - 1.0, c2 = texture2D(tRockN, vWp.xy * s).xyz * 2.0 - 1.0;
        vec3 q = wn0 + k * (vec3(0.0, a.y, a.x) * triW.x + vec3(b.x, 0.0, b.y) * triW.y + vec3(c2.x, c2.y, 0.0) * triW.z); normal = normalize((viewMatrix * vec4(normalize(q), 0.0)).xyz); }
      #endif`); };
  m.customProgramCacheKey = () => (lite ? 'landL' : 'land1'); return m;
}
/** Adds cracked, wind-carved relief to the (vertex-coloured) iceberg material. */
export function icePatch(m) {
  if (!Land.tex || Perf.on) return m; const U = { tRock: { value: Land.tex.c }, tRockN: { value: Land.tex.n }, tGround: { value: Land.tex.g }, uL: { value: new THREE.Vector4() } }; m.flatShading = false; m.roughness = 0.34;
  m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT).replace('#include <project_vertex>', VERT2);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + TRI).replace('#include <color_fragment>', `#include <color_fragment>
      vec3 wn0 = normalize(vWn); triW = pow(abs(wn0), vec3(5.0)); triW /= triW.x + triW.y + triW.z; float rk = tri3(tRock, 1.0 / 60.0).g; float cv = smoothstep(0.62, 0.38, rk); diffuseColor.rgb = mix(diffuseColor.rgb * (0.82 + 0.42 * rk), vec3(0.10, 0.42, 0.62), cv * 0.55 * smoothstep(0.75, 0.2, wn0.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.92, 0.98), smoothstep(0.55, 0.85, wn0.y) * 0.7);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float s = 1.0 / 60.0, k = 0.85; vec3 a = texture2D(tRockN, vWp.zy * s).xyz * 2.0 - 1.0, b = texture2D(tRockN, vWp.xz * s).xyz * 2.0 - 1.0, c2 = texture2D(tRockN, vWp.xy * s).xyz * 2.0 - 1.0; vec3 q = wn0 + k * (vec3(0.0, a.y, a.x) * triW.x + vec3(b.x, 0.0, b.y) * triW.y * 0.5 + vec3(c2.x, c2.y, 0.0) * triW.z); normal = normalize((viewMatrix * vec4(normalize(q), 0.0)).xyz); }`); };
  m.customProgramCacheKey = () => 'ice1'; m.needsUpdate = true; return m;
}

/** Forests, palms, bushes and shore boulders as instanced Blender meshes. Returns the objects so the world can hide them far away. */
export function plant(isl, g, hAt, q) {
  const src = Models.cache.pbr_flora; if (!src) return []; const F = {}; src.scene.traverse((o) => { if (o.isMesh) F[o.name.replace(/[._]\d+$/, (s) => (/^(Pine|Rock)/.test(o.name) ? s : ''))] = o; }); const out = [], k = [0.4, 0.65, 1, 1][q] * (Perf.on ? 0.5 : 1);
  const mat = plant.mat || (plant.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide })), rockM = plant.rock || (plant.rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }));
  const m4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), col = new THREE.Color();
  const scatter = (name, n, seed, ok, size, sink, rock) => { const src2 = F[name]; n = Math.round(n * k); if (!src2 || !n) return; const im = new THREE.InstancedMesh(src2.geometry, rock ? rockM : mat, n); let c = 0;
    for (let i = 0; i < n * 5 && c < n; i++) { const a = hash(i, isl.seed, seed) * 6.283, d = Math.sqrt(hash(i, isl.seed, seed + 1)), x = Math.cos(a) * d * isl.r * 1.02, z = Math.sin(a) * d * isl.r * 1.02, h = hAt(x, z), sl = Math.hypot(hAt(x + 4, z) - h, hAt(x, z + 4) - h) / 4; if (!ok(h, sl, x, z, i, d)) continue;
      const s = size * (0.65 + 0.8 * hash(i, isl.seed, seed + 2) ** 2); E.set(rock ? hash(i, 1, seed) * 6 : (hash(i, 1, seed) - 0.5) * 0.1, hash(i, 2, seed) * 6.283, rock ? hash(i, 3, seed) * 6 : (hash(i, 3, seed) - 0.5) * 0.1); m4.compose(P.set(x, h - sink * s, z), Q.setFromEuler(E), S.set(s, s * (0.9 + 0.25 * hash(i, 4, seed)), s)); im.setMatrixAt(c, m4); const t = 0.75 + 0.5 * hash(i, 5, seed); im.setColorAt(c++, col.setRGB(isl.ice && rock ? t * 2.2 : t * (0.9 + 0.2 * hash(i, 6, seed)), isl.ice && rock ? t * 2.5 : t, isl.ice && rock ? t * 2.9 : t * 0.95)); }
    im.count = c; im.castShadow = q >= 2; im.receiveShadow = true; im.computeBoundingSphere(); im.userData.rock = !!rock || name === 'Bush'; g.add(im); out.push(im); };
  const grove = (x, z) => Math.sin(x * 0.021 + isl.seed) * Math.sin(z * 0.024 + isl.seed * 2) + Math.sin(x * 0.053 + z * 0.047) * 0.4, big = isl.r / 300, lim = isl.h > 130 ? isl.h * 0.56 : 1e4;
  if (!isl.ice) { const dens = isl.kind === 'enemy' ? 0.5 : isl.id === 'redoubt' ? 0.4 : 1, tropic = isl.id === 'coral' || isl.kind === 'enemy';
    if (isl.id !== 'coral') { const ok = (h, sl, x, z) => h > 6 && h < lim && sl < 0.85 && grove(x, z) > -0.25; scatter('Pine_0', 520 * big * dens, 11, ok, 1.55, 0.3); scatter('Pine_1', 420 * big * dens, 21, ok, 1.7, 0.3); }
    scatter('Palm', (tropic ? 170 : 40) * big, 31, (h, sl) => h > 2.6 && h < 9 && sl < 0.5, 1.7, 0.1); scatter('Bush', 260 * big, 41, (h, sl) => h > 3.5 && h < lim && sl < 0.9, 1.5, 0.15); }
  for (let v = 0; v < 3; v++) scatter('Rock_' + v, 90 * big, 51 + v * 10, (h, sl, x, z, i, d) => h > -2.2 && (h < 3.2 || (sl > 0.7 && i % 3 === 0)), 3.6 + v * 1.4, 0.25, true);
  return out;
}

const HARB = { spawn: 'base', fort: 'base', frost: 'base', port: 'port', drydock: 'yard' };
export const isHarbour = (isl) => !!HARB[isl.id] && Models.known('pbr_' + HARB[isl.id]);
/** Loads the detailed harbours and rigs one after another in the background and drops them into the world. */
export async function placeBuildings(world, islands, mats) {
  world.nightGlass = []; world.sites = []; const lampM = new THREE.MeshBasicMaterial({ color: 0x4a4638 }), bulb = new THREE.SphereGeometry(0.42, 8, 6), bigB = new THREE.SphereGeometry(0.8, 8, 6); world.nightMats.push([lampM, 0x4a4638, 0xffe2a8]);
  const drop = (key, isl, s, ry, y) => { const g = world.islandGroup.getObjectByName(isl.id), made = g && Models.make(key); if (!made) return; const o = made.scene, share = new Map(), lamps = [], red = [];
    o.traverse((c) => { if (c.isMesh) { const nm = c.material.name; if (!share.has(nm)) { share.set(nm, c.material); if (c.material.roughnessMap) { c.material.aoMap = c.material.roughnessMap; c.material.aoMapIntensity = 0.8; } if (/^Glass/.test(nm)) { c.material.emissive = new THREE.Color(0xffcf8a); c.material.emissiveIntensity = 0; world.nightGlass.push(c.material); } } c.material = share.get(nm); c.receiveShadow = true; c.castShadow = !/^Rail/.test(nm); } else if (/^Lamp_/.test(c.name)) lamps.push(c.position); else if (/^Beacon_/.test(c.name)) red.push(c.position); else if (/^Flare/.test(c.name)) { const fm = (c2, o2) => new THREE.MeshBasicMaterial({ color: c2, transparent: true, opacity: o2, blending: THREE.AdditiveBlending, depthWrite: false }), fl = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8).scale(1, 2.6, 1).translate(0, 2.2, 0), fm(0xffc060, 0.9)); fl.add(new THREE.Mesh(new THREE.SphereGeometry(1.9, 10, 8).scale(1, 2.2, 1).translate(0, 3, 0), fm(0xff5a10, 0.45))); fl.position.copy(c.position); c.parent.add(fl); world.flames.push(fl); } });
    if (lamps.length) { const im = new THREE.InstancedMesh(bulb, lampM, lamps.length), m = new THREE.Matrix4(); lamps.forEach((p, i) => im.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z))); im.computeBoundingSphere(); o.add(im); }
    const far = [], cast = []; o.traverse((c) => { if (!c.isMesh) return; const nm = c.name + '|' + (c.parent?.name || ''); if (/Rails|Detail/.test(nm) || c.isInstancedMesh) far.push(c); if (c.castShadow) cast.push(c); }); world.sites.push({ x: isl.x, z: isl.z, r: isl.r, far, cast });
    for (const p of red) { const b = new THREE.Mesh(bigB, mats.warn); b.position.copy(p); o.add(b); }
    o.scale.setScalar(s); o.rotation.y = ry; o.position.y = y; g.add(o); };
  await new Promise((r) => setTimeout(r, 1200)); // let the battle start first
  for (const isl of islands) { const k = isl.kind === 'oil' ? 'rig' : HARB[isl.id]; if (!k || !(await Models.lazy('pbr_' + k))) continue; if (world.dead) return; if (k === 'rig') drop('pbr_rig', isl, 1.6, isl.seed, 0); else drop('pbr_' + k, isl, isl.r / 108, isl.seed * 0.9, 0); }
  world.placed = true;
}
