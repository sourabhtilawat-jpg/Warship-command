// Procedural 3D warship factory. Every hull is lofted from its own design parameters (bow shape, flare,
// tower layout, turret groups, radars, VLS, flight decks...) so no two ships share a model.
// To use production GLB art instead, load a GLB in buildShip() and return it with the same `parts` contract.
import * as THREE from 'three';
import { fadeSubmerged } from './submerge.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Perf } from './perf.js';
import { addDetail, navyOf, isNavyPaint } from './ship_detail.js';
import { slotLoadout } from '../../shared/data.js';
import { strikePose, monsterColor } from './monsterfx.js';
import { buildGlbBody, buildPbrBody, pbrKind, glbKind, mountWeapons, addCrew } from './ship_glb.js';
import { Models } from './models.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const cache = { tex: new Map(), mat: new Map() };

// ---------------------------------------------------------------- textures
function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; } t.anisotropy = 4; return t;
}
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
export function metalTex(seed = 1, rust = 0.15) {
  const k = 'm' + seed + ':' + rust; if (cache.tex.has(k)) return cache.tex.get(k);
  const R = rng(seed * 977);
  const t = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1400; i++) { const v = 190 + R() * 60; g.fillStyle = `rgba(${v},${v},${v},.25)`; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
    g.strokeStyle = 'rgba(40,40,40,.45)'; g.lineWidth = 1; for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = 'rgba(30,30,30,.5)'; for (let x = 4; x < w; x += 16) for (let y = 4; y < h; y += 32) g.fillRect(x, y, 1.5, 1.5);
    for (let i = 0; i < 26 * rust * 6; i++) { const x = R() * w, y = R() * h, l = 10 + R() * 70; const gr = g.createLinearGradient(x, y, x, y + l); gr.addColorStop(0, `rgba(120,55,25,${0.35 + R() * 0.3})`); gr.addColorStop(1, 'rgba(120,55,25,0)'); g.fillStyle = gr; g.fillRect(x, y, 2 + R() * 4, l); }
  }); cache.tex.set(k, t); return t;
}
function deckTex() {
  if (cache.tex.has('deck')) return cache.tex.get('deck');
  const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#9aa0a6'; g.fillRect(0, 0, w, h); for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } g.strokeStyle = 'rgba(0,0,0,.35)'; for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } });
  cache.tex.set('deck', t); return t;
}
function flightDeckTex(angled) {
  const k = 'fd' + angled; if (cache.tex.has(k)) return cache.tex.get(k);
  const t = canvasTex(256, 1024, (g, w, h) => {
    g.fillStyle = '#4b5057'; g.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    g.fillStyle = '#e8e8e8'; g.fillRect(w / 2 - 3, 20, 6, h - 40); for (let y = 60; y < h - 60; y += 80) g.fillRect(w / 2 - 14, y, 28, 5);
    g.fillRect(14, 10, 4, h - 20); g.fillRect(w - 18, 10, 4, h - 20);
    g.fillStyle = '#2d3136'; g.fillRect(w * 0.7, h * 0.3, w * 0.22, h * 0.14); g.fillRect(w * 0.7, h * 0.58, w * 0.22, h * 0.14);
    if (angled) { g.strokeStyle = '#ffd34a'; g.lineWidth = 4; g.beginPath(); g.moveTo(10, h * 0.2); g.lineTo(w * 0.36, h * 0.7); g.stroke(); }
  }, false); cache.tex.set(k, t); return t;
}
function vlsTex(n) {
  const k = 'vls' + n; if (cache.tex.has(k)) return cache.tex.get(k);
  const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#30353a'; g.fillRect(0, 0, w, h); const c = Math.max(2, Math.round(Math.sqrt(n))); const s = w / c; g.fillStyle = '#121416'; g.strokeStyle = '#6b7178'; g.lineWidth = 2; for (let i = 0; i < c; i++) for (let j = 0; j < c; j++) { g.fillRect(i * s + s * 0.15, j * s + s * 0.15, s * 0.7, s * 0.7); g.strokeRect(i * s + s * 0.1, j * s + s * 0.1, s * 0.8, s * 0.8); } }, false);
  cache.tex.set(k, t); return t;
}
function helipadTex() {
  if (cache.tex.has('hp')) return cache.tex.get('hp');
  const t = canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#41464c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#ffd34a'; g.lineWidth = 6; g.beginPath(); g.arc(w / 2, h / 2, 54, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.font = 'bold 60px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('H', w / 2, h / 2 + 3); }, false);
  cache.tex.set('hp', t); return t;
}
export const FLAGS = { flag_default: ['#12306b', '#fff', 'cross'], flag_usa: ['#b22234', '#fff', 'stripes', '#3c3b6e'], flag_uk: ['#012169', '#c8102e', 'union'], flag_pirate: ['#111', '#eee', 'skull'], flag_red: ['#c0392b', '#f1c40f', 'star'], flag_blue: ['#1f6feb', '#fff', 'stripes'], flag_green: ['#1e8449', '#f4d03f', 'diag'], flag_black: ['#151515', '#c0c0c0', 'cross'], flag_gold: ['#b8860b', '#111', 'star'] };
export function flagTexture(id) {
  const k = 'f' + id; if (cache.tex.has(k)) return cache.tex.get(k);
  const [a, b, kind, c] = FLAGS[id] || FLAGS.flag_default;
  const t = canvasTex(96, 64, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h); g.fillStyle = b; g.strokeStyle = b;
    if (kind === 'cross') { g.fillRect(w * 0.3, 0, 10, h); g.fillRect(0, h * 0.42, w, 10); }
    else if (kind === 'stripes') { for (let i = 1; i < 7; i += 2) g.fillRect(0, i * h / 7, w, h / 7); if (c) { g.fillStyle = c; g.fillRect(0, 0, w * 0.42, h * 0.55); } }
    else if (kind === 'union') { g.lineWidth = 12; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = b; g.fillRect(w / 2 - 6, 0, 12, h); g.fillRect(0, h / 2 - 6, w, 12); }
    else if (kind === 'skull') { g.beginPath(); g.arc(w / 2, h * 0.42, 14, 0, 7); g.fill(); g.fillRect(w / 2 - 8, h * 0.55, 16, 10); g.fillStyle = '#111'; g.fillRect(w / 2 - 9, h * 0.36, 6, 6); g.fillRect(w / 2 + 3, h * 0.36, 6, 6); g.strokeStyle = b; g.lineWidth = 4; g.beginPath(); g.moveTo(w * 0.2, h * 0.85); g.lineTo(w * 0.8, h * 0.62); g.moveTo(w * 0.8, h * 0.85); g.lineTo(w * 0.2, h * 0.62); g.stroke(); }
    else if (kind === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 9 : 22, an = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(w / 2 + Math.cos(an) * r, h / 2 + Math.sin(an) * r); } g.fill(); }
    else if (kind === 'diag') { g.beginPath(); g.moveTo(0, h); g.lineTo(w, 0); g.lineTo(w, h * 0.35); g.lineTo(w * 0.3, h); g.fill(); }
  }, false); cache.tex.set(k, t); return t;
}

