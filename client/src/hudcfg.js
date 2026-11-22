// HUD manager: Simple / Standard / Full presets + per-panel and per-button on/off. Everything stays user-controlled.
// Buttons use the layout `off` flag (same as the layout editor's "+ Add"); panels use body classes (hpo-<name>) so CSS can hide them.
import { BUTTON_NAMES, DEFAULT_LAYOUT } from './controls.js';
const KEY = 'wc_hud';
export const PANELS = { top: 'Compass / zone', status: 'Ship status', weap: 'Weapon list', radar: 'Radar', mini: 'Mini-map', mission: 'Mission panel', feed: 'Kill feed', chat: 'Chat', walkie: 'Walkie / voice list' };
const SIMPLE_BTN = ['joy', 'fire', 'cruise', 'scope', 'lock', 'weap', 'menu', 'map', 'cam'];
const STD_BTN = [...SIMPLE_BTN, 'boost', 'brake', 'sonar', 'horn', 'dive', 'rise'];
export const PRESETS = {
  simple: { label: 'Simple', note: 'Steer, fire, auto-speed, lock, scope. Cleanest screen — best for phones.', btn: SIMPLE_BTN, hide: ['mini', 'walkie', 'chat', 'feed'] },
  standard: { label: 'Standard', note: 'Adds boost, brake, sonar, horn. Weapon list stays.', btn: STD_BTN, hide: ['mini', 'walkie'] },
  full: { label: 'Full', note: 'Every button and panel.', btn: Object.keys(DEFAULT_LAYOUT).filter((k) => !DEFAULT_LAYOUT[k].off), hide: [] },
};
export const HudCfg = {
  get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } },
  save(c) { localStorage.setItem(KEY, JSON.stringify(c)); },
  current(touch) { return this.get() || { preset: touch ? 'simple' : 'standard', hide: PRESETS[touch ? 'simple' : 'standard'].hide, init: false }; },
  applyPanels(hide) { for (const p of Object.keys(PANELS)) document.body.classList.toggle('hpo-' + p, hide.includes(p)); },
  applyButtons(controls, on) { // on = list of button names to show
    for (const n of Object.keys(controls.layout)) controls.layout[n].off = !on.includes(n); controls.saveLayout(); controls.buildTouch();
  },
  setPreset(controls, name) {
    const P = PRESETS[name]; if (!P) return; const c = { preset: name, hide: [...P.hide], init: true }; this.save(c); this.applyPanels(c.hide); if (controls.touchOn) this.applyButtons(controls, P.btn);
    document.body.classList.toggle('hud-simple', name === 'simple'); return c;
  },
  cycle(controls) { const o = ['simple', 'standard', 'full']; const c = this.current(controls.touchOn); return this.setPreset(controls, o[(o.indexOf(c.preset) + 1) % 3]); },
  togglePanel(p, show) { const c = this.get() || { preset: 'custom', hide: [], init: true }; c.hide = c.hide.filter((x) => x !== p); if (!show) c.hide.push(p); c.preset = 'custom'; this.save(c); this.applyPanels(c.hide); document.body.classList.remove('hud-simple'); },
  toggleButton(controls, n, show) { controls.layout[n].off = !show; controls.saveLayout(); controls.buildTouch(); const c = this.get() || { preset: 'custom', hide: [], init: true }; c.preset = 'custom'; this.save(c); document.body.classList.remove('hud-simple'); },
  boot(controls) { // first run: phones start on Simple; afterwards the saved choice is applied
    const c = this.current(controls.touchOn);
    if (!this.get()) { this.setPreset(controls, c.preset); } else { this.applyPanels(c.hide); document.body.classList.toggle('hud-simple', c.preset === 'simple'); }
  },
  settingsHtml(controls) {
    const c = this.current(controls.touchOn), L = controls.layout;
    return `<div class="tile" style="grid-column:1/-1"><b>🧹 Screen layout (HUD)</b><div class="sm dim" style="margin:6px 0">Pick how busy the screen is, then tick/untick anything below. Hidden buttons can be added back any time.</div>
      <div class="row" style="gap:6px">${Object.entries(PRESETS).map(([k, v]) => `<button data-hudp="${k}" class="${c.preset === k ? 'pri' : ''}" style="flex:1">${v.label}</button>`).join('')}</div>
      <div class="hint" id="hud-note" style="margin:6px 0">${PRESETS[c.preset]?.note || 'Custom layout.'}</div>
      <div class="sm" style="margin:4px 0"><b>Panels</b></div><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${Object.entries(PANELS).map(([k, v]) => `<label class="row sm"><input type="checkbox" data-hudpanel="${k}" ${c.hide.includes(k) ? '' : 'checked'} style="width:auto"> ${v}</label>`).join('')}</div>
      <div class="sm" style="margin:8px 0 4px"><b>Buttons</b> (touch)</div><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">${Object.keys(L).filter((k) => k !== 'joy' || true).map((k) => `<label class="row sm"><input type="checkbox" data-hudbtn="${k}" ${L[k].off ? '' : 'checked'} style="width:auto"> ${BUTTON_NAMES[k] || k}</label>`).join('')}</div></div>`;
  },
  bindSettings(p, controls) {
    p.querySelectorAll('[data-hudp]').forEach((b) => b.onclick = () => { this.setPreset(controls, b.dataset.hudp); p.querySelectorAll('[data-hudp]').forEach((x) => x.classList.toggle('pri', x === b)); const n = p.querySelector('#hud-note'); if (n) n.textContent = PRESETS[b.dataset.hudp].note; const c = this.current(controls.touchOn); p.querySelectorAll('[data-hudpanel]').forEach((x) => x.checked = !c.hide.includes(x.dataset.hudpanel)); p.querySelectorAll('[data-hudbtn]').forEach((x) => x.checked = !controls.layout[x.dataset.hudbtn].off); });
    p.querySelectorAll('[data-hudpanel]').forEach((x) => x.onchange = () => this.togglePanel(x.dataset.hudpanel, x.checked));
    p.querySelectorAll('[data-hudbtn]').forEach((x) => x.onchange = () => this.toggleButton(controls, x.dataset.hudbtn, x.checked));
  },
};
