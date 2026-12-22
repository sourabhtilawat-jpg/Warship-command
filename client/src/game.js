// Client game: rendering loop, client-side prediction + reconciliation, entity interpolation, projectiles, effects, camera, HUD glue.
import * as THREE from 'three';
import { PostFX } from './postfx.js';
import { World } from './world3d.js';
import { FX } from './fx.js';
import { MonsterFx } from './monsterfx.js';
if (typeof window !== 'undefined') window.__wcDbg = { buildShip, animateShip, addHitMark, splitShip, canSplit };
import { Audio } from './audio.js';
import { Threat, bearingOf, compass } from './threat.js';
import { Callouts } from './callouts.js';
import { Markers } from './markers.js';
import { Crates } from './crates.js';
import { buildShip, animateShip, setNight, aimTurrets, kickTurrets, setUpgrades, disposeShip } from './ships.js';
import { WEAPONS, G } from '../../shared/data.js';
import { DEF_BY_ID } from '../../shared/ai_defs.js';
import { effectiveStats, stepShip, newShipState, wrapAngle, shellSpeed } from '../../shared/physics.js';
import { pushOut } from '../../shared/collide.js';
import { addHitMark, splitShip, canSplit, tickDamage } from './shipdmg.js';
import { localWeather, nightFactor, waveParams, ISLANDS, ISLAND_BY_ID } from '../../shared/world.js';
import { Net, send, onMsg } from './net.js';
import { Hud, TacticalMap } from './hud.js';
import { Voice } from './voice.js';
import { Perf } from './perf.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const PRESETS = {
  low: { q: 0, pr: 0.9, fx: 0.4, label: 'Low' }, medium: { q: 1, pr: 1.25, fx: 0.7, label: 'Medium' },
  high: { q: 2, pr: 1.5, fx: 1, label: 'High' }, ultra: { q: 3, pr: 2, fx: 1.4, label: 'Ultra' },
};
export function defaultPreset() { const m = matchMedia('(pointer:coarse)').matches; const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4; return m ? (mem >= 8 && cores >= 8 ? 'high' : mem >= 4 && cores >= 6 ? 'medium' : 'low') : (cores >= 12 && mem >= 8 ? 'ultra' : 'high'); }
const REL_COL = { e: '#ff6b6b', a: '#6bb8ff', u: '#ffd84a', s: '#fff' };
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

