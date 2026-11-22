// Battle HUD: DOM overlay + radar / sonar / minimap / fullscreen tactical map canvases.
import { WEAPONS, SHIP_BY_ID, CATEGORIES, MISSION_BY_ID, MISSION_KINDS, MISSION_HOW } from '../../shared/data.js';
import { DEF_BY_ID } from '../../shared/ai_defs.js';
import { ISLANDS, REGIONS, TERRITORIES, WORLD } from '../../shared/world.js';

export const HUD_HTML = `
<div id="h-dmg"></div>
<div id="h-top" class="hp"><div id="h-head">000°</div><div id="h-zone">—</div><div id="h-clock" class="dim sm"></div></div>
<div id="h-mission" class="hp hidden"></div>
<div id="h-target" class="hp hidden"></div>
<div id="h-feed"></div>
<div id="h-cross"><i></i></div>
<div id="h-alert" class="hidden"></div>
<div id="h-chat"><div id="h-chatlog"></div><input id="h-chatin" type="text" maxlength="200" placeholder="Enter to send  ·  /a alliance  ·  /f fleet"></div>
<div id="h-status" class="hp">
  <div class="nm"><span id="h-ship">—</span><span id="h-lv" class="dim"></span></div>
  <div class="bar r"><i id="h-hp" style="width:100%"></i></div>
  <div class="row sp sm"><span>HULL <b id="h-hpn">0</b></span><span>ARMOR <b id="h-arm">0</b></span><span id="h-fire" class="tr hidden">🔥 FIRE</span></div>
  <div id="h-speed"><span><span id="h-spd">0</span> <small>kn</small></span><span id="h-thr" class="dim" style="font-size:13px">THR 0%</span></div>
  <div class="bar a" style="height:4px"><i id="h-boost" style="width:100%"></i></div>
  <div id="h-comps"><span class="comp" id="c-eng">ENG</span><span class="comp" id="c-wpn">WPN</span><span class="comp" id="c-rad">RDR</span><span class="comp hidden" id="c-dep"></span></div>
</div>
<div id="h-weap" class="hp"></div>
<div id="h-radar" class="hp"><canvas id="cv-radar" width="420" height="420"></canvas><button id="mm-in" class="mmz">＋</button><button id="mm-out" class="mmz">－</button></div>
<div id="h-mini" class="hp"><canvas id="cv-mini" width="300" height="300"></canvas></div>
<div id="h-walkie" class="hidden">
  <div class="ant"></div>
  <div class="row sp sm"><span><i class="led" id="v-led"></i><b id="v-state">VOICE OFF</b></span><span id="v-peers" class="dim">0</span></div>
  <div class="scr" id="v-scr">CH: <b id="v-ch">PROX</b><br><span id="v-talk">—</span></div>
  <div class="row" style="margin-top:5px;gap:4px"><button class="sm" id="v-chbtn">CH▸</button><button class="sm" id="v-mic">🎤</button><button class="sm" id="v-spk">🔊</button><button class="sm" id="v-set">⚙</button></div>
  <input type="range" id="v-vol" min="0" max="100" value="80" style="margin-top:4px">
  <button id="ptt">PUSH TO TALK [V]</button>
</div>
<div id="h-fps" class="hidden"></div>
<div id="h-death" class="hidden"><h1>SHIP LOST</h1><div id="h-death-msg" class="dim"></div><div class="row"><select id="h-spawnsel" style="width:auto"></select><button class="pri" id="h-respawn" disabled>RESPAWN</button><button id="h-quit">LEAVE BATTLE</button></div></div>
<div id="h-btns" class="row" style="position:absolute;right:calc(var(--safe-r) + 12px);top:calc(var(--safe-t) + 170px);flex-direction:column;align-items:flex-end;gap:5px">
  <button class="sm" id="b-map">MAP [M]</button><button class="sm" id="b-miss">MISSIONS</button><button class="sm" id="b-menu">MENU [Esc]</button>
</div>`;

