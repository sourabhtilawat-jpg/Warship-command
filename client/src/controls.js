// Input: keyboard + mouse (pointer lock), touch (virtual joystick + customizable buttons), gamepad.
// Produces a single state object read by the game loop, plus one-shot actions via callbacks.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const KEY = 'wc_touch_layout_v3'; const OPK = 'wc_touch_op', MODEK = 'wc_touchmode';
export const DEFAULT_LAYOUT = {
  joy: { x: 3, y: 56, s: 1 },
  fire: { x: 86, y: 70, s: 1.3 }, fire2: { x: 24, y: 46, s: 1.0, off: true }, scope: { x: 68, y: 62, s: 0.85 }, boost: { x: 76, y: 84, s: 0.85 }, brake: { x: 66, y: 84, s: 0.8 },
  cruise: { x: 79, y: 54, s: 0.85 }, lock: { x: 91, y: 44, s: 0.85 }, weap: { x: 91, y: 28, s: 0.8 }, sonar: { x: 88, y: 10, s: 0.75 },
  dive: { x: 23, y: 58, s: 0.8 }, rise: { x: 23, y: 44, s: 0.8 },
  menu: { x: 1, y: 2, s: 0.7 }, map: { x: 10, y: 2, s: 0.7 }, cam: { x: 19, y: 2, s: 0.7 }, ptt: { x: 28, y: 2, s: 0.75 }, horn: { x: 27, y: 86, s: 0.7 },
  w1: { x: 36, y: 86, s: 0.7 }, w2: { x: 43, y: 86, s: 0.7 }, w3: { x: 50, y: 86, s: 0.7 }, w4: { x: 57, y: 86, s: 0.7 },
  // optional extra buttons — off until added from the editor's "+ Add" list
  chat: { x: 37, y: 2, s: 0.7, off: true }, prev: { x: 91, y: 18, s: 0.7, off: true }, zoomIn: { x: 46, y: 2, s: 0.7, off: true }, zoomOut: { x: 55, y: 2, s: 0.7, off: true }, hud: { x: 64, y: 2, s: 0.7, off: true }, fps: { x: 73, y: 2, s: 0.7, off: true }, hudp: { x: 82, y: 2, s: 0.7, off: true },
};
const EXTRA_ACT = { chat: 'chat', prev: 'weapPrev', zoomIn: 'zoomIn', zoomOut: 'zoomOut', hud: 'hudToggle', fps: 'fps', hudp: 'hudPreset' };
const LABEL = { cruise: '⏩', fire: '🔥', fire2: '🔥', boost: '⚡', brake: '■', lock: '◎', weap: '⇄', sonar: '((•))', scope: '🔭', dive: '▼', rise: '▲', ptt: '🎤', horn: '📯', menu: '☰', map: '🗺', cam: '👁', w1: '1', w2: '2', w3: '3', w4: '4', chat: '💬', prev: '⇇', zoomIn: '＋', zoomOut: '－', hud: '🖥', fps: 'FPS', hudp: '🎛' };
const NAMES = { cruise: 'Auto speed (cruise)', joy: 'Joystick', fire: 'Fire', fire2: 'Fire (left)', scope: 'Scope / zoom', boost: 'Boost', brake: 'Brake / drift', lock: 'Lock target', weap: 'Next weapon', sonar: 'Sonar', dive: 'Dive', rise: 'Surface', menu: 'Menu', map: 'Map', cam: 'Camera', ptt: 'Voice', horn: 'Ship horn', w1: 'Weapon 1', w2: 'Weapon 2', w3: 'Weapon 3', w4: 'Weapon 4', chat: 'Chat', prev: 'Previous weapon', zoomIn: 'Zoom in', zoomOut: 'Zoom out', hud: 'Hide / show HUD', fps: 'FPS counter', hudp: 'HUD preset (Simple/Standard/Full)' };
export const BUTTON_NAMES = NAMES;
export const touchCapable = () => { const m = localStorage.getItem('wc_touchmode') || 'auto'; return m === 'on' || (m !== 'off' && (matchMedia('(pointer:coarse)').matches || navigator.maxTouchPoints > 0 || 'ontouchstart' in window)); };

