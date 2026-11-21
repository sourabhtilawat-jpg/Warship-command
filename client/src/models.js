// GLB model registry: loads the user-supplied art once, hands out clones.
// All assets are glTF 2.0 with an embedded idle clip and no external textures, so they inline cleanly
// into the single-file party build. If any file fails to load the game silently falls back to procedural art.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import carrier from './models/Aircraft_Carrier.glb?url';
import battle from './models/Heavy_Battleship.glb?url';
import destroyer from './models/Stealth_Destroyer.glb?url';
import sub from './models/Nuclear_Submarine.glb?url';
import single from './models/Single_Peak_Mountain.glb?url';
import twin from './models/Twin_Peak_Mountain.glb?url';
import mesa from './models/Mesa_Mountain.glb?url';
import substation from './models/Electrical_Substation.glb?url';
import shark from './models/animated_shark.glb?url';
import dolphin from './models/animated_dolphin.glb?url';
import fish from './models/animated_tropical_fish.glb?url';

const EXTRA = import.meta.glob('./models/*.glb', { query: '?url', import: 'default', eager: true });
const URLS = { carrier, battle, destroyer, sub, single, twin, mesa, substation, shark, dolphin, fish };
for (const [p, u] of Object.entries(EXTRA)) if (!Object.values(URLS).includes(u)) URLS[p.split('/').pop().replace('.glb', '')] = u; // expansion pack: keyed by file name
// Tracks that would fight the game's own physics/aiming: hull bobbing, sub dive loop, turret spin.
/** Harbour scenes ship as ~150-190 separate meshes; bake them into one vertex-coloured mesh so a harbour costs 1-2 draw calls (big FPS win on phones). */
function mergeStatic(scene) {
  scene.updateMatrixWorld(true); const geos = [], dead = [];
  scene.traverse((o) => { if (!o.isMesh || !o.geometry.attributes.position || o.name === 'ocean') return;
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.attributes.color) { const c = g.attributes.color; const a = new Float32Array(c.count * 3); for (let i = 0; i < c.count; i++) { a[i * 3] = c.getX(i); a[i * 3 + 1] = c.getY(i); a[i * 3 + 2] = c.getZ(i); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); }
    else g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.7), 3));
    geos.push(g); dead.push(o); });
  if (!geos.length) return; for (const o of dead) o.parent?.remove(o);
  const m = new THREE.Mesh(mergeGeometries(geos, false), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.1 }));
  m.name = 'harbour_merged'; m.castShadow = m.receiveShadow = true; m.frustumCulled = true; scene.add(m);
}
/** The mountain assets scatter trees/rocks/grass at heights that don't follow their own terrain (they float). Drop each onto the surface. */
function fitProps(scene) {
  scene.updateMatrixWorld(true); let terr = null; scene.traverse((o) => { if (o.isMesh && /Terrain/.test(o.name)) terr = o; }); if (!terr) return;
  const ray = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0);
  const hAt = (x, z) => { ray.set(new THREE.Vector3(x, 60, z), dn); const h = ray.intersectObject(terr, false)[0]; return h ? h.point.y : 0; };
  const minY = (o) => { o.geometry.computeBoundingBox(); return o.geometry.boundingBox.min.y; };
  const trunks = [], canopies = [], other = [];
  scene.traverse((o) => { if (!o.isMesh) return; if (/^Pine_Trunk/.test(o.name)) trunks.push(o); else if (/^Pine_Canopy/.test(o.name)) canopies.push(o); else if (/^(Wind_Sway|Cliff_Rock)/.test(o.name)) other.push(o); });
  for (const t of trunks) {
    const h = hAt(t.position.x, t.position.z), ny = h - minY(t) - 0.04, d = ny - t.position.y; t.position.y = ny;
    let best = null, bd = 1e9; for (const c of canopies) { const e = Math.hypot(c.position.x - t.position.x, c.position.z - t.position.z); if (e < bd) { bd = e; best = c; } } if (best && bd < 0.2) { best.position.y += d; canopies.splice(canopies.indexOf(best), 1); }
  }
  for (const c of canopies) c.position.y = hAt(c.position.x, c.position.z) + 0.4;
  for (const o of other) o.position.y = hAt(o.position.x, o.position.z) - minY(o) * (/Rock/.test(o.name) ? 0.45 : 1);
}
const DROP = /^(Hull_Animation_Root\.|Floating_Hull_Root\.|.*Turret.*\.rotation)/;

export const Models = {
  enabled: true, ready: false, failed: [], cache: {},
  /** Load everything; never rejects. */
  async load() {
    const L = new GLTFLoader();
    await Promise.all(Object.entries(URLS).map(async ([k, url]) => {
      try {
        const g = await L.loadAsync(url);
        g.scene.traverse((o) => {
          if (o.name === 'Hull_Animation_Root') { o.scale.set(1, 1, 1); if (o.isMesh) o.geometry = new THREE.BufferGeometry(); } // asset ships it at scale 0 (hides the hull)
          if (o.isMesh && o.geometry.attributes.position) { o.geometry.userData.shared = true; o.castShadow = o.receiveShadow = true; }
        });
        if (/^(single|twin|mesa)$/.test(k)) fitProps(g.scene);
        if (/^harbour_/.test(k)) mergeStatic(g.scene);
        g.animations.forEach((c) => { c.tracks = c.tracks.filter((t) => !DROP.test(t.name)); });
        this.cache[k] = { scene: g.scene, clips: g.animations };
      } catch (e) { this.failed.push(k); console.warn('GLB failed', k, e); }
    }));
    this.ready = true; return this;
  },
  has(k) { return this.enabled && !!this.cache[k]; },
  /** Independent copy (own skeleton/nodes; geometry shared, materials cloned so paint is per-ship). */
  make(k) {
    const c = this.cache[k]; if (!c) return null;
    const scene = skClone(c.scene);
    scene.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map((x) => x.clone()) : o.material.clone(); });
    return { scene, clips: c.clips };
  },
  box(k) { const c = this.cache[k]; return c ? new THREE.Box3().setFromObject(c.scene) : null; },
};
