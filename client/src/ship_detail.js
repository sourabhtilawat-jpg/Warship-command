// Realism pass for surface warships. Every weapon in a ship's loadout gets a visible mount (Mk-45 style gun turrets, Phalanx CIWS,
// angled anti-ship missile canisters, triple torpedo tubes, RAM launchers, twin AA guns, 30 mm remote mounts, depth-charge racks),
// plus the small things that make a warship read as real: guard rails, anchor gear, RIB boats, helicopters, lattice masts,
// phased-array panels, bridge wings, radar-absorbing deck clutter, hull numbers and ship names.
// Reference styles: US Navy (Arleigh Burke / Ticonderoga / Iowa / Nimitz) and Indian Navy (Shivalik, Talwar, Kolkata, Visakhapatnam, Vikramaditya, Veer-class missile boats).
import * as THREE from 'three';

export const NAVY = {
  US: { grey: '#8c959c', pre: 'USS', ports: ['NORFOLK', 'SAN DIEGO', 'PEARL HARBOR', 'MAYPORT'], hull: { A: 'PC', B: 'FFG', C: 'DDG', D: 'BB', E: 'CVN', F: 'SSN' } },
  IN: { grey: '#7f8f9a', pre: 'INS', ports: ['MUMBAI', 'VISAKHAPATNAM', 'KOCHI', 'KARWAR'], hull: { A: 'T', B: 'F', C: 'D', D: 'D', E: 'R', F: 'S' } },
};
// which navy a hull is modelled on (inspiration only; names are fictional)
const FLEET = { viper: 'IN', sentinel: 'IN', hornet: 'IN', bulwark: 'US', havoc: 'IN', tempest: 'IN', marlin: 'IN', aegis: 'US', titan: 'IN', phantom: 'IN', sentry: 'US', dreadnought: 'US', bastion: 'US', atomic: 'US', leviathan: 'US', falcon: 'US', colossus: 'IN', poseidon: 'US' };
const SPY = new Set(['aegis', 'sentry', 'phantom', 'atomic', 'leviathan', 'titan']);          // flat-panel phased array hulls
const CANISTER = new Set(['hornet', 'bulwark', 'havoc', 'tempest', 'dreadnought', 'bastion', 'atomic', 'leviathan', 'titan']); // deck-mounted angled launchers
export const navyOf = (def) => NAVY[FLEET[def.id]] || null;
export const isNavyPaint = (p) => !p || String(p).toLowerCase() === '#808080';
const hashN = (s) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

