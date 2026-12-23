import { Perf } from './perf.js';
// Wraps a user-supplied GLB hull so it satisfies the same `parts` contract as the procedural factory
// (turret pivots for aimTurrets, nav lights, night glass, animation mixer). Models are low-poly blockouts,
// so they are stretched to the game's hull proportions and spaced out rather than uniformly scaled.
// Also mounts the loadout's weapon GLBs on deck and puts animated sailors (officer, gunners, loaders, deck crew) aboard.
import * as THREE from 'three';
import { Models } from './models.js';
import { slotLoadout } from '../../shared/data.js';

const KIND = { A: 'Patrol_Gunboat', B: 'Frigate', C: 'destroyer', D: 'battle', E: 'carrier', F: 'sub' };
const BY_ID = { viper: 'Patrol_Gunboat', sentinel: 'Patrol_Gunboat', hornet: 'Patrol_Gunboat', bulwark: 'Patrol_Gunboat', havoc: 'Corvette', tempest: 'Frigate', marlin: 'Littoral_Combat_Ship',
  aegis: 'Guided_Missile_Destroyer', titan: 'Missile_Cruiser', phantom: 'destroyer', sentry: 'Guided_Missile_Destroyer', dreadnought: 'battle', bastion: 'Dreadnought', atomic: 'battle', leviathan: 'Dreadnought', falcon: 'Amphibious_Assault_Ship', colossus: 'carrier', poseidon: 'carrier',
  corsair: 'Corvette', mercy: 'Hospital_Support_Ship', frostbreaker: 'Arctic_Icebreaker', valkyrie: 'Missile_Cruiser', landfall: 'Amphibious_Assault_Ship' };
const HULLISH = /Hull$|^Deck$|Flight_Deck|Armoured_Deck|Stripe|Pressure/;   // nodes stretched along the length
export const glbKind = (def) => { if (def.design?.sub !== true && def.cat !== 'F') return null; const k = BY_ID[def.id] || KIND[def.cat]; return k && Models.has(k) ? k : null; };   // surface hulls are procedural (ships.js); only submarines use GLB hulls

// weapon id -> mount model (by ship length) and where on deck it goes: [forward fraction of L, side fraction of half-beam]
const MOUNT = {
  gun_small: (L) => (L < 50 ? 'Twin_Heavy_Machine_Gun' : L < 110 ? '25mm_Remote_Weapon_Station' : '30mm_Autocannon'),
  cannon_sec: (L) => (L < 100 ? '76mm_Compact_Cannon' : '127mm_Naval_Cannon'), cannon_main: () => 'Dual_127mm_Turret', railgun: () => 'Naval_Railgun',
  missile: (L) => (L < 70 ? '24_Round_Rocket_Pod' : 'VLS_8_Cell'), cruise: () => 'VLS_16_Cell', harpoon: () => 'Harpoon_Launcher',
  torpedo: () => 'Triple_Torpedo_Tubes', depth: (L) => (L < 90 ? 'Depth_Charge_Rack' : 'AntiSub_Rocket_Launcher'),
  aa_gun: (L) => (L < 110 ? 'Bofors_40mm' : 'Flak_Cannon'), ciws: (L) => (L < 150 ? 'Phalanx_CIWS' : 'Goalkeeper_CIWS'), laser: () => 'Laser_Defence_Turret', searam: () => 'SeaRAM_Launcher',
};
const GROUP = { gun_small: 'gun', cannon_sec: 'gun', cannon_main: 'gun', railgun: 'gun', missile: 'msl', cruise: 'msl', harpoon: 'msl', torpedo: 'sub', depth: 'sub', aa_gun: 'aa', ciws: 'aa', laser: 'aa', searam: 'aa' };
const SLOTS = {
  gun: [[0.2, 0.5], [0.2, -0.5], [-0.24, 0.5], [-0.24, -0.5], [0.06, 0.55], [0.06, -0.55]],
  msl: [[0.04, 0.42], [0.04, -0.42], [-0.1, 0.42], [-0.1, -0.42], [0.14, 0.42], [0.14, -0.42]],
  sub: [[-0.32, 0.55], [-0.32, -0.55], [-0.4, 0.55], [-0.4, -0.55]],
  aa: [[0.32, 0.4], [-0.16, 0.52], [0.32, -0.4], [-0.16, -0.52], [-0.44, 0.3], [-0.44, -0.3]],
};