function winTex(emit) { // a grid of individual small windows (not wide bands, which read as stacked slabs on tall towers); ~55% lit at night
  const k = 'win' + emit; if (cache.tex.has(k)) return cache.tex.get(k);
  const hash = (r, c) => { const v = Math.sin(r * 127.1 + c * 311.7) * 43758.5453; return v - Math.floor(v); };
  const t = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = emit ? '#000' : '#aab3ba'; g.fillRect(0, 0, w, h);
    if (!emit) { for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.1})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } g.fillStyle = 'rgba(0,0,0,.10)'; for (let r = 0; r <= 3; r++) g.fillRect(0, r * 42 - 1, w, 2); }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) { const x = c * 32 + 7, y = r * 42 + 11, lit = hash(r, c) < 0.5;
      if (emit) { if (lit) { g.fillStyle = hash(c, r) < 0.25 ? '#ffe9b8' : '#ffc866'; g.fillRect(x, y, 18, 20); } }
      else { g.fillStyle = '#16222c'; g.fillRect(x, y, 18, 20); g.fillStyle = 'rgba(160,200,230,.35)'; g.fillRect(x, y, 18, 4); } }
  }, true); cache.tex.set(k, t); return t;
}
// ---------------------------------------------------------------- materials
const M = (o) => new THREE.MeshStandardMaterial(o);
function mats(def, paint) {
  const d = def.design, rust = d.rust ? 0.9 : d.dark ? 0.02 : 0.2;
  const sup = d.dark ? 0x30353b : d.rust ? 0x6b5a4c : d.pirate ? 0x3a3128 : 0x9ca6ae;
  const map = metalTex(def.id.length * 7 + def.len | 0, rust);
  const m = {
    hull: M({ vertexColors: true, map, bumpMap: map, bumpScale: 1.6, roughness: 0.5, metalness: 0.5, side: THREE.DoubleSide }),
    deck: M({ color: d.dark ? 0x3b3f44 : 0x80868c, map: deckTex(), roughness: 0.85, metalness: 0.15, side: THREE.DoubleSide }),
    sup: M({ color: new THREE.Color(sup).lerp(new THREE.Color(paint), 0.18), map, bumpMap: map, bumpScale: 1.2, roughness: 0.55, metalness: 0.35 }),
    win: M({ color: new THREE.Color(sup).lerp(new THREE.Color(paint), 0.12), map: winTex(false), emissiveMap: winTex(true), emissive: 0xffd27a, emissiveIntensity: 0, roughness: 0.5, metalness: 0.3 }),
    dark: M({ color: 0x1b1e22, roughness: 0.7, metalness: 0.5 }),
    gun: M({ color: d.dark ? 0x2a2e33 : 0x5d646b, map, bumpMap: map, bumpScale: 0.8, roughness: 0.45, metalness: 0.7 }),
    radome: M({ color: 0xeceff1, roughness: 0.35, metalness: 0.1 }),
    glass: M({ color: 0x0b1822, roughness: 0.1, metalness: 0.9, emissive: 0xffd27a, emissiveIntensity: 0 }),
    accent: M({ color: d.stripe || 0x888888, roughness: 0.5, metalness: 0.3 }),
    gold: M({ color: 0xd6a31c, roughness: 0.25, metalness: 0.95, emissive: 0x4a3200, emissiveIntensity: 0.4 }),
    lightR: new THREE.MeshBasicMaterial({ color: 0x440000 }), lightG: new THREE.MeshBasicMaterial({ color: 0x004410 }), lightW: new THREE.MeshBasicMaterial({ color: 0x444444 }),
  };
  return m;
}

// ---------------------------------------------------------------- hull styles
// Each class gets its own hull construction so silhouettes differ at a glance.
//  bow: taper (0 fine..1 blunt) | fl: topside flare (<0 = tumblehome) | wl: underwater width factor | rake: stem lean | bil: bilge exponent (>1 = deeper V)
//  chine: hard-chine planing hull | sb: extra bow sheer | fast: raked wedge cabin
const STYLE = {
  viper: { k: 'fast', bow: 0.18, fl: 0.9, wl: 0.8, rake: 2.2, bil: 1.9, chine: true, sb: 1.1, fast: true }, sentinel: { k: 'fast', bow: 0.2, fl: 0.8, wl: 0.82, rake: 1.9, bil: 1.8, chine: true, sb: 0.95, fast: true },
  hornet: { k: 'fast', bow: 0.22, fl: 0.8, wl: 0.84, rake: 1.8, bil: 1.7, chine: true, sb: 0.9, fast: true }, bulwark: { k: 'gunboat', bow: 0.3, fl: 0.9, wl: 0.9, rake: 1.5, bil: 1.3, chine: true, sb: 0.7, fast: true },
  havoc: { k: 'sleek', bow: 0.28, fl: 0.9, wl: 0.9, rake: 1.4, bil: 1.1, sb: 0.55 }, tempest: { k: 'sleek', bow: 0.3, fl: 0.8, wl: 0.92, rake: 1.2, bil: 1.0, sb: 0.5 }, corsair: { k: 'sleek', bow: 0.32, fl: 1.1, wl: 0.9, rake: 1.6, bil: 1.0, sb: 0.7 },
  marlin: { k: 'tri', bow: 0.2, fl: 2.4, wl: 0.62, rake: 1.0, bil: 1.2, sb: 0.35 },
  aegis: { k: 'knuckle', bow: 0.26, fl: 0.7, wl: 0.95, rake: 1.1, bil: 1.1, chine: true, sb: 0.5 }, titan: { k: 'knuckle', bow: 0.3, fl: 0.6, wl: 0.95, rake: 1.2, bil: 1.1, chine: true, sb: 0.5 }, sentry: { k: 'knuckle', bow: 0.28, fl: 0.7, wl: 0.95, rake: 1.0, bil: 1.1, chine: true, sb: 0.45 }, valkyrie: { k: 'knuckle', bow: 0.3, fl: 0.9, wl: 0.95, rake: 1.2, bil: 1.1, sb: 0.55 },
  phantom: { k: 'stealth', bow: 0.1, fl: -0.7, wl: 1.0, rake: 0.5, bil: 1.4, chine: true, sb: 0.25 },
  dreadnought: { k: 'classic', bow: 0.34, fl: 0.4, wl: 1.0, rake: 1.7, bil: 0.75, sb: 0.8 }, bastion: { k: 'classic', bow: 0.4, fl: 0.3, wl: 1.0, rake: 1.9, bil: 0.7, sb: 0.85 }, atomic: { k: 'classic', bow: 0.25, fl: 0.7, wl: 1.0, rake: 1.2, bil: 0.9, sb: 0.55 }, leviathan: { k: 'classic', bow: 0.3, fl: 0.5, wl: 1.0, rake: 1.6, bil: 0.75, sb: 0.7 },
  frostbreaker: { k: 'ice', bow: 0.7, fl: 1.6, wl: 1.0, rake: 1.3, bil: 0.55, sb: 0.4 }, mercy: { k: 'hospital', bow: 0.45, fl: 0.9, wl: 0.95, rake: 0.8, bil: 0.9, sb: 0.4 },
  falcon: { k: 'amph', bow: 0.62, fl: 0.4, wl: 1.0, rake: 0.5, bil: 0.55, sb: 0.2 }, landfall: { k: 'amph', bow: 0.6, fl: 0.4, wl: 1.0, rake: 0.4, bil: 0.55, sb: 0.2 },
  colossus: { k: 'carrier', bow: 0.38, fl: 1.2, wl: 1.0, rake: 0.9, bil: 0.8, sb: 0.3 }, poseidon: { k: 'carrier', bow: 0.34, fl: 1.2, wl: 1.0, rake: 0.9, bil: 0.8, sb: 0.3 },
};
export const hullStyle = (def) => { const st = STYLE[def.id]; return st ? { ...def.design, ...st, bow: st.bow, flare: st.fl, sty: st } : def.design; };

