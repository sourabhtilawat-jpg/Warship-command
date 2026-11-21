// Floating ammo crates: a bobbing orange crate with a buoy and a light beam you can see from far away. Server owns pickup.
import * as THREE from 'three';
let GEO = null, MAT = null;
function assets() {
  if (GEO) return; GEO = { box: new THREE.BoxGeometry(5, 3.4, 5), band: new THREE.BoxGeometry(5.3, 0.5, 5.3), buoy: new THREE.TorusGeometry(3.4, 0.7, 8, 20), beam: new THREE.CylinderGeometry(0.6, 1.6, 90, 10, 1, true) };
  MAT = { box: new THREE.MeshStandardMaterial({ color: 0xd9822b, roughness: 0.6, metalness: 0.2 }), band: new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.7 }), buoy: new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0x401000, roughness: 0.5 }),
    beam: new THREE.MeshBasicMaterial({ color: 0xffc247, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }) };
}
function build(drop) {
  assets(); const g = new THREE.Group(), b = new THREE.Mesh(GEO.box, MAT.box); b.position.y = 1.4; g.add(b); const band = new THREE.Mesh(GEO.band, MAT.band); band.position.y = 1.4; g.add(band);
  const r = new THREE.Mesh(GEO.buoy, MAT.buoy); r.rotation.x = Math.PI / 2; r.position.y = 0.4; g.add(r);
  const beam = new THREE.Mesh(GEO.beam, drop ? MAT.beam.clone() : MAT.beam); beam.position.y = 46; if (drop) beam.material.color.set(0x7dff9a); g.add(beam); g.userData.beam = beam; return g;
}
export class Crates {
  constructor(scene) { this.scene = scene; this.map = new Map(); this.list = []; }
  sync(arr) { // [[id,x,z,drop]]
    this.list = arr.map(([id, x, z, drop]) => ({ id, x, z, drop }));
    const seen = new Set();
    for (const c of this.list) { seen.add(c.id); if (!this.map.has(c.id)) { const m = build(c.drop); m.position.set(c.x, 0, c.z); this.scene.add(m); this.map.set(c.id, { m, c, ph: Math.random() * 6 }); } }
    for (const [id, e] of this.map) if (!seen.has(id)) { this.scene.remove(e.m); this.map.delete(id); }
  }
  update(t, waveH) { for (const e of this.map.values()) { const y = waveH ? waveH(e.c.x, e.c.z) : 0; e.m.position.y = y + Math.sin(t * 1.4 + e.ph) * 0.25; e.m.rotation.z = Math.sin(t * 1.1 + e.ph) * 0.08; e.m.rotation.y += 0.004; if (e.m.userData.beam) e.m.userData.beam.material.opacity = 0.25 + 0.15 * Math.sin(t * 3 + e.ph); } }
  nearest(x, z) { let best = null, bd = 1e12; for (const c of this.list) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } } return best && { ...best, d: Math.sqrt(bd) }; }
  clear() { for (const e of this.map.values()) this.scene.remove(e.m); this.map.clear(); this.list = []; }
}
