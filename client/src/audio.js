// Fully procedural WebAudio sound design (no asset downloads): engines, ocean, wind, rain, weapons, explosions,
// sonar, radar, alarms, radio squelch and generative background music. Positional via HRTF panners.
import { SAMPLE_URLS, SAMPLE_MAP } from './samples.js';
import SAIL from './music/sail.mp3?inline'; import BATTLE from './music/battle.mp3?inline';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const Audio = {
  ctx: null, vol: { master: 0.8, sfx: 0.9, music: 0.45 }, noise: {}, buf: {}, amb: null, started: false,
  init() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    // keep the context alive: Android/iOS can suspend or 'interrupt' it (audio-focus loss, screen recorder, call, app switch) and it stays silent until resumed
    const wake = () => { if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume?.().catch?.(() => {}); };
    c.onstatechange = () => { this.lastState = c.state; wake(); };
    for (const ev of ['pointerdown', 'touchstart', 'keydown']) addEventListener(ev, wake, { passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); }); this.wakeTimer = setInterval(() => { wake(); this.unduck(); const c2 = this.ctx; if (!c2 || c2.state !== 'running' || document.hidden) { this._ct = -1; return; } if (this._ct === c2.currentTime) { this._frozen = (this._frozen || 0) + 1; if (this._frozen >= 2) { this._frozen = 0; c2.suspend().then(() => c2.resume()).catch(() => {}); } } else this._frozen = 0; this._ct = c2.currentTime; }, 1500);
    this.master = c.createGain(); { const lim = c.createDynamicsCompressor(); lim.threshold.value = -8; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.15; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 110; hp.Q.value = 0.6; this.master.connect(hp); hp.connect(lim); lim.connect(c.destination); } // 110 Hz high-pass: phone speakers can't reproduce deep bass, they just buzz (the 'disturbance' in the screen recording was a 55/110/166 Hz engine hum = 70% of all energy) // limiter: recordings clipped at 0 dBFS
    this.sfxG = c.createGain(); this.sfxG.connect(this.master); this.voxG = c.createGain(); this.voxG.connect(c.destination); /* voice bypasses the -8 dB master limiter so loud explosions can't pump or smear the officer's lines */
    this.musG = c.createGain(); this.musG.connect(this.master); this.genG = c.createGain(); this.genG.connect(this.musG);   // genG = generative ambient music (ducked under the film themes)
    this.voiceG = c.createGain(); this.voiceG.connect(this.master);
    const comp = c.createDynamicsCompressor(); comp.connect(this.sfxG); this.bus = comp;
    for (const type of ['white', 'brown', 'pink']) {
      const len = c.sampleRate * 3, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
      let last = 0, b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; if (type === 'white') d[i] = w; else if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18; } }
      this.noise[type] = buf;
    }
    this.setVolumes(); this.startAmbient(); this.loadSamples(); import('./callouts.js').then((m) => m.Callouts.load());
  },
  async loadSamples() { // decode in the background; until a sample is ready the procedural sound plays
    for (const [k, url] of Object.entries(SAMPLE_URLS)) {
      try { const ab = await (await fetch(url)).arrayBuffer(); this.buf[k] = await this.ctx.decodeAudioData(ab); if (k === 'ocean' || k === 'wind') this.startLoop(k); } catch (e) { /* keep synth fallback */ }
    }
  },
  startLoop(k) { // looped ambience layers driven by updateAmbient
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(); s.buffer = this.buf[k]; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(this.sfxG); s.start(0, Math.random() * 5); this.amb && (this.amb['s_' + k] = g);
  },
  play(name, pos, vol = 1, rate) { // returns true if a decoded sample was played
    const m = SAMPLE_MAP[name], b = m && this.buf[m[0]]; if (!b) return false;
    const c = this.ctx, s = c.createBufferSource(), g = this.out(pos, m[1] * vol); s.buffer = b; s.playbackRate.value = rate || (0.94 + Math.random() * 0.12); s.connect(g); s.start(); return true;
  },
  setVolumes(v) { if (v) Object.assign(this.vol, v); this.refreshThemes?.(); if (!this.ctx) return; this.master.gain.value = this.vol.master; this.sfxG.gain.value = this.vol.sfx; this.musG.gain.value = this.vol.music; },
  src(type = 'white', loop = true) { const s = this.ctx.createBufferSource(); s.buffer = this.noise[type]; s.loop = loop; return s; },
  startAmbient() {
    const c = this.ctx; const mk = (type, ftype, f, q = 0.7) => { const s = this.src(type), fl = c.createBiquadFilter(), g = c.createGain(); fl.type = ftype; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.sfxG); s.start(); return { g, fl }; };
    const ocean = mk('brown', 'lowpass', 500), wind = mk('pink', 'bandpass', 600, 0.5), rain = mk('pink', 'bandpass', 2600, 0.35), engine = mk('brown', 'bandpass', 260, 0.7);
    const o1 = c.createOscillator(), o2 = c.createOscillator(), og = c.createGain(); o1.type = 'triangle'; o2.type = 'sine'; og.gain.value = 0; const ofl = c.createBiquadFilter(); ofl.type = 'lowpass'; ofl.frequency.value = 200;
    o1.connect(ofl); o2.connect(ofl); ofl.connect(og); og.connect(this.sfxG); o1.start(); o2.start();
    const alarm = c.createOscillator(), ag = c.createGain(); alarm.type = 'square'; alarm.frequency.value = 520; ag.gain.value = 0; alarm.connect(ag); ag.connect(this.sfxG); alarm.start();
    this.amb = { ocean, wind, rain, engine, o1, o2, og, alarm, ag };
    this.startMusic();
  },
  // per-frame ambient update: s = { speedFrac, wind(0..1), rain(0..1), sea(0..1), underwater, lowHp }
  updateAmbient(s) {
    if (!this.amb) return; const c = this.ctx, t = c.currentTime, A = this.amb, k = 0.15;
    const uw = s.underwater ? 0.35 : 1;
    A.ocean.g.gain.setTargetAtTime((0.10 + 0.22 * s.sea) * (s.underwater ? 0.7 : 1), t, k); A.ocean.fl.frequency.setTargetAtTime(s.underwater ? 180 : 420 + 500 * s.sea, t, k);
    const bz = s.bliz || 0; A.wind.g.gain.setTargetAtTime(0.05 + 0.2 * s.wind + 0.22 * bz, t, k); A.wind.fl.frequency.setTargetAtTime(300 + 900 * s.wind + 700 * bz + 120 * Math.sin(t * 0.7) + 220 * bz * Math.sin(t * 2.3), t, 0.3);
    A.rain.g.gain.setTargetAtTime(s.rain * 0.035 * uw, t, k); // rain was masking everything: ~1/3 of the old level
    if (A.s_ocean) A.s_ocean.gain.setTargetAtTime((0.10 + 0.30 * s.sea) * (s.underwater ? 0.4 : 1), t, k);
    if (A.s_wind) A.s_wind.gain.setTargetAtTime((0.03 + 0.22 * s.wind + 0.25 * bz) * uw, t, k);
    const sf = Math.abs(s.speedFrac); A.engine.g.gain.setTargetAtTime(0.07 + 0.16 * sf, t, k); A.engine.fl.frequency.setTargetAtTime(220 + 320 * sf, t, k);
    const base = Math.max(75, s.engineBase || 40); A.o1.frequency.setTargetAtTime(base * (1 + sf * 1.6), t, 0.2); A.o2.frequency.setTargetAtTime(base * 0.5 * (1 + sf * 1.6), t, 0.2); A.og.gain.setTargetAtTime(0.008 + 0.018 * sf, t, k);
    A.ag.gain.setTargetAtTime(s.lowHp ? 0.04 : 0, t, 0.05); if (s.lowHp) A.alarm.frequency.setValueAtTime(Math.floor(t * 2.5) % 2 ? 520 : 390, t);
  },
  listener(p, fwd) { // camera position/orientation
    if (!this.ctx) return; const L = this.ctx.listener;
    if (L.positionX) { L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z; L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fwd.x, fwd.y, fwd.z, 0, 1, 0); }
  },
  out(pos, vol = 1, delay = 0) { // returns node to connect source to
    const c = this.ctx, g = c.createGain(); g.gain.value = vol; let dest = this.bus;
    if (pos) { const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 80; p.rolloffFactor = 1.1; p.maxDistance = 6000; if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y ?? 5; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y ?? 5, pos.z); g.connect(p); p.connect(this.bus); } else g.connect(dest);
    return g;
  },
  burst(type, ftype, f0, f1, dur, vol, pos, q = 0.7, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, s = this.src(type, false), fl = c.createBiquadFilter(), g = this.out(pos, 1);
    fl.type = ftype; fl.Q.value = q; fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const e = c.createGain(); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(vol, t + 0.008); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(e); e.connect(g); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  },
  tone(type, f0, f1, dur, vol, pos, delay = 0) {
    const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), e = c.createGain(), g = this.out(pos, 1);
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(15, f1), t + dur);
    e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(vol, t + 0.01); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e); e.connect(g); o.start(t); o.stop(t + dur + 0.05);
  },
  streak(n = 2) { if (!this.ctx) return; const base = 392 * Math.pow(1.0595, Math.min(n, 10) - 2); [0, 4, 7, 12].forEach((st, i) => this.tone('square', base * Math.pow(1.0595, st), base * Math.pow(1.0595, st) * 1.01, 0.22, 0.12, null, i * 0.07)); },
  win() { if (!this.ctx) return; [0, 4, 7, 12, 16, 19, 24].forEach((st, i) => this.tone('triangle', 262 * Math.pow(1.0595, st), 262 * Math.pow(1.0595, st) * 1.005, 0.5, 0.16, null, i * 0.11)); this.tone('sawtooth', 131, 131, 1.4, 0.07, null, 0.7); },
  sfx(name, pos, scale = 1, dist = 0) {
    if (!this.ctx || this.ctx.state === 'suspended') return;
    if (name === 'expl' || name === 'missile' || name === 'torpedo' || name === 'cannon') this.dip();
    const d = (name === 'thunder' || name === 'expl' || name === 'calve') ? Math.min(dist / 343, 5) : 0;
    if (SAMPLE_MAP[name] && this.play(name, pos, name === 'expl' ? 0.6 + 0.5 * Math.min(scale, 2) : name === 'horn' ? Math.min(1.3, 0.8 + 0.2 * scale) : 1, name === 'horn' ? Math.max(0.7, Math.min(1.3, 1.25 - 0.25 * scale)) : undefined)) return; // big hulls sound deeper
    switch (name) {
      case 'mg': this.burst('white', 'bandpass', 2600, 1800, 0.07, 0.35, pos, 1.2); break;
      case 'gun': this.burst('white', 'lowpass', 2200, 200, 0.5, 0.9, pos); this.tone('sine', 120, 40, 0.35, 0.8, pos); break;
      case 'big': this.burst('white', 'lowpass', 1800, 90, 1.1, 1.3, pos); this.tone('sine', 80, 28, 0.9, 1.1, pos); this.burst('brown', 'lowpass', 300, 60, 2.2, 0.7, pos, 0.7, 0.1); break;
      case 'missile': this.burst('white', 'highpass', 500, 4500, 1.4, 0.55, pos, 0.7); this.tone('sawtooth', 90, 300, 1.2, 0.18, pos); break;
      case 'torpedo': this.tone('sine', 90, 35, 0.7, 0.9, pos); this.burst('white', 'bandpass', 900, 300, 0.7, 0.4, pos); break;
      case 'depth': this.tone('sine', 70, 30, 0.5, 0.9, pos); break;
      case 'ciws': for (let i = 0; i < 12; i++) this.burst('white', 'bandpass', 3000, 2200, 0.03, 0.3, pos, 1.5, i * 0.045); break;
      case 'jet': this.burst('white', 'bandpass', 600, 2200, 2.2, 0.5, pos, 0.8); break;
      case 'drone': this.tone('sawtooth', 140, 190, 0.7, 0.14, pos); break;
      case 'expl': { const v = 0.6 + 0.7 * scale; this.burst('white', 'lowpass', 1500, 80, 0.8 + scale * 0.8, v, pos, 0.7, d); this.tone('sine', 55, 22, 0.9 + scale * 0.5, v, pos, d); break; }
      case 'splash': this.burst('white', 'bandpass', 1400, 500, 0.35, 0.3 * scale, pos, 0.8); break;
      case 'hit': this.tone('sine', 900, 500, 0.25, 0.5, pos); this.tone('triangle', 1400, 700, 0.18, 0.3, pos); this.burst('white', 'bandpass', 2500, 900, 0.12, 0.5, pos); break;
      case 'thunder': this.burst('brown', 'lowpass', 400, 60, 3.8, 1.6, pos, 0.7, d); this.burst('white', 'lowpass', 900, 100, 1.2, 0.8, pos, 0.7, d); break;
      case 'ping': this.tone('sine', 1250, 1180, 1.6, 0.35, pos); this.tone('sine', 1250, 1180, 1.6, 0.12, pos, 0.28); break;
      case 'radar': this.tone('sine', 880, 880, 0.08, 0.15); this.tone('sine', 1320, 1320, 0.08, 0.15, null, 0.12); break;
      case 'alarm': this.tone('square', 520, 520, 0.2, 0.2); this.tone('square', 390, 390, 0.2, 0.2, null, 0.22); break;
      case 'sink': this.tone('sawtooth', 160, 25, 3.2, 0.5, pos); this.burst('brown', 'lowpass', 600, 50, 3.4, 0.7, pos); break;
      case 'squelch': this.burst('white', 'bandpass', 2200, 1600, 0.14, 0.35); this.tone('sine', 1400, 1100, 0.05, 0.12); break;
      case 'ui': this.tone('sine', 700, 900, 0.07, 0.12); break;
      case 'lock': this.tone('square', 1000, 1000, 0.06, 0.12); this.tone('square', 1500, 1500, 0.06, 0.12, null, 0.09); break;
      case 'horn': this.horn(pos, scale); break;
      case 'creak': this.burst('brown', 'bandpass', 190, 80, 1.7, 0.55 * scale, pos, 9); this.tone('sawtooth', 58, 41, 1.5, 0.07 * scale, pos); break;
      case 'gull': { const f0 = 1500 + Math.random() * 500, n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) setTimeout(() => { this.tone('sawtooth', f0 * 1.25, f0 * 0.8, 0.22, 0.05 * scale, pos); this.tone('sine', f0 * 2.5, f0 * 1.6, 0.18, 0.025 * scale, pos); }, i * 230); break; }
      case 'creak': this.burst('brown', 'bandpass', 220 + Math.random() * 140, 60, 1.6, 0.35 * scale, pos, 6); this.tone('sawtooth', 95 + Math.random() * 40, 60, 1.4, 0.06 * scale, pos); break;
      case 'groan': this.burst('brown', 'bandpass', 150, 38, 3.4, 0.9, pos, 10); this.tone('sawtooth', 74, 21, 3.2, 0.22, pos); this.burst('white', 'bandpass', 1800, 500, 0.5, 0.35, pos, 6, 0.9); break;
      case 'bell': this.tone('sine', 523, 519, 2.8, 0.32, pos); this.tone('sine', 1046, 1034, 2.0, 0.1, pos); this.tone('sine', 1570, 1550, 1.2, 0.05, pos); break;
      case 'rogue': this.burst('brown', 'lowpass', 260, 35, 5, 1.3, null); this.tone('sine', 48, 24, 4.5, 0.8, null); break;
      case 'crack': this.burst('white', 'bandpass', 3200, 700, 0.3, 0.8, pos, 2); this.tone('sine', 220, 60, 0.35, 0.5, pos); break;
      case 'calve': this.burst('brown', 'lowpass', 380, 40, 4.5, 1.5, pos, 0.7, d); this.burst('white', 'bandpass', 2600, 500, 0.5, 0.7, pos, 2, d); this.tone('sine', 62, 24, 2.5, 0.9, pos, d); break;
      case 'heal': this.tone('sine', 880, 1320, 0.35, 0.08, pos); this.tone('sine', 1320, 1760, 0.3, 0.06, pos, 0.12); break;
      case 'coin': this.tone('triangle', 1200, 1800, 0.12, 0.2); this.tone('triangle', 1800, 2400, 0.16, 0.2, null, 0.09); break;
    }
  },
  // ship horn: two detuned saws through a lowpass, breathy attack. scale = hull length / 100 (bigger = deeper)
  horn(pos, scale = 1) {
    const c = this.ctx, t = c.currentTime, f = clamp(150 / Math.max(0.6, Math.min(3, scale)), 52, 190), g = this.out(pos, 1), fl = c.createBiquadFilter(), e = c.createGain();
    fl.type = 'lowpass'; fl.frequency.value = 650; e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(0.5, t + 0.09); e.gain.setValueAtTime(0.5, t + 1.3); e.gain.exponentialRampToValueAtTime(0.0001, t + 1.9);
    for (const m of [1, 1.26, 2.01]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f * m; o.detune.value = (Math.random() - 0.5) * 8; const og = c.createGain(); og.gain.value = m > 2 ? 0.1 : 0.4; o.connect(og); og.connect(fl); o.start(t); o.stop(t + 2); }
    fl.connect(e); e.connect(g); this.burst('white', 'bandpass', 900, 700, 0.3, 0.12, pos, 1);
  },
  // ---- film themes: SAIL plays once when the ship leaves port, BATTLE loops while fighting (generative music ducks underneath)
  th: { sail: { url: SAIL, loop: false, vol: 0.85, fade: 2.5 }, battle: { url: BATTLE, loop: true, vol: 1.7, fade: 1.2 } },
  // Themes are plain <audio> elements, deliberately NOT routed through the Web Audio graph: a recording from an Android phone went
  // completely silent (digital zero, effects included) the moment the first theme ended, which points at MediaElementSource routing.
  themeEl(name) {
    const T = this.th[name]; if (T.el) return T.el;
    const el = document.createElement('audio'); el.src = T.url; el.loop = T.loop; el.preload = 'auto'; el.volume = 0; el.setAttribute('playsinline', ''); T.vcur = 0;
    el.addEventListener('ended', () => { T.on = false; T.want = false; this.duck(); }); T.el = el; return el;
  },
  themeVol(name) { return Math.min(1, ({ sail: 0.75, battle: 0.9 }[name] || 0.75) * this.vol.music * this.vol.master); },
  voiceDuck(secs) { // lower music + effects while a bridge-officer line plays. Restore is scheduled on the AUDIO clock (timers get frozen when the app is backgrounded, which used to leave the game muted) and re-checked by the watchdog.
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, end = t + secs + 0.15, sfx = Number.isFinite(this.vol.sfx) ? this.vol.sfx : 0.9;
    this.duckUntil = end; this.ducked = true;
    for (const n of ['sail', 'battle']) { const T = this.th[n]; if (T.on && T.el) { try { T.el.volume = this.themeVol(n) * 0.3; } catch { /* ignore */ } } }
    this.sfxG.gain.cancelScheduledValues(t); this.sfxG.gain.setTargetAtTime(sfx * 0.35, t, 0.05); this.sfxG.gain.setTargetAtTime(sfx, end, 0.25);
    this.genG.gain.cancelScheduledValues(t); this.genG.gain.setTargetAtTime(0.05, t, 0.1); this.genG.gain.setTargetAtTime((this.th.sail.on || this.th.battle.on) ? 0.1 : 1, end, 0.6);
  },
  unduck() { // watchdog: called every second; guarantees nothing stays ducked/muted after the line is over
    if (!this.ctx || !this.ducked || this.ctx.currentTime < (this.duckUntil || 0) + 0.3) return; this.ducked = false;
    const sfx = Number.isFinite(this.vol.sfx) ? this.vol.sfx : 0.9; this.sfxG.gain.cancelScheduledValues(this.ctx.currentTime); this.sfxG.gain.setTargetAtTime(sfx, this.ctx.currentTime, 0.1); this.duck(); this.refreshThemes();
  },
  dip() { for (const n of ['sail', 'battle']) { const T = this.th[n]; if (T.on && T.el && !T.ramp?.active) T.el.volume = this.themeVol(n) * 0.5; } clearTimeout(this._dipT); this._dipT = setTimeout(() => this.refreshThemes(), 650); }, // music ducks under big bangs so effects stay audible
  themeRamp(name, to, secs, done) { // JS volume ramp (element.volume)
    const T = this.th[name]; clearInterval(T.ramp); const from = T.vcur ?? 0, t0 = performance.now();
    T.ramp = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / (secs * 1000)); T.vcur = from + (to - from) * k; try { T.el.volume = Math.max(0, Math.min(1, T.vcur)); } catch (e) { /* ignore */ } if (k >= 1) { clearInterval(T.ramp); done && done(); } }, 60);
  },
  startTheme(name) {
    const T = this.th[name]; if (T.on || T.failed) return; T.want = true; const el = this.themeEl(name); clearTimeout(T.stopT);
    if (!T.loop && el.ended) el.currentTime = 0; const pr = el.play(); if (pr && pr.catch) pr.catch(() => { T.on = false; }); T.on = true; this.themeRamp(name, this.themeVol(name), T.fade); this.duck();
  },
  stopTheme(name, fade = 1.5) {
    const T = this.th[name]; T.want = false; if (!T.on || !T.el) return; T.on = false;
    this.themeRamp(name, 0, fade, () => { if (!T.on) { T.el.pause(); if (!T.loop) T.el.currentTime = 0; } this.duck(); });
  },
  refreshThemes() { for (const n of ['sail', 'battle']) { const T = this.th[n]; if (T.on && T.el) T.el.volume = this.themeVol(n); } },
  duck() { if (this.ctx) this.genG.gain.setTargetAtTime((this.th.sail.on || this.th.battle.on) ? 0.1 : 1, this.ctx.currentTime, 1.2); },
  // ---- synthesised crew reactions (formant voices, not recordings): panicked screams, rifle shots, monster roar
  scream(pos, n = 3, vol = 1) {
    const c = this.ctx; if (!c || c.state === 'suspended') return;
    for (let i = 0; i < n; i++) {
      const t0 = c.currentTime + 0.05 + Math.random() * 0.45 + i * 0.12, dur = 0.8 + Math.random() * 0.9, f0 = 300 + Math.random() * 360, dest = this.out(pos, vol * 0.5);
      const o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), env = c.createGain(); o.type = 'sawtooth'; lfo.frequency.value = 5.5 + Math.random() * 2; lg.gain.value = f0 * 0.035; lfo.connect(lg); lg.connect(o.frequency);
      o.frequency.setValueAtTime(f0, t0); o.frequency.linearRampToValueAtTime(f0 * (1.7 + Math.random() * 0.5), t0 + dur * 0.35); o.frequency.linearRampToValueAtTime(f0 * 1.25, t0 + dur);
      env.gain.setValueAtTime(0.0001, t0); env.gain.linearRampToValueAtTime(0.9, t0 + 0.05); env.gain.linearRampToValueAtTime(0.6, t0 + dur * 0.6); env.gain.linearRampToValueAtTime(0.0001, t0 + dur);
      for (const [f1, f2, q, gn] of [[760, 920, 7, 1], [1250, 1750, 9, 0.55], [2900, 3100, 10, 0.2]]) { const bp = c.createBiquadFilter(), bg = c.createGain(); bp.type = 'bandpass'; bp.Q.value = q; bp.frequency.setValueAtTime(f1, t0); bp.frequency.linearRampToValueAtTime(f2, t0 + dur * 0.4); bg.gain.value = gn; o.connect(bp); bp.connect(bg); bg.connect(env); }
      const nz = this.src('white', false), hp = c.createBiquadFilter(), ng = c.createGain(); hp.type = 'highpass'; hp.frequency.value = 2200; ng.gain.value = 0.18; nz.connect(hp); hp.connect(ng); ng.connect(env); env.connect(dest);
      o.start(t0); lfo.start(t0); nz.start(t0, Math.random() * 2); o.stop(t0 + dur + 0.05); lfo.stop(t0 + dur + 0.05); nz.stop(t0 + dur + 0.05);
    }
  },
  rifle(pos, vol = 1) { this.burst('white', 'bandpass', 3400, 900, 0.1, 0.45 * vol, pos, 0.8); this.tone('sine', 170, 55, 0.14, 0.4 * vol, pos); },
  roar(pos, vol = 1) {
    const c = this.ctx; if (!c || c.state === 'suspended') return; const t0 = c.currentTime + 0.02, dur = 2.4, dest = this.out(pos, 0.9 * vol), env = c.createGain();
    const sh = c.createWaveShaper(), curve = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; curve[i] = Math.tanh(x * 3.2); } sh.curve = curve;
    const trem = c.createOscillator(), tg = c.createGain(); trem.frequency.value = 13; tg.gain.value = 0.35; trem.connect(tg); tg.connect(env.gain);
    env.gain.setValueAtTime(0.0001, t0); env.gain.linearRampToValueAtTime(0.7, t0 + 0.35); env.gain.linearRampToValueAtTime(0.55, t0 + 1.4); env.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    for (const [f, d] of [[84, 0], [126, 7], [57, -5]]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.detune.value = d; o.frequency.setValueAtTime(f, t0); o.frequency.linearRampToValueAtTime(f * 1.35, t0 + 0.5); o.frequency.exponentialRampToValueAtTime(f * 0.55, t0 + dur); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.4; bp.frequency.setValueAtTime(280, t0); bp.frequency.linearRampToValueAtTime(760, t0 + 0.6); bp.frequency.linearRampToValueAtTime(240, t0 + dur); o.connect(bp); bp.connect(sh); o.start(t0); o.stop(t0 + dur + 0.05); }
    const nz = this.src('brown', false), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; nz.connect(lp); lp.connect(sh); sh.connect(env); env.connect(dest); trem.start(t0); trem.stop(t0 + dur + 0.05); nz.start(t0, Math.random() * 2); nz.stop(t0 + dur);
  },
  // generative military ambient music: dark pad chords + low pulse + sparse brass-like stabs
  startMusic() {
    const c = this.ctx; const roots = [55, 49, 58.27, 65.41]; let bar = 0;
    const play = () => {
      if (!this.ctx) return; const t = c.currentTime + 0.05, r = roots[bar++ % 4];
      for (const [m, g] of [[1, 0.5], [1.5, 0.3], [2.4, 0.2], [3, 0.12]]) {
        const o = c.createOscillator(), e = c.createGain(), fl = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = r * m; o.detune.value = (Math.random() - 0.5) * 12;
        fl.type = 'lowpass'; fl.frequency.setValueAtTime(300, t); fl.frequency.linearRampToValueAtTime(900, t + 4); fl.frequency.linearRampToValueAtTime(250, t + 8);
        e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.05 * g, t + 3); e.gain.linearRampToValueAtTime(0, t + 8.2); o.connect(fl); fl.connect(e); e.connect(this.genG); o.start(t); o.stop(t + 8.3);
      }
      for (let i = 0; i < 8; i++) { // war-drum pulse
        const tt = t + i * 1; const s = this.src('brown', false), fl = c.createBiquadFilter(), e = c.createGain(); fl.type = 'lowpass'; fl.frequency.value = 160; e.gain.setValueAtTime(i % 4 === 0 ? 0.5 : 0.18, tt); e.gain.exponentialRampToValueAtTime(0.001, tt + 0.45); s.connect(fl); fl.connect(e); e.connect(this.genG); s.start(tt, Math.random()); s.stop(tt + 0.5);
      }
      if (bar % 2 === 0) { const o = c.createOscillator(), e = c.createGain(); o.type = 'triangle'; o.frequency.value = r * 4 * (bar % 4 ? 1.5 : 1.2); e.gain.setValueAtTime(0, t + 4); e.gain.linearRampToValueAtTime(0.05, t + 4.4); e.gain.linearRampToValueAtTime(0, t + 6.5); o.connect(e); e.connect(this.genG); o.start(t + 4); o.stop(t + 6.6); }
      setTimeout(play, 7900);
    };
    play();
  },
};