// ---------------------------------------------------------------- hull loft
function halfBeam(t, B, bow) {
  let w = 1; const bs = 0.40 + bow * 0.16;                           // where the bow taper starts (fine entry, full midbody)
  if (t > bs) { const u = (t - bs) / (1 - bs); w = Math.pow(Math.max(0, 1 - Math.pow(u, 1.55 + (0.6 - bow) * 1.2)), 0.82 + bow * 0.5); }
  if (t < 0.16) w *= 0.74 + 0.26 * Math.sqrt(t / 0.16);              // cruiser stern
  return w * B / 2;
}
export function hullGeometry(L, B, fb, D, design, paint, N = 22) {
  // v2: round bilge, flared topsides, raked stem, sheer dip, hard colour bands (antifouling / boot-top / topside)
  const sty = design.sty || {}; const hi = N >= 20; N = hi ? Math.max(N, 44) : N; const BIL = sty.chine ? 3 : hi ? 8 : 3;
  const pos = [], col = [], uv = [], idx = [], pc = new THREE.Color(paint), anti = new THREE.Color(0x5a1d17), boot = new THREE.Color(0x2a2220), rk = (sty.rake ?? design.rake ?? 1) * L * 0.035;
  const stations = []; let R = 0;
  for (let i = 0; i <= N; i++) {
    const t = i / N, z = L / 2 - t * L, w = halfBeam(t, B, design.bow ?? 0.35);
    const sheer = fb * (1 + (sty.sb ?? 0.5) * smooth(0.55, 1, t) - 0.07 * Math.sin(Math.PI * t)) + (t < 0.12 ? fb * 0.08 * (1 - t / 0.12) : 0);
    const wU = w * (sty.wl ?? 1), fl = 1 + (design.flare ?? 0.3) * 0.2 * (0.35 + 0.65 * smooth(0.25, 1, t)), wd = w * fl, bu = Math.min(1.1, sheer * 0.3);
    const bow = smooth(0.8, 1, t), zr = -rk * bow * bow;            // upper hull leans forward at the stem
    const half = [];                                                  // right side, keel -> deck: [x, y, z, colour]
    if (sty.chine) { for (const [fx, fy] of [[0.02, 1], [0.5, 0.5], [0.93, 0.1]]) half.push([wU * fx, -D * fy, z, anti]); }   // V bottom with a hard chine
    else for (let j = 0; j <= BIL; j++) { const a = (j / BIL) * Math.PI / 2; half.push([wU * Math.pow(Math.sin(a), 0.85 * (sty.bil ?? 1)), -D * Math.pow(Math.cos(a), 1.1), z, anti]); }
    half.push([wU, 0, z, boot]);                                      // waterline (colour break)
    half.push([wU + (wd - wU) * 0.14, bu, z + zr * 0.15, boot]);
    half.push([wU + (wd - wU) * 0.14, bu, z + zr * 0.15, pc]);
    for (const u of [0.4, 0.7, 1]) half.push([wU + (wd - wU) * (0.14 + 0.86 * Math.pow(u, 1.4)), bu + (sheer - bu) * u, z + zr * (0.15 + 0.85 * u), pc]);
    const pts = [...half.slice().reverse().map((q) => [-q[0], q[1], q[2], q[3]]), ...half.slice(1)];
    R = pts.length; stations.push({ z, w: wd, sheer, wl: wU, bu });
    for (let k = 0; k < R; k++) { pos.push(pts[k][0], pts[k][1], pts[k][2]); const c = pts[k][3]; col.push(c.r, c.g, c.b); uv.push(t * L / 10, (pts[k][1] + D) / 7); }
  }
  for (let i = 0; i < N; i++) for (let k = 0; k < R - 1; k++) { const a = i * R + k, b = a + 1, c = (i + 1) * R + k, d = c + 1; idx.push(a, c, b, b, c, d); }
  for (let k = 1; k < R - 1; k++) idx.push(k, 0, k + 1); // transom cap
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  // deck surface (follows the raked stem so there is no gap)
  const dp = [], di = [], du = [];
  for (let i = 0; i <= N; i++) { const s = stations[i], t = i / N, zr = -rk * smooth(0.8, 1, t) ** 2; dp.push(-s.w, s.sheer, s.z + zr, s.w, s.sheer, s.z + zr); du.push(-s.w / 8, s.z / 8, s.w / 8, s.z / 8); }
  for (let i = 0; i < N; i++) { const a = i * 2; di.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); dg.setIndex(di); dg.computeVertexNormals();
  return { hull: g, deck: dg, stations };
}
const deckAt = (st, z) => { // sheer height + half width at world z along the ship
  let best = st[0]; for (const s of st) if (Math.abs(s.z - z) < Math.abs(best.z - z)) best = s; return best;
};
function wedge(l, h, w, front = 0.3, back = 0.08) {
  const s = new THREE.Shape(); s.moveTo(-l / 2, 0); s.lineTo(l / 2, 0); s.lineTo(l / 2 - l * front, h); s.lineTo(-l / 2 + l * back, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2); return g;
}
const mesh = (g, m, x = 0, y = 0, z = 0, shadow = true) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; return o; };

// ---------------------------------------------------------------- main factory
export function buildShip(def, opts = {}) {
  if (def.monster && Models.has(def.monster)) return buildMonster(def);
  const d = def.design, L = def.len, B = def.beam, hU = 6 * Math.pow(L / 100, 0.7), cu = Math.pow(L / 100, 0.5);
  const nv = navyOf(def); const paint = nv && isNavyPaint(opts.paint) ? nv.grey : opts.paint || (d.stripe ? '#' + d.stripe.toString(16).padStart(6, '0') : '#808080');
  const m = mats(def, paint);
  const hi = new THREE.Group(); hi.name = 'hi';
  const parts = { yard: !!opts.yard, turrets: [], rotors: [], windows: m.glass, flag: null, propellers: [], lights: [m.lightR, m.lightG, m.lightW], upg: new THREE.Group(), muzzles: [], sub: !!d.sub, L, B, hU };
  hi.add(parts.upg);
  parts.paint = paint; const glb = (pbrKind(def) && !globalThis.__noGlb) ? buildPbrBody(def, opts, hi, m, parts) : (glbKind(def) && !globalThis.__noGlb) ? buildGlbBody(def, opts, hi, m, parts) : false;
  if (glb) { /* GLB art */ } else if (d.sub) buildSub(def, hi, m, parts); else buildSurface({ ...def, loadout: slotLoadout(def, opts.up), _opts: opts }, hi, m, parts, paint, hU, cu);
  // flag at stern
  const fg = new THREE.PlaneGeometry(L * 0.03 + 1.1, (L * 0.03 + 1.1) * 0.66, 6, 3);
  const fm = new THREE.MeshBasicMaterial({ map: flagTexture(opts.flag || 'flag_default'), side: THREE.DoubleSide });
  const fl = new THREE.Mesh(fg, fm); const mastH = d.sub ? def.height * 0.9 : (def.height + hU * 0.4);
  fl.position.set(0, mastH, L * 0.48); fl.userData.base = fg.attributes.position.array.slice(); parts.flag = fl; hi.add(fl);
  const pole = mesh(new THREE.CylinderGeometry(0.07, 0.07, hU * 0.9, 5), m.dark, 0, mastH - hU * 0.4, L * 0.48, false); hi.add(pole);
  hi.traverse((o) => { if (o.isMesh) o.frustumCulled = true; });
  let root = hi;
  if (opts.lod !== false) {
    const lod = new THREE.LOD(); lod.addLevel(hi, 0);
    const low = new THREE.Group(); const fb = def.height * 0.28; const hg = hullGeometry(L, B, fb, def.height * 0.3, hullStyle(def), paint, 8);
    low.add(new THREE.Mesh(hg.hull, m.hull)); if (!d.sub) { const tw = d.tower?.[0]; if (tw) low.add(mesh(new THREE.BoxGeometry(B * 0.4, hU * tw.h, L * tw.l), m.sup, 0, fb + hU * tw.h / 2, -(tw.x || 0) * L, false)); for (const t of d.turrets || []) low.add(mesh(new THREE.BoxGeometry(B * 0.25, hU * 0.5, L * 0.06), m.gun, 0, fb + hU * 0.3, -t.x * L, false)); }
    lod.addLevel(low, Math.max(700, L * 4)); lod.addLevel(new THREE.Group(), Math.max(2600, L * 14));
    root = lod;
  }
  const ship = { root, hi, parts, def, mats: m, paint, mixer: glb ? glb.mixer : null };
  setUpgrades(ship, opts.up || {});
  fadeSubmerged(ship.root);
  return ship;
}