export class Game {
  constructor(canvas, hudRoot, controls, settings) {
    this.canvas = canvas; this.controls = controls; this.settings = settings; this.preset = Perf.on ? PRESETS.low : (PRESETS[settings.preset] || PRESETS.high);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.preset.q >= 1, powerPreference: 'high-performance', alpha: false });
    this.basePR = Math.min(devicePixelRatio || 1, Perf.on ? 0.75 : this.preset.pr); this.prScale = 1;
    this.renderer.setPixelRatio(this.basePR); this.renderer.setSize(innerWidth, innerHeight, false);
    this.renderer.localClippingEnabled = true; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = this.preset.q >= 2; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.camera = new THREE.PerspectiveCamera(this.settings.fov || 65, innerWidth / innerHeight, 0.5, 9000); this.camera.userData.focus = new THREE.Vector3();
    this.world = new World(this.renderer, this.preset.q); this.scene = this.world.scene; this.scene.add(this.camera);
    this.post = this.preset.q >= 2 && !location.search.includes('nopost') ? new PostFX(this.renderer, this.scene, this.camera, this.preset.q) : null;
    this.boomLight = new THREE.PointLight(0xffa457, 0, 520, 1.4); this.scene.add(this.boomLight);
    this.fx = new FX(this.scene, this.preset.fx); this.mfx = new MonsterFx(this); this.fx.setScale(innerHeight * this.basePR);
    hudRoot.innerHTML = '<div id="hud" class="hidden"></div>'; this.hudEl = hudRoot.firstChild; this.hud = new Hud(this.hudEl); this.map = new TacticalMap();
    this.labels = document.createElement('div'); this.labels.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden'; this.hudEl.prepend(this.labels); this.labelPool = []; this.threat = new Threat(this.hudEl); this.crates = new Crates(this.scene); this.lastFire = new Map(); this.markers = new Markers(this); this.hud.q('#cv-radar').onclick = () => (this.map.open ? this.closeMap() : this.openMap());
    this.mode = 'menu'; this.t = 0; this.last = performance.now(); this.fpsAcc = 0; this.fpsN = 0; this.fps = 60; this.slowT = 0; this.fastT = 0; this.cine = { t: 0, dur: 0, k: 1, cool: 0 }; this.timeScale = 1; this.myHit = new Map();
    this.weather = { bliz: 0, storm: 0.1, rain: 0, fog: 0.05, windDir: 0.6, windSpeed: 6, tod: 0.42 };
    this.ents = new Map(); this.projs = new Map(); this.me = null; this.camMode = 'chase'; this.zoom = 1; this.yard = { yaw: 0.6, pitch: 0.22, dist: 1, ship: null }; this.hudHidden = false;
    this.beams = []; this.dmgFlash = 0; this.sendAcc = 0; this.seq = 0; this.hudT = 0; this.radarT = 0; this.miniT = 0; this.ambT = 0; this.sel = 0; this.terr = []; this.mission = null; this.pc = 0; this.onEvent = () => {};
    this.floaters = [];
    addEventListener('resize', () => this.resize()); this.resize();
    onMsg('snap', (m) => this.onSnap(m));
    onMsg('kill', (m) => { if (m.killer === window.__wc?.ui?.me?.username) window.wcBanner?.('TARGET DESTROYED', 'streak'); this.hud.feed(`${m.kt ? '[' + m.kt + '] ' : ''}${m.killer} ▸ ${m.vt ? '[' + m.vt + '] ' : ''}${m.victim}`, '#ffb020'); });
    onMsg('chat', (m) => this.hud.chat(m));
    this.canvas.addEventListener('pointerdown', (e) => { if (this.mode === 'yard') { this.yard.drag = [e.clientX, e.clientY]; this.canvas.setPointerCapture(e.pointerId); } });
    this.canvas.addEventListener('pointermove', (e) => { const y = this.yard; if (this.mode === 'yard' && y.drag) { y.yaw -= (e.clientX - y.drag[0]) * 0.008; y.pitch = clamp(y.pitch + (e.clientY - y.drag[1]) * 0.005, -0.05, 1.1); y.drag = [e.clientX, e.clientY]; } });
    this.canvas.addEventListener('pointerup', () => { this.yard.drag = null; });
    this.canvas.addEventListener('wheel', (e) => { if (this.mode === 'yard') this.yard.dist = clamp(this.yard.dist * (e.deltaY > 0 ? 1.1 : 0.9), 0.5, 2.5); }, { passive: true });
    requestAnimationFrame((n) => this.loop(n));
  }
  flashAt(x, y, z, i) { if (this.preset.q < 2) return; const L = this.boomLight; if (i > L.intensity) { L.position.set(x, y, z); L.intensity = i; } }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.fx?.setScale(h * this.renderer.getPixelRatio()); this.post?.setSize(); }
  degrade() { // permanent for this session; auto-quality only ever sheds, never re-adds (avoids flicker)
    this.degLevel = (this.degLevel || 0) + 1; const say = (m) => this.onEvent({ k: 'toast', msg: m });
    if (this.degLevel === 1 && this.post) { this.post = null; say('⚙ Auto-quality: post effects off to keep the game smooth'); }
    else if (this.degLevel <= 2 && this.renderer.shadowMap.enabled) { this.renderer.shadowMap.enabled = false; this.scene.traverse((o) => { if (o.isLight) o.castShadow = false; if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); }); say('⚙ Auto-quality: shadows off to keep the game smooth'); }
    else { this.preset = { ...this.preset, fx: this.preset.fx * 0.5 }; this.perfBusy = true; say('⚙ Auto-quality: particle effects halved'); }
  }
  setPixelScale(s) { this.prScale = clamp(s, 0.6, 1); this.renderer.setPixelRatio(this.basePR * this.prScale); this.fx.setScale(innerHeight * this.basePR * this.prScale); this.post?.setSize(); }
  defOf(id) { return DEF_BY_ID[id]; }

  // ===================================================================== modes
  showMenu() { this.mode = 'menu'; this.hudEl.classList.add('hidden'); this.clearBattle(); this.setShowcase(this.settings.showcase); this.world.sky.visible = true; this.controls.showTouch(false); }
  showYard() { this.mode = 'yard'; this.hudEl.classList.add('hidden'); this.clearBattle(); this.controls.showTouch(false); }
  setShowcase(spec) {
    this.settings.showcase = spec; if (this.yard.ship) { this.scene.remove(this.yard.ship.root); disposeShip(this.yard.ship); this.yard.ship = null; }
    if (!spec) return; const def = DEF_BY_ID[spec.id]; if (!def) return;
    const s = buildShip(def, { paint: spec.paint, flag: spec.flag, up: spec.up, lod: false, yard: true }); s.root.rotation.order = 'YXZ'; this.scene.add(s.root); this.yard.ship = s; this.yard.def = def;
  }
  async enterBattle(w) {
    this.clearBattle(); const def = DEF_BY_ID[w.ship.id]; const up = w.ship.up || {};
    const ship = buildShip(def, { paint: w.ship.paint, flag: w.ship.flag, up }); ship.root.rotation.order = 'YXZ'; this.scene.add(ship.root);
    this.me = { id: w.you, def, up, mesh: ship, S: null, A: null, st: effectiveStats(def, up, {}), pend: [], ack: 0, alive: true, you: null, rsp: 0, lastEmit: 0, sinkT: 0 };
    this.mode = 'battle'; this.markers?.setScope(0); this.ready = false; this.sel = def.loadout ? 0 : 0; this.camMode = 'chase'; this.zoom = 1; this.pending = 0;
    this.controls.reset(); this.controls.setSubUi(!!def.sub); this.controls.setWeaponSlots(this.weaponsManual()); this.controls.showTouch(true); this.hudEl.classList.remove('hidden'); this.hud.lastWeap = '';
    if (this.yard.ship) this.yard.ship.root.visible = false; this.lastFireSel = -1; this.alliance = w.alliance || ''; this.lowHpBeep = 0;
    if (w.player) this.hudPlayer = w.player;
  }
  clearBattle() { this.sailDone = false; this.combatT = -99; Audio.stopTheme('battle', 0.6); Audio.stopTheme('sail', 0.6); this.threat?.clear(); this.crates?.clear(); this.lastFire?.clear();
    for (const e of this.ents.values()) this.removeEnt(e); this.ents.clear(); for (const p of this.projs.values()) this.scene.remove(p.mesh); this.projs.clear();
    if (this.me) { this.scene.remove(this.me.mesh.root); disposeShip(this.me.mesh); this.me = null; }
    for (const b of this.beams) this.scene.remove(b); this.beams = []; this.map.open && this.closeMap(); this.mission = null; this.ready = false;
    if (this.yard.ship) this.yard.ship.root.visible = true; for (const l of this.labelPool) l.style.display = 'none';
  }
  openMap() { if (!this.map.open) { if (document.pointerLockElement) document.exitPointerLock(); this.map.mount(() => this.closeMap()); } }
  closeMap() { this.map.unmount(); }

  // ===================================================================== network
  onSnap(m) {
    const me = this.me; if (!me || this.mode !== 'battle') return; const now = performance.now() / 1000; const y = m.you;
    if (m.wx && !this.weatherLock) { const w = this.weather; w.storm = m.wx.storm; w.rain = m.wx.rain; w.fog = m.wx.fog; w.windDir = m.wx.wd; w.windSpeed = m.wx.ws; w.bliz = m.wx.bl || 0; w.tod = m.wx.tod; this.todT = now; }
    if (m.cr) this.crates.sync(m.cr); if (m.fl) { this.world.setFloes(m.fl); this.flT = now; } if (m.ms !== undefined) this.mission = m.ms; if (m.terr) this.terr = m.terr; if (m.pc) this.pc = m.pc;
    me.you = y; me.alive = y.alive; me.rsp = y.rsp; me.ack = y.ack;
    me.st = effectiveStats(me.def, me.up, { hpFrac: y.hp / y.mhp, engine: y.cp.engine, radar: y.cp.radar }); if (y.ms) me.st.maxSpeed = Math.min(me.st.maxSpeed, y.ms) || me.st.maxSpeed;
    const A = { x: y.x, z: y.z, hdg: y.h, spd: y.v, slip: y.sl, omega: y.om, depth: y.d, boost: y.bo }; me.A = A;
    if (!me.S) { me.S = { ...A }; this.ready = true; this.onEvent({ k: 'ready' }); }
    else {
      me.pend = me.pend.filter((i) => i.seq > y.ack); const R = { ...A }; const env = { sea: localWeather(this.weather, R.x, R.z).sea };
      if (y.alive) { for (const i of me.pend) stepShip(R, i, me.st, me.def, 0.05, env); if (this.sendAcc > 0 && me.pend.length) stepShip(R, me.pend[me.pend.length - 1], me.st, me.def, this.sendAcc, env); }
      const S = me.S; const err = Math.hypot(R.x - S.x, R.z - S.z);
      if (err > 25 || !y.alive) Object.assign(S, R);
      else { const k = 0.3; S.x += (R.x - S.x) * k; S.z += (R.z - S.z) * k; S.hdg = wrapAngle(S.hdg + wrapAngle(R.hdg - S.hdg) * k); S.spd += (R.spd - S.spd) * k; S.slip += (R.slip - S.slip) * k; S.omega += (R.omega - S.omega) * k; S.depth += (R.depth - S.depth) * 0.5; S.boost = R.boost; }
    }
    if (y.alive && this.world.floes?.size) { for (const f of this.world.floes.values()) if (Math.hypot(f.x - me.S.x, f.z - me.S.z) < f.r + 450) { Callouts.say('floes'); break; } }
    if (y.alive) { if (y.fire) Callouts.say('fire'); if (y.hp / y.mhp < 0.25) Callouts.say('damage'); if ((y.ic || 0) >= 0.25) Callouts.say('icehull'); if (y.lock && y.lock !== this._lockV) Callouts.say('locked'); this._lockV = y.lock || 0; }
    // other entities
    const seen = new Set();
    for (const e of m.ents) {
      seen.add(e.id); let E = this.ents.get(e.id);
      if (!E) { E = { id: e.id, buf: [], mesh: null, k: null, aimUntil: 0, wakeAcc: 0 }; this.ents.set(e.id, E); if (e.k === 'fog_wraith') Callouts.say('wraith'); else if (e.r === 'e' && e.k && me.S && Math.hypot(e.x - me.S.x, e.z - me.S.z) < 3600) Callouts.say('contact'); }
      E.last = e; E.r = e.r; E.snapT = now; if (e.k) { E.n = e.n; E.tg = e.tg; E.pid = e.pid; }
      if (e.k !== E.k || !E.mesh) this.buildEntMesh(E, e);
      E.buf.push({ t: now, x: e.x, z: e.z, h: e.h, v: e.v, d: e.d }); if (E.buf.length > 8) E.buf.shift();
      E.dead = !!e.a; E.fire = !!e.f; E.hpf = e.hp; E.tm = e.tm;
    }
    for (const [id, E] of this.ents) if (!seen.has(id)) { this.removeEnt(E); this.ents.delete(id); }
    // projectiles
    const pseen = new Set();
    for (const p of m.pr) {
      const [id, ty, w, x, yy, z, vx, vy, vz, owner] = p; pseen.add(id); let P = this.projs.get(id);
      if (!P && me?.S && owner !== me.id) { const dd = Math.hypot(x - me.S.x, z - me.S.z); if (ty === 't' && dd < 1600) Callouts.say('torpedo'); else if (ty === 'm' && dd < 2600) Callouts.say('missile'); }
      if (!P && me?.S && owner === me.id && ty === 'm') this.startMissileCam(id);
      if (!P) { P = { id, ty, w, owner, mesh: this.buildProjMesh(ty, w), pos: new THREE.Vector3(x, yy, z), age: 0, trail: 0 }; this.scene.add(P.mesh); this.projs.set(id, P); }
      if (me?.S && owner !== me.id && (ty === 't' || ty === 'm') && Math.hypot(x - me.S.x, z - me.S.z) < 3000) this.threat.pulse('p' + id, x, z, ty === 't' ? 'TORPEDO' : 'MISSILE', 0.6, 'proj');
      P.sx = x; P.sy = yy; P.sz = z; P.vx = vx; P.vy = vy; P.vz = vz; P.st = now;
    }
    for (const [id, P] of this.projs) if (!pseen.has(id)) { this.scene.remove(P.mesh); this.projs.delete(id); }
    for (const ev of m.ev) this.handleEvent(ev);
  }
  removeEnt(E) { E.split?.dispose(); E.split = null; if (E.mesh) { this.scene.remove(E.mesh.root || E.mesh); E.mesh.root && disposeShip(E.mesh); } }
  buildEntMesh(E, e) {
    this.removeEnt(E); E.k = e.k; let mesh;
    if (e.k && DEF_BY_ID[e.k]) { E.def = DEF_BY_ID[e.k]; mesh = buildShip(E.def, { paint: e.p, flag: e.r === 'e' ? 'flag_pirate' : 'flag_default' }); mesh.root.rotation.order = 'YXZ'; }
    else { // unidentified radar/sonar contact: generic silhouette, no model information leaked
      E.def = { len: 40, beam: 8, height: 10, sub: false }; const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.BoxGeometry(8, 7, 40), new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.9 })); b.position.y = 3.5; g.add(b); g.rotation.order = 'YXZ'; mesh = { root: g, parts: { rotors: [], propellers: [], turrets: [] } };
    }
    E.mesh = mesh; this.scene.add(mesh.root);
  }
  buildProjMesh(ty, w) {
    const g = new THREE.Group(); const bm = (c) => new THREE.MeshBasicMaterial({ color: c });
    if (ty === 's') { const m = new THREE.Mesh(new THREE.SphereGeometry(w === 'cannon_main' ? 0.9 : 0.4, 6, 4), bm(0xffd070)); g.add(m); }
    else if (ty === 'm') { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 5, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 0.5, roughness: 0.4 })); const n = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1, 8).rotateX(-Math.PI / 2), bm(0xaa3030)); n.position.z = -3; g.add(m, n); g.scale.setScalar(w === 'cruise' ? 1.5 : 1); }
    else if (ty === 't') { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 7, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2a3138, metalness: 0.6, roughness: 0.4 })); g.add(m); }
    else if (ty === 'd' && w === 'depth') { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0x3b4a55 })); g.add(m); }
    else if (ty === 'd') { const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.4, 1.6), new THREE.MeshStandardMaterial({ color: 0x20262b })); g.add(body); for (const [x, z] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.05, 10), bm(0x88aabb)); r.position.set(x, 0.3, z); g.add(r); g.userData.rot = (g.userData.rot || []).concat(r); } g.scale.setScalar(1.4); }
    else { const body = new THREE.Mesh(new THREE.ConeGeometry(0.8, 8, 6).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x556068, metalness: 0.5, roughness: 0.4 })); const wing = new THREE.Mesh(new THREE.BoxGeometry(9, 0.15, 2.2), new THREE.MeshStandardMaterial({ color: 0x4a5458 })); wing.position.z = 1; g.add(body, wing); }
    return g;
  }
  handleEvent(ev) {
    const me = this.me, fx = this.fx; const dist = (x, z) => (me?.S ? Math.hypot(x - me.S.x, z - me.S.z) : 0);
    // Other ships are drawn ~150 ms in the past (interpolation) but events carry server-NOW positions, so hits/blasts used to appear AHEAD of the
    // ship (the target looked like it lunged forward whenever it was hit). Pull event positions back along the target's own motion.
    if (me && ev.x !== undefined && (ev.k === 'hit' || ev.k === 'ex' || ev.k === 'fire')) {
      let E = null; const key = ev.k === 'hit' ? ev.t : ev.k === 'fire' ? ev.id : 0;
      if (key && key !== me.id) E = this.ents.get(key);
      else if (ev.k === 'ex') { let bd = 1e9; for (const o of this.ents.values()) { if (!o.last || o.dead) continue; const d0 = Math.hypot((o.last.x ?? 0) - ev.x, (o.last.z ?? 0) - ev.z); const lim = (o.def?.len || 40) * 0.6 + 30; if (d0 < lim && d0 < bd) { bd = d0; E = o; } } }
      if (E?.last) { const v = E.last.v || 0, h = E.last.h || 0, back = 0.15 * v; ev = { ...ev, x: ev.x - Math.sin(h) * back, z: ev.z + Math.cos(h) * back }; }
    }
    if (me && (ev.k === 'hit' || ev.k === 'ex') && ev.x !== undefined) { const T = ev.k === 'hit' && ev.t && ev.t !== me.id ? this.ents.get(ev.t) : null; if (T) T.burnT = Math.min(14, (T.burnT || 0) + 3 + Math.min(6, (ev.d || 0) / 20)); }
    switch (ev.k) {
      case 'fire': { const w = WEAPONS[ev.w]; if (!w) break; if (!me || ev.id !== me.id) this.lastFire.set(ev.id, { x: ev.x, z: ev.z, t: this.t }); const dx = Math.sin(ev.hd), dz = -Math.cos(ev.hd); const big = ev.w === 'cannon_main' ? 1.8 : ev.w === 'cannon_sec' ? 1 : 0.5;
        this.flashAt(ev.x, ev.y + 3, ev.z, big ? 900 : 260);
        if (w.kind === 'gun') fx.muzzle(ev.x, ev.y, ev.z, dx, dz, big); else if (w.kind === 'missile') { fx.missileLaunch(ev.x, ev.y + 4, ev.z, ev.hd, ev.w === 'cruise' ? 1.5 : 1); this.flashAt(ev.x, ev.y + 6, ev.z, 2600); if (me && ev.id === me.id) fx.shake = Math.max(fx.shake, 0.3); }
        Audio.sfx(w.sfx, { x: ev.x, y: ev.y, z: ev.z }, 1); const E = this.ents.get(ev.id); if (w.monster && E && this.t - (E.roarT || -9) > 5 && dist(ev.x, ev.z) < 4500) { E.roarT = this.t; Audio.roar({ x: ev.x, y: 8, z: ev.z }, 1); fx.splash(ev.x, ev.z, 2.2); } if (E) { E.aimUntil = this.t + 3; E.aimDir = ev.hd; } if (E?.mesh && w.kind === 'gun') kickTurrets(E.mesh); if (me && ev.id === me.id) fx.shake = Math.max(fx.shake, ev.w === 'cannon_main' ? 0.5 : 0.12); break; }
      case 'beam': { const E = this.ents.get(ev.id); this.mfx.beam(ev, E); if (E && this.t - (E.roarT || -9) > 4) { E.roarT = this.t; Audio.roar({ x: ev.x, y: 8, z: ev.z }, 1.4); } break; }
      case 'melee': { const E = this.ents.get(ev.id); if (E?.mesh?.parts?.monster) E.mesh.parts.monster.atk = { kind: 'melee', t0: this.t, dur: 1.2 }; if (E && this.t - (E.roarT || -9) > 4) { E.roarT = this.t; Audio.roar({ x: E.x ?? ev.x, y: 8, z: E.z ?? ev.z }, 1.2); }
        const mid = E?.def?.id, slam = (k, delay) => setTimeout(() => { fx.splash(ev.x, ev.z, 2.4 * k); fx.addRing(ev.x + fx.rnd(14), ev.z + fx.rnd(14), 6, 110 * k, 1.3, 0xe8f6ff); fx.shakeAt(ev.x, 2, ev.z, 2.4 * k); this.flashAt(ev.x, 8, ev.z, 1100 * k); Audio.sfx('expl', { x: ev.x, y: 3, z: ev.z }, 2 * k, dist(ev.x, ev.z)); }, delay);
        if (mid === 'kraken') { slam(1, 800); slam(0.8, 1000); }   // tentacles crush in a double beat
        else if (mid === 'titan_crab') { slam(1.5, 650); for (let i = 0; i < 18; i++) fx.debris(ev.x + fx.rnd(30), 3, ev.z + fx.rnd(30), 3, 1.6); }   // claw crack: big shockwave and flying rubble
        else if (mid === 'abyssal_angler') { for (let i = 0; i < 12; i++) fx.bubble(ev.x + fx.rnd(10), 1, ev.z + fx.rnd(10)); }   // jaws snap shut in a burst of bubbles
        setTimeout(() => { const sz = 2.6 + (ev.n || 1) * 0.3; fx.splash(ev.x, ev.z, sz); fx.addRing(ev.x, ev.z, 8, 140, 1.5, 0xe8f6ff); fx.debris(ev.x, 3, ev.z, 16, 1.2); fx.shakeAt(ev.x, 2, ev.z, 3); this.flashAt(ev.x, 8, ev.z, 1400); Audio.sfx('expl', { x: ev.x, y: 3, z: ev.z }, 2.4, dist(ev.x, ev.z)); if (dist(ev.x, ev.z) < 1200) fx.shake = Math.max(fx.shake || 0, 0.55); }, 500); break; }
      case 'ex': { const size = clamp(ev.r / 11, 0.5, 4); this.flashAt(ev.x, ev.y + 4, ev.z, 1500 * size); fx.explosion(ev.x, ev.y, ev.z, size, !!ev.air);
        if (ev.r >= 22) { // missile / torpedo / aircraft class: second fireball, shockwave, debris, fire and camera shake so the hit is felt
          setTimeout(() => { fx.explosion(ev.x + fx.rnd(6), ev.y + 4, ev.z + fx.rnd(6), size * 0.8, !!ev.air); }, 90); fx.addRing(ev.x, ev.z, 4 * size, 90 * size, 1.1, 0xffe2b0); fx.debris(ev.x, ev.y + 3, ev.z, 14, size * 0.7); fx.fire(ev.x, ev.y + 2, ev.z, size); fx.shakeAt(ev.x, ev.y, ev.z, size);
          const m0 = this.me; if (m0?.S && dist(ev.x, ev.z) < 900) fx.shake = Math.max(fx.shake || 0, Math.min(1, size * 0.25)); if (ev.w) { fx.splash(ev.x, ev.z, size * 1.6); fx.addRing(ev.x, ev.z, 3 * size, 60 * size, 1.6, 0xcfe9ff); } } if (ev.w) fx.splash(ev.x, ev.z, size); Audio.sfx('expl', { x: ev.x, y: ev.y, z: ev.z }, size, dist(ev.x, ev.z)); break; }
      case 'sp': fx.splash(ev.x, ev.z, ev.s === 2 ? 2.2 : 1); Audio.sfx('splash', { x: ev.x, y: 0, z: ev.z }, ev.s === 2 ? 1.6 : 0.8); break;
      case 'hit': { if (me && ev.a === me.id) { this.combatT = this.t; this.showHit(ev.d, ev.c); } { const TE = me && ev.t === me.id ? me : this.ents.get(ev.t); if (TE?.mesh && TE.def && ev.d >= 6) addHitMark(TE.mesh, TE.def, ev.x, ev.y, ev.z, ev.d); } const hk = clamp(ev.d / 120, 0.4, 3); for (let i = 0; i < Math.round(5 * hk); i++) fx.nrm.add(ev.x + fx.rnd(1.5), ev.y, ev.z + fx.rnd(1.5), fx.rnd(5), 3 + Math.random() * 7, fx.rnd(5), 1.4 + Math.random(), 1.6 * hk, 7 * hk, [0.25, 0.23, 0.2, 0.7], [0.08, 0.08, 0.08, 0], -0.5, 0.5); this.flashAt(ev.x, ev.y + 3, ev.z, 600 * hk); if (hk > 1.6) fx.debris(ev.x, ev.y, ev.z, 6, hk * 0.5);
        for (let i = 0; i < 6; i++) fx.add.add(ev.x, ev.y, ev.z, fx.rnd(14), Math.random() * 14, fx.rnd(14), 0.35, 1.0, 0.2, [1, 0.9, 0.5, 1], [1, 0.4, 0, 0], 20, 0.3); Audio.sfx('hit', { x: ev.x, y: ev.y, z: ev.z }, 1);
        if (me && ev.a === me.id) this.myHit.set(ev.t, this.t);
        if (me && ev.t === me.id) { if (me.you && ev.d >= me.you.mhp * 0.3) this.slowMo(1.0, 0.3); this.onHitMe(ev, me); this.dmgFlash = Math.min(1, 0.3 + ev.d / 400); fx.shake = Math.max(fx.shake, Math.min(1, ev.d / 300)); }
        if (me && ev.a === me.id) { Callouts.say('hit'); this.hitMark = 0.25; this.addFloater(ev.x, ev.y + 8, ev.z, String(ev.d), ev.c ? '#ffb020' : '#fff'); } break; }
      case 'ram': { const big = clamp(ev.v / 18, 0.4, 2.5); fx.splash(ev.x, ev.z, 1.2 + big * 1.4); this.fx.shake = Math.max(this.fx.shake || 0, Math.min(1.2, 0.25 + big * 0.35)); fx.explosion(ev.x, 3, ev.z, 0.5 * big, false); for (let i = 0; i < 14; i++) fx.add.add(ev.x, 4, ev.z, fx.rnd(22), 3 + Math.random() * 16, fx.rnd(22), 0.3, 0.9, 0.15, [1, 0.85, 0.4, 1], [1, 0.3, 0, 0], 16, 0.3);
        Audio.sfx('groan', { x: ev.x, y: 3, z: ev.z }, big); Audio.sfx('hit', { x: ev.x, y: 3, z: ev.z }, big); if (me && (ev.a === me.id || ev.b === me.id)) { fx.shake = Math.max(fx.shake, Math.min(1, 0.25 + ev.v / 30)); this.threat.say(`COLLISION · impact ${ev.v} m/s`, 2); } break; }
      case 'crate': { if (me && ev.id === me.id) { this.onEvent({ k: 'toast', msg: ev.ok ? '📦 AMMO RESUPPLIED — magazines +60%' : '📦 Magazines already full' }); Audio.sfx('heal', null, 1); } fx.splash(ev.x, ev.z, 0.8); break; }
      case 'drop': { if (me && ev.id === me.id) this.onEvent({ k: 'toast', msg: '📦 LOW AMMO — supply drop marked (green beam). Sail through it to reload.' }); break; }
      case 'sink': { if (me && ev.id === me.id) { Callouts.say('abandon'); this.slowMo(2.6, 0.2, true); } else if (me && this.t - (this.myHit.get(ev.id) ?? -99) < 2.5 && dist(ev.x, ev.z) < 2500) this.slowMo(1.8, 0.25); this.flashAt(ev.x, 12, ev.z, 5000); fx.explosion(ev.x, 8, ev.z, 3, false); fx.debris(ev.x, 8, ev.z, 20, 2); Audio.sfx('sink', { x: ev.x, y: 0, z: ev.z }, 1); Audio.sfx('expl', { x: ev.x, y: 5, z: ev.z }, 3, dist(ev.x, ev.z)); break; }
      case 'ping': { this.hud.ping.push({ x: ev.x, z: ev.z, t: performance.now() / 1000 }); Audio.sfx('ping', { x: ev.x, y: -5, z: ev.z }, 1); break; }
      case 'lt': { this.world.strike(ev.x, ev.z); Audio.sfx('thunder', { x: ev.x, y: 100, z: ev.z }, 1, dist(ev.x, ev.z));
        if (ev.hit) { fx.explosion(ev.x, 14, ev.z, 0.8, true); for (let i = 0; i < 10; i++) fx.add.add(ev.x, 14, ev.z, fx.rnd(30), Math.random() * 25, fx.rnd(30), 0.5, 1.4, 0.2, [0.8, 0.9, 1, 1], [0.4, 0.6, 1, 0], 20, 0.2); this.flashAt(ev.x, 20, ev.z, 4000); if (me && ev.hit === me.id) { Callouts.say('lightning'); fx.shake = Math.max(fx.shake, 1); this.dmgFlash = 0.8; this.onEvent({ k: 'toast', msg: '⚡ Lightning strike!', bad: 1 }); } }
        break; }
      case 'horn': Audio.sfx('horn', { x: ev.x, y: 20, z: ev.z }, (ev.l || 100) / 100); break;
      case 'rogue': Callouts.say('rogue'); this.world.startRogue(ev); Audio.sfx('rogue'); this.onEvent({ k: 'toast', msg: '⚠ ROGUE WAVE — turn bow-on!', bad: 1 }); break;
      case 'rhit': { fx.splash(ev.x, ev.z, 3); fx.splash(ev.x + 20, ev.z + 10, 2.2); Audio.sfx('expl', { x: ev.x, y: 3, z: ev.z }, 1.5, dist(ev.x, ev.z)); if (me && ev.id === me.id) { fx.shake = Math.max(fx.shake, 1.2); this.dmgFlash = 0.7; } break; }
      case 'calve': { fx.splash(ev.x, ev.z, 5); for (let i = 0; i < 14; i++) fx.nrm.add(ev.x + fx.rnd(25), 12 + Math.random() * 25, ev.z + fx.rnd(25), fx.rnd(8), -6 - Math.random() * 8, fx.rnd(8), 2.2, 6, 14, [0.92, 0.97, 1, 0.8], [0.9, 0.95, 1, 0], 4, 0.2); Audio.sfx('calve', { x: ev.x, y: 20, z: ev.z }, 1, dist(ev.x, ev.z)); break; }
      case 'crack': { fx.splash(ev.x, ev.z, 1.6); for (let i = 0; i < 10; i++) fx.nrm.add(ev.x + fx.rnd(ev.r * 0.5), 1, ev.z + fx.rnd(ev.r * 0.5), fx.rnd(10), 6 + Math.random() * 10, fx.rnd(10), 1.6, 2.2, 1, [0.95, 0.98, 1, 0.9], [0.9, 0.95, 1, 0], 22, 0.2); Audio.sfx('crack', { x: ev.x, y: 2, z: ev.z }, 1); break; }
      case 'heal': { for (let i = 0; i < 8; i++) fx.add.add(ev.x + fx.rnd(60), 3, ev.z + fx.rnd(60), 0, 5 + Math.random() * 4, 0, 1.4, 2.4, 0.4, [0.3, 1, 0.55, 0.8], [0.3, 1, 0.55, 0], 0, 0.5); Audio.sfx('heal', { x: ev.x, y: 10, z: ev.z }, 1); break; }
      case 'ciws': { Audio.sfx('ciws', { x: ev.x, y: ev.y, z: ev.z }, 1); for (let i = 0; i < 3; i++) fx.add.add(ev.x, ev.y, ev.z, fx.rnd(20), fx.rnd(20), fx.rnd(20), 0.2, 1.2, 0.2, [1, 0.9, 0.5, 1], [1, 0.3, 0, 0]); break; }
      case 'zone': this.hud.feed(`${ev.name} destroyed!`, '#ffd84a'); break;
      case 'recov': if (me && ev.id === me.id) this.onEvent({ k: 'toast', msg: 'Aircraft recovered' }); break;
    }
  }
  addFloater(x, y, z, text, color) { const el = document.createElement('div'); el.textContent = text; el.style.cssText = `position:absolute;left:0;top:0;font-weight:800;font-size:18px;color:${color};text-shadow:0 0 4px #000;will-change:transform`; this.labels.appendChild(el); this.floaters.push({ el, x, y, z, t: 0 }); }

  // ===================================================================== actions (from controls / UI)
  weaponsManual() { const me = this.me; if (!me) return []; const out = []; (me.you?.wp || me.def.loadout || []).forEach((w, i) => { const id = w.id || w[0]; if (!WEAPONS[id]?.auto) out.push(i); }); return out; }
  cycleWeapon(d) { const l = this.weaponsManual(); if (!l.length) return; const i = Math.max(0, l.indexOf(this.sel)); this.sel = l[(i + d + l.length) % l.length]; Audio.sfx('ui'); }
  pickWeapon(n) { const l = this.weaponsManual(); if (l[n] !== undefined) { this.sel = l[n]; Audio.sfx('ui'); } }
  showHit(d, crit) { // crosshair hit marker + floating damage number for the player's own hits
    let el = this._hm; if (!el) { el = this._hm = document.createElement('div'); el.id = 'h-hitmark'; el.innerHTML = '<i></i><b></b>'; document.body.appendChild(el); }
    el.className = ''; void el.offsetWidth; el.lastChild.textContent = (crit ? '💥 ' : '') + Math.round(d); el.className = 'on' + (crit ? ' crit' : d > 300 ? ' big' : ''); Audio.sfx('hit', null, clamp(d / 200, 0.4, 2), 0);
  }
  lockNearest() { // lock the hostile nearest the CROSSHAIR (not the bow); pressing again cycles to the next one, then releases
    const me = this.me; if (!me?.S) return; const cam = this.camera, dir = cam.getWorldDirection(tmpV2), cur = me.you?.lock || 0; let best = null, bs = 1e9;
    for (const E of this.ents.values()) {
      if (!E.last || E.r === 'a' || E.dead || E.r === 's' || E.id === cur) continue; const x = E.x ?? E.last.x, z = E.z ?? E.last.z, dx = x - me.S.x, dz = z - me.S.z, d = Math.hypot(dx, dz); if (d > 5000) continue;
      const cx = x - cam.position.x, cy = (E.def?.height || 8) * 0.35 - cam.position.y, cz = z - cam.position.z, cl = Math.hypot(cx, cy, cz) || 1, ang = Math.acos(Math.max(-1, Math.min(1, (cx * dir.x + cy * dir.y + cz * dir.z) / cl)));
      const sc = ang * 1500 + d * 0.25 - (E.def?.monster ? 400 : 0) - (E.r === 'e' ? 250 : 0); if (sc < bs) { bs = sc; best = E; } }
    if (best) { send({ t: 'lockReq', id: best.id }); Audio.sfx('lock'); this.autoLockT = this.t + 4; return; }
    if (cur) { send({ t: 'lockReq', id: 0 }); Audio.sfx('ui'); this.autoLockT = this.t + 6; } // nothing else to cycle to: release
  }
  autoLock() { // no lock yet? grab the hostile closest to the crosshair inside weapon range so missiles/torpedoes always have a target
    const me = this.me; if (!me?.S || me.you?.lock || this.settings.autoLock === false || this.t < (this.autoLockT || 0) || me.you?.alive === false) return; this.autoLockT = this.t + 0.6;
    const sel = me.you?.wp?.[this.sel], W = sel && WEAPONS[sel.id]; if (!W || W.auto || W.kind === 'depth' || W.kind === 'drone') return; const cam = this.camera, dir = cam.getWorldDirection(tmpV2); let best = null, bs = 1e9;
    for (const E of this.ents.values()) {
      if (!E.last || E.r !== 'e' || E.dead) continue; const x = E.x ?? E.last.x, z = E.z ?? E.last.z, d = Math.hypot(x - me.S.x, z - me.S.z); if (d > W.range * 0.95) continue;
      const cx = x - cam.position.x, cy = (E.def?.height || 8) * 0.35 - cam.position.y, cz = z - cam.position.z, cl = Math.hypot(cx, cy, cz) || 1, ang = Math.acos(Math.max(-1, Math.min(1, (cx * dir.x + cy * dir.y + cz * dir.z) / cl)));
      if (ang < 0.45 && ang < bs) { bs = ang; best = E; } }
    if (best) { send({ t: 'lockReq', id: best.id }); Audio.sfx('lock'); }
  }
  sonar() { send({ t: 'sonar' }); }
  horn() { send({ t: 'horn' }); }
  aimRay() { const c = this.camera; return { o: c.position, d: c.getWorldDirection(tmpV2) }; }

  // ===================================================================== per frame
  loop(now) {
    requestAnimationFrame((n) => this.loop(n));
    let dt = (now - this.last) / 1000; this.last = now; dt = Math.min(dt, 0.1); this.t += dt;
    this.fpsAcc += dt; this.fpsN++; if (this.fpsAcc >= 1) { this.fps = Math.round(this.fpsN / this.fpsAcc); this.adapt(this.fpsAcc / this.fpsN); this.fpsAcc = 0; this.fpsN = 0; }
    try {
      this.controls.update(dt, this.mode === 'battle'); if (this.boomLight.intensity > 0.01) this.boomLight.intensity *= Math.pow(0.0008, dt); else this.boomLight.intensity = 0;
      if (this.mode === 'battle' && this.me?.S) this.battleFrame(dt); else this.idleFrame(dt);
      if (this.post) this.post.render(dt, this.world.sunDir, this.world.uniforms.uNight.value, this.world.uniforms.uStorm?.value ?? 0); else this.renderer.render(this.scene, this.camera);
    } catch (e) { if (!this.errShown) { this.errShown = 1; console.error('frame error', e); this.onEvent({ k: 'toast', msg: 'Render error: ' + e.message, bad: 1 }); } }
  }
  adapt(avg) { // dynamic resolution to hold ~45+ fps
    if (this.settings.autoQuality === false) return;
    if (avg > 1 / 38) { this.slowT++; this.fastT = 0; } else if (avg < 1 / 56) { this.fastT++; this.slowT = 0; } else this.slowT = this.fastT = 0;
    if (this.slowT >= 3 && this.prScale <= 0.75 && !this.perfBusy) { // resolution floor reached and still slow: shed the most expensive effects, one per 4 slow seconds
      this.degT = (this.degT || 0) + 1; if (this.degT >= 4) { this.degT = 0; this.degrade(); }
    }
    if (this.slowT >= 3 && this.prScale > 0.6) { this.setPixelScale(this.prScale - 0.1); this.slowT = 0; } else if (this.fastT >= 8 && this.prScale < 1 && !this.degLevel) { this.setPixelScale(this.prScale + 0.05); this.fastT = 0; }
  }
  idleFrame(dt) { // main menu / shipyard backdrop: calm sea, orbiting camera around the showcase ship
    const w = this.weather, y = this.yard, cam = this.camera; w.tod = (w.tod + dt / 900) % 1; this.world.wp = waveParams(w.windDir, 0.25);
    const d = y.def || { len: 60, height: 12 }; const R = Math.max(d.len * 1.25, 40) * (this.mode === 'yard' ? y.dist : 1.25);
    if (this.mode === 'menu') y.yaw += dt * 0.12; const a = y.yaw; const cy = Math.max(2, Math.sin(y.pitch) * R + d.height * 0.5);
    cam.position.set(Math.sin(a) * Math.cos(y.pitch) * R, cy, Math.cos(a) * Math.cos(y.pitch) * R); cam.lookAt(0, d.height * 0.45, 0); cam.userData.focus.set(0, 0, 0);
    const s = y.ship; if (s) { const h = this.world.waveH(0, 0, this.t); s.root.position.set(0, d.sub ? -d.height * 0.2 + h * 0.3 : h, 0); const sl = 0.05 * Math.sin(this.t * 0.7); s.root.rotation.set(sl, 0, Math.sin(this.t * 0.5) * 0.04); animateShip(s, dt, this.t, { spd: 2 }); setNight(s, nightFactor(w.tod)); }
    const info = this.world.update(dt, this.t, cam, w, w.tod); this.fx.update(dt, cam.position);
    Audio.listener?.(cam.position, cam.getWorldDirection(tmpV));
  }
  battleFrame(dt) {
    this.cineTick(dt); const sd = dt * this.timeScale; this.crates.update(this.t, (x, z) => this.world.waveH(x, z, this.t));
    const me = this.me, S = me.S, def = me.def, ctl = this.controls.s, cam = this.camera, w = this.weather;
    w.tod = (w.tod + dt / 900) % 1; // run clock locally between server syncs
    const lw = localWeather(w, S.x, S.z);
    // -- input + prediction
    const inp = { thr: ctl.thr, rud: ctl.rud, boost: ctl.boost, brake: ctl.brake, depthTarget: def.sub ? ctl.dive * def.maxDepth : 0 };
    if (me.alive && !this.map.open) { stepShip(S, inp, me.st, def, dt, { sea: lw.sea }); const near = []; for (const E of this.ents.values()) if (E.def && !E.dead && E.x !== undefined && E.def.len > 0) near.push({ x: E.x, z: E.z, h: E.h, d: E.d || 0, def: E.def }); if (near.length) pushOut(S, def, near); }
    this.sendAcc += dt;
    if (this.sendAcc >= 0.05) { this.sendAcc -= 0.05; const i = { seq: ++this.seq, dt: 0.05, ...inp }; me.pend.push(i); if (me.pend.length > 40) me.pend.shift(); if (this.sendAcc > 0.2) this.sendAcc = 0;
      send({ t: 'in', seq: i.seq, thr: +inp.thr.toFixed(3), rud: +inp.rud.toFixed(3), boost: inp.boost, brake: inp.brake, dive: ctl.dive, aim: this.aim ? [Math.round(this.aim[0]), Math.round(this.aim[1])] : [S.x, S.z], fire: ctl.fire && me.alive && !this.map.open, sel: this.sel }); }
    // -- wave params + own mesh pose
    const P = waveParams(w.windDir, lw.sea); this.world.wp = P;
    this.poseShip(me.mesh, def, S.x, S.z, S.hdg, S.depth, dt, me.alive ? 0 : (me.sinkT += dt), true, me.you ? me.you.hp / me.you.mhp : 1);
    if (me.alive && (me.split || me.splitTried)) { me.split?.dispose(); me.split = null; me.splitTried = false; me.broke = false; me.mesh.root.visible = true; }
    this.sinkFx(me, me.mesh, def, me.sinkT, dt); tickDamage(this.t);
    // -- camera
    this.updateCamera(dt, me); this.missileCam(dt, me);
    // -- aim point = camera crosshair ray ∩ sea plane
    const dir = cam.getWorldDirection(tmpV2); let ax, az; const sel = me.you?.wp?.[this.sel]; const maxR = sel ? WEAPONS[sel.id].range : 1500;
    if (dir.y < -0.012) { const k = -cam.position.y / dir.y; ax = cam.position.x + dir.x * k; az = cam.position.z + dir.z * k; const d = Math.hypot(ax - S.x, az - S.z); if (d > maxR * 1.15) { ax = S.x + (ax - S.x) / d * maxR * 1.15; az = S.z + (az - S.z) / d * maxR * 1.15; } }
    else { const h = Math.hypot(dir.x, dir.z) || 1; ax = S.x + dir.x / h * maxR; az = S.z + dir.z / h * maxR; }
    if (this.settings.aimAssist !== false) { const as = this.aimAssist(me, cam, dir, maxR, sel); if (as) { ax = as[0]; az = as[1]; this.assistId = as[2]; } else this.assistId = 0; }
    this.aim = [ax, az]; aimTurrets(me.mesh, ax, az, S.x, S.z, S.hdg, dt, maxR);
    animateShip(me.mesh, dt, this.t, { spd: S.spd, cam: cam.position }); setNight(me.mesh, nightFactor(w.tod));
    this.wake(me.mesh, def, S, dt, me, lw); this.stackSmoke(me.mesh, S.spd, dt, !me.alive); this.myBurnT = Math.max(0, (this.myBurnT || 0) - dt); if (me.alive) this.dmgFx(S.x, S.z, S.hdg, def, me.you.hp / me.you.mhp, me.you.fire ? 3 : 0, this.myBurnT, dt);
    // -- others (interpolated ~150 ms in the past)
    const rt = performance.now() / 1000 - 0.15;
    for (const E of this.ents.values()) this.updateEnt(E, rt, dt, lw);
    // -- projectiles
    this.updateProjs(dt);
    // -- world / fx / audio
    if (window.__camDebug) { const D = window.__camDebug; cam.position.set(D.x, D.y, D.z); cam.lookAt(D.lx, D.ly, D.lz); } // test hook for screenshots
    if (this.slicks) for (let i = this.slicks.length - 1; i >= 0; i--) { const q = this.slicks[i]; q.a += sd; q.r = Math.min(q.max, q.r + sd * 2.2); q.m.scale.setScalar(q.r); q.m.material.opacity = Math.min(0.55, q.a * 0.25) * Math.max(0, 1 - Math.max(0, q.a - 35) / 25); if (q.a > 60) { this.scene.remove(q.m); q.m.geometry.dispose(); q.m.material.dispose(); this.slicks.splice(i, 1); } } const info = this.world.update(sd, this.t, cam, w, w.tod); this.renderer.toneMappingExposure = 0.95 + 0.55 * info.night; /* brighter night: moonlit sea and ships stay readable */ this.fx.update(sd, cam.position); this.mfx.update(sd); this.envFx(sd, cam, S, lw, w);
    if (this.fx.shake > 0) { const k = this.fx.shake * 0.5 * (this.settings.shake ?? 1); cam.position.x += (Math.random() - 0.5) * k; cam.position.y += (Math.random() - 0.5) * k; cam.position.z += (Math.random() - 0.5) * k; }
    Audio.listener(cam.position, cam.getWorldDirection(tmpV)); this.ambT -= dt;
    if (this.skyT === undefined) this.skyT = 6; this.skyT -= dt; if (this.skyT <= 0) { this.skyT = 7 + Math.random() * 12; const nt = nightFactor(w.tod); if (nt < 0.6 && lw.storm < 0.5 && cam.position.y > 0) { const a = Math.random() * 6.28; Audio.sfx('gull', { x: cam.position.x + Math.cos(a) * 220, y: 60, z: cam.position.z + Math.sin(a) * 220 }, 1); } else if (Math.random() < 0.5 && cam.position.y > 0) Audio.sfx('creak', null, 0.7 + lw.sea * 0.6); }
    this.director(dt, me, S, cam);
    if (this.ambT <= 0) { this.ambT = 0.1; const you = me.you; Audio.updateAmbient({ speedFrac: S.spd / (me.st.maxSpeed || 20), wind: clamp(w.windSpeed / 34, 0, 1), rain: lw.rain, sea: clamp(lw.sea, 0, 1), bliz: lw.bliz, underwater: cam.position.y < 0, lowHp: !!you && me.alive && you.hp / you.mhp < 0.25, engineBase: 38 + Math.min(40, def.len * 0.1) }); }
    // -- beams for mission waypoints, labels, hud
    this.updateBeams(); this.updateLabels(dt); this.updateHud(dt, info);
    if (this.dmgFlash > 0) this.dmgFlash = Math.max(0, this.dmgFlash - dt * 1.8);
    Voice.myPos = { x: S.x, z: S.z, h: S.hdg }; Voice.tick();
  }
  // Ambient environment effects: rain splashes on the sea, ice creaks near bergs, the wreck's fog bell, stale floe cleanup.
  envFx(dt, cam, S, lw, w) {
    if (this.world.floes?.size && performance.now() / 1000 - (this.flT || 0) > 2.5) this.world.floes.clear();
    if (lw.rain > 0.35 && !lw.cold && cam.position.y > 0.5 && !Perf.on) { const n = lw.rain * 70 * dt * this.preset.fx, N = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, d = 8 + Math.random() * 70; this.fx.nrm.add(cam.position.x + Math.sin(a) * d, this.world.waveH(cam.position.x, cam.position.z, this.t) + 0.2, cam.position.z + Math.cos(a) * d, 0, 2.5 + Math.random() * 2, 0, 0.32, 0.5, 1.3, [1, 1, 1, 0.5], [1, 1, 1, 0], 9, 0); } }
    this.envT = (this.envT || 0) - dt; if (this.envT > 0) return; this.envT = 0.6;
    if (lw.cold) { let best = 1e9, bi = null; for (const i of ISLANDS) if (i.kind === 'berg' || i.kind === 'glacier') { const d = Math.hypot(i.x - S.x, i.z - S.z) - i.r; if (d < best) { best = d; bi = i; } } if (bi && best < 260 && Math.random() < 0.25) Audio.sfx('creak', { x: bi.x, y: 4, z: bi.z }, 1); }
    const wr = ISLAND_BY_ID.liner; if (wr) { const d = Math.hypot(wr.x - S.x, wr.z - S.z); this.bellT = (this.bellT || 0) - 0.6; if (d < 1500 && this.bellT <= 0) { this.bellT = 7 + Math.random() * 3; Audio.sfx('bell', { x: wr.x, y: 12, z: wr.z }, 1); } }
  }
  // Pose a ship mesh on the waves: heave + pitch + roll derived from the SAME wave function the ocean shader uses.
  poseShip(mesh, def, x, z, hdg, depth, dt, sinkT = 0, own = false, hpf = 1) {
    const root = mesh.root, P = this.world.wp; const L = def.len, B = def.beam; const fx = Math.sin(hdg), fz = -Math.cos(hdg), rx = -fz, rz = fx, t = this.t;
    let y = 0, pitch = 0, roll = 0;
    if (def.sub && depth > 1.5) { y = -depth * 1.0; } else if (P) {
      const hc = this.world.waveH(x, z, t), hb = this.world.waveH(x + fx * L * 0.4, z + fz * L * 0.4, t), hs = this.world.waveH(x - fx * L * 0.4, z - fz * L * 0.4, t), hr = this.world.waveH(x + rx * B * 0.7, z + rz * B * 0.7, t), hl = this.world.waveH(x - rx * B * 0.7, z - rz * B * 0.7, t);
      y = (hc + hb + hs) / 3; pitch = Math.atan2(hb - hs, L * 0.8) * 0.8; roll = Math.atan2(hr - hl, B * 1.4) * 0.7; if (def.sub) y -= Math.max(0, depth) ;
    }
    if (sinkT <= 0 && hpf < 0.5 && !(def.sub && depth > 1.5)) { // damage: lists to one side and settles lower as she floods
      const k = (0.5 - hpf) / 0.5; mesh.listSide = mesh.listSide || (Math.random() < 0.5 ? -1 : 1); roll += mesh.listSide * k * 0.17 * (1 + 0.12 * Math.sin(t * 0.7)); pitch -= k * 0.025; y -= k * k * def.height * 0.12;
    }
    if (sinkT > 0) { const k = sinkT / (L > 150 ? 14 : 9); y -= k * k * def.height * 3 + sinkT * 0.5; pitch += Math.min(0.6, k * 0.9) * (1 + L / 400); roll += Math.min(0.5, k * 0.7) * (hdg > 0 ? 1 : -1); }
    root.position.set(x, y, z); root.rotation.set(pitch, -hdg, roll);
  }
  updateCamera(dt, me) {
    const S = me.S, def = me.def, cam = this.camera, ctl = this.controls.s; const L = def.len; const yaw = S.hdg + ctl.yawRel; const base = clamp(L * 0.95 + 18, 28, 260) * this.zoom;
    const fx = Math.sin(yaw), fz = -Math.cos(yaw), root = me.mesh.root; const sy = root.position.y; const fov = (this.settings.fov || 65) / (this.scopeK || 1) ** 0.85; if (Math.abs(cam.fov - fov) > 0.1) { cam.fov = fov; cam.updateProjectionMatrix(); }
    if (this.camMode === 'bridge' || (this.scopeK || 1) > 1) {
      const h = (me.mesh.parts.dk || def.height * 0.4) + def.height * 0.55; cam.position.set(S.x + Math.sin(S.hdg) * L * 0.08, sy + h, S.z - Math.cos(S.hdg) * L * 0.08); const cp = Math.cos(ctl.pitch - 0.2), sp = Math.sin(ctl.pitch - 0.2);
      cam.lookAt(cam.position.x + fx * cp * 100, cam.position.y - sp * 100, cam.position.z + fz * cp * 100);
    } else {
      const hi = this.camMode === 'high', pit = hi ? Math.max(ctl.pitch, 0.85) : ctl.pitch, cp = Math.cos(pit), sp = Math.sin(pit); const hh = def.height * 0.5;
      const bs = hi ? base * 1.45 : base; let cx = S.x - fx * bs * cp, cz = S.z - fz * bs * cp, cy = sy + hh + bs * sp; if (!(def.sub && S.depth > 3)) cy = Math.max(cy, 1.8 + this.world.waveH(cx, cz, this.t) * 0.5); else if (S.depth > 8) cy = Math.min(cy, -Math.min(S.depth * 0.45, 45)); // big hulls pushed the chase camera above the surface while the boat was deep
      this.camPos = this.camPos || new THREE.Vector3(cx, cy, cz); this.camPos.set(cx, cy, cz); cam.position.copy(this.camPos);
      cam.lookAt(S.x + fx * base * (hi ? 0.35 : 0.55), sy + hh + base * 0.05 - (pit - 0.2) * base * 0.15, S.z + fz * base * (hi ? 0.35 : 0.55));
    }
    cam.userData.focus.set(S.x, 0, S.z);
  }
  // Navigation beacon: a glowing running light on every other ship so you can always find them in rain, dusk and night (red = hostile, green = friendly, amber = unknown).
  beacon(E, def, dm) {
    const dark = Math.max(nightFactor(this.weather.tod), 1 - (this.weather.vis ?? 1) * 0.9, 0); const want = !E.dead && E.mesh?.root && (dark > 0.2 || dm > 600) && !(def.sub && E.d > 4);
    if (!want) { if (E.bc) E.bc.visible = false; return; }
    if (!E.bc) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
      if (!this._bcTex) this._bcTex = new THREE.CanvasTexture(c); E.bc = new THREE.Sprite(new THREE.SpriteMaterial({ map: this._bcTex, color: 0xffffff, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, sizeAttenuation: false })); E.bc.renderOrder = 20; E.mesh.root.add(E.bc); E.bc.position.set(0, def.height * 1.05 / (E.mesh.root.scale.y || 1), 0); }
    const col = E.r === 'e' ? 0xff3322 : E.r === 'a' || E.r === 'f' ? 0x44ff77 : 0xffc040; E.bc.material.color.setHex(col); E.bc.visible = true;
    const pulse = 0.85 + 0.15 * Math.sin(this.t * 3 + E.id);
    E.bc.scale.setScalar(clamp(0.022 + dm / 90000, 0.022, 0.05) * pulse * (dark > 0.2 ? 1 : 0.6));
    E.bc.material.opacity = clamp(dark * 1.3 + (dm > 1200 ? 0.5 : 0.2), 0.3, 1);
  }
  updateEnt(E, rt, dt, lw) {
    const b = E.buf; if (!b.length || !E.mesh) return; let a = b[0], c = b[b.length - 1]; let x, z, h, v, d;
    if (rt >= c.t) { const e = Math.min(0.12, rt - c.t); h = c.h; v = c.v; x = c.x + Math.sin(c.h) * c.v * e; z = c.z - Math.cos(c.h) * c.v * e; d = c.d; }
    else { for (let i = b.length - 1; i > 0; i--) if (b[i - 1].t <= rt) { a = b[i - 1]; c = b[i]; break; } const k = clamp((rt - a.t) / Math.max(0.001, c.t - a.t), 0, 1); x = a.x + (c.x - a.x) * k; z = a.z + (c.z - a.z) * k; h = a.h + wrapAngle(c.h - a.h) * k; v = a.v + (c.v - a.v) * k; d = a.d + (c.d - a.d) * k; }
    E.x = x; E.z = z; E.h = h; E.v = v; E.d = d; const def = E.def;
    this.poseShip(E.mesh, def, x, z, h, d, dt, E.dead ? (E.sinkT = (E.sinkT || 0) + dt) : 0, false, E.hpf ?? 1);
    if (E.dead) this.sinkFx(E, E.mesh, def, E.sinkT, dt);
    const dm = Math.hypot(x - this.camera.position.x, z - this.camera.position.z);
    if (E.mesh.parts?.turrets?.length) { if (this.t < E.aimUntil) { const aimX = x + Math.sin(E.aimDir) * 1000, aimZ = z - Math.cos(E.aimDir) * 1000; aimTurrets(E.mesh, aimX, aimZ, x, z, h, dt, 1500); } else aimTurrets(E.mesh, x + Math.sin(h) * 1000, z - Math.cos(h) * 1000, x, z, h, dt, 1500); }
    if (dm < (def.monster ? 3200 : 900) && E.mesh.parts?.rotors) { animateShip(E.mesh, dt, this.t, { spd: v, cam: this.camera.position }); }
    if (E.mesh.mats) setNight(E.mesh, nightFactor(this.weather.tod));
    this.beacon(E, def, dm);
    if (dm < 1800) { this.wake(E.mesh, def, { x, z, hdg: h, spd: v, depth: d }, dt, E, lw); if (dm < 1200) this.stackSmoke(E.mesh, v, dt, E.dead); }
    E.burnT = Math.max(0, (E.burnT || 0) - dt); if (dm < 2500) this.dmgFx(x, z, h, def, E.hpf ?? 1, E.fire ? 3 : 0, E.burnT, dt);
  }
  // Battle damage you can SEE: light smoke once hurt, fire + black smoke when badly hurt, heavy blaze near death; every hit leaves a burning spot for a few seconds.
  dmgFx(x, z, h, def, frac, flag, burnT, dt) {
    const hurt = 1 - Math.min(1, Math.max(0, frac)), L = Math.max(1.6, def.len / 26); let fire = (frac < 0.55 ? (0.55 - frac) * 40 : 0) + (flag ? 10 : 0) + (burnT > 0 ? 4 + burnT * 0.7 : 0), smoke = (frac < 0.85 ? (0.85 - frac) * 16 : 0) + (burnT > 0 ? 6 : 0) + fire * 0.35;
    if (frac < 0.25) { fire += 16; smoke += 8; }
    const off = () => (Math.random() - 0.5) * def.len * 0.55, put = (fn, ...a) => { const o = off(); fn.call(this.fx, x + Math.sin(h) * o, def.height * (0.95 + Math.random() * 0.4), z - Math.cos(h) * o, ...a); };
    const cnt = (r) => Math.min(4, Math.floor(r * dt + Math.random())); // emit by rate, not once per frame, so slow frames still get a full blaze
    for (let i = cnt(fire); i > 0; i--) put(this.fx.fire, L); for (let i = cnt(smoke); i > 0; i--) put(this.fx.smokeTrail, def.len / 18 + hurt * 2);
  }
  // Sinking: the hull breaks (one big blast), burns, vents steam and bubbles as she goes under. Cosmetic, client-side only.
  sinkFx(h, mesh, def, sinkT, dt) {
    if (sinkT <= 0 || !mesh?.root) return; const L = def.len, dur = L > 150 ? 14 : 9, root = mesh.root, fx = this.fx, q = this.preset.fx; root.updateMatrixWorld();
    if (!h.splitTried) { h.splitTried = true; if (canSplit(def) && this.preset.q >= 1) { try { h.split = splitShip(this.scene, mesh, def); } catch (e) { h.split = null; root.visible = true; } if (h.split) { h.split.breakPoint(tmpV); fx.explosion(tmpV.x, tmpV.y, tmpV.z, clamp(L / 55, 1, 3.8), false); fx.debris(tmpV.x, tmpV.y, tmpV.z, 24, 2.0); this.flashAt(tmpV.x, tmpV.y, tmpV.z, 4200); if (L > 60) Audio.sfx('groan', { x: tmpV.x, y: 3, z: tmpV.z }, 2); } } }
    if (h.split) { h.split.update(dt, sinkT, root); if (sinkT < dur * 0.9 && Math.random() < dt * 26 * q) { h.split.breakPoint(tmpV); tmpV.x += (Math.random() - 0.5) * def.beam * 0.7; tmpV.y += (Math.random() - 0.3) * def.height * 0.5; fx.fire(tmpV.x, tmpV.y, tmpV.z, Math.max(0.8, L / 80)); } }
    if (!h.slick && sinkT > 0.5 && this.preset.q >= 1) { h.slick = true; const m = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x07090c, transparent: true, opacity: 0, depthWrite: false, fog: true })); m.position.set(root.position.x, 0.22, root.position.z); m.renderOrder = 2; this.scene.add(m); (this.slicks ||= []).push({ m, a: 0, r: L * 0.35, max: L * 0.9 }); const dk = Math.hypot(root.position.x - this.camera.position.x, root.position.z - this.camera.position.z); if (dk < 900) this.fx.shake = Math.max(this.fx.shake, 0.55 * (1 - dk / 900)); }
    if (!h.broke && sinkT > dur * 0.3) { h.broke = true; tmpV.set(0, def.height * 0.4, 0); root.localToWorld(tmpV); fx.explosion(tmpV.x, tmpV.y, tmpV.z, clamp(L / 70, 0.8, 3.2), false); fx.debris(tmpV.x, tmpV.y, tmpV.z, 16, 1.6); this.flashAt(tmpV.x, tmpV.y, tmpV.z, 3200); if (L > 70) Audio.sfx('groan', { x: tmpV.x, y: tmpV.y, z: tmpV.z }, 1); }
    if (sinkT < dur * 0.85 && Math.random() < dt * 24 * q) { tmpV.set((Math.random() - 0.5) * def.beam * 0.6, def.height * (0.25 + Math.random() * 0.5), (Math.random() - 0.5) * L * 0.8); root.localToWorld(tmpV); fx.fire(tmpV.x, tmpV.y, tmpV.z, Math.max(0.6, L / 90)); }
    if (sinkT > dur * 0.4 && Math.random() < dt * 30 * q) { tmpV.set((Math.random() < 0.5 ? -1 : 1) * def.beam * 0.5, 0.4, (Math.random() - 0.5) * L * 0.9); root.localToWorld(tmpV); fx.spray(tmpV.x, 0.6, tmpV.z, tmpV.x - root.position.x, tmpV.z - root.position.z); fx.bubble(tmpV.x, 0.2, tmpV.z); }
  }
  stackSmoke(mesh, spd, dt, dead) { // funnel exhaust: thicker and darker when running fast
    const st = mesh.parts?.stacks; if (!st?.length || dead) return; const w = this.weather, wx = Math.sin(w.windDir) * w.windSpeed * 0.35, wz = -Math.cos(w.windDir) * w.windSpeed * 0.35, k = 0.3 + Math.min(1, Math.abs(spd) / 18);
    for (const v of st) { if (Math.random() > dt * 9 * k) continue; tmpV.set(v[0], v[1], v[2]); mesh.root.localToWorld(tmpV); this.fx.nrm.add(tmpV.x, tmpV.y, tmpV.z, wx + this.fx.rnd(0.6), 2.2 + Math.random(), wz + this.fx.rnd(0.6), 3.2, 0.9 + k, 4.2 + k * 2, [0.22, 0.22, 0.23, 0.38 * k + 0.1], [0.45, 0.45, 0.47, 0], -0.4, 0.3); }
  }
  wake(mesh, def, S, dt, holder, lw) {
    const sp = Math.abs(S.spd); if (sp < 1.5 || (def.sub && S.depth > 3)) { if (def.sub && S.depth > 3 && sp > 2 && Math.random() < dt * 8) this.fx.bubble(S.x - Math.sin(S.hdg) * def.len * 0.5, -S.depth, S.z + Math.cos(S.hdg) * def.len * 0.5); return; }
    holder.wakeAcc = (holder.wakeAcc || 0) + sp * dt; const step = Math.max(2.2, def.len * 0.06); const fx = Math.sin(S.hdg), fz = -Math.cos(S.hdg);
    while (holder.wakeAcc > step) { holder.wakeAcc -= step; const sx = S.x - fx * def.len * 0.45, sz = S.z - fz * def.len * 0.45;
      for (const side of (def.len > 60 ? [-1, 1] : [0])) { const ox = -fz * side * def.beam * 0.22, oz = fx * side * def.beam * 0.22; this.fx.nrm.add(sx + ox, 0.5, sz + oz, 0, 0, 0, 3.5 + Math.min(3, sp * 0.08), def.beam * 0.45, def.beam * 1.5 + sp * 0.3, [0.95, 0.98, 1, 0.5], [0.9, 0.96, 1, 0]); }
      if (sp > 4 && lw && lw.sea > 0.45) { const bx2 = S.x + fx * def.len * 0.5, bz2 = S.z + fz * def.len * 0.5; for (let i = 0; i < 3; i++) this.fx.nrm.add(bx2 + this.fx.rnd(def.beam * 0.4), 1.5, bz2 + this.fx.rnd(def.beam * 0.4), this.fx.rnd(3) + fx * sp * 0.3, 6 + Math.random() * 6 * lw.sea, this.fx.rnd(3) + fz * sp * 0.3, 1.1, 1.6, 4.2, [0.95, 0.98, 1, 0.55], [0.95, 0.98, 1, 0], 14, 0.5); }
      if (sp > 6) { const bx = S.x + fx * def.len * 0.48, bz = S.z + fz * def.len * 0.48; for (const side of [-1, 1]) this.fx.spray(bx - fz * side * def.beam * 0.35, 0.8, bz + fx * side * def.beam * 0.35, -fz * side * sp * 0.4, fx * side * sp * 0.4); } }
  }
  updateProjs(dt) {
    const now = performance.now() / 1000;
    for (const P of this.projs.values()) {
      const age = Math.min(0.4, now - P.st); const tx = P.sx + P.vx * age, tz = P.sz + P.vz * age; let ty = P.sy + P.vy * age; if (P.ty === 's') ty -= 0.5 * G * age * age;
      P.pos.x += (tx - P.pos.x) * Math.min(1, dt * 14); P.pos.y += (ty - P.pos.y) * Math.min(1, dt * 14); P.pos.z += (tz - P.pos.z) * Math.min(1, dt * 14);
      P.mesh.position.copy(P.pos); const sp = Math.hypot(P.vx, P.vy, P.vz); if (sp > 1) { tmpV.set(P.pos.x + P.vx, P.pos.y + P.vy, P.pos.z + P.vz); P.mesh.lookAt(tmpV); }
      P.trail -= dt;
      if (P.ty === 'm' && P.trail <= 0) { P.trail = 0.025; this.fx.smokeTrail(P.pos.x - P.vx * 0.02, P.pos.y, P.pos.z - P.vz * 0.02, P.w === 'cruise' ? 2.2 : 1.5); this.fx.add.add(P.pos.x - P.vx * 0.03, P.pos.y, P.pos.z - P.vz * 0.03, 0, 0, 0, 0.1, 2.6, 0.5, [1, 0.95, 0.7, 1], [1, 0.45, 0.1, 0]); }
      else if (P.ty === 's' && P.trail <= 0) { P.trail = 0.05; this.fx.nrm.add(P.pos.x, P.pos.y, P.pos.z, 0, 0, 0, 0.6, 0.5, 1.4, [1, 1, 1, 0.18], [1, 1, 1, 0]); }
      else if (P.ty === 't' && P.trail <= 0) { P.trail = 0.06; this.fx.bubble(P.pos.x, Math.min(-0.5, P.pos.y), P.pos.z); if (P.pos.y > -4) this.fx.nrm.add(P.pos.x, 0.4, P.pos.z, 0, 0, 0, 2.5, 1.4, 3.2, [1, 1, 1, 0.3], [1, 1, 1, 0]); }
      else if (P.ty === 'a' && P.trail <= 0) { P.trail = 0.05; this.fx.smokeTrail(P.pos.x, P.pos.y, P.pos.z, 0.6); }
      else if (P.ty === 'd' && P.w === 'drone') { for (const r of P.mesh.userData.rot || []) r.rotation.y += dt * 60; }
    }
  }
  // Music + crew behaviour: sail theme when leaving port, battle theme in combat, crew panic / rifle fire when a sea monster closes in.
  director(dt, me, S, cam) {
    const fx = this.fx;
    if (!this.tracers) { this.tracers = []; for (let i = 0; i < 28; i++) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 1)]), new THREE.LineBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); l.visible = false; l.frustumCulled = false; l.userData.t = 0; this.scene.add(l); this.tracers.push(l); } this.rifleBudget = 0; }
    this.rifleBudget = Math.min(6, this.rifleBudget + dt * 18);
    for (const l of this.tracers) if (l.visible) { l.userData.t -= dt; l.position.addScaledVector(l.userData.v, dt); l.material.opacity = Math.max(0, l.userData.t / 0.14); if (l.userData.t <= 0) l.visible = false; }
    const mons = []; for (const E of this.ents.values()) if (E.def?.monster && E.last && !E.dead && E.r !== 'a') mons.push(E);
    let md = 1e9; for (const E of mons) md = Math.min(md, Math.hypot(E.last.x - S.x, E.last.z - S.z));
    const fighting = this.t - (this.combatT ?? -99) < 9 || md < 2600;
    if (fighting) { this.fightT = this.t; Audio.stopTheme('sail', 1.2); Audio.startTheme('battle'); } else if (this.th_on !== false && this.t - (this.fightT ?? -99) > 7) Audio.stopTheme('battle', 3.5);
    if (!this.sailDone && S.spd > 3 && !fighting) { this.sailDone = true; Audio.startTheme('sail'); }
    this.autoLock();
    { // in-world lock bracket on the locked target: you can always see what you are locked on, with range and health
      let bx = this._lockBox; if (!bx) { bx = this._lockBox = document.createElement('div'); bx.id = 'h-lockbox'; bx.innerHTML = '<i></i><b></b><u><s></s></u>'; this.hudEl.appendChild(bx); }
      const E = me.you?.lock ? this.ents.get(me.you.lock) : null;
      if (E && E.last && !E.dead) { const v = tmpV.set(E.x ?? E.last.x, (E.def?.height || 10) * 0.4, E.z ?? E.last.z).project(cam); const on = v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
        if (on) { const dd = Math.hypot((E.x ?? E.last.x) - S.x, (E.z ?? E.last.z) - S.z), sz = clamp(1500 / Math.max(dd, 60) * (E.def?.len || 60) / 60, 46, 150); bx.style.display = 'block'; bx.style.transform = `translate(${(v.x * 0.5 + 0.5) * innerWidth}px,${(-v.y * 0.5 + 0.5) * innerHeight}px)`; bx.firstChild.style.cssText = `width:${sz}px;height:${sz}px;left:${-sz / 2}px;top:${-sz / 2}px`;
          bx.children[1].textContent = `${String(E.n || E.def?.name || 'TARGET').replace('[AI] ', '').toUpperCase().slice(0, 16)} · ${dd >= 1000 ? (dd / 1000).toFixed(1) + ' km' : Math.round(dd) + ' m'}`; bx.children[1].style.top = sz / 2 + 4 + 'px'; const hp = me.you.lt?.hp ?? 1; bx.children[2].style.top = sz / 2 + 22 + 'px'; bx.children[2].firstChild.style.width = Math.round(hp * 100) + '%'; } else bx.style.display = 'none'; } else bx.style.display = 'none'; }
    { const ms = this.mission, w0 = ms?.wps?.find((w) => !w[2]); if (w0 && !(this.me?.alive === false)) { // always-on objective arrow + periodic voice-style callout
        const dd = Math.hypot(w0[0] - S.x, w0[1] - S.z); this.threat.pulse('mission', w0[0], w0[1], '◆ ' + (ms.title || 'OBJECTIVE').toUpperCase().slice(0, 16), 0.5, 'mission');
        if (this.t - (this._mgT ?? -99) > 25 && dd > 150) { this._mgT = this.t; const b = bearingOf(w0[0] - S.x, w0[1] - S.z); this.threat.say(`OBJECTIVE ${String(b).padStart(3, '0')}° ${compass(b)} · ${dd >= 1000 ? (dd / 1000).toFixed(1) + ' km' : Math.round(dd) + ' m'}`, 3); } } }
    for (const M of mons) { const dd = Math.hypot(M.last.x - S.x, M.last.z - S.z); if (dd < 12000) this.threat.pulse('a' + M.id, M.last.x, M.last.z, String(M.n || M.def.name || 'MONSTER').toUpperCase().slice(0, 12), 0.5, 'boss'); }
    for (const M of mons) { // first sight: roar; constant water streaming off its hide
      const mx = M.last.x, mz = M.last.z, d = Math.hypot(mx - cam.position.x, mz - cam.position.z); if (d > 3800) continue;
      if (!M.seen) { M.seen = true; Audio.roar({ x: mx, y: 8, z: mz }, 1); fx.splash(mx, mz, 3); }
      M.dripT = (M.dripT ?? 0) - dt; if (M.dripT <= 0) { M.dripT = 0.12; const R = (M.def.len || 100) * 0.35; fx.spray(mx + fx.rnd(R), 4 + Math.random() * (M.def.height || 30) * 0.5, mz + fx.rnd(R), fx.rnd(2), fx.rnd(2)); }
    }
    if (!mons.length) return;
    const ships = [me.mesh && { E: null, x: S.x, z: S.z, mesh: me.mesh }]; for (const E of this.ents.values()) if (E.mesh && E.last && !E.def?.monster && !E.dead && E.r !== 'a') ships.push({ E, x: E.last.x, z: E.last.z, mesh: E.mesh });
    for (const sh of ships) {
      if (!sh) continue; let M = null, dm = 1e9; for (const m of mons) { const dd = Math.hypot(m.last.x - sh.x, m.last.z - sh.z); if (dd < dm) { dm = dd; M = m; } }
      if (!M || dm > 1700 || Math.hypot(sh.x - cam.position.x, sh.z - cam.position.z) > 2200) continue;
      const rec = sh.E || this; rec.scrT = (rec.scrT ?? 0.4 + Math.random()) - dt;
      if (rec.scrT <= 0) { rec.scrT = 1.8 + Math.random() * 3; Audio.scream({ x: sh.x, y: 8, z: sh.z }, 2 + ((Math.random() * 3) | 0), dm < 600 ? 1.2 : 0.8); }
      const crew = sh.mesh.parts?.crew; if (!crew || !crew.group.visible || dm > 1100) continue;
      rec.rifT = (rec.rifT ?? 0) - dt; if (rec.rifT > 0 || this.rifleBudget < 1) continue; rec.rifT = 0.1 + Math.random() * 0.22; this.rifleBudget -= 1;
      const kids = crew.group.children; if (!kids.length) continue; kids[(Math.random() * kids.length) | 0].getWorldPosition(tmpV); tmpV.y += 1.4;
      const tx = M.last.x + fx.rnd((M.def.len || 100) * 0.25), ty = 4 + Math.random() * (M.def.height || 30) * 0.6, tz = M.last.z + fx.rnd((M.def.len || 100) * 0.25), dx = tx - tmpV.x, dy = ty - tmpV.y, dz = tz - tmpV.z, dl = Math.hypot(dx, dy, dz) || 1;
      const l = this.tracers.find((q) => !q.visible); fx.muzzle(tmpV.x, tmpV.y, tmpV.z, dx / dl, dz / dl, 0.25);
      if (l) { l.visible = true; l.userData.t = 0.14; l.userData.v = new THREE.Vector3(dx / dl, dy / dl, dz / dl).multiplyScalar(500); l.position.copy(tmpV); l.lookAt(tmpV.x + dx, tmpV.y + dy, tmpV.z + dz); l.scale.set(1, 1, 18); }
      if (this.t - (this._rifS ?? 0) > 0.07) { this._rifS = this.t; Audio.rifle({ x: tmpV.x, y: tmpV.y, z: tmpV.z }, 0.7); }
      if (Math.random() < 0.3) fx.spray(M.last.x + fx.rnd((M.def.len || 100) * 0.2), ty, M.last.z + fx.rnd((M.def.len || 100) * 0.2), 0, 0);
    }
  }
  updateBeams() {
    const wps = (this.mission?.wps || []).filter((w) => !w[2]); while (this.beams.length < wps.length) { const m = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, 600, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x2fd47a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.position.y = 300; this.scene.add(m); this.beams.push(m); }
    this.beams.forEach((b, i) => { const w = wps[i]; b.visible = !!w; if (w) { b.position.x = w[0]; b.position.z = w[1]; b.material.opacity = 0.18 + 0.1 * Math.sin(this.t * 3); } });
  }
  updateLabels(dt) {
    const cam = this.camera, W = innerWidth, H = innerHeight; this.markers.update(dt);
    { const fw = new THREE.Vector3(); cam.getWorldDirection(fw); this.threat.update(dt, this.me?.S, Math.atan2(fw.x, -fw.z)); }
    for (let i = this.floaters.length - 1; i >= 0; i--) { const f = this.floaters[i]; f.t += dt; tmpV.set(f.x, f.y + f.t * 8, f.z).project(cam); if (f.t > 1.1 || tmpV.z > 1) { f.el.remove(); this.floaters.splice(i, 1); continue; } f.el.style.opacity = 1 - f.t / 1.1; f.el.style.transform = `translate(${(tmpV.x * 0.5 + 0.5) * W}px,${(-tmpV.y * 0.5 + 0.5) * H}px)`; }
  }
  hudState() {
    const me = this.me, y = me.you, S = me.S; const ents = []; for (const E of this.ents.values()) if (E.last) ents.push({ id: E.id, x: E.x ?? E.last.x, z: E.z ?? E.last.z, h: E.h ?? E.last.h, r: E.r, a: E.dead ? 1 : 0, d: E.last.d, mon: E.def?.monster ? 1 : 0, n: E.n });
    const range = clamp(me.st.radar * (me.you?.cp?.radar > 0 ? 1 : 0.3), 600, 4000);
    return { you: { ...y, x: S.x, z: S.z, h: S.hdg, sonarRange: me.def.sonar || 0 }, def: me.def, ents, crates: this.crates.list, range, mission: this.mission, lockId: y.lock, lockT: y.lt || null, weaponsManual: this.weaponsManual(), sel: this.sel, thr: this.controls.s.thr, speedKn: Math.round(Math.abs(S.spd) * 1.944), hdgDeg: Math.round(((S.hdg * 180) / Math.PI + 360) % 360), alive: me.alive, alliance: this.alliance, fps: this.fps, ping: Net.ping, showFps: this.settings.showFps, terr: this.terr, allianceNames: this.allianceNames };
  }
  // ---- missile cam: a short cinematic that rides behind YOUR missile in slow motion and lingers on the impact.
  // Purely visual: the simulation and your controls stay real-time, and one tap on SKIP (or any key) ends it.
  startMissileCam(id) {
    if (this.settings.cinematic === false || this.mcam || this.t < (this.mcamCool || 0) || this.map?.open || !this.me?.alive || (this.cine?.t || 0) > 0) return;
    this.mcam = { id, t: 0, phase: 'fly', hold: 0, lp: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), cp: this.camera.position.clone() };
    this.mcamCool = this.t + 14; document.body.classList.add('cine');
    let chip = document.getElementById('h-skipcam'); if (!chip) { chip = document.createElement('button'); chip.id = 'h-skipcam'; chip.textContent = 'SKIP ▸'; document.body.appendChild(chip); chip.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.endMissileCam(); }); }
    chip.classList.add('on'); if (!this._mcKey) { this._mcKey = (e) => { if (this.mcam && ['Escape', 'Space', 'KeyC', 'Enter'].includes(e.code)) this.endMissileCam(); }; addEventListener('keydown', this._mcKey); }
  }
  endMissileCam() { if (!this.mcam) return; this.mcam = null; this.timeScale = 1; document.body.classList.remove('cine'); document.getElementById('h-skipcam')?.classList.remove('on'); }
  missileCam(dt, me) {
    const c = this.mcam; if (!c) return; if (!me?.alive || this.map?.open) { this.endMissileCam(); return; }
    const cam = this.camera; c.t += dt; const P = this.projs.get(c.id);
    if (c.phase === 'fly') {
      if (!P) { c.phase = 'hit'; c.hold = 0; }
      else {
        c.lp.copy(P.pos); const sp = Math.hypot(P.vx, P.vy, P.vz); if (sp > 1) c.dir.set(P.vx / sp, P.vy / sp, P.vz / sp);
        const rx = -c.dir.z, rz = c.dir.x, rl = Math.hypot(rx, rz) || 1;
        tmpV.set(P.pos.x - c.dir.x * 26 + rx / rl * 6, P.pos.y - c.dir.y * 26 + 6, P.pos.z - c.dir.z * 26 + rz / rl * 6); tmpV.y = Math.max(tmpV.y, 2.2 + this.world.waveH(tmpV.x, tmpV.z, this.t));
        c.cp.lerp(tmpV, 1 - Math.exp(-dt * 5)); cam.position.copy(c.cp); cam.lookAt(P.pos.x + c.dir.x * 70, P.pos.y + c.dir.y * 70 - 1, P.pos.z + c.dir.z * 70);
        this.timeScale += (0.38 - this.timeScale) * Math.min(1, dt * 5); if (c.t > 5.5) this.endMissileCam();
      }
    }
    if (c.phase === 'hit' && this.mcam) {
      c.hold += dt; tmpV.set(c.lp.x - c.dir.x * 55, Math.max(c.lp.y + 14, 3), c.lp.z - c.dir.z * 55); c.cp.lerp(tmpV, 1 - Math.exp(-dt * 1.5)); cam.position.copy(c.cp); cam.lookAt(c.lp.x, c.lp.y + 4, c.lp.z);
      this.timeScale += ((c.hold < 1.4 ? 0.2 : 1) - this.timeScale) * Math.min(1, dt * 4); if (c.hold > 2.2) this.endMissileCam();
    }
  }
  slowMo(dur, k, force) { // cinematic slow motion: effects, particles, water and animation slow down; the authoritative sim and your controls stay real-time
    const c = this.cine; if (this.settings.cinematic === false) return; if (!force && (c.cool > 0 || c.t > 0)) return; c.t = c.dur = dur; c.k = k; c.cool = dur + 7; document.body.classList.add('cine');
  }
  cineTick(dt) { const c = this.cine; if (c.cool > 0) c.cool -= dt; if (c.t > 0) { c.t -= dt; const u = c.t / c.dur, e = Math.min(1, u * 5, (1 - u) * 6 + 0.25); this.timeScale = 1 - (1 - c.k) * Math.max(0, Math.min(1, e)); if (c.t <= 0) { this.timeScale = 1; document.body.classList.remove('cine'); } } }
  // Aim assist: if a hostile is near the crosshair (or locked) and in range, aim at its lead point — shells land where it will be.
  aimAssist(me, cam, dir, maxR, sel) {
    const W = sel && WEAPONS[sel.id]; this.oor = null; this.weak = null; if (!W || W.auto || W.kind === 'depth' || W.kind === 'drone') return null; const S = me.S, lockId = me.you?.lock; let best = null, bs = 1e9;
    for (const E of this.ents.values()) {
      if (E.dead || !E.last || E.r !== 'e' && E.id !== lockId) continue; const x = E.x ?? E.last.x, z = E.z ?? E.last.z; if (x === undefined) continue;
      const dx = x - S.x, dz = z - S.z, dist = Math.hypot(dx, dz); if (dist < 20) continue;
      if (dist > W.range * 1.02) { const c2x = x - cam.position.x, c2y = (E.def?.height || 8) * 0.35 - cam.position.y, c2z = z - cam.position.z, c2l = Math.hypot(c2x, c2y, c2z) || 1; if (Math.acos(Math.max(-1, Math.min(1, (c2x * dir.x + c2y * dir.y + c2z * dir.z) / c2l))) < 0.09) this.oor = { dist, max: W.range, name: W.name }; continue; }
      const cx = x - cam.position.x, cy = (E.def?.height || 8) * 0.35 - cam.position.y, cz = z - cam.position.z, cl = Math.hypot(cx, cy, cz) || 1;
      const ang = Math.acos(Math.max(-1, Math.min(1, (cx * dir.x + cy * dir.y + cz * dir.z) / cl))); const lim = E.id === lockId ? 0.7 : Math.max(0.07, 0.19 / Math.pow(this.scopeK || 1, 0.5)); // ~11° of the crosshair (narrower when zoomed), very wide for a locked target
      const sc = ang - (E.id === lockId ? 0.05 : 0); if (ang < lim && sc < bs) { bs = sc; best = { E, dist, x, z }; }
    }
    if (!best) return null; const { E, x, z } = best;
    const arm = E.def?.armor || 0; if (W.kind === 'gun' && W.pen < arm * 0.75) { // tell the player when the selected gun is too weak for this hull and what to use instead
      const alt = me.you.wp.map((w, i) => ({ w, d: WEAPONS[w.id], i })).filter((o) => !o.d.auto && o.d.pen >= arm && o.w.a > 0 && o.d.range >= best.dist * 0.95 && o.d.kind !== 'depth' && o.d.kind !== 'drone' && o.d.kind !== 'torpedo' && o.d.kind !== 'aircraft').sort((a, b) => b.d.dmg - a.d.dmg)[0];
      this.weak = alt ? `${(E.n || 'Target').replace('[AI] ', '')}: armor ${arm} — ${W.name} is too weak. Switch to ${alt.d.name} [${this.weaponsManual().indexOf(alt.i) + 1}]` : `${(E.n || 'Target').replace('[AI] ', '')}: armor ${arm} — ${W.name} barely scratches it. Keep distance or use missiles/torpedoes.`; } const sp = W.kind === 'gun' ? shellSpeed(W.range, G) : (W.speed || 200); let t = best.dist / sp, lx = x, lz = z; const v = E.v || 0, h = E.h || 0;
    for (let i = 0; i < 3; i++) { lx = x + Math.sin(h) * v * t; lz = z - Math.cos(h) * v * t; t = Math.hypot(lx - S.x, lz - S.z) / sp; }
    return [lx, lz, E.id];
  }
  critFx(low, f) { // red pulsing screen edge + warning text when the hull is nearly gone, so the player knows to run / repair before sinking
    if (!this._crit) { this._crit = document.createElement('div'); this._crit.id = 'h-crit'; this._critT = document.createElement('div'); this._critT.id = 'h-crittxt'; document.body.append(this._crit, this._critT); }
    this._crit.classList.toggle('on', !!low); this._critT.classList.toggle('on', !!low); if (low) this._critT.textContent = `⚠ HULL ${Math.round(f * 100)}% — TURN AWAY · REPAIR`;
  }
  onHitMe(ev, me) {
    this.myBurnT = Math.min(14, (this.myBurnT || 0) + 3 + Math.min(6, (ev.d || 0) / 20)); // who hit me, and from where
    this.combatT = this.t;
    const A = ev.a && this.ents.get(ev.a), lf = ev.a && this.lastFire.get(ev.a); const pos = A?.last ? { x: A.last.x, z: A.last.z } : lf && this.t - lf.t < 12 ? lf : null;
    { const px = pos ? pos.x : ev.x, pz = pos ? pos.z : ev.z; if (me.S && Number.isFinite(px)) this.threat.flash(Math.atan2(px - me.S.x, -(pz - me.S.z)), ev.d); } // red edge wedge: toward the attacker, or toward the struck side of the hull when the shooter is unseen
    if (!pos || !me.S) { const rl = ((Math.atan2(ev.x - me.S.x, -(ev.z - me.S.z)) - me.S.hdg) * 180 / Math.PI % 360 + 540) % 360 - 180; this.threat.say(`HIT ON ${Math.abs(rl) < 45 ? 'BOW' : Math.abs(rl) > 135 ? 'STERN' : rl < 0 ? 'PORT' : 'STARBOARD'} — shooter unseen, check radar / sonar`, 4); return; }
    const d = Math.hypot(pos.x - me.S.x, pos.z - me.S.z), b = bearingOf(pos.x - me.S.x, pos.z - me.S.z), nm = A?.n || 'enemy';
    { const rel = ((b - me.S.hdg * 180 / Math.PI) % 360 + 540) % 360 - 180; Callouts.say(Math.abs(rel) < 45 ? 'atk_front' : Math.abs(rel) > 135 ? 'atk_aft' : rel < 0 ? 'atk_port' : 'atk_starboard'); }
    this.threat.pulse('a' + ev.a, pos.x, pos.z, nm.toUpperCase().slice(0, 12), 9); this.threat.say(`HIT FROM ${String(b).padStart(3, '0')}° ${compass(b)} · ${nm} · ${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}`);
  }
  updateHud(dt, info) {
    const me = this.me; if (!me.you || this.hudHidden) return; const S = this.hudState(); this.hudT -= dt; this.radarT -= dt; this.miniT -= dt;
    if (this.hudT <= 0) { this.hudT = 0.1; this.hud.update(S); document.querySelectorAll('#touch .tb[data-n=fire]').forEach((b) => b.classList.toggle('oor', !!this.oor));
      if (this.oor && this.t - (this._oorT || -9) > 4) { this._oorT = this.t; this.threat.say(`OUT OF RANGE · ${Math.round(this.oor.dist)} m (${this.oor.name} max ${this.oor.max} m)`, 2.2); } else if (this.weak && this.t - (this._weakT || -99) > 12) { this._weakT = this.t; this.threat.say(this.weak, 4.5); } const hl = this.hud.root.querySelector('#h-dmg'); hl.style.boxShadow = `inset 0 0 ${120 + this.dmgFlash * 80}px rgba(255,0,0,${(this.dmgFlash * 0.55 + (me.alive && me.you.hp / me.you.mhp < 0.25 ? 0.25 + 0.15 * Math.sin(this.t * 6) : 0)).toFixed(2)})`;
      const cr = this.hud.q('#h-cross'); cr.style.transform = this.hitMark > 0 ? 'scale(1.35)' : ''; this.hitMark = Math.max(0, (this.hitMark || 0) - 0.1);
      const dth = this.hud.q('#h-death'); dth.classList.toggle('hidden', me.alive); if (!me.alive) { const rb = this.hud.q('#h-respawn'); rb.disabled = me.rsp > 0; rb.textContent = me.rsp > 0 ? `RESPAWN IN ${me.rsp}` : 'RESPAWN'; this.onEvent({ k: 'dead' }); }
      const al = this.hud.q('#h-alert'); const low = me.alive && me.you.hp / me.you.mhp < 0.25; this.critFx(low, me.you.hp / me.you.mhp); const ic = me.you.ic || 0; al.classList.toggle('hidden', !low && !me.you.fire && ic < 0.25); al.textContent = me.you.fire ? '🔥 FIRE ON BOARD' : low ? 'HULL CRITICAL' : `❄ HULL ICING ${Math.round(ic * 100)}% — seek harbour`; if (low && this.t > this.lowHpBeep) { this.lowHpBeep = this.t + 1.6; Audio.sfx('alarm'); }
      const v = Voice.stats(); const led = this.hud.q('#v-led'); if (led) { led.className = 'led' + (Voice.ptt ? ' r' : Voice.enabled ? ' g' : ''); this.hud.q('#v-state').textContent = Voice.enabled ? (Voice.micOk ? 'VOICE ON' : 'LISTEN ONLY') : 'VOICE OFF'; this.hud.q('#v-peers').textContent = `${v.connected}/${v.peers}`; this.hud.q('#v-ch').textContent = Voice.chName(); this.hud.q('#v-talk').textContent = [...Voice.talking.values()].map((x) => '🔊 ' + x.name).join(' · ') || (Voice.ptt ? '🎤 TRANSMITTING' : '—'); this.hud.q('#ptt').classList.toggle('on', Voice.ptt); }
    }
    if (this.radarT <= 0) { this.radarT = 1 / 20; this.hud.drawRadar(S, this.t); }
    if (this.map.open) this.map.draw(S, this.t);
  }
}
