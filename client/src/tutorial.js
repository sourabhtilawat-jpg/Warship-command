// First-run tutorial: a small modal card over a dimmed battle (you start inside a safe harbour). While it is open the HUD/controls are inert,
// so it can never be mistaken for an overlap bug or cause an accidental shot. Shown once after the first deploy (localStorage wc_tut); replay from Settings.
const STEPS = (touch) => [
  { t: 'Welcome aboard, Captain', b: 'You command a warship in a shared ocean. This quick tour takes under a minute — you can skip it any time.' },
  { t: 'Steer', b: touch ? 'Drag the <b>left joystick</b>: up/down for engine power, left/right for the rudder. Drag the thumb pad on the right to look around.' : '<kbd>W</kbd><kbd>S</kbd> throttle, <kbd>A</kbd><kbd>D</kbd> rudder, <kbd>Shift</kbd> boost, <kbd>Space</kbd> brake. Move the mouse to look.' },
  { t: 'Aim & fire', b: touch ? 'Aim by turning the camera: the crosshair is your aim point. Hold the <b>FIRE</b> button. Cycle weapons with the weapon buttons.' : 'The crosshair is your aim point — shells fall where the sea meets it. <b>Left-click</b> fires. <kbd>Q</kbd>/<kbd>E</kbd> or <kbd>1–9</kbd> change weapon, <kbd>T</kbd> locks the nearest target for missiles.' },
  { t: 'Scope, lead & markers', b: (touch ? 'Tap the <b>🔭</b> button' : 'Press <kbd>Y</kbd>') + ' to cycle the sniper scope (2.5× to 8×). Lock a target with <b>◎</b> and aim at the yellow <b>⊕ lead marker</b>: that is where it will be when your shot arrives. Red diamonds are enemies, blue are friends; arrows at the screen edge point to ships off-screen.' },
  { t: 'Minimap', b: 'The round <b>minimap</b> shows coastlines, shallows, safe harbours and contacts around you (heading-up). <b>＋/－</b> zoom it, tap it for the full map. The green dashed ring is your radar range, the green diamond is your mission objective.' },
  { t: 'Map, missions & harbours', b: (touch ? 'Open the <b>MAP</b> button' : 'Press <kbd>M</kbd>') + ' for the tactical map. Green dashed circles are safe harbours: free repair and resupply. The <b>MISSIONS</b> button lists jobs; new Arctic ones start at level 8.' },
  { t: 'The Arctic is dangerous', b: 'Icebergs gash hulls (×2.5 damage). Drifting <b>ice floes</b> slow you, storms ice up your hull, blizzards kill visibility and <b>rogue waves</b> roll through heavy weather. The <b>Frostbreaker</b> shrugs most of it off.' },
  { t: 'Make some noise', b: (touch ? 'Settings has a <b>Button layout</b> tab to move and resize every button.' : 'Press <kbd>G</kbd> for the ship horn, <kbd>V</kbd> to talk on voice, <kbd>H</kbd> to hide the HUD.') + ' Settings → General has a Performance mode for weaker devices. Fair winds!' },
];
let el = null, i = 0, steps = [];
function close(markDone = true) { el?.remove(); el = null; if (markDone) try { localStorage.setItem('wc_tut', '1'); } catch {} }
function render() {
  const s = steps[i]; if (!el) { el = document.createElement('div'); el.id = 'tut'; el.className = 'modal'; document.body.appendChild(el); }
  el.innerHTML = `<div class="card tutcard"><div class="tut-t">${s.t}</div><div class="tut-b">${s.b}</div><div class="tut-f"><span class="tut-d">${steps.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</span><button id="tut-skip" class="sm">Skip</button><button id="tut-next" class="sm pri">${i === steps.length - 1 ? 'Done' : 'Next ▸'}</button></div></div>`;
  el.querySelector('#tut-skip').onclick = () => close(); el.querySelector('#tut-next').onclick = () => { if (i >= steps.length - 1) close(); else { i++; render(); } };
}
export const Tutorial = {
  maybeShow() { let seen = false; try { seen = !!localStorage.getItem('wc_tut'); } catch {} if (!seen && !el) setTimeout(() => this.show(), 1500); },
  show() { steps = STEPS(document.body.classList.contains('touch')); i = 0; render(); },
  hide() { close(false); },
  get open() { return !!el; },
};
