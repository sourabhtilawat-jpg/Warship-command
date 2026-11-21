// Screen-space tactical overlay: contact markers (on-screen diamonds + edge arrows with distance), mission waypoint marker,
// lead-aim marker for the locked target, and the sniper scope overlay (zoom levels, range finder, flight time, hit hint).
import * as THREE from 'three';
import { WEAPONS, G } from '../../shared/data.js';
import { shellSpeed } from '../../shared/physics.js';

const REL_COL = { e: '#ff5b5b', a: '#5bb8ff', u: '#ffd84a', s: '#ffffff' };
const v = new THREE.Vector3();
export const SCOPE_LEVELS = [1, 2.5, 4.5, 8];

export const SCOPE_HTML = `<div id="h-scope" class="hidden"><svg viewBox="-100 -100 200 200" preserveAspectRatio="xMidYMid meet">
<defs><mask id="scm"><rect x="-300" y="-300" width="600" height="600" fill="#fff"/><circle r="92" fill="#000"/></mask></defs>
<rect x="-300" y="-300" width="600" height="600" fill="#000" mask="url(#scm)" opacity=".94"/><circle r="92" fill="none" stroke="#000" stroke-width="3"/>
<g stroke="#ff4d4d" stroke-width=".5" fill="none"><line x1="-92" y1="0" x2="-8" y2="0"/><line x1="8" y1="0" x2="92" y2="0"/><line x1="0" y1="-92" x2="0" y2="-8"/><line x1="0" y1="8" x2="0" y2="92"/><circle r="1.2" fill="#ff4d4d"/></g>
<g stroke="#ff4d4d" stroke-width=".45">${[10, 20, 30, 40, 50, 60, 70, 80].map((x) => `<line x1="${x}" y1="-1.6" x2="${x}" y2="1.6"/><line x1="${-x}" y1="-1.6" x2="${-x}" y2="1.6"/><line x1="-1.6" y1="${x}" x2="1.6" y2="${x}"/><line x1="-1.6" y1="${-x}" x2="1.6" y2="${-x}"/>`).join('')}</g>
<g fill="#ff4d4d">${[20, 40, 60].map((x) => `<circle cx="${x}" cy="0" r=".7"/><circle cx="${-x}" cy="0" r=".7"/><circle cx="0" cy="${x}" r=".7"/><circle cx="0" cy="${-x}" r=".7"/>`).join('')}</g></svg>
<div id="sc-info"></div><div id="sc-zoom"></div></div>`;