// Sea monsters: the supplied GLB (Z-up, nose along +X) scaled to the def length. No hull, no turrets; animated procedurally in animateShip.
let _skinN = 0;
function buildMonster(def) {
  const made = Models.make(def.monster); const wrap = new THREE.Group(), tilt = new THREE.Group(); tilt.rotation.x = -Math.PI / 2; tilt.add(made.scene); wrap.rotation.y = Math.PI / 2; wrap.add(tilt);
  const bb = new THREE.Box3().setFromObject(tilt); const ext = bb.max.x - bb.min.x || 1, s = def.len / ext; tilt.scale.setScalar(s); tilt.position.y = -bb.min.y * 0 + def.height * 0.12;
  // living-skin look: wet clear-coat sheen, 3D mottling, belly-light countershading and a travelling sway through tentacles / body / wings (vertex shader)
  const ext3 = new THREE.Box3().setFromObject(made.scene), sz = ext3.getSize(new THREE.Vector3()), ctr = ext3.getCenter(new THREE.Vector3()), big = Math.max(sz.x, sz.y, sz.z) || 1;
  const SW = { monster_kraken: [0.055, 0.03], monster_serpent: [0.07, 0.035], monster_manta: [0.015, 0.11], monster_crab: [0.012, 0.012], monster_angler: [0.035, 0.02] }[def.monster] || [0.04, 0.02];
  const uni = { uG: { value: 0 }, uGC: { value: new THREE.Color(monsterColor(def.id)) }, uT: { value: 0 }, uA: { value: big * SW[0] }, uZ: { value: big * SW[1] }, uF: { value: 6.283 / big * 1.6 }, uC: { value: ctr }, uR: { value: Math.max(sz.x, sz.y) * 0.5 || 1 }, uB: { value: ext3.min.z }, uH: { value: sz.z || 1 } };
  // creature palette: back colour, belly colour, accent glow, skin pattern
  const PAL = { monster_serpent: { a: 0x137a68, b: 0xe6f0c4, c: 0x5af0ff, m: 0 }, monster_kraken: { a: 0x8a34c0, b: 0xf0b8e4, c: 0xff4fe0, m: 1 }, monster_angler: { a: 0x2c62b0, b: 0xa9c4ee, c: 0xffd24a, m: 2 }, monster_crab: { a: 0xe0561e, b: 0xffc690, c: 0xffa63a, m: 3 }, monster_manta: { a: 0x6cc4d4, b: 0xf2ffff, c: 0xa8fff0, m: 4 } }[def.monster] || { a: 0x2a6a7a, b: 0xcfe0e0, c: 0x6af0ff, m: 0 };
  const PLAIN = /fang|tooth|pincer|bone|spike|talon|beak/i, SOFT = /sucker|palm_pad|pad/i, matMap = new Map(), skin = (mt, nm) => {
    const key = mt.uuid + '|' + (nm || ''); if (matMap.has(key)) return matMap.get(key); const eyeLike = /eye(?!_?stalk)|glow|lure|light/i.test(nm || ''), plain = PLAIN.test(nm || ''), soft = SOFT.test(nm || ''); let out = mt;
    if (!eyeLike && mt.isMeshStandardMaterial) { out = new THREE.MeshPhysicalMaterial({ color: mt.color, map: mt.map, emissive: mt.emissive, emissiveIntensity: mt.emissiveIntensity, flatShading: false, side: mt.side, transparent: mt.transparent, opacity: mt.opacity, name: mt.name });
      if (plain) out.color.setHex(0xf0e6cc); else if (soft) out.color.setHex(0xf0b0b8); else out.color.setHex(0xffffff);
      out.roughness = plain ? 0.35 : 0.42; out.metalness = 0.03; out.clearcoat = plain ? 0.9 : 0.85; out.clearcoatRoughness = 0.14; out.sheen = 0.5; out.sheenColor = new THREE.Color(PAL.b); out.sheenRoughness = 0.4;
      if (def.monster === 'monster_manta') { out.transparent = true; out.opacity = 0.82; out.transmission = 0; } }
    out.envMapIntensity = 1.7;
    if (eyeLike && out.emissive) { out.emissive.setHex(PAL.c); out.emissiveIntensity = 3.4; if (out.color) out.color.setHex(PAL.c); }
    const pmode = plain || soft ? -1 : PAL.m;
    out.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni); sh.uniforms.uMode = { value: pmode }; sh.uniforms.uCa = { value: new THREE.Color(PAL.a) }; sh.uniforms.uCb = { value: new THREE.Color(PAL.b) };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT,uA,uZ,uF,uR,uB,uH; uniform vec3 uC; varying float vH; varying vec3 vP;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vP = position; vH = clamp((position.z - uB) / uH, 0.0, 1.0);
          float rr = clamp(length(position.xy - uC.xy) / uR, 0.0, 1.0), wv = rr * rr * (0.35 + 0.65 * vH);
          float ph = uT * 1.6 + dot(position, vec3(1.0, 0.7, 1.3)) * uF;
          transformed.x += sin(ph) * uA * wv; transformed.y += cos(ph * 0.83 + 1.7) * uA * wv; transformed.z += sin(ph * 1.1 + 0.6) * uZ * wv;`);
      if (!eyeLike) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vH; varying vec3 vP; uniform float uF, uG, uT, uMode; uniform vec3 uGC, uCa, uCb;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float mot = sin(vP.x * uF * 2.3) * sin(vP.y * uF * 2.1 + 1.0) * sin(vP.z * uF * 2.7 + 2.0);
          if (uMode > -0.5) {
            float bel = smoothstep(0.1, 0.6, vH); vec3 base = mix(uCb, uCa, bel);
            if (uMode < 0.5) { float band = smoothstep(0.3, 0.7, sin(vP.x * uF * 3.0 + sin(vP.z * uF * 4.0) * 1.6) * 0.5 + 0.5); base = mix(base, base * 0.4, band * bel * 0.85); }
            else if (uMode < 1.5) { float vn2 = smoothstep(0.07, 0.0, abs(sin(vP.x * uF * 5.0 + sin(vP.y * uF * 7.0 + vP.z * uF * 3.0) * 1.5))); base = mix(base, uGC * 0.9, vn2 * 0.55 * bel); }
            else if (uMode < 2.5) { float sp = smoothstep(0.55, 0.85, mot); base = mix(base, uGC, sp * 0.55 * bel); base *= 0.8 + 0.4 * smoothstep(0.2, 0.9, vH); }
            else if (uMode < 3.5) { vec2 hc = vec2(vP.x + vP.y * 0.5, vP.y * 0.87) * uF * 6.0; vec2 hf = fract(hc) - 0.5; float sc = length(hf); base = mix(base * 0.78, base * 1.15, smoothstep(0.55, 0.15, sc)); base = mix(base, uCb, smoothstep(0.45, 0.5, sc) * 0.25 * (1.0 - bel)); base = mix(base, vec3(0.45, 0.1, 0.04), smoothstep(0.5, 0.0, vH) * 0.35); }
            else { base = mix(base, uGC, 0.2 + 0.25 * sin(vP.x * uF * 3.0 + uT * 1.2)); }
            diffuseColor.rgb = base * (1.0 + 0.45 * mot);
          }`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          if (uMode > -0.5) { // procedural scale / pore relief so the skin catches the light
            vec3 q = vP * uF * 9.0; float hh = pow(abs(sin(q.x) * sin(q.y * 1.15 + q.z * 0.6)) + abs(sin(q.z * 1.1) * sin(q.x * 0.7)) * 0.5, 0.7);
            vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition); float hx = dFdx(hh), hy = dFdy(hh); vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
            vec3 grad = sign(det) * (hx * r1 + hy * r2); normal = normalize(abs(det) * normal - grad * 0.0022 / max(0.0005, length(dpx))); }`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          { float mt2 = mot; float spot = smoothstep(0.62, 0.88, mt2) * (0.55 + 0.45 * sin(uT * 2.0 + vP.x * uF * 3.0)); float ridge = smoothstep(0.45, 1.0, vH); float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
            totalEmissiveRadiance += diffuseColor.rgb * 0.30 + uGC * (spot * (0.16 + 1.3 * uG) + ridge * uG * 0.22) + uCb * fr * 0.28 + uGC * fr * (0.12 + 0.5 * uG); }`);
    };
    const ck = 'monsterskin2' + (eyeLike ? 'E' : '') + (++_skinN); out.customProgramCacheKey = () => ck; matMap.set(key, out); return out;   // unique cache key per material: shared keys would skip onBeforeCompile and lose the per-monster uniforms
  };
  // dorsal spikes: sampled from the upward-facing surface and merged INTO the body geometry so they share its sway shader
  const SPIKES = { monster_serpent: [/^Serpent_body_\d+$/, 14, 0.035], monster_kraken: [/mantle|head/i, 36, 0.03], monster_angler: [/Angler_body/, 26, 0.04], monster_crab: [/Crab_shell/, 40, 0.045], monster_manta: [/Phantom_core/, 14, 0.04] }[def.monster];
  if (SPIKES) made.scene.traverse((o) => { if (!o.isMesh || !SPIKES[0].test(o.name || '') || !o.geometry) return;
    const g0 = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()), P = g0.attributes.position, N = g0.attributes.normal; if (!N) return; const sc = Math.max(0.0001, o.matrixWorld.getMaxScaleOnAxis() || 1), H = big * SPIKES[2] / sc, parts = [], seen = new Set(); let n = 0;
    for (let i = 0; i < P.count && n < SPIKES[1]; i += 3) { if (N.getZ(i) < 0.55) continue; const k = Math.round(P.getX(i) / (H * 3)) + ',' + Math.round(P.getY(i) / (H * 3)) + ',' + Math.round(P.getZ(i) / (H * 3)); if (seen.has(k)) continue; seen.add(k);
      const h = H * (0.7 + 0.6 * ((i * 7919) % 100) / 100), cone = new THREE.ConeGeometry(h * 0.28, h, 6, 1).translate(0, h * 0.5, 0), nrm = new THREE.Vector3(N.getX(i), N.getY(i), N.getZ(i)).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nrm);
      cone.applyQuaternion(q); cone.translate(P.getX(i), P.getY(i), P.getZ(i)); for (const a of Object.keys(cone.attributes)) if (a !== 'position' && a !== 'normal') cone.deleteAttribute(a); parts.push(cone.toNonIndexed()); n++; }
    if (!parts.length) return; for (const a of Object.keys(g0.attributes)) if (a !== 'position' && a !== 'normal') g0.deleteAttribute(a);
    try { o.geometry = mergeGeometries([g0, ...parts]); o.geometry.userData.smoothed = true; } catch (e) { /* attribute mismatch: leave the plain body */ } });
  made.scene.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; if (o.geometry && !o.geometry.userData.smoothed) { const g2 = toCreasedNormals(o.geometry, 1.15); g2.userData.smoothed = true; o.geometry = g2; } o.material = Array.isArray(o.material) ? o.material.map((mt) => skin(mt, mt.name || o.name)) : skin(o.material, o.material.name || o.name); } });
  const hi = new THREE.Group(); hi.name = 'hi'; hi.add(wrap);
  const parts = { turrets: [], rotors: [], windows: null, flag: null, propellers: [], lights: [], upg: new THREE.Group(), muzzles: [], sub: false, L: def.len, B: def.beam, hU: 6, monster: { tilt, wrap, ph: Math.random() * 6.28, uni } };
  hi.add(parts.upg);
  { // churned water + foam where the beast meets the sea (pulses in animateShip)
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 20, 64, 64, 62); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(235,248,255,.75)'); gr.addColorStop(0.8, 'rgba(210,235,250,.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; const foam = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tx, transparent: true, depthWrite: false, opacity: 0.8, fog: true }));
    { wrap.updateMatrixWorld(true); const fb = new THREE.Box3().setFromObject(wrap), fc = fb.getCenter(new THREE.Vector3()); foam.position.set(fc.x, 0.35, fc.z); parts.monster.fx0 = fc.x; parts.monster.fz0 = fc.z; parts.monster.fR = Math.max(fb.max.x - fb.min.x, fb.max.z - fb.min.z) * 0.55; }
    foam.scale.set(def.len * 0.5, 1, def.len * 0.5); foam.renderOrder = 2; hi.add(foam); parts.monster.foam = foam; }
  const lod = new THREE.LOD(); lod.addLevel(hi, 0); lod.addLevel(new THREE.Group(), Math.max(6000, def.len * 30));
  return { root: lod, hi, parts, def, mats: null, paint: '#000', mixer: null };
}