function labelTex(text, w, h, size, color = '#f4f4f0', bold = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.clearRect(0, 0, w, h);
  g.font = `${bold ? '800' : '600'} ${size}px "Rajdhani","Arial Narrow",Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = 'rgba(20,20,20,.35)'; g.lineWidth = size * 0.1; g.strokeText(text, w / 2, h / 2 + 2); g.fillStyle = color; g.fillText(text, w / 2, h / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export function addDetail(def, hi, m, parts, ctx) {
  const { L, B, hU, cu, dk, stations, carrier, towers, wedge, deckAt, mesh } = ctx; const d = def.design; const id = def.id;
  const load = Object.fromEntries((def.loadout || []).map(([w, n]) => [w, n])); const mk = (g, mat, x = 0, y = 0, z = 0, sh = true) => mesh(g, mat, x, y, z, sh);
  const g3 = new THREE.Group(); g3.name = 'detail'; hi.add(g3); parts.stacks = parts.stacks || [];
  const grey = new THREE.MeshStandardMaterial({ color: 0x6b737a, roughness: 0.5, metalness: 0.6 }), orange = new THREE.MeshStandardMaterial({ color: 0xe8661a, roughness: 0.6 }), olive = new THREE.MeshStandardMaterial({ color: 0x4d5646, roughness: 0.7, metalness: 0.2 });
  const ySheer = (z) => deckAt(stations, z).sheer, wAt = (z) => deckAt(stations, z).w;
  const turret = (pivot, bp, len, main = false) => parts.turrets.push({ pivot, gun: pivot, bp, len, base: new THREE.Vector3(pivot.position.x, pivot.position.y + 1, pivot.position.z), main, n: 1, detail: true });
  const small = L < 60;  // scale small craft mounts down a little
  const k = Math.max(0.7, Math.min(2.3, L / 75)) * (small ? 0.9 : 1);

  // -------- mount builders (model forward = -z)
  const ciws = (x, y, z, shield = true) => {
    const p = new THREE.Group(); p.position.set(x, y, z); p.add(mk(new THREE.CylinderGeometry(0.55 * k, 0.7 * k, 0.55 * k, 10), m.dark, 0, 0.27 * k, 0));
    const body = mk(new THREE.CylinderGeometry(0.5 * k, 0.5 * k, 0.9 * k, 12), m.radome, 0, 1.0 * k, 0); p.add(body); p.add(mk(new THREE.SphereGeometry(0.5 * k, 12, 8, 0, 6.283, 0, 1.57), m.radome, 0, 1.45 * k, 0));
    const bp = new THREE.Group(); bp.position.set(0, 1.0 * k, -0.45 * k); const bl = 1.5 * k; bp.add(mk(new THREE.CylinderGeometry(0.1 * k, 0.12 * k, bl, 8).rotateX(Math.PI / 2), m.dark, 0, 0, -bl / 2, false)); bp.add(mk(new THREE.CylinderGeometry(0.2 * k, 0.2 * k, 0.5 * k, 8).rotateX(Math.PI / 2), grey, 0, 0, -0.15 * k, false)); p.add(bp);
    g3.add(p); turret(p, bp, bl); return p;
  };
  const twinAA = (x, y, z) => { // Bofors/AK-630 style twin
    const p = new THREE.Group(); p.position.set(x, y, z); p.add(mk(new THREE.CylinderGeometry(0.6 * k, 0.7 * k, 0.5 * k, 8), m.dark, 0, 0.25 * k, 0)); p.add(mk(new THREE.BoxGeometry(1.2 * k, 0.8 * k, 1.3 * k), m.gun, 0, 0.9 * k, 0));
    const bp = new THREE.Group(); bp.position.set(0, 1.0 * k, -0.6 * k); for (const s of [-1, 1]) bp.add(mk(new THREE.CylinderGeometry(0.07 * k, 0.07 * k, 1.8 * k, 6).rotateX(Math.PI / 2), m.dark, s * 0.28 * k, 0, -0.9 * k, false)); p.add(bp); g3.add(p); turret(p, bp, 1.8 * k); return p;
  };
  const mk45 = (x, y, z, back = false) => { // 5"/127 mm stealth-wedge gun mount
    const p = new THREE.Group(); p.position.set(x, y, z); p.add(mk(new THREE.CylinderGeometry(1.4 * k, 1.6 * k, 0.5 * k, 14), m.dark, 0, 0.25 * k, 0));
    p.add(mk(wedge(3.4 * k, 1.5 * k, 2.8 * k, 0.5, 0.22), m.gun, 0, 0.5 * k, 0)); const bp = new THREE.Group(); bp.position.set(0, 1.15 * k, -1.3 * k); const bl = 4.6 * k;
    bp.add(mk(new THREE.CylinderGeometry(0.17 * k, 0.2 * k, bl, 8).rotateX(Math.PI / 2), m.dark, 0, 0, -bl / 2, false)); bp.add(mk(new THREE.CylinderGeometry(0.26 * k, 0.26 * k, 0.8 * k, 8).rotateX(Math.PI / 2), grey, 0, 0, -0.5 * k, false)); p.add(bp); if (back) p.rotation.y = Math.PI; g3.add(p); turret(p, bp, bl); return p;
  };
  const canister = (x, y, z, big = false) => { // angled anti-ship missile launcher (Harpoon / Brahmos / Tomahawk ABL style)
    const p = new THREE.Group(); p.position.set(x, y, z); const s = big ? 1.35 : 1; const hold = new THREE.Group(); hold.position.y = 1.0 * k * s; hold.rotation.x = 0.62; p.add(hold);
    hold.add(mk(new THREE.BoxGeometry(1.5 * k * s, 1.3 * k * s, 5.0 * k * s), olive, 0, 0, 0)); for (const [a, b] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) hold.add(mk(new THREE.CylinderGeometry(0.27 * k * s, 0.27 * k * s, 0.12, 10).rotateX(Math.PI / 2), m.dark, a * 0.35 * k * s, b * 0.3 * k * s, -2.53 * k * s, false));
    hold.add(mk(new THREE.BoxGeometry(1.6 * k * s, 0.12, 0.5), m.dark, 0, 0.7 * k * s, 0.6 * k * s, false)); p.add(mk(new THREE.BoxGeometry(1.2 * k * s, 1.0 * k, 1.6 * k), m.dark, 0, 0.45 * k, 0.4 * k)); g3.add(p); return p;
  };
  const ram = (x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); p.add(mk(new THREE.CylinderGeometry(0.8 * k, 0.9 * k, 0.6 * k, 10), m.dark, 0, 0.3 * k, 0)); const bp = new THREE.Group(); bp.position.y = 1.5 * k; bp.add(mk(new THREE.BoxGeometry(1.5 * k, 1.5 * k, 1.9 * k), m.radome, 0, 0, 0)); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) bp.add(mk(new THREE.CylinderGeometry(0.17 * k, 0.17 * k, 0.1, 8).rotateX(Math.PI / 2), m.dark, (i - 1) * 0.42 * k, (j - 1) * 0.42 * k, -0.97 * k, false)); p.add(bp); g3.add(p); turret(p, bp, 1); return p; };
  const tubes = (x, y, z, flip) => { // triple torpedo tube (ILAS-3 / Mk32 style)
    const p = new THREE.Group(); p.position.set(x, y, z); p.rotation.y = flip ? 0.5 : -0.5; p.add(mk(new THREE.BoxGeometry(1.0 * k, 0.5 * k, 1.4 * k), m.dark, 0, 0.25 * k, 0)); for (const [tx, ty] of [[-0.42, 0.9], [0.42, 0.9], [0, 1.5]]) p.add(mk(new THREE.CylinderGeometry(0.28 * k, 0.28 * k, 3.0 * k, 10).rotateX(Math.PI / 2), grey, tx * k, ty * k * 0.8, 0)); p.add(mk(new THREE.BoxGeometry(1.3 * k, 0.15 * k, 1.0 * k), m.dark, 0, 1.1 * k, 0.4 * k)); g3.add(p); return p;
  };
  const remote30 = (x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); p.add(mk(new THREE.BoxGeometry(0.8 * k, 0.5 * k, 0.8 * k), m.dark, 0, 0.25 * k, 0)); p.add(mk(new THREE.SphereGeometry(0.42 * k, 8, 6), m.gun, 0, 0.7 * k, 0)); const bp = new THREE.Group(); bp.position.set(0, 0.75 * k, -0.3 * k); bp.add(mk(new THREE.CylinderGeometry(0.06 * k, 0.06 * k, 1.1 * k, 6).rotateX(Math.PI / 2), m.dark, 0, 0, -0.55 * k, false)); p.add(bp); g3.add(p); turret(p, bp, 1.1 * k); return p; };
  const helo = (z, y) => {
    const h = new THREE.Group(); h.position.set(0, y, z); const hl = Math.max(4.5, Math.min(14, L * 0.085)); const body = mk(new THREE.SphereGeometry(1, 10, 8), olive, 0, hl * 0.16, 0); body.scale.set(hl * 0.13, hl * 0.13, hl * 0.3); h.add(body);
    h.add(mk(new THREE.CylinderGeometry(hl * 0.025, hl * 0.045, hl * 0.5, 6).rotateX(Math.PI / 2), olive, 0, hl * 0.2, hl * 0.4, false)); h.add(mk(new THREE.BoxGeometry(hl * 0.01, hl * 0.12, hl * 0.1), olive, 0, hl * 0.26, hl * 0.64, false));
    const rotor = new THREE.Group(); rotor.position.set(0, hl * 0.32, 0); for (let i = 0; i < 4; i++) { const b = mk(new THREE.BoxGeometry(hl * 0.9, 0.04, hl * 0.045), m.dark, 0, 0, 0, false); b.rotation.y = i * Math.PI / 4 * 2 + (i % 2) * 0.0; b.position.set(0, 0, 0); rotor.add(b); } rotor.rotation.y = 0.5; h.add(rotor);
    for (const s of [-1, 1]) h.add(mk(new THREE.CylinderGeometry(0.04 * hl, 0.04 * hl, hl * 0.4, 5).rotateX(Math.PI / 2), m.dark, s * hl * 0.12, 0.03 * hl, 0, false)); g3.add(h); parts.heli = h; return h;
  };

  // -------- weapon placement: the model shows what the ship actually carries
  if (!d.sub) {
    const sx = (f, side) => B * f * side;
    if (carrier) { // sponsons: CIWS / RAM / AA on the flight-deck edge, like Nimitz / Vikramaditya
      const fw = B * 1.16, yy = (parts.deckY || dk) - 1.3; const spots = []; const zs = [-0.34, -0.12, 0.1, 0.32, 0.44, -0.22]; for (let i = 0; i < 12; i++) spots.push([zs[i % 6], i % 2 ? 1 : -1]);
      let ci = Math.max(0, load.ciws | 0), ai = Math.max(0, load.aa_gun | 0), mi = Math.max(0, Math.round((load.missile | 0) / 2)); let n = 0;
      for (const [zf, side] of spots) { if (!(ci + ai + mi)) break; const x = side * (fw / 2 + 0.2), z = zf * L + (n % 2) * 4; g3.add(mk(new THREE.BoxGeometry(3 * k, 0.5, 5 * k), m.dark, x, yy, z)); if (ci > 0) { ciws(x, yy + 0.25, z); ci--; } else if (mi > 0) { ram(x, yy + 0.25, z); mi--; } else { twinAA(x, yy + 0.25, z); ai--; } n++; }
    } else {
      const tw = towers[0]; let ci = Math.min(6, load.ciws | 0), ai = Math.min(4, load.aa_gun | 0);
      const cSlots = [[-0.12, 0], [0.22, 0], [0.33, 0.28], [0.33, -0.28], [-0.03, 0.34], [-0.03, -0.34]], aSlots = [[-0.07, 0.34], [-0.07, -0.34], [0.26, 0.34], [0.26, -0.34]];
      for (let i = 0; i < ci; i++) { const [zf, xf] = cSlots[i]; const z = zf * L; ciws(sx(xf, 1), ySheer(z), z); }
      for (let i = 0; i < ai; i++) { const [zf, xf] = aSlots[i]; const z = zf * L; twinAA(sx(xf, 1), ySheer(z), z); }
      // missiles: angled canisters on ships without (or in addition to) VLS; cruise missiles = big ABL boxes
      if (CANISTER.has(id) && load.missile) { const pairs = Math.max(1, Math.min(4, Math.round(load.missile / 3))); for (let i = 0; i < pairs; i++) { const z = (0.1 + i * 0.045) * L; for (const s of [-1, 1]) canister(sx(0.3, s), ySheer(z), z, id === 'dreadnought' || id === 'atomic'); } }
      if (load.cruise) { const n2 = Math.min(4, Math.ceil(load.cruise / 2)); for (let i = 0; i < n2; i++) { const z = (0.16 + i * 0.05) * L; for (const s of [-1, 1]) canister(sx(0.3, s), ySheer(z), z, true); } }
      // torpedoes
      if (load.torpedo && !d.torpTubes) { const n2 = Math.min(3, Math.ceil(load.torpedo / 2)); for (let i = 0; i < n2; i++) for (const s of [-1, 1]) { const z = (0.05 + i * 0.045) * L; tubes(sx(0.33, s), ySheer(z), z, s > 0); } }
      // secondary 5" guns that the base design lacks
      if (load.cannon_sec && !d.secondary && !(d.turrets || []).some((t) => t.k === 'gun' || t.k === 'stealth')) { mk45(0, ySheer(-0.2 * L), -0.2 * L); if (load.cannon_sec > 1) mk45(0, ySheer(0.18 * L), 0.18 * L, true); }
      if (load.cannon_main && !(d.turrets || []).some((t) => t.k === 'main')) { const z = -0.3 * L; const g = mk45(0, ySheer(z), z); g.scale.setScalar(1.7); }
      // 30 mm remote mounts on bridge wings and stern
      let gs = Math.min(6, load.gun_small | 0); if (tw && gs) for (const s of [-1, 1]) { if (gs-- <= 0) break; remote30(tw._sx + s * (B * Math.min(0.8, tw.w * 0.55) / 2 + 0.7 * k), dk + hU * tw.h * 0.55, tw._z - L * tw.l * 0.15); }
      for (let i = 0; gs > 0 && i < 2; i++, gs--) { const z = (i ? 0.42 : -0.4) * L; remote30(0, ySheer(z), z); }
      // depth-charge racks / ASW rocket launchers at the stern
      if (load.depth) for (const s of [-1, 1]) { const z = 0.44 * L; const r = new THREE.Group(); r.position.set(sx(0.2, s), ySheer(z), z); for (let i = 0; i < 4; i++) r.add(mk(new THREE.CylinderGeometry(0.3 * k, 0.3 * k, 0.9 * k, 8).rotateZ(Math.PI / 2), m.dark, 0, 0.5 * k, (i - 1.5) * 0.7 * k)); r.add(mk(new THREE.BoxGeometry(1.2 * k, 0.15, 3.2 * k), m.dark, 0, 0.1, 0, false)); g3.add(r); }
      // helicopter on the pad
      if (d.helipad) helo(0.36 * L, ySheer(0.36 * L) + 0.14);
      // phased-array panels (flat-face SPY-1D / Thales / EL/M style)
      if (SPY.has(id)) for (const t of towers) { const w = B * Math.min(0.8, t.w * 0.55), l = L * t.l, h = hU * t.h; const pm = new THREE.MeshStandardMaterial({ color: 0x25323c, roughness: 0.35, metalness: 0.6 }); for (const s of [-1, 1]) { g3.add(mk(new THREE.BoxGeometry(0.2, h * 0.36, l * 0.46), pm, t._sx + s * (w / 2 + 0.1), dk + h * 0.68, t._z, false)); g3.add(mk(new THREE.BoxGeometry(w * 0.46, h * 0.36, 0.2), pm, t._sx + s * w * 0.0, dk + h * 0.68, t._z + s * (l / 2 + 0.1), false)); } }
      // bridge wings + lattice mast + extra sensors on the main tower
      if (tw) { const w = B * Math.min(0.8, tw.w * 0.55), l = L * tw.l, h = hU * tw.h; g3.add(mk(new THREE.BoxGeometry(w * 1.8, 0.28 * cu, l * 0.3), m.dark, tw._sx, dk + h * 0.72, tw._z - l * 0.2, false)); g3.add(mk(new THREE.BoxGeometry(w * 1.8, 0.14 * cu, 0.14), m.dark, tw._sx, dk + h * 0.72 + 0.7 * cu, tw._z - l * 0.34, false));
        if (L >= 100 && !d.stealth) { const ys = dk + h, ht = hU * 1.7, hw = w * 0.22; const pts = []; const c = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]]; for (const [a, b] of c) pts.push(a, 0, b, 0.03, ht, 0.03); for (let lv = 0; lv < 4; lv++) { const f0 = lv / 4, f1 = (lv + 1) / 4, e = (f) => 1 - f * 0.97; for (let i = 0; i < 4; i++) { const [a, b] = c[i], [a2, b2] = c[(i + 1) % 4]; pts.push(a * e(f0), ht * f0, b * e(f0), a2 * e(f1), ht * f1, b2 * e(f1)); pts.push(a2 * e(f0), ht * f0, b2 * e(f0), a * e(f1), ht * f1, b * e(f1)); } }
          const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); const ls = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x3b4248 })); ls.position.set(tw._sx, ys, tw._z + l * 0.28); g3.add(ls); g3.add(mk(new THREE.BoxGeometry(w * 1.2, 0.1, 0.1), m.dark, tw._sx, ys + ht * 0.7, tw._z + l * 0.28, false)); } }
    }
    // -------- common fittings
    // guard rails
    if (!carrier) { const pts = [], N = stations.length; for (const s of [-1, 1]) for (let i = 0; i < N - 1; i++) { const a = stations[i], b = stations[i + 1]; for (const hgt of [1.0, 0.5]) pts.push(s * (a.w - 0.12), a.sheer + hgt * cu, a.z, s * (b.w - 0.12), b.sheer + hgt * cu, b.z); if (i % 2 === 0) pts.push(s * (a.w - 0.12), a.sheer, a.z, s * (a.w - 0.12), a.sheer + 1.0 * cu, a.z); }
      const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g3.add(new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaeb6bc }))); }
    // anchor gear + bow chock, mooring winches
    { const z = -0.43 * L; g3.add(mk(new THREE.CylinderGeometry(0.5 * cu, 0.6 * cu, 0.7 * cu, 10), m.dark, 0, ySheer(z) + 0.35 * cu, z)); for (const s of [-1, 1]) g3.add(mk(new THREE.BoxGeometry(0.5 * cu, 0.9 * cu, 0.8 * cu), m.dark, s * (wAt(z) * 0.82), ySheer(z) - 0.3 * cu, z, false)); }
    // RIB boats on davits
    if (L > 55 && !carrier) for (const s of [-1, 1]) { const z = 0.08 * L, y = ySheer(z) + 0.5 * cu, bl = Math.max(3.2, Math.min(9, L * 0.055)); g3.add(mk(wedge(bl, 0.9 * cu, bl * 0.34, 0.22, 0.0), orange, s * wAt(z) * 0.66, y, z)); g3.add(mk(new THREE.BoxGeometry(0.2, 1.6 * cu, 0.2), m.dark, s * wAt(z) * 0.66, y, z - bl * 0.4, false)); g3.add(mk(new THREE.BoxGeometry(0.2, 1.6 * cu, 0.2), m.dark, s * wAt(z) * 0.66, y, z + bl * 0.4, false)); }
    // exhaust stacks for smoke emission
    for (const f of d.funnels || []) { const fh = hU * 1.1 * Math.max(0.6, Math.min(f.s, 1.8));  }
    if (carrier) for (const t of towers) { const w = B * Math.min(0.8, t.w * 0.55); g3.add(mk(new THREE.BoxGeometry(w * 0.5, hU * 0.5, 0.18), new THREE.MeshStandardMaterial({ color: 0x25323c, metalness: 0.6, roughness: 0.4 }), t._sx, dk + hU * t.h * 0.7, t._z + L * t.l * 0.5 + 0.1, false)); parts.stacks.push([t._sx, t._top - 1, t._z + L * t.l * 0.3]); }
  }
  // -------- hull numbers + names (decals on both sides + transom)
  { const nv = navyOf(def); const num = 10 + (hashN(id) % 80); const code = nv ? nv.hull[def.cat] : (def.pirate ? '' : ''); let text = nv ? `${code} ${num}` : ''; if (d.sub) text = nv ? `${code} ${num}` : '';
    if (text && !d.pirate) { const z = -0.3 * L, st = deckAt(stations, z), th = Math.max(1.6, Math.min(def.height * 0.34, 4.5)), tw = th * 3.2; const tex = labelTex(text, 256, 80, 64); const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, toneMapped: true });
      for (const s of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(tw, th), mat); pl.position.set(s * (st.w * 0.955 + 0.04), st.sheer * 0.5 + th * 0.1, z); pl.rotation.y = s * Math.PI / 2; hi.add(pl); }
      if (L > 40) { const nm = (nv ? nv.pre + ' ' : '') + def.name.split(' ')[0].toUpperCase(); const port = nv ? nv.ports[hashN(id) % nv.ports.length] : ''; const nt = labelTex(nm, 512, 96, 70); const nmat = new THREE.MeshBasicMaterial({ map: nt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); const st2 = deckAt(stations, L * 0.49); const w2 = Math.min(L * 0.3, st2.w * 1.6); const pl = new THREE.Mesh(new THREE.PlaneGeometry(w2, w2 * 0.19), nmat); pl.position.set(0, st2.sheer * 0.62, L / 2 + 0.06); hi.add(pl);
        if (port) { const pt = labelTex(port, 512, 80, 48, '#e8e8e0', false); const pm = new THREE.MeshBasicMaterial({ map: pt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); const pl2 = new THREE.Mesh(new THREE.PlaneGeometry(w2 * 0.8, w2 * 0.12), pm); pl2.position.set(0, st2.sheer * 0.3, L / 2 + 0.06); hi.add(pl2); } } } }
}