export function mountWeapons(def, opts, hi, parts, L, B, s, deckY, proc) {
  const used = { gun: 0, msl: 0, sub: 0, aa: 0 }; let ms = s * 0.55;
  for (const [w, n] of slotLoadout(def, opts.up)) {
    const fn = MOUNT[w], grp = GROUP[w]; if (!fn || !grp) continue;
    const key = fn(L); if (!Models.has(key)) continue;
    const count = Math.max(1, Math.min(3, Math.ceil(n / 2)));
    for (let i = 0; i < count && used[grp] < SLOTS[grp].length; i++) {
      const [fz, sd] = SLOTS[grp][used[grp]++]; const made = Models.make(key); if (!made) continue;
      const wrap = new THREE.Group(); wrap.rotation.y = Math.PI / 2; wrap.add(made.scene);
      let sc = ms, px = sd * B * 0.5 * 0.7, py = deckY;
      if (proc) { // procedural hull: size each mount to the ship (fraction of length) and sit it on the local deck
        const bb = new THREE.Box3().setFromObject(made.scene), ext = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z, 0.01), frac = { gun: key.startsWith('Dual') || key.includes('Rail') ? 0.075 : 0.04, msl: 0.055, sub: 0.045, aa: 0.03 }[grp];
        sc = Math.max(1.6, Math.min(L * frac, 14)) / ext; const st = proc.deckAt(proc.stations, -fz * L); px = sd * st.w * 0.62; py = proc.fixedDeck ?? st.sheer; if (proc.skip && proc.skip(-fz * L)) continue;
      }
      wrap.scale.setScalar(sc); wrap.position.set(px, py, -fz * L); hi.add(wrap);
      const mx = new THREE.AnimationMixer(made.scene); for (const c of made.clips) { const a = mx.clipAction(c); a.play(); a.time = Math.random() * c.duration; }
      (parts.mixers = parts.mixers || []).push(mx);
      const T = made.scene.getObjectByName('Traverse_Turret'); if (T && grp !== 'sub') parts.turrets.push({ pivot: T, gun: T, bp: new THREE.Group(), len: 2 * (proc ? wrap.scale.x : ms), base: wrap.position.clone(), main: false, n: 1, mount: true });
    }
  }
}

/** Sailors: an officer on the bridge wing, gunner+loader pairs at the guns, deck crew along the rails. Cosmetic, client-only. */
export function addCrew(def, hi, parts, L, B, s, deckY, deckFn) {
  const cs = 0.8 * Math.max(1, Math.min(2.6, Math.sqrt(L / 60))) * 1.5 * (parts.yard ? 2.2 : 1), group = new THREE.Group(); group.name = 'crew'; const mixers = []; let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const put = (key, x, z, ry) => {
    if (!Models.has(key)) return; const made = Models.make(key); if (!made) return;
    const o = new THREE.Group(); o.add(made.scene); o.scale.setScalar(cs); o.position.set(x, deckFn ? deckFn(z) : deckY, z); o.rotation.y = ry; group.add(o);
    const mx = new THREE.AnimationMixer(made.scene); for (const c of made.clips) { const a = mx.clipAction(c); a.play(); a.time = rnd() * c.duration; a.timeScale = 0.8 + rnd() * 0.5; } mixers.push(mx);
  };
  const half = B * 0.5 * 0.62;
  put('Naval_Officer', half * 0.5, L * 0.04, Math.PI * 0.5);
  const guns = parts.turrets.filter((t) => !t.mount).slice(0, 3);
  for (const t of guns) { const p = t.pivot.getWorldPosition(new THREE.Vector3()); hi.worldToLocal(p); put('Deck_Gunner', p.x + 1.9 * cs, p.z + 0.3, -Math.PI / 2); put('Cannon_Loader', p.x - 1.9 * cs, p.z - 0.3, Math.PI / 2); }
  const n = Math.max(2, Math.min(10, Math.round(L / 28)));
  for (let i = 0; i < n; i++) { const side = i % 2 ? 1 : -1; put('Deck_Crew', side * half * (0.75 + rnd() * 0.25), L * (0.4 - (i + 0.5) * (0.8 / n)), side > 0 ? -Math.PI / 2 : Math.PI / 2); }
  hi.add(group); parts.crew = { group, mixers };
}