function buildSurface(def, hi, m, parts, paint, hU, cu) {
  const opts2 = def._opts || {};
  const d = def.design, L = def.len, B = def.beam, fb = def.height * 0.28, D = def.height * 0.3;
  const hg = hullGeometry(L, B, fb, D, hullStyle(def), paint, 24);
  const hull = new THREE.Mesh(hg.hull, m.hull); hull.castShadow = hull.receiveShadow = true; hi.add(hull);
  parts.stations = hg.stations;
  { // hull number on both bows (not on pirate/dark hulls)
    if (!d.pirate && !d.dark) { let h = 0; for (const ch of def.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0; const num = String(10 + (h % 90)); const tk = 'num' + num;
      const tex = cache.tex.get(tk) || (cache.tex.set(tk, canvasTex(128, 64, (g, w, hh) => { g.clearRect(0, 0, w, hh); g.fillStyle = '#f4f4f0'; g.font = 'bold 54px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(num, w / 2, hh / 2 + 3); }, false)), cache.tex.get(tk));
      const st = deckAt(hg.stations, L * 0.26), sz = Math.min(B * 0.5, def.height * 0.9);
      for (const sd of [-1, 1]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(sz * 1.6, sz * 0.8), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); pl.position.set(sd * (st.w + 0.05), st.sheer * 0.62, st.z); pl.rotation.y = sd * Math.PI / 2; hi.add(pl); } }
  }
  const carrier = d.deck === 'carrier', cargo = d.cargo, tanker = d.tanker;
  if (carrier) {
    const dy = fb + hU * 0.38, fw = B * 1.16;
    const fdTex = flightDeckTex(!!d.angled);
    const fd = mesh(new THREE.BoxGeometry(fw, hU * 0.12, L * 0.96), [m.dark, m.dark, new THREE.MeshStandardMaterial({ map: fdTex, roughness: 0.9 }), m.dark, m.dark, m.dark], 0, dy, 0); hi.add(fd);
    // bow/stern deck overhang supports
    for (let i = -4; i <= 4; i++) hi.add(mesh(new THREE.BoxGeometry(0.6, dy - fb, 0.6), m.dark, i % 2 ? B * 0.52 : -B * 0.52, fb + (dy - fb) / 2, i * L * 0.1, false));
    hi.add(mesh(new THREE.BoxGeometry(B * 0.9, dy - fb, L * 0.9), m.sup, 0, fb + (dy - fb) / 2 - 0.1, 0, false));
    if (d.ski) { const sk = mesh(wedge(L * 0.1, hU * 0.4, fw * 0.8, 0.9, 0), m.dark, 0, dy + hU * 0.06, -L * 0.45); hi.add(sk); }
    if (d.angled) { const ad = mesh(new THREE.BoxGeometry(fw * 0.5, hU * 0.12, L * 0.55), [m.dark, m.dark, new THREE.MeshStandardMaterial({ map: flightDeckTex(false), roughness: 0.9 }), m.dark, m.dark, m.dark], -fw * 0.35, dy - 0.02, L * 0.1); ad.rotation.y = 0.16; hi.add(ad); }
    parts.deckY = dy;
    // parked aircraft
    const n = def.hangar || 6; const pl = new THREE.Group();
    for (let i = 0; i < n; i++) { const a = new THREE.Group(); a.add(mesh(new THREE.CylinderGeometry(0.45 * cu, 0.25 * cu, 4.2 * cu, 6).rotateX(Math.PI / 2), m.sup, 0, 0, 0, false)); a.add(mesh(new THREE.BoxGeometry(4.2 * cu, 0.1, 1.1 * cu), m.sup, 0, 0, 0.3 * cu, false)); a.add(mesh(new THREE.BoxGeometry(1.3 * cu, 0.8 * cu, 0.1), m.sup, 0, 0.5 * cu, 1.7 * cu, false)); a.position.set(-fw * 0.3 + (i % 4) * 4.8 * cu, dy + hU * 0.12, L * 0.2 + Math.floor(i / 4) * 7 * cu); pl.add(a); }
    hi.add(pl);
  } else if (cargo || tanker) {
    const cnt = cargo ? Math.floor(L * 0.7 / (6.4 * cu)) : 0;
    if (cargo) { const g = new THREE.BoxGeometry(6 * cu, 2.5 * cu, 2.4 * cu); const im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.3 }), cnt * 6 * 3); let k = 0; const c = new THREE.Color(); const cols = [0xb03a2e, 0x2e86c1, 0xd4ac0d, 0x1e8449, 0xe67e22, 0x7f8c8d, 0xeeeeee];
      for (let i = 0; i < cnt; i++) for (let j = -2; j < 3; j++) for (let h = 0; h < 3; h++) { if (Math.random() < 0.12 && h > 0) continue; const mm = new THREE.Matrix4().setPosition(j * 2.6 * cu, fb + 1.2 * cu + h * 2.5 * cu, -L * 0.4 + L * 0.7 * (i / cnt) + 3.5 * cu); im.setMatrixAt(k, mm); c.setHex(cols[(Math.random() * cols.length) | 0]); im.setColorAt(k++, c); }
      im.count = k; im.castShadow = true; hi.add(im); }
    else { for (let i = 0; i < 5; i++) hi.add(mesh(new THREE.CylinderGeometry(B * 0.34, B * 0.34, L * 0.1, 14).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), m.sup, 0, fb + B * 0.15, -L * 0.35 + i * L * 0.14)); hi.add(mesh(new THREE.BoxGeometry(0.8, 0.8, L * 0.7), m.accent, 0, fb + B * 0.4, -L * 0.02)); }
  }
  if (d.lifeboat) { hi.add(mesh(new THREE.BoxGeometry(B * 0.7, 0.4, L * 0.5), new THREE.MeshStandardMaterial({ color: 0xff7a00 }), 0, fb + 0.3, 0)); }
  const dk = carrier ? parts.deckY : fb;
  hi.add(new THREE.Mesh(hg.deck, m.deck)); hi.children[hi.children.length - 1].receiveShadow = true;
  const sideOf = (o) => (o.side ? B * 0.36 * o.side : 0);
  // towers
  const win = (w, h, l, y, z) => hi.add(mesh(new THREE.BoxGeometry(w * 1.02, h * 0.18, l * 1.02), m.glass, 0, y, z, false));
  for (const t of d.tower || []) {
    const tw = B * Math.min(0.8, t.w * 0.55), tl = L * t.l, th = hU * t.h, z = -t.x * L, sx = sideOf(t), y0 = dk;
    if (t.pagoda) { let y = y0, w = tw, l = tl; const tiers = 5; for (let i = 0; i < tiers; i++) { const h = th / tiers; const bgp = new THREE.BoxGeometry(w, h, l); { const ua = bgp.attributes.uv; for (let q = 0; q < ua.count; q++) ua.setXY(q, ua.getX(q) * Math.max(1, l / 40), ua.getY(q)); } const b = mesh(bgp, [m.win, m.win, m.sup, m.sup, m.win, m.win], sx, y + h / 2, z); hi.add(b); hi.add(mesh(new THREE.BoxGeometry(w * 1.05, 0.25 * cu, l * 1.05), m.dark, sx, y + h, z, false)); if (i >= 2) { const gw = mesh(new THREE.BoxGeometry(w * 1.02, h * 0.28, l * 1.02), m.glass, sx, y + h * 0.6, z, false); hi.add(gw); } y += h; w *= 0.8; l *= 0.82; } }
    else if (t.slope || t.stealth || hullStyle(def).fast) { const fast = hullStyle(def).fast; hi.add(mesh(wedge(tl, th, tw, t.stealth ? 0.5 : fast ? 0.5 : 0.28, t.stealth ? 0.4 : fast ? 0.12 : 0.06), m.sup, sx, y0, z)); hi.add(mesh(new THREE.BoxGeometry(tw * 0.8, th * 0.12, tl * 0.4), m.glass, sx, y0 + th * 0.78, z - tl * 0.1, false)); }
    else { const bg = new THREE.BoxGeometry(tw, th, tl); for (const a of [bg.attributes.uv]) for (let i = 0; i < a.count; i++) a.setXY(i, a.getX(i) * Math.max(1, tl / 40), a.getY(i) * Math.max(1, th / 24)); hi.add(mesh(bg, [m.win, m.win, m.sup, m.sup, m.win, m.win], sx, y0 + th / 2, z)); hi.add(mesh(new THREE.BoxGeometry(tw * 1.1, th * 0.07, tl * 1.1), m.dark, sx, y0 + th, z, false)); }
    t._top = y0 + th; t._z = z; t._sx = sx;
  }
  const topTower = (d.tower || [])[0];
  // funnels
  for (const f of d.funnels || []) { const fw = B * 0.2 * f.s, fh = hU * 1.1 * Math.max(0.6, Math.min(f.s, 1.8)); const fn = mesh(wedge(fw * 1.7, fh, fw * 1.3, 0.12, 0.35), m.sup, 0, dk, -f.x * L); hi.add(fn); hi.add(mesh(new THREE.BoxGeometry(fw * 1.35, fh * 0.12, fw * 1.75), m.accent, 0, dk + fh * 0.9, -f.x * L, false)); parts.stacks = (parts.stacks || []).concat([[0, dk + fh, -f.x * L]]); }
  // masts + radars
  for (const ms of d.masts || []) { const base = (d.tower || []).find((t) => Math.abs(t.x - ms.x) < 0.02); const y0 = base ? base._top : dk, h = hU * (ms.h - (base ? (base._top - dk) / hU : 0)); const sx = sideOf(ms) || (base?._sx ?? 0); const mh = Math.max(hU * 0.5, h);
    hi.add(mesh(new THREE.CylinderGeometry(0.1 * cu, 0.22 * cu, mh, 6), m.dark, sx, y0 + mh / 2, -ms.x * L, false)); hi.add(mesh(new THREE.BoxGeometry(B * 0.35, 0.12, 0.2), m.dark, sx, y0 + mh * 0.7, -ms.x * L, false));
    parts.lightTops = (parts.lightTops || []).concat([[sx, y0 + mh, -ms.x * L]]); }
  for (const r of d.radar || []) {
    const base = (d.tower || []).find((t) => Math.abs(t.x - r.x) < 0.05) || topTower; const mastTop = (d.masts || []).find((ms) => Math.abs(ms.x - r.x) < 0.05);
    const y = (base?._top ?? dk) + (mastTop ? hU * 0.4 : hU * 0.05); const sx = sideOf(r) || (base?._sx ?? 0), z = -r.x * L; const rr = hU * 0.28;
    if (r.t === 'dome') { hi.add(mesh(new THREE.SphereGeometry(rr, 14, 10), m.radome, sx, y + rr, z)); }
    else if (r.t === 'dish') { const g = new THREE.Group(); const dish = mesh(new THREE.SphereGeometry(rr * 1.7, 14, 6, 0, Math.PI * 2, 0, 0.9), m.radome, 0, rr * 0.8, 0); dish.rotation.x = -Math.PI / 2 + 0.25; dish.scale.set(1.2, 0.35, 1); g.add(dish); g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, rr, 6), m.dark, 0, rr * 0.4, 0, false)); g.position.set(sx, y, z); hi.add(g); parts.rotors.push({ o: g, s: 2.2 }); }
    else if (r.t === 'array') { const g = new THREE.Group(); g.add(mesh(new THREE.BoxGeometry(rr * 1.2, rr * 1.6, rr * 1.2), m.sup, 0, rr * 0.8, 0)); for (let k = 0; k < 4; k++) { const p = mesh(new THREE.BoxGeometry(rr * 1.55, rr * 1.55, 0.18), m.dark, 0, rr * 0.8, 0); p.rotation.y = k * Math.PI / 2; p.translateZ(rr * 0.66); g.add(p); } g.position.set(sx, y, z); hi.add(g); }
    else { const p = mesh(wedge(rr * 2, rr * 1.4, rr * 2.4, 0.4, 0.4), m.dark, sx, y, z); hi.add(p); }
  }
  // VLS cells
  for (const v of d.vls || []) { const cells = Math.max(4, v.n), w = Math.min(B * 0.7, Math.sqrt(cells) * 1.2 * cu), l = Math.sqrt(cells) * 1.2 * cu * (cells > 8 ? 1.5 : 1); hi.add(mesh(new THREE.BoxGeometry(w, 0.5, l), [m.dark, m.dark, new THREE.MeshStandardMaterial({ map: vlsTex(cells), roughness: 0.6, metalness: 0.5 }), m.dark, m.dark, m.dark], 0, dk + 0.25, -v.x * L, false)); parts.vlsPos = (parts.vlsPos || []).concat([[0, dk + 0.6, -v.x * L]]); }
  // helipad
  if (d.helipad) { const c = new THREE.Mesh(new THREE.CircleGeometry(B * 0.3, 20), new THREE.MeshStandardMaterial({ map: helipadTex(), roughness: 0.8 })); c.rotation.x = -Math.PI / 2; c.position.set(0, dk + 0.12, L * 0.36); c.receiveShadow = true; hi.add(c); }
  if (d.torpTubes) for (const s of [-1, 1]) { hi.add(mesh(new THREE.BoxGeometry(1.2 * cu, 0.9 * cu, 4 * cu), m.gun, s * B * 0.32, dk + 0.5 * cu, L * 0.12)); }
  // armor belt visual (battleships)
  if (d.armorBelt) for (const s of [-1, 1]) hi.add(mesh(new THREE.BoxGeometry(0.5, def.height * 0.1, L * 0.62), m.dark, s * B * 0.505, def.height * 0.02, -L * 0.02, false));
  // secondary gun mounts
  for (let i = 0; i < (d.secondary || 0); i++) { const side = i % 2 ? 1 : -1, z = -L * (0.2 - 0.4 * Math.floor(i / 2) / Math.max(1, d.secondary / 2 - 1) + 0.0); const tu = cu * 0.9; const gg = new THREE.Group(); gg.add(mesh(new THREE.BoxGeometry(tu * 1.2, tu * 0.9, tu * 1.6), m.gun, 0, tu * 0.45, 0)); gg.add(mesh(new THREE.CylinderGeometry(0.1 * tu, 0.1 * tu, tu * 2, 6).rotateX(Math.PI / 2), m.dark, 0, tu * 0.6, -tu * 1.3, false)); gg.position.set(side * B * 0.32, dk, z); hi.add(gg); }
  // turrets
  for (const t of d.turrets || []) {
    const z = -t.x * L; const st = deckAt(hg.stations, z); const u = t.s * 1.6 * cu, y = st.sheer;
    const pivot = new THREE.Group(); pivot.position.set(0, y, z); const gun = new THREE.Group(); pivot.add(gun);
    if (t.k === 'main') { gun.add(mesh(new THREE.CylinderGeometry(u * 1.05, u * 1.2, u * 0.45, 14), m.gun, 0, u * 0.22, 0)); gun.add(mesh(wedge(u * 2.5, u * 0.95, u * 2.1, 0.28, 0.1), m.gun, 0, u * 0.45, 0)); }
    else if (t.k === 'stealth') { gun.add(mesh(wedge(u * 2.2, u * 1.0, u * 1.8, 0.5, 0.35), m.gun, 0, 0, 0)); }
    else { gun.add(mesh(new THREE.SphereGeometry(u * 0.8, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), m.gun, 0, 0, 0)); }
    const bp = new THREE.Group(); bp.position.set(0, u * (t.k === 'main' ? 0.95 : 0.55), -u * 0.9); gun.add(bp); const bl = u * (t.k === 'main' ? 3.4 : t.k === 'stealth' ? 2.0 : 1.7), br = u * (t.k === 'main' ? 0.13 : 0.075);
    const n = t.n || 1; for (let i = 0; i < n; i++) { const b = mesh(new THREE.CylinderGeometry(br, br * 1.1, bl, 8).rotateX(Math.PI / 2), m.dark, (i - (n - 1) / 2) * u * (t.k === 'main' ? (n > 3 ? 0.62 : 0.78) : 0.36), 0, -bl / 2, false); bp.add(b); }
    hi.add(pivot); parts.turrets.push({ pivot, gun, bp, len: bl, base: new THREE.Vector3(0, y + u * 0.9, z), main: t.k === 'main', n });
  }
  // propellers + wake anchor
  for (const s of (L > 120 ? [-1, 1] : [0])) { const p = mesh(new THREE.TorusGeometry(Math.max(0.5, def.height * 0.09), 0.08, 4, 3).rotateY(Math.PI / 2), m.gold, s * B * 0.2, -D * 0.6, L / 2 - 1, false); hi.add(p); parts.propellers.push(p); }
  // nav lights
  const nl = (mat, x, y, z) => hi.add(mesh(new THREE.SphereGeometry(0.25 * cu, 6, 4), mat, x, y, z, false));
  nl(m.lightR, -B * 0.45, dk + hU * 0.5, -L * 0.2); nl(m.lightG, B * 0.45, dk + hU * 0.5, -L * 0.2);
  for (const lt of parts.lightTops || []) nl(m.lightW, lt[0], lt[1], lt[2]);
  parts.dk = dk;
  if (L >= 40 && !carrier) { // portholes along both sides (share the night-lit glass material)
    const zs = []; for (let z = -L * 0.34; z < L * 0.4; z += Math.max(2.2, L * 0.016)) zs.push(z); const ph = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.55 * cu, 0.38 * cu), m.glass, zs.length * 2); const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(); let n = 0;
    for (const z of zs) { const st = deckAt(hg.stations, z); const yy = Math.max(st.bu + 0.4, st.sheer * 0.62); const u = Math.min(1, Math.max(0, (yy - 0) / Math.max(0.1, st.sheer))); const x = st.wl + (st.w - st.wl) * (0.14 + 0.86 * Math.pow(u, 1.4)) + 0.04;
      for (const sd of [-1, 1]) { e.set(0, sd * Math.PI / 2, 0); q.setFromEuler(e); mx.compose(new THREE.Vector3(sd * x, yy, z), q, new THREE.Vector3(1, 1, 1)); ph.setMatrixAt(n++, mx); } }
    ph.count = n; ph.frustumCulled = false; hi.add(ph); }
  if (!d.sub) { const ctx = { stations: hg.stations, deckAt, fixedDeck: carrier ? parts.deckY : undefined, skip: carrier ? () => false : null };
    if (!(carrier && (def.design.deck === 'carrier'))) mountWeapons(def, opts2, hi, parts, L, B, 1, dk, ctx);
    if (opts2.crew !== false && !Perf.on) addCrew(def, hi, parts, L, B, 1, dk, carrier ? () => parts.deckY : (z) => deckAt(hg.stations, z).sheer); }
  addDetail(def, hi, m, parts, { L, B, hU, cu, dk, stations: hg.stations, carrier, towers: d.tower || [], wedge, deckAt, mesh });
}