const REL = { e: '#ff4d4d', a: '#4aa3ff', u: '#ffd84a', s: '#ffffff' };
// sea-monster marker: pulsing purple ring + skull-like core with tentacle ticks (always readable at a glance)
function monsterIcon(g, x, y, r, t, label) {
  const pu = 0.5 + 0.5 * Math.sin(t * 5); g.save(); g.translate(x, y); g.globalAlpha = 1;
  g.strokeStyle = `rgba(190,90,255,${0.35 + 0.4 * pu})`; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r * (1.5 + 0.5 * pu), 0, 7); g.stroke();
  g.strokeStyle = '#d9a6ff'; g.lineWidth = Math.max(1.5, r / 4); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + t * 0.6; g.beginPath(); g.moveTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8); g.quadraticCurveTo(Math.cos(a + 0.5) * r * 1.3, Math.sin(a + 0.5) * r * 1.3, Math.cos(a + 0.2) * r * 1.6, Math.sin(a + 0.2) * r * 1.6); g.stroke(); }
  g.fillStyle = '#7a1fd1'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.fillRect(-r * 0.45, -r * 0.3, r * 0.3, r * 0.3); g.fillRect(r * 0.15, -r * 0.3, r * 0.3, r * 0.3); g.fillRect(-r * 0.25, r * 0.2, r * 0.5, r * 0.18);
  if (label) { g.font = `bold ${Math.max(13, r * 1.1)}px Rajdhani,sans-serif`; g.textAlign = 'center'; g.fillStyle = '#ecc8ff'; g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeText(label, 0, -r * 2.1); g.fillText(label, 0, -r * 2.1); }
  g.restore();
}
const KIND_COL = { base: '#3d8f64', port: '#3a7ca5', shipyard: '#c9a227', mountain: '#7c7468', enemy: '#a33', restricted: '#c33', island: '#5b8a4a', oil: '#999', berg: '#e6f4ff', glacier: '#cfe6f5', wreck: '#8a6a4a' };
const allianceHue = (id) => (id * 137) % 360;

export function weaponLabel(id) { return WEAPONS[id]?.name || id; }