export class Controls {
  constructor(canvas, hooks) {
    this.cv = canvas; this.h = hooks; // hooks: onAction(name), isPlaying(), isChatOpen()
    this.s = { cruise: false, thr: 0, rud: 0, boost: false, brake: false, dive: 0, fire: false, yawRel: 0, pitch: 0.2, sens: 1, invertY: false, lookT: 0 };
    this.keys = new Set(); this.locked = false; this.touchOn = touchCapable(); document.body.classList.toggle('touch', this.touchOn); this.opacity = +(localStorage.getItem(OPK) || 0.85); this.layout = this.loadLayout(); this.gpPrev = {}; this.editing = false;
    this.bind();
  }
  loadLayout() { try { const sv = JSON.parse(localStorage.getItem(KEY) || '{}'); return Object.fromEntries(Object.entries(DEFAULT_LAYOUT).map(([k, v]) => [k, { ...v, ...(sv[k] || {}) }])); } catch { return Object.fromEntries(Object.entries(DEFAULT_LAYOUT).map(([k, v]) => [k, { ...v }])); } }
  saveLayout() { localStorage.setItem(KEY, JSON.stringify(this.layout)); }
  resetLayout() { this.layout = Object.fromEntries(Object.entries(DEFAULT_LAYOUT).map(([k, v]) => [k, { ...v }])); this.saveLayout(); this.buildTouch(); }
  setCruise(on) { this.s.cruise = on == null ? !this.s.cruise : !!on; if (this.s.cruise) this.s.thr = 1; document.querySelectorAll('.tb[data-n=cruise]').forEach((b) => b.classList.toggle('on', this.s.cruise)); this.h.onAction?.(this.s.cruise ? 'cruiseOn' : 'cruiseOff'); }
  reset() { this.setCruiseSilent?.(); Object.assign(this.s, { cruise: false, thr: 0, rud: 0, boost: false, brake: false, dive: 0, fire: false, yawRel: 0, pitch: 0.2 }); this.keys.clear(); }