function buildSub(def, hi, m, parts) {
  const d = def.design, L = def.len, B = def.beam, r = B / 2;
  const pts = []; const N = 24;
  for (let i = 0; i <= N; i++) { const t = i / N; let rr = 1; if (t < 0.12) rr = Math.sqrt(t / 0.12); if (t > 0.72) rr = Math.max(0.12, 1 - Math.pow((t - 0.72) / 0.28, 1.4) * 0.88); pts.push(new THREE.Vector2(rr * r, (t - 0.5) * L)); }
  const body = new THREE.LatheGeometry(pts, 20); body.rotateX(Math.PI / 2); // axis -> z (bow at -z)
  body.scale(1, 0.92, 1);
  const hull = mesh(body, new THREE.MeshStandardMaterial({ color: d.dark ? 0x1c2229 : 0x2d3a46, roughness: 0.55, metalness: 0.45, map: metalTex(9, 0.05) }), 0, 0, 0); hi.add(hull); hi.position.y = 0;
  const sl = L * d.sail.l, sh = r * d.sail.h * 1.7, sw = r * d.sail.w * 0.5;
  hi.add(mesh(wedge(sl, sh, sw, 0.3, 0.45), hull.material, 0, r * 0.6, -d.sail.x * L)); parts.sailTop = r * 0.6 + sh;
  hi.add(mesh(new THREE.CylinderGeometry(0.12, 0.12, sh * 0.8, 6), m.dark, 0, r * 0.6 + sh + sh * 0.35, -d.sail.x * L - sl * 0.1, false));
  hi.add(mesh(new THREE.BoxGeometry(r * 2.8, 0.12, sl * 0.4), hull.material, 0, r * 0.6 + sh * 0.55, -d.sail.x * L)); // sail planes
  const fin = (ang) => { const f = mesh(new THREE.BoxGeometry(r * 1.6, 0.12, L * 0.07), hull.material, 0, 0, L * 0.45); f.rotation.z = ang; f.position.x = Math.cos(ang) * r * 0.9; f.position.y = Math.sin(ang) * r * 0.9; hi.add(f); };
  if (d.fins === 'x') [0.8, -0.8, Math.PI - 0.8, Math.PI + 0.8].forEach(fin); else [0, Math.PI / 2, Math.PI, -Math.PI / 2].forEach(fin);
  if (d.vlsBack) hi.add(mesh(new THREE.BoxGeometry(r * 1.1, 0.4, L * 0.16), new THREE.MeshStandardMaterial({ map: vlsTex(16) }), 0, r * 0.9, L * 0.14));
  const prop = mesh(d.pump ? new THREE.CylinderGeometry(r * 0.38, r * 0.3, L * 0.03, 14).rotateX(Math.PI / 2) : new THREE.TorusGeometry(r * 0.55, 0.12, 4, 5).rotateY(Math.PI / 2), m.gold, 0, 0, L * 0.5, false); hi.add(prop); parts.propellers.push(prop);
  parts.dk = r * 0.8; parts.turrets = []; parts.subBody = hull;
}