export class Hud {
  constructor(root) {
    root.innerHTML = HUD_HTML; this.root = root; this.q = (s) => root.querySelector(s);
    this.radarCv = this.q('#cv-radar'); this.miniCv = this.q('#cv-mini'); this.rctx = this.radarCv.getContext('2d'); this.mctx = this.miniCv.getContext('2d');
    this.feedEl = this.q('#h-feed'); this.chatLog = this.q('#h-chatlog'); this.lastWeap = ''; this.lastUi = 0;
    this.radarOn = true; this.ping = []; this.trail = new Map(); this.mmRange = 1600; const zr = (f) => (e) => { e.stopPropagation(); e.preventDefault?.(); this.mmRange = Math.max(500, Math.min(5000, this.mmRange * f)); }; for (const [id, f] of [['#mm-in', 0.7], ['#mm-out', 1.4]]) { const b = this.q(id); b.onclick = zr(f); b.ontouchstart = (e) => { zr(f)(e); }; }
  }
  chat(m) {
    const d = document.createElement('div'); const col = { global: '#cfe8ff', alliance: '#7dffa1', fleet: '#ffd86b', sys: '#ffb866' }[m.ch] || '#fff';
    d.style.color = col; d.textContent = `${m.ch === 'sys' ? '' : '[' + m.ch[0].toUpperCase() + '] '}${m.tag ? '[' + m.tag + '] ' : ''}${m.from}: ${m.text}`; this.chatLog.appendChild(d);
    while (this.chatLog.children.length > 7) this.chatLog.removeChild(this.chatLog.firstChild); setTimeout(() => d.remove(), 14000);
  }
  feed(text, col = '#ff4d4d') { const d = document.createElement('div'); d.style.borderColor = col; d.textContent = text; this.feedEl.appendChild(d); while (this.feedEl.children.length > 5) this.feedEl.firstChild.remove(); setTimeout(() => d.remove(), 8000); }
  // ---------------------------------------------------------------- DOM refresh (10 Hz)
  update(S) {
    const { you, def, weaponsManual, ent, sel, mission, fps, thr, speedKn, hdgDeg, lockT, alive } = S; const q = this.q;
    q('#h-head').textContent = String(hdgDeg).padStart(3, '0') + '°';
    q('#h-zone').innerHTML = (you.safe ? `<span class="tg">SAFE HARBOUR · ${you.safe}</span>` : you.pvp ? '<span class="tr">⚔ PVP ZONE</span>' : REGIONS.find((r) => r.id === you.reg)?.name || '') ;
    q('#h-ship').textContent = def.name; q('#h-lv').textContent = S.alliance ? `[${S.alliance}]` : '';
    const hpf = Math.max(0, you.hp / you.mhp); q('#h-hp').style.width = hpf * 100 + '%'; q('#h-hp').style.background = hpf < 0.3 ? '#ff4d4d' : hpf < 0.6 ? '#ffb020' : '#2fd47a';
    q('#h-hpn').textContent = `${you.hp}/${you.mhp}`; q('#h-arm').textContent = you.ar; q('#h-fire').classList.toggle('hidden', !you.fire);
    q('#h-spd').textContent = speedKn; q('#h-thr').textContent = 'THR ' + Math.round(thr * 100) + '%'; q('#h-boost').style.width = you.bo + '%';
    const cs = (id, v) => { const e = q(id); e.className = 'comp' + (v <= 0 ? ' bad' : v < 0.5 ? ' warn' : ''); };
    cs('#c-eng', you.cp.engine); cs('#c-wpn', you.cp.weapons); cs('#c-rad', you.cp.radar);
    const dep = q('#c-dep'); dep.classList.toggle('hidden', !def.sub); if (def.sub) dep.textContent = `DEPTH ${Math.round(you.d)}m`;
    // weapons
    const wp = you.wp; const sig = wp.map((w, i) => i + ':' + w.a).join() + sel + (you.lock ? 1 : 0);
    const rows = weaponsManual.map((mi, n) => { const w = wp[mi], d = WEAPONS[w.id]; const rd = d.reload ? Math.max(0, 1 - w.rd / (d.reload * 1.2)) : 1; const off = w.a <= 0 || (you.cp.weapons <= 0 && d.kind === 'gun');
      return `<div class="wp ${sel === mi ? 'on' : ''} ${off ? 'off' : ''}" data-i="${mi}"><span class="k">${n + 1}</span><span style="min-width:112px">${d.name.replace('Naval ', '').replace('Close-In Weapon System', 'CIWS')}</span><span class="rl"><i style="width:${(w.rd > 0 ? rd : 1) * 100}%;${w.rd > 0 ? '' : 'background:#2fd47a'}"></i></span><b>${w.a}</b></div>`; }).join('');
    const auto = wp.map((w, i) => ({ w, d: WEAPONS[w.id], i })).filter((x) => x.d.auto).map((x) => `<span class="dim sm">${x.d.name.split(' ')[0]} ${x.w.a}</span>`).join(' · ');
    if (rows + auto !== this.lastWeap) { this.q('#h-weap').innerHTML = rows + (auto ? `<div class="sm" style="margin-top:3px">AUTO: ${auto}</div>` : ''); this.lastWeap = rows + auto; }
    // target
    const tg = this.q('#h-target'); if (lockT) { tg.classList.remove('hidden'); const d = DEF_BY_ID[lockT.k]; tg.innerHTML = `<b class="tr">◎ LOCKED</b> ${lockT.n || 'Unknown'}<br><span class="dim sm">${d ? (CATEGORIES[d.cat] || '') : ''} · ${lockT.d} m</span><div class="bar r" style="margin-top:3px"><i style="width:${lockT.hp * 100}%"></i></div>`; } else tg.classList.add('hidden');
    this.q('#h-cross').classList.toggle('lock', !!lockT);
    // mission
    const mm = this.q('#h-mission'); document.body.classList.toggle('has-mission', !!mission); if (mission) { mm.classList.remove('hidden'); const md = MISSION_BY_ID[mission.id], kd = MISSION_KINDS[md?.kind] || {};
      const wp0 = mission.wps.find((w) => !w[2]); let dir = '';
      if (wp0) { const dx = wp0[0] - you.x, dz = wp0[1] - you.z, dist = Math.hypot(dx, dz); const brg = (Math.atan2(dx, -dz) * 180 / Math.PI + 360) % 360; let rel = ((brg - hdgDeg + 540) % 360) - 180; const side = Math.abs(rel) < 12 ? 'straight ahead' : rel > 0 ? `turn right ${Math.round(Math.abs(rel))}°` : `turn left ${Math.round(Math.abs(rel))}°`;
        dir = `<div class="mgo">➤ <b>${dist >= 1000 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'}</b> · ${side}</div>`; }
      const mins = Math.floor(mission.tl / 60), secs = String(mission.tl % 60).padStart(2, '0'); const pc = Math.min(100, (mission.p / Math.max(1, mission.n)) * 100);
      const sig = mission.id + mins + secs + mission.p + dir; if (sig !== this._msig) { this._msig = sig;
        mm.innerHTML = `<div class="mh"><span>${kd.icon || '🎯'}</span><b>${mission.title}</b><em>${mins}:${secs}</em></div><div class="mo"><small>OBJECTIVE</small> ${mission.obj}</div><div class="mb"><i style="width:${pc}%"></i><span>${mission.p} / ${mission.n}</span></div>${dir}<div class="mhow">${MISSION_HOW[md?.kind] || ''}</div><button class="sm dng pe" id="b-abort">ABANDON</button>`; } } else mm.classList.add('hidden');
    // fps
    const f = this.q('#h-fps'); f.classList.toggle('hidden', !S.showFps); if (S.showFps) f.textContent = `${fps} fps · ${S.ping} ms`;
  }
  // ---------------------------------------------------------------- radar (heading-up). Contacts are ONLY those the server says we detect.
  // Cached irregular coastline for an island (deterministic from its seed) so the minimap shows real terrain shapes.
  shore(i) {
    this._shore = this._shore || new Map(); let pts = this._shore.get(i.id); if (pts) return pts; pts = []; let st = (i.seed * 2654435761) >>> 0; const rnd = () => { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; };
    const N = 22, ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28]; for (let k = 0; k < N; k++) { const a = (k / N) * Math.PI * 2; const n = 0.82 + 0.14 * Math.sin(a * 2 + ph[0]) + 0.1 * Math.sin(a * 3 + ph[1]) + 0.06 * Math.sin(a * 5 + ph[2]) + (rnd() - 0.5) * 0.08; pts.push([Math.cos(a) * i.r * n, Math.sin(a) * i.r * n]); }
    this._shore.set(i.id, pts); return pts;
  }
  pathShore(g, i, scale = 1) { const p = this.shore(i); g.beginPath(); for (let k = 0; k <= p.length; k++) { const a = p[k % p.length], b = p[(k + 1) % p.length]; const mx = (a[0] + b[0]) / 2 * scale, mz = (a[1] + b[1]) / 2 * scale; if (k === 0) g.moveTo(mx, mz); else g.quadraticCurveTo(a[0] * scale, a[1] * scale, mx, mz); } g.closePath(); }
  // PUBG-style minimap: heading-up local chart with terrain, grid, zones, contacts, objective; sensor range ring + sweep on top.
  drawRadar(S, t) {
    const cv = this.radarCv, g = this.rctx, W = cv.width, c = W / 2, R = c - 6; const { you, def, ents, mission } = S; g.clearRect(0, 0, W, W);
    const range = this.mmRange || 1600, k = R / range, h = you.h; const sensor = S.range;
    g.save(); g.beginPath(); g.arc(c, c, R + 4, 0, 7); g.clip();
    const bg = g.createRadialGradient(c, c, 0, c, c, R); bg.addColorStop(0, '#0d4a63'); bg.addColorStop(1, '#073046'); g.fillStyle = bg; g.fillRect(0, 0, W, W);
    // world layer (rotated so the ship's heading points up)
    g.save(); g.translate(c, c); g.rotate(-h); g.scale(k, k); g.translate(-you.x, -you.z);
    for (const r of REGIONS) { g.fillStyle = r.color + '30'; g.beginPath(); g.arc(r.x, r.z, r.r, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(160,210,230,.13)'; g.lineWidth = 1 / k; const gs = 500, x0 = Math.floor((you.x - range * 1.5) / gs) * gs, z0 = Math.floor((you.z - range * 1.5) / gs) * gs;
    g.beginPath(); for (let x = x0; x < you.x + range * 1.5; x += gs) { g.moveTo(x, you.z - range * 1.5); g.lineTo(x, you.z + range * 1.5); } for (let z = z0; z < you.z + range * 1.5; z += gs) { g.moveTo(you.x - range * 1.5, z); g.lineTo(you.x + range * 1.5, z); } g.stroke();
    for (const i of ISLANDS) {
      if (Math.hypot(i.x - you.x, i.z - you.z) > range * 1.6 + i.r) continue;
      g.save(); g.translate(i.x, i.z);
      if (i.kind === 'oil') { g.fillStyle = '#9aa'; g.fillRect(-i.r, -i.r, i.r * 2, i.r * 2); g.restore(); continue; }
      g.fillStyle = i.ice ? 'rgba(210,240,255,.18)' : 'rgba(60,170,170,.28)'; this.pathShore(g, i, 1.3); g.fill();             // shallows
      g.fillStyle = i.kind === 'berg' ? '#e6f4ff' : i.ice ? '#d8ecf8' : '#c9b57a'; this.pathShore(g, i, 1.0); g.fill();       // beach
      g.fillStyle = KIND_COL[i.kind] || '#5b8a4a'; this.pathShore(g, i, 0.78); g.fill();                                      // land
      if (i.h > 60) { g.fillStyle = 'rgba(0,0,0,.22)'; this.pathShore(g, i, 0.42); g.fill(); g.fillStyle = i.ice ? '#fff' : 'rgba(210,205,190,.7)'; this.pathShore(g, i, 0.2); g.fill(); }
      if (i.safe) { g.strokeStyle = 'rgba(80,255,160,.55)'; g.lineWidth = 2 / k; g.setLineDash([10 / k, 8 / k]); g.beginPath(); g.arc(0, 0, i.safe, 0, 7); g.stroke(); g.setLineDash([]); }
      g.restore();
    }
    for (const T of TERRITORIES) { g.strokeStyle = 'rgba(255,200,60,.6)'; g.lineWidth = 2 / k; g.beginPath(); g.arc(T.x, T.z, T.r, 0, 7); g.stroke(); }
    g.restore();
    const proj = (x, z) => { const dx = x - you.x, dz = z - you.z, f = [Math.sin(h), -Math.cos(h)], r = [Math.cos(h), Math.sin(h)]; return [dx * r[0] + dz * r[1], dx * f[0] + dz * f[1]]; }; // [right, forward]
    // sensor range ring + sweep
    g.strokeStyle = 'rgba(47,255,140,.5)'; g.lineWidth = 2; g.setLineDash([8, 6]); g.beginPath(); g.arc(c, c, Math.min(R, sensor * k), 0, 7); g.stroke(); g.setLineDash([]);
    const sweep = (t * 1.5) % (Math.PI * 2); for (let i = 0; i < 28; i++) { const a = sweep - i * 0.035; g.strokeStyle = `rgba(47,255,140,${0.22 * (1 - i / 28)})`; g.lineWidth = 3; g.beginPath(); g.moveTo(c, c); g.arc(c, c, Math.min(R, sensor * k), a - Math.PI / 2 - 0.04, a - Math.PI / 2, false); g.stroke(); }
    // heading cone
    g.fillStyle = 'rgba(255,255,255,.10)'; g.beginPath(); g.moveTo(c, c); g.arc(c, c, R, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.closePath(); g.fill();
    g.font = 'bold 22px Rajdhani,sans-serif'; g.textAlign = 'center'; for (const [l, a] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]]) { const aa = a - h; g.fillStyle = l === 'N' ? '#ff6b6b' : '#d6f3ff'; g.fillText(l, c + Math.sin(aa) * (R - 14), c - Math.cos(aa) * (R - 14) + 7); }
    g.font = '17px Rajdhani'; g.fillStyle = 'rgba(220,245,255,.85)'; g.textAlign = 'left'; g.fillText(`${(range / 1000).toFixed(1)} km`, 14, W - 14);
    for (const cr of S.crates || []) { const [rx, fy] = proj(cr.x, cr.z); const d = Math.hypot(rx, fy); let px = c + rx * k, py = c - fy * k; if (d * k > R - 10) { px = c + rx * k * (R - 10) / (d * k); py = c - fy * k * (R - 10) / (d * k); } g.fillStyle = cr.drop ? '#7dff9a' : '#ffc247'; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.fillRect(px - 4, py - 4, 8, 8); g.strokeRect(px - 4, py - 4, 8, 8); }
    // contacts
    for (const e of ents) { if (e.mon) continue; const [rx, fy] = proj(e.x, e.z); const d = Math.hypot(rx, fy); let px = c + rx * k, py = c - fy * k; const edge = d * k > R - 10; if (edge) { px = c + rx * k * (R - 10) / (d * k); py = c - fy * k * (R - 10) / (d * k); }
      g.globalAlpha = e.a ? 0.35 : 1; g.fillStyle = REL[e.r] || '#ffd84a'; const sz = edge ? 5 : e.r === 'u' ? 7 : 9;
      g.strokeStyle = '#000'; g.lineWidth = 2;
      if (e.d > 4) { g.strokeRect(px - sz / 2, py - sz / 2, sz, sz); g.fillRect(px - sz / 2 + 1, py - sz / 2 + 1, sz - 2, sz - 2); } else { g.beginPath(); g.arc(px, py, sz / 2, 0, 7); g.stroke(); g.fill(); }
      if (e.r !== 'u' && !edge) { const eh = e.h - h; g.strokeStyle = g.fillStyle; g.lineWidth = 2.5; g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.sin(eh) * 15, py - Math.cos(eh) * 15); g.stroke(); }
      g.globalAlpha = 1; if (S.lockId === e.id) { g.strokeStyle = '#ff4d4d'; g.lineWidth = 3; g.strokeRect(px - 11, py - 11, 22, 22); } }
    for (const e of ents) { if (!e.mon) continue; const [rx, fy] = proj(e.x, e.z); const d = Math.hypot(rx, fy); let px = rx * k, py = -fy * k; if (d * k > R - 14) { px *= (R - 14) / (d * k); py *= (R - 14) / (d * k); } monsterIcon(g, c + px, c + py, 11, t, (d * k > R - 14 ? '☠ ' : '') + (e.n ? String(e.n).toUpperCase().slice(0, 12) : 'MONSTER')); }
    if (mission) for (const w of mission.wps) { if (w[2]) continue; const [rx, fy] = proj(w[0], w[1]); let px = rx * k, py = -fy * k; const d = Math.hypot(px, py); if (d > R - 12) { px *= (R - 12) / d; py *= (R - 12) / d; } g.fillStyle = '#2fd47a'; g.strokeStyle = '#000'; g.lineWidth = 2; g.save(); g.translate(c + px, c + py); g.rotate(Math.PI / 4); g.fillRect(-7, -7, 14, 14); g.strokeRect(-7, -7, 14, 14); g.restore(); }
    for (const p of this.ping) { const age = (t - p.t); if (age > 3) continue; const [rx, fy] = proj(p.x, p.z); g.strokeStyle = `rgba(120,200,255,${1 - age / 3})`; g.lineWidth = 2; g.beginPath(); g.arc(c + rx * k, c - fy * k, age * 140 * k, 0, 7); g.stroke(); }
    if (def.sub && you.sonarRange) { g.strokeStyle = 'rgba(80,180,255,.55)'; g.setLineDash([6, 6]); g.beginPath(); g.arc(c, c, Math.min(R, you.sonarRange * k), 0, 7); g.stroke(); g.setLineDash([]); }
    g.restore();
    g.fillStyle = '#fff'; g.strokeStyle = '#000'; g.lineWidth = 2; g.beginPath(); g.moveTo(c, c - 11); g.lineTo(c + 8, c + 9); g.lineTo(c, c + 4); g.lineTo(c - 8, c + 9); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = 'rgba(120,220,255,.9)'; g.lineWidth = 4; g.beginPath(); g.arc(c, c, R + 2, 0, 7); g.stroke();
  }
  drawMini(S) { // north-up static chart with zones
    const cv = this.miniCv, g = this.mctx, W = cv.width; const k = W / (WORLD.half * 2); const X = (x) => (x + WORLD.half) * k, Z = (z) => (z + WORLD.half) * k;
    g.fillStyle = '#06222f'; g.fillRect(0, 0, W, W);
    for (const r of REGIONS) { g.fillStyle = r.color + '33'; g.beginPath(); g.arc(X(r.x), Z(r.z), r.r * k, 0, 7); g.fill(); }
    for (const i of ISLANDS) { g.fillStyle = KIND_COL[i.kind] || '#5b8a4a'; g.beginPath(); g.arc(X(i.x), Z(i.z), Math.max(2, i.r * k), 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(255,80,80,.7)'; g.setLineDash([4, 4]); g.beginPath(); g.arc(X(250), Z(-300), 1250 * k, 0, 7); g.stroke(); g.setLineDash([]);
    for (const e of S.ents) { if (e.mon) continue; g.fillStyle = REL[e.r]; g.fillRect(X(e.x) - 2, Z(e.z) - 2, 4, 4); }
    for (const e of S.ents) if (e.mon) monsterIcon(g, X(e.x), Z(e.z), 7, performance.now() / 1000, '');
    g.save(); g.translate(X(S.you.x), Z(S.you.z)); g.rotate(S.you.h); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(0, -8); g.lineTo(5, 6); g.lineTo(-5, 6); g.fill(); g.restore();
    g.strokeStyle = '#1c4157'; g.lineWidth = 3; g.strokeRect(0, 0, W, W);
  }
}

// ---------------------------------------------------------------- fullscreen tactical map
export class TacticalMap {
  constructor() { this.zoom = 0.12; this.cx = 0; this.cz = 0; this.follow = true; this.seen = new Map(); this.open = false; }
  mount(onClose) {
    const el = document.createElement('div'); el.id = 'map'; el.innerHTML = '<canvas></canvas><button id="mp-back" class="pri">← BACK</button><div class="bar2"><b>TACTICAL MAP</b><span class="hint">Drag to pan · wheel / pinch to zoom · only detected contacts are shown</span><span style="margin-left:auto"></span><button class="sm" id="mp-f">RECENTER</button><button class="sm pri" id="mp-x">CLOSE [M]</button></div>';
    document.body.appendChild(el); this.el = el; this.cv = el.querySelector('canvas'); this.open = true; this.follow = true;
    el.querySelector('#mp-x').onclick = () => onClose(); el.querySelector('#mp-back').onclick = () => onClose(); document.getElementById('touch')?.classList.add('hidden'); el.querySelector('#mp-f').onclick = () => (this.follow = true);
    const cv = this.cv; let drag = null; const pts = new Map(); let pinch = 0;
    cv.onpointerdown = (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); drag = [e.clientX, e.clientY]; };
    cv.onpointermove = (e) => { if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) this.zoom = Math.max(0.03, Math.min(1.2, this.zoom * d / pinch)); pinch = d; return; } if (drag) { this.cx -= (e.clientX - drag[0]) / this.zoom; this.cz -= (e.clientY - drag[1]) / this.zoom; drag = [e.clientX, e.clientY]; this.follow = false; } };
    cv.onpointerup = cv.onpointercancel = (e) => { pts.delete(e.pointerId); pinch = 0; drag = pts.size ? drag : null; };
    cv.onwheel = (e) => { e.preventDefault(); this.zoom = Math.max(0.03, Math.min(1.2, this.zoom * (e.deltaY < 0 ? 1.15 : 0.87))); };
  }
  unmount() { this.el?.remove(); this.open = false; document.getElementById('touch')?.classList.remove('hidden'); }
  draw(S, t) {
    const cv = this.cv; const dpr = window.devicePixelRatio || 1; const w = cv.clientWidth * dpr, h = cv.clientHeight * dpr; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const g = cv.getContext('2d'); const { you } = S; if (this.follow) { this.cx = you.x; this.cz = you.z; }
    const k = this.zoom * dpr; const X = (x) => w / 2 + (x - this.cx) * k, Z = (z) => h / 2 + (z - this.cz) * k;
    g.fillStyle = '#052233'; g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(100,170,200,.12)'; g.lineWidth = 1; g.font = `${11 * dpr}px Rajdhani`; g.fillStyle = 'rgba(140,190,210,.5)';
    for (let v = -WORLD.half; v <= WORLD.half; v += 1000) { g.beginPath(); g.moveTo(X(v), Z(-WORLD.half)); g.lineTo(X(v), Z(WORLD.half)); g.moveTo(X(-WORLD.half), Z(v)); g.lineTo(X(WORLD.half), Z(v)); g.stroke(); g.fillText(String(v), X(v) + 3, Z(-WORLD.half) + 12 * dpr > 12 ? 12 * dpr : 12); }
    g.strokeStyle = '#ff4040'; g.lineWidth = 3; g.strokeRect(X(-WORLD.half), Z(-WORLD.half), WORLD.half * 2 * k, WORLD.half * 2 * k);
    for (const r of REGIONS) { g.fillStyle = r.color + '26'; g.strokeStyle = r.color + '88'; g.lineWidth = 1.5; g.beginPath(); g.arc(X(r.x), Z(r.z), r.r * k, 0, 7); g.fill(); g.stroke(); g.fillStyle = r.color + 'cc'; g.font = `bold ${14 * dpr}px Rajdhani`; g.textAlign = 'center'; g.fillText(r.name.toUpperCase(), X(r.x), Z(r.z - r.r + 60)); }
    for (const i of ISLANDS) { if (i.safe) { g.strokeStyle = 'rgba(47,212,122,.7)'; g.setLineDash([8, 6]); g.beginPath(); g.arc(X(i.x), Z(i.z), i.safe * k, 0, 7); g.stroke(); g.setLineDash([]); } g.fillStyle = KIND_COL[i.kind] || '#5b8a4a'; g.beginPath(); g.arc(X(i.x), Z(i.z), Math.max(3, i.r * 0.9 * k), 0, 7); g.fill(); g.fillStyle = '#e8f6ff'; g.font = `${12 * dpr}px Rajdhani`; g.textAlign = 'center'; if (this.zoom > 0.07 || i.safe) g.fillText(i.name, X(i.x), Z(i.z) + (i.r * k + 14 * dpr)); }
    g.strokeStyle = 'rgba(255,80,80,.8)'; g.setLineDash([10, 8]); g.lineWidth = 2; g.beginPath(); g.arc(X(250), Z(-300), 1250 * k, 0, 7); g.stroke(); g.setLineDash([]);
    for (const [id, owner, prog, who] of S.terr || []) { const T = TERRITORIES.find((x) => x.id === id); if (!T) continue; const hue = allianceHue(owner || who || 0); g.strokeStyle = owner ? `hsl(${hue},80%,60%)` : '#aaa'; g.lineWidth = 3; g.beginPath(); g.arc(X(T.x), Z(T.z), T.r * k, 0, 7); g.stroke(); if (prog > 0) { g.strokeStyle = `hsl(${allianceHue(who)},90%,65%)`; g.lineWidth = 6; g.beginPath(); g.arc(X(T.x), Z(T.z), T.r * k * 0.8, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2); g.stroke(); } g.fillStyle = '#fff'; g.font = `${11 * dpr}px Rajdhani`; g.textAlign = 'center'; g.fillText('🚩 ' + T.name + (owner ? ' · ' + (S.allianceNames?.[owner] || '#' + owner) : ''), X(T.x), Z(T.z) - T.r * k - 4); }
    // remembered contacts (fade): only things we actually detected
    for (const e of S.ents) this.seen.set(e.id, { ...e, t });
    for (const [id, e] of this.seen) { const age = t - e.t; if (age > 10) { this.seen.delete(id); continue; } const live = age < 0.4; g.globalAlpha = live ? 1 : Math.max(0.15, 1 - age / 10); g.fillStyle = REL[e.r] || '#ffd84a'; const px = X(e.x), pz = Z(e.z); g.beginPath(); if (e.r === 'u') { g.rect(px - 5, pz - 5, 10, 10); } else { g.save(); g.translate(px, pz); g.rotate(e.h); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(-6, 7); g.restore(); } g.fill(); if (live && e.n) { g.fillStyle = '#fff'; g.font = `${11 * dpr}px Rajdhani`; g.textAlign = 'left'; g.fillText((e.tg ? `[${e.tg}] ` : '') + e.n, px + 9, pz + 4); } g.globalAlpha = 1; }
    if (S.mission) for (const w of S.mission.wps) { if (w[2]) continue; g.strokeStyle = '#2fd47a'; g.lineWidth = 3; g.setLineDash([5, 4]); g.beginPath(); if (w[4]) g.arc(X(w[0]), Z(w[1]), Math.max(8, w[4] * k), 0, 7); else g.arc(X(w[0]), Z(w[1]), 16, 0, 7); g.stroke(); g.setLineDash([]); g.fillStyle = '#2fd47a'; g.fillText('◆', X(w[0]), Z(w[1]) + 5); }
    g.save(); g.translate(X(you.x), Z(you.z)); g.rotate(you.h); g.fillStyle = '#fff'; g.strokeStyle = '#2fd47a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -14); g.lineTo(9, 10); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
    g.strokeStyle = 'rgba(47,212,122,.5)'; g.setLineDash([3, 5]); g.beginPath(); g.arc(X(you.x), Z(you.z), S.range * k, 0, 7); g.stroke(); g.setLineDash([]);
  }
}
