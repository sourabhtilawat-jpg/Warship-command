// Visible battle damage: scorch/hole decals that stay on a hull where it was hit, and a destroyed ship that breaks in two.
// Halves are clones of the high-detail hull whose materials are clipped by a plane through the break (so no geometry is
// rebuilt), each hinged on the break, with a charred glowing cap so the cut does not look hollow.
import * as THREE from 'three';

const MAX_MARKS = 18;
let geoMark, matScorch, matEmber, matHole;
function init() {
  if (geoMark) return; geoMark = new THREE.CircleGeometry(1, 9);
  matScorch = new THREE.MeshBasicMaterial({ color: 0x0d0907, transparent: true, opacity: 0.82, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
  matHole = new THREE.MeshBasicMaterial({ color: 0x020202, transparent: true, opacity: 0.95, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, side: THREE.DoubleSide });
  matEmber = new THREE.MeshBasicMaterial({ color: 0xff7a1c, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide });
}
export function tickDamage(t) { if (matEmber) matEmber.opacity = 0.55 + 0.3 * Math.sin(t * 7) + 0.1 * Math.sin(t * 17); }

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _n = new THREE.Vector3();
// wx,wy,wz: world hit point. dmg: damage dealt (scales the mark).
export function addHitMark(mesh, def, wx, wy, wz, dmg) {
  const hi = mesh?.hi; if (!hi || def.sub || def.monster) return; init(); hi.updateMatrixWorld(true);
  const p = hi.worldToLocal(_v.set(wx, wy, wz)); const L = def.len, B = def.beam, H = def.height;
  p.x = THREE.MathUtils.clamp(p.x, -B * 0.5, B * 0.5); p.z = THREE.MathUtils.clamp(p.z, -L * 0.48, L * 0.48); p.y = THREE.MathUtils.clamp(p.y, 0.4, H * 1.1);
  const side = Math.abs(p.x) > B * 0.18 && p.y < H * 0.85; // a flank hit → mark on the side; otherwise on the deck / superstructure
  _n.set(side ? Math.sign(p.x) : 0, side ? 0.12 : 1, 0).normalize(); if (side) p.x = Math.sign(p.x) * (Math.abs(p.x) + 0.05); else p.y += 0.12;
  let grp = hi.userData.dmg; if (!grp) { grp = hi.userData.dmg = new THREE.Group(); grp.name = 'dmgmarks'; hi.add(grp); }
  const r = THREE.MathUtils.clamp(Math.sqrt(dmg) * 0.5 * Math.pow(L / 100, 0.35), 1.6, 11), big = dmg > 140;
  const g = new THREE.Group(); g.position.copy(p); _q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _n); g.quaternion.copy(_q); g.rotateZ(Math.random() * 6.28);
  const sc = new THREE.Mesh(geoMark, matScorch); sc.scale.set(r * (1 + Math.random() * 0.5), r * (0.8 + Math.random() * 0.4), 1); g.add(sc);
  if (big) { const ho = new THREE.Mesh(geoMark, matHole); ho.scale.set(r * 0.5, r * 0.42, 1); ho.position.z = 0.02; g.add(ho); }
  const em = new THREE.Mesh(geoMark, matEmber); em.scale.set(r * 0.4, r * 0.34, 1); em.position.z = 0.04; em.userData.ember = 1; g.add(em);
  grp.add(g); while (grp.children.length > MAX_MARKS) grp.remove(grp.children[0]);
}

// ---------------------------------------------------------------- break in two
export function canSplit(def) { return !!(!def.sub && !def.monster && !def.heli && !def.air && def.len >= 40 && def.design); }

export function splitShip(scene, mesh, def) {
  init(); const hi = mesh.hi; if (!hi) return null; const L = def.len, B = def.beam, H = def.height, zc = -L * 0.04 + (Math.random() - 0.5) * L * 0.14;
  const halves = [];
  for (const bow of [true, false]) {
    const outer = new THREE.Group(), pivot = new THREE.Group(); pivot.position.set(0, 0, zc); outer.add(pivot);
    const inner = hi.clone(true); inner.position.set(0, 0, -zc); inner.rotation.set(0, 0, 0); inner.scale.set(1, 1, 1); inner.visible = true; pivot.add(inner);
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, bow ? -1 : 1), 0), local = plane.clone(), cache = new Map();
    inner.traverse((o) => {
      if (o.userData?.ember) o.userData.ember = 1;
      if (!o.isMesh || !o.material) return; if (o.material === matScorch || o.material === matHole || o.material === matEmber) return;
      const conv = (m) => { let c = cache.get(m); if (c) return c; c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.clippingPlanes = [plane]; c.clipShadows = true; c.side = m.side; cache.set(m, c); return c; };
      o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
    });
    // keep only the dmg marks that belong on this half
    const dm = inner.getObjectByName('dmgmarks'); if (dm) for (const g of [...dm.children]) { const z = g.position.z; if (bow ? z > zc : z < zc) dm.remove(g); }
    // charred cap over the break
    const cap = new THREE.Group(); const dark = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0x1b120d, side: THREE.DoubleSide })); const glow = new THREE.Mesh(new THREE.CircleGeometry(1, 20), new THREE.MeshBasicMaterial({ color: 0xff6a12, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    dark.scale.set(B * 0.47, H * 0.62, 1); glow.scale.set(B * 0.33, H * 0.42, 1); glow.position.z = bow ? 0.06 : -0.06; cap.add(dark, glow); cap.position.set(0, H * 0.3, 0); if (!bow) cap.rotation.y = Math.PI; pivot.add(cap);
    scene.add(outer); halves.push({ bow, outer, pivot, plane, local, glow, cache });
  }
  mesh.root.visible = false; // the original stays in the graph (sinkFx uses its transform) but is not drawn
  const ang = 0.42 + Math.min(0.35, L / 900), drift = L * 0.05;
  return {
    mesh, halves, t: 0,
    update(dt, sinkT, root) {
      this.t += dt; const k = Math.min(1, sinkT / 4.5), e = k * k * (3 - 2 * k);
      for (const h of halves) {
        h.outer.position.copy(root.position); h.outer.quaternion.copy(root.quaternion);
        const s = h.bow ? 1 : -1;
        h.pivot.rotation.x = s * ang * e; h.pivot.rotation.z = s * 0.14 * e; h.pivot.position.set(0, -e * H * (h.bow ? 0.25 : 0.55) - e * e * H * 0.4, zc + (h.bow ? -1 : 1) * drift * e);
        h.glow.material.opacity = 0.45 + 0.3 * Math.sin(this.t * 9 + (h.bow ? 0 : 2)) + 0.1 * Math.sin(this.t * 21);
        h.pivot.updateMatrixWorld(true); h.plane.copy(h.local).applyMatrix4(h.pivot.matrixWorld);
      }
    },
    // world position of the break (for fire / explosions)
    breakPoint(out) { return root_localToWorld(mesh.root, out.set(0, H * 0.35, zc)); },
    dispose() { for (const h of halves) { scene.remove(h.outer); for (const c of h.cache.values()) c.dispose(); h.outer.traverse((o) => { if (o.geometry && o.geometry.userData?.own) o.geometry.dispose(); }); } mesh.root.visible = true; this.halves = []; },
  };
}
function root_localToWorld(root, v) { root.updateMatrixWorld(); return root.localToWorld(v); }