  bind() {
    if (!this.touchOn) addEventListener('touchstart', () => { if (this.touchOn || localStorage.getItem(MODEK) === 'off') return; this.touchOn = true; document.body.classList.add('touch'); this.buildTouch(); this.showTouch(!!document.querySelector('#hud:not(.hidden)')); }, { once: true, passive: true });
    const act = (a) => this.h.onAction(a);
    addEventListener('keydown', (e) => {
      if (!this.h.isPlaying()) return;
      if (this.h.isChatOpen()) { if (e.code === 'Escape') act('chatClose'); return; }
      if (e.code === 'Enter') e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      const m = { KeyU: 'cruise', KeyM: 'map', KeyT: 'lock', KeyR: 'sonar', KeyG: 'horn', KeyQ: 'weapPrev', KeyE: 'weapNext', Enter: 'chat', Escape: 'menu', KeyC: 'cam', KeyH: 'hudToggle', KeyF: 'fps', KeyB: 'hudPreset', KeyV: 'pttDown', KeyL: 'lockNearest', KeyY: 'scope', Tab: 'scores' }[e.code];
      if (m) { e.preventDefault(); act(m); }
      if (/^Digit[1-9]$/.test(e.code)) act('weap:' + (+e.code.slice(5) - 1));
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyV' && this.h.isPlaying()) act('pttUp'); });
    addEventListener('blur', () => { this.keys.clear(); this.s.fire = false; act('pttUp'); });
    // mouse
    this.cv.addEventListener('mousedown', (e) => {
      if (!this.h.isPlaying() || this.touchOnly) return;
      if (!this.locked && !this.h.isMapOpen?.()) { this.cv.requestPointerLock?.(); return; }
      if (e.button === 0) this.s.fire = true; if (e.button === 2) act('lockNearest');
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.s.fire = false; });
    this.cv.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => {
      if (!this.locked) return; const k = 0.0022 * this.s.sens * (this.scopeK || 1);
      this.s.yawRel += e.movementX * k; this.s.pitch = clamp(this.s.pitch + e.movementY * k * (this.s.invertY ? -1 : 1), -0.15, 1.2); this.s.lookT = 0;
    });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.cv; if (!this.locked) this.s.fire = false; });
    addEventListener('wheel', (e) => { if (this.h.isPlaying() && !this.h.isMapOpen?.()) act(e.deltaY > 0 ? 'zoomOut' : 'zoomIn'); }, { passive: true });
    // touch look (right half of screen, not on buttons)
    let look = null;
    this.cv.addEventListener('touchstart', (e) => { if (!this.h.isPlaying()) return; for (const t of e.changedTouches) if (!look) look = { id: t.identifier, x: t.clientX, y: t.clientY }; }, { passive: true });
    this.cv.addEventListener('touchmove', (e) => { if (!look) return; for (const t of e.changedTouches) if (t.identifier === look.id) { const k = 0.005 * this.s.sens * (this.scopeK || 1); this.s.yawRel += (t.clientX - look.x) * k; this.s.pitch = clamp(this.s.pitch + (t.clientY - look.y) * k * (this.s.invertY ? -1 : 1), -0.15, 1.2); look.x = t.clientX; look.y = t.clientY; this.s.lookT = 0; } }, { passive: true });
    const end = (e) => { for (const t of e.changedTouches) if (look && t.identifier === look.id) look = null; };
    this.cv.addEventListener('touchend', end); this.cv.addEventListener('touchcancel', end);
  }
  get touchOnly() { return this.touchOn && !this.forceKb; }

  // ------------------------------------------------------------ touch overlay
  buildTouch() {
    this.touchEl?.remove(); if (!this.touchOn) return;
    const root = document.getElementById('app'); const el = this.touchEl = document.createElement('div'); el.id = 'touch'; root.appendChild(el);
    const place = (n, node, size) => { const L = this.layout[n]; node.style.left = L.x + '%'; node.style.top = L.y + '%'; node.style.width = node.style.height = size * L.s + 'px'; };
    // joystick
    const joy = document.createElement('div'); joy.id = 'joy'; joy.innerHTML = '<i></i>'; if (!this.layout.joy.off) el.appendChild(joy); place('joy', joy, 150);
    const knob = joy.firstChild; let jid = null;
    const jmove = (t) => { const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = (t.clientX - cx) / (r.width / 2), dy = (t.clientY - cy) / (r.height / 2); const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
      knob.style.left = (r.width / 2 + dx * r.width * 0.32 - 31 * this.layout.joy.s) + 'px'; knob.style.top = (r.height / 2 + dy * r.height * 0.32 - 31 * this.layout.joy.s) + 'px';
      this.s.rud = Math.abs(dx) < 0.12 ? 0 : dx; if (Math.abs(dy) > 0.15) { if (this.s.cruise && dy > 0.6) this.setCruise(false); if (!this.s.cruise) this.s.thr = clamp(-dy * 1.1, -0.4, 1); } };
    joy.addEventListener('touchstart', (e) => { if (this.editing) return; e.preventDefault(); const t = e.changedTouches[0]; jid = t.identifier; jmove(t); }, { passive: false });
    joy.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === jid) jmove(t); }, { passive: false });
    const jend = (e) => { for (const t of e.changedTouches) if (t.identifier === jid) { jid = null; this.s.rud = 0; knob.style.left = knob.style.top = ''; } };
    joy.addEventListener('touchend', jend); joy.addEventListener('touchcancel', jend);
    const mkBtn = (n, down, up) => {
      if (this.layout[n]?.off) return;
      const b = document.createElement('div'); b.className = 'tb'; b.dataset.n = n; b.textContent = LABEL[n]; el.appendChild(b); place(n, b, 64); b.style.fontSize = '22px';
      b.addEventListener('touchstart', (e) => { if (this.editing) return; e.preventDefault(); b.classList.add('down'); down?.(); }, { passive: false });
      const u = (e) => { b.classList.remove('down'); up?.(); }; b.addEventListener('touchend', u); b.addEventListener('touchcancel', u);
    };
    mkBtn('fire', () => (this.s.fire = true), () => (this.s.fire = false));
    mkBtn('boost', () => (this.s.boost = true), () => (this.s.boost = false));
    mkBtn('brake', () => { this.s.brake = true; this.s.thr = 0; }, () => (this.s.brake = false));
    mkBtn('cruise', () => this.setCruise());
    mkBtn('lock', () => this.h.onAction('lockNearest'));
    mkBtn('scope', () => this.h.onAction('scope'));
    mkBtn('weap', () => this.h.onAction('weapNext'));
    mkBtn('sonar', () => this.h.onAction('sonar'));
    mkBtn('dive', () => (this.s.dive = clamp(this.s.dive + 0.25, 0, 1)));
    mkBtn('rise', () => (this.s.dive = clamp(this.s.dive - 0.25, 0, 1)));
    mkBtn('ptt', () => this.h.onAction('pttDown'), () => this.h.onAction('pttUp'));
    mkBtn('horn', () => this.h.onAction('horn'));
    mkBtn('fire2', () => (this.s.fire = true), () => (this.s.fire = false));
    mkBtn('menu', () => this.h.onAction('menu')); mkBtn('map', () => this.h.onAction('map')); mkBtn('cam', () => this.h.onAction('cam'));
    for (const [n, act] of Object.entries(EXTRA_ACT)) mkBtn(n, () => this.h.onAction(act));
    for (let i = 1; i <= 4; i++) mkBtn('w' + i, () => this.h.onAction('weap:' + (this.slotIdx?.[i - 1] ?? i - 1)));
    el.style.setProperty('--tbo', this.opacity); this.setWeaponSlots(this.nSlots ?? 2);
    this.setSubUi(this.subUi);
  }
  setWeaponSlots(list) { this.slotIdx = Array.isArray(list) ? list : null; const n = Array.isArray(list) ? list.length : list; this.nSlots = n; for (let i = 1; i <= 4; i++) this.touchEl?.querySelector(`[data-n=w${i}]`)?.classList.toggle('hidden', i > n && !this.editing); }
  setSubUi(isSub) { this.subUi = isSub; for (const n of ['dive', 'rise']) this.touchEl?.querySelector(`[data-n=${n}]`)?.classList.toggle('hidden', !isSub); }
  showTouch(v) { this.touchEl?.classList.toggle('hidden', !v); }
  // Layout editor (PUBG style): tap a control to select it, drag to move, slider to resize; opacity + mirror + reset in the panel.
  setEditing(on) {
    this.editing = on; if (!this.touchEl) return; this.touchEl.style.display = 'block'; this.touchEl.classList.remove('hidden'); this.sel = null; this.setWeaponSlots(this.slotIdx || this.nSlots || 2);
    for (const node of this.touchEl.children) {
      const n = node.id === 'joy' ? 'joy' : node.dataset.n; node.classList.toggle('edit', on); node.classList.remove('sel'); node.classList.remove('hidden');
      if (on && (n === 'dive' || n === 'rise') && !this.subUi) node.classList.add('hidden');
      node.ontouchstart = on ? (e) => { e.preventDefault(); e.stopPropagation(); } : null;
      node.onpointerdown = on ? (e) => { e.preventDefault(); node.setPointerCapture(e.pointerId); node._drag = true; this.select(n, node); } : null;
      node.onpointermove = on ? (e) => { if (!node._drag) return; const x = (e.clientX / innerWidth) * 100, y = (e.clientY / innerHeight) * 100; const L = this.layout[n]; const w = (parseFloat(node.style.width) / innerWidth) * 100, hh = (parseFloat(node.style.height) / innerHeight) * 100; L.x = clamp(x - w / 2, 0, 100 - w); L.y = clamp(y - hh / 2, 0, 100 - hh); node.style.left = L.x + '%'; node.style.top = L.y + '%'; } : null;
      node.onpointerup = on ? () => { node._drag = false; this.saveLayout(); } : null;
    }
    this.editorPanel(on);
  }
  removeButton(n) { if (!this.layout[n]) return; this.layout[n].off = true; this.saveLayout(); this.buildTouch(); this.setEditing(true); }
  addButton(n) { if (!this.layout[n]) return; this.layout[n].off = false; this.saveLayout(); this.buildTouch(); this.setEditing(true); const node = n === 'joy' ? this.touchEl.querySelector('#joy') : this.touchEl.querySelector(`[data-n=${n}]`); if (node) this.select(n, node); }
  select(n, node) { this.sel = n; this.panel?.querySelector('#ce-del')?.toggleAttribute('disabled', false); for (const c of this.touchEl.children) c.classList.toggle('sel', c === node); const p = this.panel; if (!p) return; p.querySelector('#ce-name').textContent = NAMES[n] || n; const r = p.querySelector('#ce-size'); r.disabled = false; r.value = this.layout[n].s; }
  editorPanel(on) {
    this.panel?.remove(); this.panel = null; if (!on) return;
    const p = this.panel = document.createElement('div'); p.id = 'ctl-editor';
    p.innerHTML = `<div class="ce-t">CUSTOMISE CONTROLS <span id="ce-name">tap a button</span></div>
      <label>Size <input id="ce-size" type="range" min="0.5" max="2.2" step="0.05" value="1" disabled></label>
      <label>Opacity <input id="ce-op" type="range" min="0.25" max="1" step="0.05" value="${this.opacity}"></label>
      <div class="ce-r"><button id="ce-del" disabled>🗑 Delete</button><button id="ce-add">＋ Add button</button></div><div id="ce-addlist" class="ce-r hidden"></div>
      <div class="ce-r"><button id="ce-l">◀ Left-hand</button><button id="ce-rr">Right-hand ▶</button><button id="ce-rst">Reset</button><button id="ce-pos">⇅ Move panel</button><button class="pri" id="ce-done">Done</button></div>`;
    document.body.appendChild(p); const q = (x) => p.querySelector(x);
    ['pointerdown', 'touchstart', 'touchmove'].forEach((ev) => p.addEventListener(ev, (e) => e.stopPropagation(), { passive: true }));
    q('#ce-size').oninput = (e) => { if (!this.sel) return; const L = this.layout[this.sel]; L.s = +e.target.value; const node = this.sel === 'joy' ? this.touchEl.querySelector('#joy') : this.touchEl.querySelector(`[data-n=${this.sel}]`); const size = (this.sel === 'joy' ? 150 : 64) * L.s; node.style.width = node.style.height = size + 'px'; this.saveLayout(); };
    q('#ce-op').oninput = (e) => { this.opacity = +e.target.value; localStorage.setItem(OPK, this.opacity); this.touchEl.style.setProperty('--tbo', this.opacity); };
    q('#ce-pos').onclick = () => p.classList.toggle('top');
    q('#ce-del').onclick = () => { if (!this.sel) return; this.removeButton(this.sel); };
    q('#ce-add').onclick = () => { const box = q('#ce-addlist'); const off = Object.keys(this.layout).filter((k) => this.layout[k].off); box.innerHTML = off.length ? off.map((k) => `<button data-add="${k}">${k === 'joy' ? '🕹' : LABEL[k] || ''} ${NAMES[k] || k}</button>`).join('') : '<span class="sm">Nothing to add — every button is already on screen.</span>'; box.classList.toggle('hidden'); box.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => this.addButton(b.dataset.add))); };
    q('#ce-l').onclick = () => this.mirror(false); q('#ce-rr').onclick = () => this.mirror(true);
    q('#ce-rst').onclick = () => { this.resetLayout(); this.setEditing(true); };
    q('#ce-done').onclick = () => { this.setEditing(false); this.onEditDone?.(); };
  }
  mirror(rightHanded, edit = true) { // right-handed = default (joystick left, fire right); left-handed swaps sides
    const flip = (rightHanded ? DEFAULT_LAYOUT : null); for (const k of Object.keys(this.layout)) { const L = this.layout[k]; const w = (k === 'joy' ? 150 : 64) * L.s / innerWidth * 100; const D = DEFAULT_LAYOUT[k]; L.x = clamp(flip ? D.x : 100 - D.x - w, 0, 100 - w); L.y = D.y; L.s = this.layout[k].s; }
    this.saveLayout(); this.buildTouch(); if (edit) this.setEditing(true); }
  scaleAll(f) { for (const k of Object.keys(this.layout)) this.layout[k].s = clamp(this.layout[k].s * f, 0.5, 2); this.saveLayout(); const was = this.editing; this.buildTouch(); if (was) this.setEditing(true); }

  // ------------------------------------------------------------ per frame
  update(dt, gpEnabled = true) {
    const s = this.s, k = this.keys; s.lookT += dt;
    if (!this.h.isChatOpen()) {
      const kb = this.touchOnly ? 0 : 1;
      if (kb) {
        if (k.has('KeyW') || k.has('ArrowUp')) s.thr = Math.min(1, s.thr + dt * 0.9);
        if (k.has('KeyS') || k.has('ArrowDown')) { if (s.cruise) this.setCruise(false); s.thr = Math.max(-0.4, s.thr - dt * 0.9); }
        const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0); s.rud += (r - s.rud) * Math.min(1, dt * 7);
        s.boost = k.has('ShiftLeft') || k.has('ShiftRight'); s.brake = k.has('Space') || k.has('KeyX');
        if (s.brake) { if (s.cruise) this.setCruise(false); s.thr = Math.max(0, s.thr - dt * 2.5); }
        if (k.has('KeyZ')) s.dive = clamp(s.dive + dt * 0.35, 0, 1); if (k.has('KeyB')) s.dive = clamp(s.dive - dt * 0.35, 0, 1);
        if (k.has('KeyJ')) { s.yawRel -= dt * 1.4; s.lookT = 0; } if (k.has('KeyK')) { s.yawRel += dt * 1.4; s.lookT = 0; }
      }
    }
    if (gpEnabled) this.pollGamepad(dt);
    // camera drifts back behind the ship when untouched (touch/gamepad only)
    if (s.cruise) s.thr = 1;   // auto speed: the ship keeps full ahead without any input
    if ((this.touchOn || this.gpActive) && s.lookT > 1.6 && !this.locked) { s.yawRel *= 1 - Math.min(1, dt * 2.4); s.pitch += (0.2 - s.pitch) * Math.min(1, dt); }
    s.yawRel = Math.atan2(Math.sin(s.yawRel), Math.cos(s.yawRel));
  }
  pollGamepad(dt) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : []; const gp = [...pads].find((p) => p && p.connected); this.gpActive = !!gp; if (!gp) return;
    const s = this.s, dz = (v) => (Math.abs(v) < 0.16 ? 0 : v), ax = gp.axes, b = (i) => gp.buttons[i]?.pressed, prev = this.gpPrev;
    const lx = dz(ax[0]), ly = dz(ax[1]), rx = dz(ax[2]), ry = dz(ax[3]);
    if (lx) s.rud = lx; else if (prev.lx) s.rud = 0; prev.lx = lx;
    if (ly) s.thr = clamp(s.thr - ly * dt * 1.2, -0.4, 1);
    if (rx || ry) { s.yawRel += rx * dt * 2.2 * s.sens; s.pitch = clamp(s.pitch + ry * dt * 1.4 * (s.invertY ? -1 : 1), -0.15, 1.2); s.lookT = 0; }
    const trig = (gp.buttons[7]?.value || 0) > 0.35 || b(7); if (trig) s.fire = true; else if (prev.fire) s.fire = false; prev.fire = trig;
    if (b(0) || prev.boostPad) s.boost = b(0); prev.boostPad = b(0); if (b(1) || prev.brakePad) s.brake = b(1); prev.brakePad = b(1);
    const edge = (n, i, a) => { const v = b(i); if (v && !prev[n]) this.h.onAction(a); prev[n] = v; };
    edge('lb', 4, 'weapPrev'); edge('rb', 5, 'weapNext'); edge('y', 3, 'lockNearest'); edge('x', 2, 'sonar'); edge('back', 8, 'map'); edge('start', 9, 'menu'); edge('dd', 13, 'dive-'); edge('du', 12, 'dive+');
    if (b(6)) this.h.onAction('pttDown'); else if (prev.ptt) this.h.onAction('pttUp'); prev.ptt = b(6);
  }
}