export function buildGlbBody(def, opts, hi, m, parts) {
  const kind = glbKind(def); if (!kind) return false;
  const made = Models.make(kind); if (!made) return false;
  const { scene, clips } = made; const L = def.len, B = def.beam;
  const bb = Models.box(kind); const mlen = bb.max.x - bb.min.x, mwid = bb.max.z - bb.min.z, mh = bb.max.y - bb.min.y;
  const sBeam = B / mwid, sH = def.height / mh, s = Math.pow(sBeam, 0.7) * Math.pow(sH, 0.3);
  const f = Math.max(1, (L / mlen) / s);                      // extra stretch along the length
  const root = scene.getObjectByName('Hull_Animation_Root') || scene.getObjectByName('Floating_Hull_Root') || scene;
  const mats = new Set(); let deckTop = 0.8;
  for (const ch of root.children) {
    if (ch.name === 'Shaped_Main_Hull' && ch.isMesh) { ch.geometry.computeBoundingBox(); const { min, max } = ch.geometry.boundingBox; const sy = (0.64 - min.y) / (max.y - min.y); ch.scale.y = sy; ch.position.y = min.y * (1 - sy); } // close the gap under the deck
    ch.position.x *= f; if (HULLISH.test(ch.name)) { ch.scale.x *= f; if (/Deck/.test(ch.name) && ch.isMesh) { ch.geometry.computeBoundingBox(); deckTop = ch.position.y + ch.geometry.boundingBox.max.y; } }
  }
  scene.traverse((o) => { if (o.isMesh) { for (const mt of [].concat(o.material)) mats.add(mt); } });
  for (const mt of mats) {
    if (/Hull_(Painted|Armour)/.test(mt.name)) { mt.color.set(parts.paint || opts.paint || '#6b7480'); mt.roughness = 0.5; mt.metalness = 0.35; }
    if (/Glass/.test(mt.name)) { mt.emissive = new THREE.Color(0xffd9a0); mt.emissiveIntensity = 0; m.glass = mt; }
    mt.envMapIntensity = 1.0;
  }
  // animation: stretch position tracks the same way, random phase so a fleet isn't in lock-step
  const fixed = clips.map((c) => { const k = c.clone(); for (const t of k.tracks) if (t.name.endsWith('.position')) for (let i = 0; i < t.values.length; i += 3) t.values[i] *= f; return k; });
  const mixer = new THREE.AnimationMixer(scene);
  for (const c of fixed) { const a = mixer.clipAction(c); a.play(); a.time = Math.random() * c.duration; }
  // turrets: pivot (yaw, aimTurrets) -> turret ; barrels hang off a pitch group whose local X is the model's Z
  const turrets = []; const list = []; scene.traverse((o) => { if (/Turret/.test(o.name) && o.parent) list.push(o); });
  for (const T of list) {
    const par = T.parent, pivot = new THREE.Group(); pivot.position.copy(T.position); T.position.set(0, 0, 0); par.add(pivot); pivot.add(T);
    const barrels = T.children.filter((c) => c.isMesh);
    const bpar = new THREE.Group(); bpar.rotation.y = Math.PI / 2; const bp = new THREE.Group(); const bin = new THREE.Group(); bin.rotation.y = -Math.PI / 2;
    bpar.add(bp); bp.add(bin); for (const b of barrels) bin.add(b); T.add(bpar);
    const main = L >= 90;
    turrets.push({ pivot, gun: T, bp, len: 4 * s, base: new THREE.Vector3(pivot.position.x * s, pivot.position.y * s, pivot.position.z * s), main, n: barrels.length || 1 });
  }
  // model faces +X; game forward is -z
  const wrap = new THREE.Group(); wrap.rotation.y = Math.PI / 2; wrap.scale.setScalar(s); wrap.add(scene); hi.add(wrap);
  const draft = -bb.min.y * s; parts.dk = (bb.max.y * 0.35) * s; parts.glb = kind;
  parts.turrets = turrets; parts.hU = Math.max(parts.hU, s * 1.5);
  const nl = (mat, x, y, z) => { const o = new THREE.Mesh(new THREE.SphereGeometry(0.25 * Math.sqrt(L / 100), 6, 4), mat); o.position.set(x, y, z); hi.add(o); };
  const ny = parts.dk + (bb.max.y * 0.5) * s; nl(m.lightR, -B * 0.5, ny, -L * 0.2); nl(m.lightG, B * 0.5, ny, -L * 0.2); nl(m.lightW, 0, bb.max.y * s * 0.95, L * 0.3);
  parts.propellers = []; parts.draft = draft;
  hi.updateMatrixWorld(true);
  const deckY = deckTop * s;
  // livery: every class gets its own coloured boot-stripe + bow number so fleets are told apart at a glance
  { let h = 7; for (const ch of def.id) h = (h * 131 + ch.charCodeAt(0)) >>> 0; const stripe = def.design?.stripe ?? [0xc0392b, 0x2e6da4, 0xd4a017, 0x2e8b57, 0x7d3c98, 0xe67e22][h % 6];
    const bandMat = new THREE.MeshBasicMaterial({ color: stripe }); const wl = Math.max(0.6, draft * 0.35);
    for (const side of [-1, 1]) { const band = new THREE.Mesh(new THREE.BoxGeometry(0.4, Math.max(0.5, L * 0.006), L * 0.78), bandMat); band.position.set(side * (B * 0.5 + 0.1), wl, 0); hi.add(band); }
    if (!def.design?.pirate) { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#f4f4f4'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(10 + (h % 90)), 64, 34);
      const tex = new THREE.CanvasTexture(c); for (const side of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.07, L * 0.035), new THREE.MeshBasicMaterial({ map: tex, transparent: true })); pl.position.set(side * (B * 0.5 + 0.35), Math.max(deckY * 0.55, wl + L * 0.03), -L * 0.3); pl.rotation.y = side * Math.PI / 2; hi.add(pl); } } }
  if (kind !== 'sub') { mountWeapons(def, opts, hi, parts, L, B, s, deckY); if (opts.crew !== false && !Perf.on) addCrew(def, hi, parts, L, B, s, deckY); }
  return { mixer };
}

