// Real WebRTC voice chat (audio mesh). Signalling is relayed by the server ONLY between peers it has validated as linked
// (proximity / alliance / fleet / private call). Audio only leaves the mic while push-to-talk is held; receivers only un-mute a peer
// while the server reports that peer talking on a channel we are allowed to hear. Nothing here is simulated.
import { Net, api, send, onMsg } from './net.js';
import { Audio } from './audio.js';

export const CHANNELS = ['prox', 'alliance', 'fleet', 'private'];
const CH_NAME = { prox: 'PROXIMITY', alliance: 'ALLIANCE', fleet: 'FLEET', private: 'PRIVATE' };

export const Voice = {
  enabled: false, micOk: false, deaf: false, ptt: false, ch: 'prox', stream: null, track: null, ice: null, peers: new Map(), talking: new Map(), known: new Map(),
  vol: 0.8, muted: new Set(JSON.parse(localStorage.getItem('wc_vmuted') || '[]')), timer: 0, listeners: [], posOf: null, myPos: null, supported: !!(navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection),
  on(fn) { this.listeners.push(fn); }, emit() { for (const f of this.listeners) f(this); },
  chName() { return CH_NAME[this.ch]; },
  async init() {
    if (this.inited) return; this.inited = true;
    try { this.ice = await api('/voice/config'); } catch { this.ice = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] }; }
    onMsg('rtc', (m) => this.onRtc(m));
    onMsg('vpeers', (m) => { if (m.r) this.proxR = m.r; this.syncPeers(m.peers || []); });
    onMsg('vstate', (m) => { this.known.set(m.name, m.from); this.setTalking(m.from, m.name, m.ch, m.talking); });
    onMsg('voiceDrop', (m) => this.closePeer(m.pid));
    onMsg('pcallReq', (m) => { this.known.set(m.name, m.from); this.emit({ ...this, incoming: { pid: m.from, name: m.name } }); });
    onMsg('pcallOk', (m) => { this.known.set(m.name, m.pid); this.ch = 'private'; this.privatePid = m.pid; this.emit(this); });
    onMsg('_close', () => this.closeAll());
  },
  async enableMic() { // must be called from a user gesture
    if (!this.supported) throw new Error('Voice chat is not supported by this browser');
    if (this.stream) return true;
    try { this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false }); }
    catch (e) { this.micOk = false; throw new Error(e.name === 'NotAllowedError' ? 'Microphone permission denied' : 'No microphone available'); }
    this.track = this.stream.getAudioTracks()[0]; this.track.enabled = false; this.micOk = true;
    for (const p of this.peers.values()) p.sender?.replaceTrack(this.track).catch(() => {});
    return true;
  },
  start() { this.enabled = true; Audio.init(); this.poll(); clearInterval(this.timer); this.timer = setInterval(() => this.poll(), 3000); this.emit(this); },
  stop() { this.enabled = false; clearInterval(this.timer); this.pttUp(); this.closeAll(); this.emit(this); },
  poll() { if (Net.open && this.enabled) send({ t: 'vpeers' }); },
  cycle() { const avail = this.available(); const i = avail.indexOf(this.ch); this.ch = avail[(i + 1) % avail.length]; this.emit(this); return this.ch; },
  available() { const a = ['prox']; if (this.hasAlliance) a.push('alliance'); if (this.hasFleet) a.push('fleet'); if (this.privatePid) a.push('private'); return a; },
  // ---------------------------------------------------------------- push to talk
  pttDown() {
    if (!this.enabled || this.ptt) return; if (!this.micOk) { this.emit({ ...this, needMic: true }); return; }
    this.ptt = true; this.track.enabled = true; send({ t: 'vstate', ch: this.ch, talking: true }); Audio.sfx?.('squelch'); this.emit(this);
  },
  pttUp() { if (!this.ptt) return; this.ptt = false; if (this.track) this.track.enabled = false; send({ t: 'vstate', ch: this.ch, talking: false }); this.emit(this); },
  setDeaf(v) { this.deaf = v; for (const p of this.peers.values()) this.applyGain(p); this.emit(this); },
  setVol(v) { this.vol = v; for (const p of this.peers.values()) this.applyGain(p); },
  mutePeer(pid, on = true) { on ? this.muted.add(pid) : this.muted.delete(pid); localStorage.setItem('wc_vmuted', JSON.stringify([...this.muted])); const p = this.peers.get(pid); if (p) this.applyGain(p); },
  callPlayer(name) { const pid = this.known.get(name); if (!pid) return false; send({ t: 'pcall', to: pid }); return true; },
  answerCall(pid, ok) { send({ t: 'pcall', to: pid, accept: ok }); },
  endCall() { if (this.privatePid) send({ t: 'pcall', to: this.privatePid, end: true }); this.privatePid = 0; if (this.ch === 'private') this.ch = 'prox'; this.emit(this); },
  // ---------------------------------------------------------------- peers
  syncPeers(list) {
    const want = new Set(); for (const p of list) { want.add(p.pid); this.known.set(p.name, p.pid); if (!this.peers.has(p.pid)) this.createPeer(p.pid, p.name, this.myPid < p.pid); else { const e = this.peers.get(p.pid); e.chs = p.chs; } }
    for (const [pid, e] of [...this.peers]) { if (!want.has(pid)) this.closePeer(pid); else if (e.state !== 'connected' && performance.now() - e.born > (e.initiator ? 7000 : 12000)) this.closePeer(pid); } // stale half-open negotiation (e.g. the other side had voice off): retry on next sync
    this.emit(this);
  },
  createPeer(pid, name, initiator) {
    if (!this.enabled || !this.supported) return;
    const pc = new RTCPeerConnection({ iceServers: this.ice.iceServers }); const e = { pid, name, pc, initiator, born: performance.now(), sender: null, gain: null, el: null, state: 'new', chs: [], pending: [], remoteSet: false };
    this.peers.set(pid, e);
    const tr = pc.addTransceiver('audio', { direction: 'sendrecv' }); e.sender = tr.sender; if (this.track) tr.sender.replaceTrack(this.track).catch(() => {});
    pc.onicecandidate = (ev) => { if (ev.candidate) send({ t: 'rtc', to: pid, data: { ice: ev.candidate } }); };
    pc.onconnectionstatechange = () => { e.state = pc.connectionState; if (['failed', 'closed'].includes(pc.connectionState)) this.closePeer(pid); this.emit(this); };
    pc.ontrack = (ev) => {
      const stream = ev.streams[0] || new MediaStream([ev.track]);
      const el = new window.Audio(); el.srcObject = stream; el.muted = true; el.play?.().catch(() => {}); e.el = el; // Chrome needs a sink element to pull remote audio into WebAudio
      if (Audio.ctx) { const src = Audio.ctx.createMediaStreamSource(stream), g = Audio.ctx.createGain(), pan = Audio.ctx.createStereoPanner?.(); g.gain.value = 0; src.connect(g); if (pan) { g.connect(pan); pan.connect(Audio.voiceG); e.pan = pan; } else g.connect(Audio.voiceG); e.gain = g; this.applyGain(e); }
    };
    if (initiator) pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => send({ t: 'rtc', to: pid, data: { sdp: pc.localDescription } })).catch(() => this.closePeer(pid));
    return e;
  },
  async onRtc(m) {
    if (!this.enabled) return; let e = this.peers.get(m.from); const d = m.data || {};
    if (!e) { if (!d.sdp) return; this.known.set(m.name, m.from); e = this.createPeer(m.from, m.name, false); if (!e) return; }
    const pc = e.pc;
    try {
      if (d.sdp) {
        await pc.setRemoteDescription(d.sdp); e.remoteSet = true; for (const c of e.pending) await pc.addIceCandidate(c).catch(() => {}); e.pending = [];
        if (d.sdp.type === 'offer') { const a = await pc.createAnswer(); await pc.setLocalDescription(a); send({ t: 'rtc', to: m.from, data: { sdp: pc.localDescription } }); }
      } else if (d.ice) { if (e.remoteSet) await pc.addIceCandidate(d.ice).catch(() => {}); else e.pending.push(d.ice); }
    } catch { this.closePeer(m.from); }
  },
  closePeer(pid) { const e = this.peers.get(pid); if (!e) return; try { e.pc.close(); } catch {} e.el?.pause?.(); try { e.gain?.disconnect(); } catch {} this.peers.delete(pid); this.talking.delete(pid); if (this.privatePid === pid) { this.privatePid = 0; if (this.ch === 'private') this.ch = 'prox'; } this.emit(this); },
  closeAll() { for (const pid of [...this.peers.keys()]) this.closePeer(pid); },
  // ---------------------------------------------------------------- receive gating
  setTalking(pid, name, ch, on) {
    if (on) this.talking.set(pid, { name, ch, t: performance.now() }); else this.talking.delete(pid);
    const e = this.peers.get(pid); if (e) { e.ch = ch; e.on = on; this.applyGain(e); } this.emit(this);
  },
  applyGain(e) {
    if (!e.gain) return; let g = e.on && !this.deaf && !this.muted.has(e.pid) ? this.vol : 0;
    if (g && e.ch === 'prox') { // distance attenuation for proximity channel (positions only from entities we legitimately detect)
      const p = this.posOf?.(e.pid), me = this.myPos; if (p && me) { const d = Math.hypot(p.x - me.x, p.z - me.z); const R = this.proxR || 900; g *= Math.max(0, 1 - d / R) ** 1.3 * 0.9 + 0.1 * (d < R ? 1 : 0); if (e.pan) e.pan.pan.value = Math.max(-1, Math.min(1, Math.sin(Math.atan2(p.x - me.x, -(p.z - me.z)) - me.h) * 0.8)); } else g *= 0.6;
    } else if (e.pan) e.pan.pan.value = 0;
    e.gain.gain.setTargetAtTime(g, Audio.ctx?.currentTime || 0, 0.03);
  },
  tick() { for (const e of this.peers.values()) if (e.on && e.ch === 'prox') this.applyGain(e); },
  stats() { let n = 0; for (const p of this.peers.values()) if (p.state === 'connected') n++; return { peers: this.peers.size, connected: n }; },
};