// ---------------------------------------------------------------- upgrades -> visible model changes
export function setUpgrades(ship, up = {}) {
  const { parts, def, mats: m } = ship; const g = parts.upg; while (g.children.length) g.remove(g.children[0]);
  if (def.design.sub) { if ((up.engine || 0) >= 2) { const f = mesh(new THREE.CylinderGeometry(def.beam * 0.12, def.beam * 0.16, def.len * 0.05, 10).rotateX(Math.PI / 2), m.gold, 0, 0, def.len * 0.52, false); g.add(f); } return; }
  const L = def.len, B = def.beam, dk = parts.dk, hU = parts.hU, cu = Math.pow(L / 100, 0.5);
  const maxTier = Math.max(0, ...Object.values(up).filter((v) => typeof v === 'number'));
  if ((up.armor || 0) >= 1 && !parts.pbr) for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.4 + up.armor * 0.15, def.height * (0.06 + up.armor * 0.02), L * (0.4 + up.armor * 0.1)), m.dark, s * B * 0.51, def.height * 0.03, 0, false));
  if ((up.radar || 0) >= 1) { const x = 0, y = parts.pbr ? parts.pbr.mast[0] * parts.pbr.sy : dk + hU * (parts.hU ? 2.6 + up.radar * 0.5 : 3), rz = parts.pbr ? parts.pbr.mast[1] * parts.pbr.sz : -L * 0.1; const r = hU * 0.12 * (1 + up.radar * 0.3); for (let i = 0; i < up.radar; i++) g.add(mesh(new THREE.SphereGeometry(r, 8, 6), m.radome, (i - (up.radar - 1) / 2) * r * 2.4, y, rz, false)); }
  if ((up.engine || 0) >= 1) for (const s of (L > 120 ? [-1, 1] : [0])) { const ex = mesh(new THREE.CylinderGeometry(0.25 * cu * (1 + up.engine * 0.3), 0.3 * cu * (1 + up.engine * 0.3), 0.8 * cu, 8), m.gold, s * B * 0.25, dk * 0.6, L / 2 + 0.3, false); ex.rotation.x = Math.PI / 2; g.add(ex); }
  if ((up.guns || 0) >= 1 && !parts.pbr) for (const t of parts.turrets) { const ring = mesh(new THREE.TorusGeometry(0.2 * cu * (1 + up.guns * 0.2), 0.06 * cu, 4, 10), m.gold, 0, 0, -t.len, false); t.bp.add(ring.clone()); }
  if ((up.missiles || 0) >= 1 && !parts.pbr) g.add(mesh(new THREE.BoxGeometry(B * 0.34, 0.5 * cu, B * 0.34 * (1 + up.missiles * 0.4)), [m.dark, m.dark, new THREE.MeshStandardMaterial({ map: vlsTex(8 * up.missiles), roughness: 0.6 }), m.dark, m.dark, m.dark], B * 0.2, dk + 0.25, L * 0.24, false));
  if ((up.defense || 0) >= 1) for (let i = 0; i < up.defense * 2; i++) { const s = i % 2 ? 1 : -1; const c = new THREE.Group(); c.add(mesh(new THREE.CylinderGeometry(0.55 * cu, 0.7 * cu, 0.9 * cu, 8), m.radome, 0, 0.45 * cu, 0)); c.add(mesh(new THREE.CylinderGeometry(0.1 * cu, 0.1 * cu, 1.3 * cu, 5).rotateX(Math.PI / 2), m.dark, 0, 0.9 * cu, -0.8 * cu, false)); c.position.set(s * B * 0.3, dk, -L * (0.08 + 0.1 * Math.floor(i / 2) - 0.25)); g.add(c); }
  if (maxTier >= 4 && !parts.pbr) for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.3, 0.5 * cu, L * 0.78), m.gold, s * B * 0.5, dk - 0.2, 0, false));
  if (maxTier >= 3 && !parts.pbr) g.add(mesh(new THREE.BoxGeometry(B * 0.12, hU * 0.12, B * 0.12), m.gold, 0, dk + hU * 4.2, -L * 0.04, false));
}