// ---------------------------------------------------------------- Blender ships: detailed, texture-baked hulls (tools/blender/*.py)
// Authored in metres in the game's own frame (bow -z, waterline y = 0), so they only need scaling to the class' length and beam.
// Skipped in performance mode, where the light procedural hull is used instead.
const PBR = { aegis: 'pbr_destroyer', sentry: 'pbr_destroyer', titan: 'pbr_destroyer', valkyrie: 'pbr_destroyer' };
const PBR_REF = { pbr_destroyer: { L: 120, B: 14.5, deck: 6, stacks: [[0, 16.6, 9.1], [0, 15.8, 23.1]], mast: [23.9, -8.7], num: [6.4, 3.4, -38] } };
export const pbrKind = (def) => { const k = PBR[def.id]; return k && !Perf.on && !def.design?.sub && Models.has(k) ? k : null; };
export function buildPbrBody(def, opts, hi, m, parts) {
  const kind = pbrKind(def), made = kind && Models.make(kind); if (!made) return false;
  const ref = PBR_REF[kind], sx = def.beam / ref.B, sz = def.len / ref.L, sy = Math.sqrt(sx * sz), wrap = new THREE.Group(); wrap.scale.set(sx, sy, sz); wrap.add(made.scene); hi.add(wrap);
  const uniq = new Map(); // make() clones materials per mesh: share one per name so a ship is a handful of programs/uniform sets
  made.scene.traverse((o) => { if (!o.isMesh) return; const nm = o.material.name.replace(/\.\d+$/, ''); let mt = uniq.get(nm); if (!mt) { mt = o.material; uniq.set(nm, mt);
      if (nm === 'Paint') mt.color.set(parts.paint || '#7d8790').multiplyScalar(0.58); // navy greys are matt and darker than the flat-shaded hulls' swatch
      if (mt.roughnessMap) { mt.aoMap = mt.roughnessMap; mt.aoMapIntensity = 0.8; for (const t of [mt.map, mt.roughnessMap, mt.normalMap]) if (t) t.anisotropy = 8; }
      if (nm === 'Glass') { mt.emissive = new THREE.Color(0xffd9a0); mt.emissiveIntensity = 0; m.glass = mt; parts.windows = mt; } }
    o.material = mt; o.castShadow = nm !== 'Rail'; o.receiveShadow = true; });
  const node = (n) => made.scene.getObjectByName(n);
  parts.turrets = []; for (const [n, len, main] of [['main', 7.6, true], ['ciws1', 2.2, false], ['ciws2', 2.2, false]]) {
    const T = node('Turret_' + n), G = node('Barrel_' + n); if (!T || !G) continue; const pivot = new THREE.Group(); pivot.position.copy(T.position); T.parent.add(pivot); G.position.sub(T.position); T.position.set(0, 0, 0); pivot.add(T, G); // yaw pivot > housing + elevating barrel
    parts.turrets.push({ pivot, gun: G, bp: G, len, base: new THREE.Vector3(pivot.position.x * sx, (pivot.position.y + 1.4) * sy, pivot.position.z * sz), main, n: 1, detail: true });
  }
  const rad = node('Radar_spin'); if (rad) parts.rotors.push({ o: rad, s: 1.6 });
  parts.propellers = ['Prop_L', 'Prop_R'].map(node).filter(Boolean);
  parts.stacks = ref.stacks.map(([x, y, z]) => [x * sx, y * sy, z * sz]); parts.dk = ref.deck * sy; parts.pbr = { kind, sx, sy, sz, mast: ref.mast };
  { // painted pennant number with a drop shadow, both bows
    let h = 7; for (const ch of def.id) h = (h * 131 + ch.charCodeAt(0)) >>> 0; const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'); g.font = 'bold 112px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const t = String(10 + (h % 90)); g.fillStyle = '#15181b'; g.fillText(t, 133, 70); g.fillStyle = '#dfe3e6'; g.fillText(t, 126, 64);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
    hi.updateMatrixWorld(true); const hull = node('Hull'), ray = new THREE.Raycaster(), a = new THREE.Vector3(), inv = new THREE.Matrix4().copy(hi.matrixWorld).invert();
    for (const sd of [-1, 1]) { const geo = new THREE.PlaneGeometry(7, 3.4, 10, 4), P = geo.attributes.position; // draped on the plating by ray casting
      for (let i = 0; i < P.count; i++) { a.set(sd * 14 * sx, (4.4 + P.getY(i)) * sy, (-36 - sd * P.getX(i)) * sz).applyMatrix4(hi.matrixWorld); ray.set(a, new THREE.Vector3(-sd, 0, 0).transformDirection(hi.matrixWorld)); const hit = ray.intersectObject(hull, true)[0]; const q = hit ? hit.point.applyMatrix4(inv) : new THREE.Vector3(0, 0, 0); P.setXYZ(i, q.x + sd * 0.05, q.y, q.z); }
      geo.computeVertexNormals(); hi.add(new THREE.Mesh(geo, mat)); }
  }
  return { mixer: null };
}
