// GLB model registry: loads the user-supplied art once, hands out clones.
// All assets are glTF 2.0 with an embedded idle clip and no external textures, so they inline cleanly
// into the single-file party build. If any file fails to load the game silently falls back to procedural art.
import * as THREE from 'three';
import { Land } from './land.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import fish from './models/animated_tropical_fish.glb?url';

const EXTRA = import.meta.glob('./models/*.glb', { query: '?url', import: 'default', eager: true });
// Detailed Blender models (tools/blender): textured, so each is decoded only when that ship/monster/place is actually needed (phone memory).
const PBR_URLS = Object.fromEntries(Object.entries(import.meta.glob('./models/pbr/*.glb', { query: '?url', import: 'default', eager: true })).map(([p, u]) => [p.split('/').pop().replace('.glb', ''), u]));
const URLS = { fish };
for (const [p, u] of Object.entries(EXTRA)) if (!Object.values(URLS).includes(u)) URLS[p.split('/').pop().replace('.glb', '')] = u; // expansion pack: keyed by file name
// Tracks that would fight the game's own physics/aiming: hull bobbing, sub dive loop, turret spin.
// Shark and dolphin: Blender-sculpted, swum by a vertex shader (tail beat) instead of a skeleton.
export const SWIM = { uT: { value: 0 } };
function swim(m, ph) {
  const vert = m.userData.swim === 'v'; m.onBeforeCompile = (sh) => { sh.uniforms.uT = SWIM.uT; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 _limb; uniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>
    transformed.${vert ? 'y' : 'x'} += sin(uT * ${vert ? '7.0' : '4.6'} + ${ph.toFixed(2)} - _limb.x * 3.0) * _limb.x * _limb.x * abs(_limb.z) * ${vert ? '0.22' : '0.5'};`); }; const k = 'swim' + vert + ph.toFixed(2); m.customProgramCacheKey = () => k; return m;
}
const loader = () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
/** Phones: cap texture size so a mixed fleet stays within memory. */
function capTextures(scene, max) {
  const seen = new Set(); scene.traverse((o) => { if (!o.isMesh) return; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) { const t = o.material[k]; if (!t || seen.has(t)) continue; seen.add(t); t.anisotropy = max <= 1024 ? 2 : 4;
    const im = t.image; if (!im || Math.max(im.width, im.height) <= max) continue; const c = document.createElement('canvas'), q = max / Math.max(im.width, im.height); c.width = im.width * q; c.height = im.height * q; const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height); im.close?.(); t.image = c; t.needsUpdate = true; } });
}
const DROP = /^(Hull_Animation_Root\.|Floating_Hull_Root\.|.*Turret.*\.rotation)/;

export const Models = {
  enabled: true, ready: false, failed: [], cache: {}, loading: {}, texMax: 4096,
  /** Load everything; never rejects. */
  async load() {
    const L = loader(); this.texMax = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.deviceMemory || 8) <= 4 ? 1024 : 4096;
    await Promise.all(Object.entries(URLS).map(async ([k, url]) => {
      try {
        const g = await L.loadAsync(url);
        g.scene.traverse((o) => {
          if (o.name === 'Hull_Animation_Root') { o.scale.set(1, 1, 1); if (o.isMesh) o.geometry = new THREE.BufferGeometry(); } // asset ships it at scale 0 (hides the hull)
          if (o.isMesh && o.geometry.attributes.position) { o.geometry.userData.shared = true; o.castShadow = o.receiveShadow = true; }
        });
        g.animations.forEach((c) => { c.tracks = c.tracks.filter((t) => !DROP.test(t.name)); });
        this.cache[k] = { scene: g.scene, clips: g.animations };
      } catch (e) { this.failed.push(k); console.warn('GLB failed', k, e); }
    }));
    await Promise.all([Land.load(), this.lazy('pbr_flora'), ...[['shark', 4.4, 'h'], ['dolphin', 2.9, 'v']].map(async ([k, len, ax]) => { if (!(await this.lazy('pbr_' + k))) return; const w = new THREE.Group(), g = this.cache['pbr_' + k].scene, bb = new THREE.Box3().setFromObject(g); // re-wrapped nose along +X as the sea-life code expects
      g.scale.setScalar(len / (bb.max.z - bb.min.z)); g.rotation.y = -Math.PI / 2; g.traverse((o) => { if (o.isMesh) { o.material.metalnessMap = null; o.material.metalness = 0; o.material.userData.swim = ax; } }); w.add(g); this.cache[k] = { scene: w, clips: [] }; })]);
    this.ready = true; return this;
  },
  known(k) { return this.enabled && !!PBR_URLS[k]; },
  /** Load one detailed model on demand; resolves true when make(k) will work. */
  lazy(k) {
    if (this.cache[k]) return Promise.resolve(true); if (!this.known(k)) return Promise.resolve(false);
    return this.loading[k] ||= loader().loadAsync(PBR_URLS[k]).then((g) => { g.scene.traverse((o) => { if (o.isMesh) { o.geometry.userData.shared = true; o.castShadow = o.receiveShadow = true; } }); capTextures(g.scene, this.texMax); this.cache[k] = { scene: g.scene, clips: g.animations }; return true; }).catch((e) => { this.failed.push(k); console.warn('GLB failed', k, e); return false; });
  },
  has(k) { return this.enabled && !!this.cache[k]; },
  /** Independent copy (own skeleton/nodes; geometry shared, materials cloned so paint is per-ship). */
  make(k) {
    const c = this.cache[k]; if (!c) return null;
    const scene = skClone(c.scene);
    scene.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone(); }); const ph = Math.round(Math.random() * 6); scene.traverse((o) => { if (o.isMesh && o.material.userData?.swim) swim(o.material, ph); });
    return { scene, clips: c.clips };
  },
  box(k) { const c = this.cache[k]; return c ? new THREE.Box3().setFromObject(c.scene) : null; },
};