// ---------------------------------------------------------------- per-frame helpers
const _wp = new THREE.Vector3();
export function animateShip(ship, dt, t, opts = {}) {
  const { parts } = ship; if (ship.mixer && !Perf.on) ship.mixer.update(dt);
  if (parts.monster) { const M = parts.monster, k = t * 0.9 + M.ph; M.uni.uT.value = t; if (M.foam) { const f = 1 + 0.06 * Math.sin(k * 1.7); M.foam.scale.set((M.fR || ship.def.len * 0.5) * f, 1, (M.fR || ship.def.len * 0.5) * f); M.foam.material.opacity = 0.65 + 0.2 * Math.sin(k * 2.1); M.foam.rotation.y = k * 0.05; } const sp = strikePose(M.atk, t); if (M.atk && !sp) M.atk = null; M.uni.uG.value = sp ? sp.glow : Math.max(0, (M.uni.uG.value || 0) - dt * 2); M.wrap.rotation.x = sp ? sp.rear * 0.5 - sp.lunge * 0.28 : 0; M.wrap.position.z = sp ? -sp.lunge * ship.def.len * 0.16 : 0; M.wrap.position.y = sp ? sp.rear * ship.def.height * 0.35 : 0; M.tilt.rotation.z = Math.sin(k) * 0.05; M.tilt.rotation.y = Math.sin(k * 0.7) * 0.04; M.tilt.position.y = ship.def.height * (-0.1 + 0.05 * Math.sin(k * 1.3));  /* wades low: lower body in the water */ const br = 1 + 0.018 * Math.sin(t * 2.2 + M.ph); M.wrap.scale.set(1, br, 1); return; }
  if (parts.mixers || parts.crew) { // weapon mounts + sailors only animate when the camera is close
    const near = parts.yard || !opts.cam || ship.hi.getWorldPosition(_wp).distanceTo(opts.cam) < (parts.crew ? 420 : 420) + (parts.L || 0) * 1.2;
    if (parts.crew) parts.crew.group.visible = near;
    if (near) { if (parts.mixers) for (const mx of parts.mixers) mx.update(dt); if (parts.crew) for (const mx of parts.crew.mixers) mx.update(dt); }
  }
  for (const r of parts.rotors) r.o.rotation.y += r.s * dt;
  for (const p of parts.propellers) p.rotation.z += (opts.spd || 0) * 0.5 * dt + 1.5 * dt;
  if (parts.flag) { const f = parts.flag, a = f.geometry.attributes.position, b = f.userData.base; for (let i = 0; i < a.count; i++) { const x = b[i * 3]; a.array[i * 3 + 2] = Math.sin(x * 2.4 - t * 6) * 0.18 * (Math.abs(x) / (f.geometry.parameters.width / 2 + 0.01)) + b[i * 3 + 2]; } a.needsUpdate = true; f.rotation.y = (opts.windYaw || 0); }
}
export function setNight(ship, k) {
  const m = ship.mats; if (!m) return; m.glass.emissiveIntensity = k * 1.6; if (m.win) m.win.emissiveIntensity = k * 1.0; m.lightR.color.setRGB(0.3 + 0.7 * k + 3 * k, 0, 0); m.lightG.color.setRGB(0, 0.3 + 0.7 * k + 3 * k, 0.3 * k); m.lightW.color.setScalar(0.3 + 0.7 * k + 3.5 * k);
}
/** Rotate turrets toward a world aim point. ship heading h; turret yaw relative to hull. */
export function kickTurrets(ship) { if (ship?.parts?.turrets) for (const t of ship.parts.turrets) t.recT = performance.now(); }
export function aimTurrets(ship, aimX, aimZ, sx, sz, hdg, dt, range = 1500) {
  const parts = ship.parts; if (!parts.turrets.length) return;
  const wd = Math.atan2(aimX - sx, -(aimZ - sz)); // world heading to aim
  const rel = wd - hdg; // relative to hull heading (model forward = -z; yaw positive CCW)
  for (const t of parts.turrets) {
    const cur = t.pivot.rotation.y, want = -rel; let diff = want - cur; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const rate = (t.main ? 0.9 : 2.2) * dt; t.pivot.rotation.y = cur + Math.max(-rate, Math.min(rate, diff));
    if (t.gun) { if (t.gz0 === undefined) t.gz0 = t.gun.position.z; const rc = t.recT ? Math.exp(-(performance.now() - t.recT) / 140) : 0; t.gun.position.z = t.gz0 + rc * Math.min(2.2, t.len * 0.22); } // barrel recoil, springs back in ~0.4 s
    const el = Math.max(0.02, Math.min(0.6, Math.hypot(aimX - sx, aimZ - sz) / range * 0.28)); t.bp.rotation.x = -el;
  }
}
export function disposeShip(ship) { ship.root.traverse((o) => { if (o.isMesh) { if (!o.geometry?.userData?.shared) o.geometry?.dispose?.(); } }); }
