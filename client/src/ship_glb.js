import { Perf } from './perf.js';
// Wraps a user-supplied GLB hull so it satisfies the same `parts` contract as the procedural factory
// (turret pivots for aimTurrets, nav lights, night glass, animation mixer). Models are low-poly blockouts,
// so they are stretched to the game's hull proportions and spaced out rather than uniformly scaled.
// Also mounts the loadout's weapon GLBs on deck and puts animated sailors (officer, gunners, loaders, deck crew) aboard.
import * as THREE from 'three';
import { Models } from './models.js';
import { navyOf, isNavyPaint } from './ship_detail.js';
import { slotLoadout } from '../../shared/data.js';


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

// ---------------------------------------------------------------- Blender ships: detailed, texture-baked hulls (tools/blender/*.py)
// Authored in metres in the game's own frame (bow -z, waterline y = 0); empties in the file carry its size, deck height, funnels and masts.
// Performance mode keeps the light procedural hulls (submarines are light enough to use always).
const PBR = { viper: 'patrol', sentinel: 'patrol', hornet: 'patrol', bulwark: 'patrol', havoc: 'frigate', tempest: 'frigate', marlin: 'frigate', corsair: 'frigate', mercy: 'frigate', aegis: 'destroyer', sentry: 'destroyer', titan: 'destroyer', valkyrie: 'destroyer',
  phantom: 'stealth', frostbreaker: 'icebreaker', dreadnought: 'battleship', bastion: 'battleship', leviathan: 'battleship', atomic: 'arsenal', landfall: 'arsenal', falcon: 'carrier', colossus: 'carrier', poseidon: 'carrier', barracuda: 'submarine', nautilus: 'submarine', shadow: 'submarine',
  pirate_skiff: 'patrol', pirate_gunboat: 'patrol', pirate_frigate: 'frigate', enemy_destroyer: 'destroyer', enemy_cruiser: 'arsenal', enemy_battleship: 'battleship', iron_colossus: 'battleship', enemy_sub: 'submarine', cargo: 'cargo', tanker: 'tanker' };