export class Markers {
  constructor(game) { this.g = game; this.pool = []; this.wp = null; this.lead = null; this.lastScope = 0; this.root = game.labels; this.scopeEl = null; this.scopeLvl = 0; }
  ensureScope() { if (this.scopeEl) return; const d = document.createElement('div'); d.innerHTML = SCOPE_HTML; this.scopeEl = d.firstChild; this.g.hudEl.appendChild(this.scopeEl); }
  el(i) {
    let e = this.pool[i]; if (e) return e;
    e = document.createElement('div'); e.className = 'mk'; e.innerHTML = '<i class="dia"></i><b class="nm"></b><span class="ds"></span><u class="mhp"><s></s></u>'; this.root.appendChild(e); return this.pool[i] = e;
  }
  place(i, x, y, col, name, dist, hp, kind) {
    const W = innerWidth, H = innerHeight; const e = this.el(i); e.style.display = 'block'; e.style.setProperty('--c', col);
    e.className = 'mk ' + kind; e.style.transform = `translate(${x}px,${y}px)`; e.querySelector('.nm').textContent = name; e.querySelector('.ds').textContent = dist < 1000 ? Math.round(dist) + ' m' : (dist / 1000).toFixed(1) + ' km';
    const b = e.querySelector('.mhp'); b.style.display = hp == null ? 'none' : ''; if (hp != null) b.firstChild.style.width = Math.max(0, hp) * 100 + '%'; return e;
  }
  // screen position of a world point; if off screen (or behind) returns an edge-pinned point + rotation of the arrow
  screen(wx, wy, wz) {
    const cam = this.g.camera, W = innerWidth, H = innerHeight; v.set(wx, wy, wz).project(cam); let x = v.x, y = v.y; const behind = v.z > 1;
    if (behind) { x = -x; y = -y; if (Math.abs(x) < 0.01 && Math.abs(y) < 0.01) y = -1; }
    const on = !behind && Math.abs(x) < 0.94 && Math.abs(y) < 0.88;
    if (!on) { const m = Math.max(Math.abs(x) / 0.94, Math.abs(y) / 0.88, 0.001); x /= m; y /= m; if (behind) { y = Math.max(y, -0.88); } }
    return { px: (x * 0.5 + 0.5) * W, py: (-y * 0.5 + 0.5) * H, on, rot: Math.atan2(x, y) };
  }
  update(dt) {
    const g = this.g, me = g.me; if (!me?.you) return; const cam = g.camera; let n = 0;
    const list = []; for (const E of g.ents.values()) { if (E.dead || E.x === undefined || !E.last) continue; const d = Math.hypot(E.x - cam.position.x, E.z - cam.position.z); list.push([d, E]); }
    list.sort((a, b) => a[0] - b[0]);
    for (const [d, E] of list) {
      if (n >= 26) break; if (d > 7000) continue;
      const hh = (E.def?.height || 12) * 0.8 + 4; const s = this.screen(E.x, E.d > 4 ? -E.d : hh, E.z); const col = REL_COL[E.r] || '#ffd84a';
      const name = E.r === 'u' ? 'CONTACT' : `${E.tg && !String(E.n || '').startsWith('[') ? '[' + E.tg + '] ' : ''}${E.n || 'Unknown'}`;
      const el = this.place(n, s.px, s.py, col, name, d, s.on ? (E.hpf ?? 1) : null, s.on ? (d > 1800 ? 'far' : 'on') : 'edge');
      el.firstChild.style.transform = s.on ? '' : `rotate(${s.rot}rad)`; if (g.me.you.lock === E.id) el.classList.add('lock'); n++;
    }
    for (const k of g.crates?.list || []) { const d = Math.hypot(k.x - me.S.x, k.z - me.S.z); if (d > 3500 || n >= 30) continue; const s = this.screen(k.x, 14, k.z); const el = this.place(n++, s.px, s.py, k.drop ? '#7dff9a' : '#ffc247', k.drop ? '📦 SUPPLY DROP' : '📦 AMMO', d, null, s.on ? 'wp' : 'edge wp'); el.firstChild.style.transform = s.on ? '' : `rotate(${s.rot}rad)`; }
    // mission waypoint
    const wp = g.mission?.wps?.find((w) => !w[2]);
    if (wp) { const d = Math.hypot(wp[0] - me.S.x, wp[1] - me.S.z); const s = this.screen(wp[0], 40, wp[1]); const el = this.place(n++, s.px, s.py, '#2fd47a', '➤ OBJECTIVE', d, null, s.on ? 'wp' : 'edge wp'); el.firstChild.style.transform = s.on ? '' : `rotate(${s.rot}rad)`; }
    for (let i = n; i < this.pool.length; i++) this.pool[i].style.display = 'none';
    this.updateLead(); this.updateScope(dt);
  }
  // Where to aim at the locked target so the shot arrives where it will be (first-order lead).
  updateLead() {
    const g = this.g, me = g.me; if (!this.lead) { this.lead = document.createElement('div'); this.lead.id = 'h-lead'; this.lead.textContent = '⊕'; this.root.appendChild(this.lead); }
    const id = me.you.lock, E = id && g.ents.get(id); const sel = me.you.wp?.[g.sel]; const W = sel && WEAPONS[sel.id]; this.leadInfo = null;
    if (!E || E.dead || !W || E.x === undefined || W.auto || W.kind === 'depth') { this.lead.style.display = 'none'; return; }
    const S = me.S; const dx = E.x - S.x, dz = E.z - S.z; const dist = Math.hypot(dx, dz);
    const sp = W.kind === 'gun' ? shellSpeed(W.range, G) : (W.speed || 200); let t = dist / sp; let lx = E.x, lz = E.z;
    for (let i = 0; i < 3; i++) { lx = E.x + Math.sin(E.h) * E.v * t; lz = E.z - Math.cos(E.h) * E.v * t; t = Math.hypot(lx - S.x, lz - S.z) / sp; }
    this.leadInfo = { dist, t, inRange: dist <= W.range, lx, lz, w: W };
    const s = this.screen(lx, E.d > 4 ? -E.d : (E.def?.height || 10) * 0.4, lz); this.lead.style.display = s.on ? 'block' : 'none'; this.lead.style.transform = `translate(${s.px}px,${s.py}px) translate(-50%,-50%)`;
    this.lead.style.color = this.leadInfo.inRange ? '#ffe14a' : '#999';
  }
  setScope(l) {
    this.ensureScope(); this.scopeLvl = ((l % SCOPE_LEVELS.length) + SCOPE_LEVELS.length) % SCOPE_LEVELS.length; const k = SCOPE_LEVELS[this.scopeLvl]; const on = this.scopeLvl > 0;
    this.scopeEl.classList.toggle('hidden', !on); document.body.classList.toggle('scoped', on); this.g.controls.scopeK = 1 / k;
    this.scopeEl.querySelector('#sc-zoom').textContent = `${k}× ZOOM`; this.g.scopeK = k;
  }
  cycleScope() { this.setScope(this.scopeLvl + 1); return this.scopeLvl; }
  updateScope() {
    if (!this.scopeEl || this.scopeLvl === 0) return; const g = this.g, me = g.me, S = me.S;
    const aim = g.aim; const d = aim ? Math.hypot(aim[0] - S.x, aim[1] - S.z) : 0; const sel = me.you.wp?.[g.sel]; const W = sel && WEAPONS[sel.id];
    let html = `<div>RANGE <b>${Math.round(d)} m</b>${W ? ` · ${W.name}` : ''}</div>`;
    if (W) html += `<div class="${d > W.range ? 'bad' : ''}">${d > W.range ? 'OUT OF RANGE' : 'IN RANGE'} (max ${W.range} m)</div>`;
    const L = this.leadInfo; if (L) html += `<div>TARGET <b>${Math.round(L.dist)} m</b> · flight ${L.t.toFixed(1)} s · lead ⊕</div>`;
    if (this.scopeEl._h !== html) { this.scopeEl.querySelector('#sc-info').innerHTML = html; this.scopeEl._h = html; }
  }
}