export const pbrKind = (def) => { const k = PBR[def.id]; return k && !globalThis.__noGlb && (!Perf.on || k === 'submarine') && Models.known('pbr_' + k) ? 'pbr_' + k : null; };
const CLEAN = /[._]\d+$/;
/** Lay a flat decal onto the hull side by ray casting, so numbers and crosses follow the plating. */
function drape(hi, hull, tex, w, h, y, z, X) {
  const mat = new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }), ray = new THREE.Raycaster(), a = new THREE.Vector3(), inv = new THREE.Matrix4().copy(hi.matrixWorld).invert();
  for (const sd of [-1, 1]) { const geo = new THREE.PlaneGeometry(w, h, 10, 4), P = geo.attributes.position; let ok = true;
    for (let i = 0; i < P.count; i++) { a.set(sd * X, y + P.getY(i), z - sd * P.getX(i)).applyMatrix4(hi.matrixWorld); ray.set(a, new THREE.Vector3(-sd, 0, 0).transformDirection(hi.matrixWorld)); const hit = ray.intersectObject(hull, true)[0]; if (!hit) { ok = false; break; } const q = hit.point.applyMatrix4(inv); P.setXYZ(i, q.x + sd * X * 0.004, q.y, q.z); }
    if (ok) { geo.computeVertexNormals(); hi.add(new THREE.Mesh(geo, mat)); } }
}
const canvasTex = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
export function buildPbrBody(def, opts, hi, m, parts) {
  const kind = pbrKind(def), made = kind && Models.make(kind); if (!made) return false;
  const nodes = {}; made.scene.traverse((o) => { if (o.name) nodes[o.name] = o; }); const all = (re) => Object.keys(nodes).filter((n) => re.test(n)).map((n) => nodes[n]);
  const R = nodes.Ref?.position, rB = R ? R.x : 14.5, rL = R ? -R.z : 120, sx = def.beam / rB, sz = def.len / rL, sy = Math.sqrt(sx * sz), wrap = new THREE.Group(); wrap.scale.set(sx, sy, sz); wrap.add(made.scene); hi.add(wrap);
  const at = (o) => [o.position.x * sx, o.position.y * sy, o.position.z * sz], white = def.id === 'mercy' && !opts.paint, uniq = new Map(), custom = !white && opts.paint && !isNavyPaint(opts.paint) && !def.design?.enemy && !def.design?.pirate;
  made.scene.traverse((o) => { if (!o.isMesh) return; const nm = o.material.name.replace(CLEAN, ''), up = custom && nm === 'Paint' && !/^(Hull|Flight)/.test(o.name) && !/^(Hull|Flight)/.test(o.parent.name), uk = nm + (up ? '^' : ''); let mt = uniq.get(uk); if (!mt) { mt = o.material; uniq.set(uk, mt); // one material per name and ship: few programs, one paint colour
      if (nm === 'Paint') { // real naval paint is a mid-tone: hold the brightness of the pale fleet swatches down, keep the hue, let a chosen custom colour run a bit brighter
        const c = mt.color.set(white ? '#eef0f0' : parts.paint || '#7d8790'), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b, top = white ? 0.5 : def.design?.dark ? 0.045 : opts.paint && opts.paint === parts.paint ? 0.3 : 0.21; if (l > top) c.multiplyScalar(top / l); else c.multiplyScalar(0.8); if (up) c.lerp(new THREE.Color(0x6f7a82), 0.8); }
      if (nm === 'Paint' && (def.design?.enemy || def.design?.pirate)) mt.color.lerp(new THREE.Color(0x555c61), 0.5); // hostile hulls: dirty dark steel with a hint of their colour
      if (nm === 'Fixed' && def.design?.dark && def.design.sub) mt.color.setScalar(0.6);
      if (mt.roughnessMap) { mt.aoMap = mt.roughnessMap; mt.aoMapIntensity = 0.7; mt.envMapIntensity = 1.4; }
      if (nm === 'Glass') { mt.emissive = new THREE.Color(0xffd9a0); mt.emissiveIntensity = 0; m.glass = mt; parts.windows = mt; } }
    o.material = mt; o.castShadow = nm !== 'Rail'; o.receiveShadow = true; });
  if (def.design?.ski) made.scene.traverse((o) => { // ski-jump carrier: curl the bow end of the flight deck upwards
    if (!o.isMesh || !/^(Flight|Hull)/.test(o.name || '') && !/^(Flight|Hull)/.test(o.parent?.name || '')) return; const g = o.geometry = o.geometry.clone(); g.userData.shared = false; const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const k = (-P.getZ(i) / rL - 0.34) / 0.15; if (k > 0 && P.getY(i) > 15) P.setY(i, P.getY(i) + 8 * k * k); } g.computeBoundingBox(); g.computeBoundingSphere(); });
  parts.turrets = [];
  for (const T of all(/^Turret_/)) { const id = T.name.slice(7), G = nodes['Barrel_' + id]; if (!G) continue; const pivot = new THREE.Group(); pivot.position.copy(T.position); T.parent.add(pivot); G.position.sub(T.position); T.position.set(0, 0, 0); pivot.add(T, G); // yaw pivot > housing + elevating barrel
    const bb = new THREE.Box3(); G.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); bb.union(o.geometry.boundingBox); } }); const main = /^(main|gun|stealth)/.test(id);
    parts.turrets.push({ pivot, gun: G, bp: G, len: -bb.min.z, base: new THREE.Vector3(pivot.position.x * sx, (pivot.position.y + G.position.y) * sy, pivot.position.z * sz), main, n: 1, detail: true }); }
  parts.turrets.sort((a, b) => b.main - a.main);
  parts.rotors = all(/^Radar_/).map((o) => ({ o, s: /big/.test(o.name) ? 0.8 : 1.6 })); parts.propellers = all(/^Prop_/);
  const st = all(/^Stack_/); parts.stacks = R ? st.map(at) : [[0, 16.6 * sy, 9.1 * sz], [0, 15.8 * sy, 23.1 * sz]]; if (def.design?.nuclear) parts.stacks = [];
  parts.dk = (nodes.Deck ? nodes.Deck.position.y : 6) * sy; const mast = nodes.Mast ? nodes.Mast.position : { x: 0, y: 23.9, z: -8.7 }; parts.pbr = { kind, sx, sy, sz, mast: [mast.y, mast.z, mast.x] }; if (nodes.Sail) parts.sailTop = nodes.Sail.position.y * sy;
  const hull = nodes.Hull, D = def.design || {}; if (hull && !D.sub && !D.cargo && !D.tanker) { // pennant number, name and home port in paint on the plating
    hi.updateMatrixWorld(true); let h = 7; for (const ch of def.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const nv = navyOf(def), t = (nv ? nv.hull[def.cat] + ' ' : '') + (10 + (h % 80)), nh = Math.min(def.len * 0.028, parts.dk * 0.58);
    const word = (txt, w, px, col = '#dfe3e6') => canvasTex(w, 128, (g) => { g.font = `bold ${px}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(12,14,16,.85)'; g.fillText(txt, w / 2 + 5, 70); g.fillStyle = col; g.fillText(txt, w / 2, 65); });
    if (!D.pirate) drape(hi, hull, word(t, 384, 112, white ? '#8a1414' : '#dfe3e6'), nh * 3, nh, parts.dk * 0.66, -def.len * 0.29, def.beam);
    if (nv) { const w = Math.min(def.beam * 0.62, def.len * 0.2), sign = (txt, y, k) => { const pl = new THREE.Mesh(new THREE.PlaneGeometry(w * k, w * k * 0.16), new THREE.MeshStandardMaterial({ map: word(txt, 800, 96), transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); pl.position.set(0, y, rL / 2 * sz + 0.12 * sz); hi.add(pl); };
      sign(`${nv.pre} ${def.name.split(' ')[0].toUpperCase()}`, parts.dk * 0.64, 1); sign(nv.ports[h % nv.ports.length], parts.dk * 0.64 - w * 0.15, 0.62); }
    if (white) { const cr = canvasTex(128, 128, (g) => { g.fillStyle = '#b81414'; g.fillRect(46, 8, 36, 112); g.fillRect(8, 46, 112, 36); }); for (const z of [0.12, -0.1, 0.34]) drape(hi, hull, cr, nh * 1.2, nh * 1.2, parts.dk * 0.6, def.len * z, def.beam); } }
  return { mixer: null };
}
