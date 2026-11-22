// Bootstrap + state machine: auth -> menu -> deploy -> battle -> menu
import './style.css';
import { Net, api, setToken, connect, disconnect, send, onMsg, openDiscord, discordUrl } from './net.js';
import { Audio } from './audio.js';
import { Callouts } from './callouts.js';
import { Controls } from './controls.js';
import { Game, defaultPreset } from './game.js';
import { partyGate } from './party.js';
import { Models } from './models.js';
import { UI } from './ui.js';
import { Voice } from './voice.js';
import { Tutorial } from './tutorial.js';
import { HudCfg } from './hudcfg.js';
import { MISSIONS } from '../../shared/data.js';

const settings = Object.assign({ preset: (JSON.parse(localStorage.getItem('wc_settings') || '{}').preset || (matchMedia('(pointer:coarse)').matches ? defaultPreset() : 'ultra')), autoQuality: true, showFps: false, fov: 65, shake: 1, sens: 1, invertY: false, voiceVol: 0.8 }, JSON.parse(localStorage.getItem('wc_settings') || '{}'));
const saveSettings = () => localStorage.setItem('wc_settings', JSON.stringify(settings));
const ld = (p, m) => { document.getElementById('ldbar').style.width = p + '%'; document.getElementById('ldmsg').textContent = m; };
let game, controls, ui, chatOpen = false, inBattle = false, me = null, deploying = false;
const q = (s) => document.querySelector(s);

function chatSend(text) {
  text = text.trim(); if (!text) return; let m;
  if ((m = text.match(/^\/a\s+(.+)/i))) return send({ t: 'chat', ch: 'alliance', text: m[1] });
  if ((m = text.match(/^\/f\s+(.+)/i))) return send({ t: 'chat', ch: 'fleet', text: m[1] });
  if ((m = text.match(/^\/call\s+(\S+)/i))) return ui.toast(Voice.callPlayer(m[1]) ? 'Calling ' + m[1] + '…' : 'Unknown player (they must have spoken or sent a message nearby)', Voice.known.has(m[1]) ? '' : 'bad');
  if (/^\/discord/i.test(text)) return ui.toast(openDiscord() ? 'Opening Discord voice…' : 'No Discord link set — add one in Settings', discordUrl() ? '' : 'bad');
  if (/^\/endcall/i.test(text)) return Voice.endCall();
  if ((m = text.match(/^\/mute\s+(\S+)/i))) { const pid = Voice.known.get(m[1]); if (pid) { Voice.mutePeer(pid, true); ui.toast('Muted ' + m[1]); } else ui.toast('Unknown player', 'bad'); return; }
  if ((m = text.match(/^\/unmute\s+(\S+)/i))) { const pid = Voice.known.get(m[1]); if (pid) { Voice.mutePeer(pid, false); ui.toast('Unmuted ' + m[1]); } return; }
  if ((m = text.match(/^\/block\s+(\S+)/i))) { api('/block', { username: m[1] }).then(() => ui.toast('Blocked ' + m[1])).catch((e) => ui.toast(e.message, 'bad')); return; }
  if ((m = text.match(/^\/report\s+(\S+)\s*(.*)/i))) { api('/report', { username: m[1], kind: 'voice', reason: m[2] || 'voice abuse' }).then(() => ui.toast('Report sent')).catch((e) => ui.toast(e.message, 'bad')); return; }
  if ((m = text.match(/^\/fleet\s+(\S+)/i))) { send({ t: 'fleet', code: m[1] }); Voice.hasFleet = true; return; }
  send({ t: 'chat', ch: 'global', text });
}
function openChat(on) {
  const box = q('#h-chat'); if (!box) return; chatOpen = on; box.classList.toggle('open', on); const inp = q('#h-chatin');
  if (on) { if (document.pointerLockElement) document.exitPointerLock(); inp.value = ''; inp.focus(); } else inp.blur();
}
async function voiceKey(down) {
  if (!down) return Voice.pttUp();
  if (!Voice.enabled || !Voice.micOk) { try { Audio.init(); await Voice.init(); await Voice.enableMic(); Voice.start(); ui.toast('Voice chat enabled — hold V to talk'); } catch (e) { ui.toast(e.message, 'bad'); } return; }
  Voice.pttDown();
}
function onAction(a) {
  if (!inBattle) return; const g = game;
  if (a.startsWith('weap:')) return g.pickWeapon(+a.slice(5));
  switch (a) {
    case 'cruise': return controls.setCruise();
    case 'cruiseOn': return ui.toast('⏩ AUTO SPEED ON — ship holds full ahead (brake or S to stop)', 'gold');
    case 'cruiseOff': return ui.toast('⏹ Auto speed off');
    case 'map': return g.map.open ? g.closeMap() : g.openMap();
    case 'scope': return g.markers.cycleScope();
    case 'lock': case 'lockNearest': return g.lockNearest();
    case 'sonar': return g.sonar();
    case 'horn': return g.horn();
    case 'weapNext': return g.cycleWeapon(1); case 'weapPrev': return g.cycleWeapon(-1);
    case 'chat': return openChat(true); case 'chatClose': return openChat(false);
    case 'menu': if (g.map.open) return g.closeMap(); if (document.querySelector('.modal')) return; return ui.showPause();
    case 'cam': { const nx = { chase: 'high', high: 'bridge', bridge: 'chase' }; g.camMode = nx[g.camMode] || 'chase'; g.controls.s.yawRel = 0; g.threat?.say({ chase: '👁 CHASE VIEW — behind the ship', high: '👁 TACTICAL VIEW — high behind, see around you', bridge: '👁 BRIDGE VIEW — first person' }[g.camMode], 1.6); return; }
    case 'zoomIn': g.zoom = Math.max(0.35, g.zoom * 0.92); return; case 'zoomOut': g.zoom = Math.min(2.6, g.zoom * 1.08); return;
    case 'hudPreset': { const c = HudCfg.cycle(controls); g.threat?.say('SCREEN: ' + c.preset.toUpperCase(), 1.6); return; }
    case 'hudToggle': g.hudHidden = !g.hudHidden; g.hudEl.style.display = g.hudHidden ? 'none' : ''; return;
    case 'fps': settings.showFps = !settings.showFps; saveSettings(); return;
    case 'pttDown': return voiceKey(true); case 'pttUp': return voiceKey(false);
    case 'dive+': controls.s.dive = Math.min(1, controls.s.dive + 0.25); return; case 'dive-': controls.s.dive = Math.max(0, controls.s.dive - 0.25); return;
  }
}
function bindHud() {
  const h = game.hud;
  h.q('#h-chatin').addEventListener('keydown', (e) => { if (e.key === 'Enter') { chatSend(e.target.value); openChat(false); } else if (e.key === 'Escape') openChat(false); e.stopPropagation(); });
  h.q('#h-respawn').onclick = () => { send({ t: 'respawn', spawn: h.q('#h-spawnsel').value }); };
  h.q('#h-quit').onclick = () => leave();
  h.q('#b-map').onclick = () => (game.map.open ? game.closeMap() : game.openMap());
  h.q('#b-menu').onclick = () => ui.showPause();
  h.q('#b-miss').onclick = () => missionPicker();
  h.q('#h-weap').addEventListener('pointerdown', (e) => { const w = e.target.closest('.wp'); if (!w) return; const box = h.q('#h-weap'); if (document.body.classList.contains('hud-simple') && w.classList.contains('on') && !box.classList.contains('wopen')) { box.classList.add('wopen'); return; } game.sel = +w.dataset.i; box.classList.remove('wopen'); }); // Simple HUD: tap the weapon to open the list, tap another to pick it
  h.root.addEventListener('click', (e) => { if (e.target.id === 'b-abort') send({ t: 'missionAbort' }); });
  const ptt = h.q('#ptt'); ptt.addEventListener('pointerdown', (e) => { e.preventDefault(); voiceKey(true); }); ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => ptt.addEventListener(ev, () => voiceKey(false)));
  h.q('#v-chbtn').onclick = () => { Voice.cycle(); ui.toast('Voice channel: ' + Voice.chName()); };
  h.q('#v-mic').onclick = () => voiceKey(true).then(() => Voice.pttUp());
  h.q('#v-spk').onclick = () => { Voice.setDeaf(!Voice.deaf); ui.toast(Voice.deaf ? 'Incoming voice muted' : 'Incoming voice on'); };
  h.q('#v-set').onclick = () => ui.showPause();
  h.q('#v-vol').oninput = (e) => Voice.setVol(e.target.value / 100);
  h.q('#h-walkie').classList.remove('hidden');
}
async function missionPicker() {
  const d = await api('/missions').catch(() => null); if (!d) return; if (document.pointerLockElement) document.exitPointerLock();
  ui.modal(`<h2 class="tg" style="margin:0 0 8px">MISSIONS</h2><div class="grid" style="grid-template-columns:1fr">${d.missions.map((x) => `<div class="tile ${x.locked ? 'lock' : ''} row sp"><div><b>${x.title}</b> <span class="ta">${'★'.repeat(x.diff)}</span><div class="sm dim">${x.desc}</div></div><button class="sm pri" data-m="${x.id}" ${x.locked ? 'disabled' : ''}>Start</button></div>`).join('')}</div>`, (m) => m.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => { send({ t: 'mission', id: b.dataset.m }); m.remove(); })));
}
function deploy(opts) {
  if (deploying) return; deploying = true; Audio.init(); ui.setLoading(true, 'Deploying fleet…'); localStorage.setItem('wc_fleet', opts.fleet || '');
  send({ t: 'fleet', code: opts.fleet || '' }); Voice.hasFleet = !!opts.fleet; setTimeout(() => send({ t: 'join', spawn: opts.spawn, room: opts.room, mission: opts.mission }), 60);
  setTimeout(() => { if (deploying && !inBattle) { deploying = false; ui.setLoading(false); ui.toast('Deployment timed out', 'bad'); } }, 9000);
}
function leave() { send({ t: 'leave' }); }
function fillSpawns(level) { const s = q('#h-spawnsel'); if (!s || s.dataset.lv == level) return; s.dataset.lv = level; const sp = [['spawn', 'Starter Bay', 1], ['port', 'Port Haven', 5], ['drydock', 'Drydock Island', 5], ['fort', 'Fort Anchor', 8]]; s.innerHTML = sp.filter((x) => level >= x[2]).map((x) => `<option value="${x[0]}">${x[1]}</option>`).join(''); }

async function main() {
  ld(10, 'Starting audio & controls…');
  controls = new Controls(document.getElementById('gl'), { onAction, isPlaying: () => inBattle && !document.querySelector('.modal'), isChatOpen: () => chatOpen, isMapOpen: () => game?.map.open });
  controls.s.sens = settings.sens; controls.s.invertY = settings.invertY;
  ld(35, 'Building the ocean…');
  Models.enabled = settings.glb !== false; ld(35, 'Loading ship models…'); await Models.load(); window.__Models = Models;
  game = new Game(document.getElementById('gl'), document.getElementById('app'), controls, settings);
  HudCfg.boot(controls); controls.buildTouch(); controls.showTouch(false); // after Game: it rebuilds #app's contents
  ui = new UI({ game, controls, settings, saveSettings, onLoggedIn: () => { connect(); }, onLogout: () => { disconnect(); setToken(''); Voice.stop(); ui.showAuth(); }, deploy, leave, voiceFlags: (m) => { Voice.hasAlliance = !!m.alliance; } });
  bindHud(); Voice.vol = settings.voiceVol ?? 0.8;
  Voice.posOf = (pid) => { for (const E of game.ents.values()) if (E.pid === pid && E.x !== undefined) return { x: E.x, z: E.z }; return null; };
  game.onEvent = (e) => { if (e.k === 'ready') { deploying = false; ui.setLoading(false); Tutorial.maybeShow(); setTimeout(() => Callouts.say('welcome'), 1800); } else if (e.k === 'toast') ui.toast(e.msg, e.bad ? 'bad' : ''); else if (e.k === 'dead') fillSpawns(me?.level || 1); };
  const banner = (text, kind) => { let el = document.getElementById('h-banner'); if (!el) { el = document.createElement('div'); el.id = 'h-banner'; document.body.appendChild(el); } el.className = ''; void el.offsetWidth; el.textContent = text; el.className = 'on ' + kind; clearTimeout(el._t); el._t = setTimeout(() => { el.className = ''; }, 2200); };
  window.wcBanner = banner;
  try { window.Capacitor?.Plugins?.App?.addListener('backButton', () => { if (document.querySelector('.modal')) document.querySelector('.modal').remove(); else ui.showPause(); }); } catch {} // Android back = pause menu (which has Exit)
  window.__wc = { game, ui, controls, Voice, Net, settings, api, Tutorial, Audio, Callouts }; // debugging / automated tests
  addEventListener('pointerdown', () => Audio.init(), { once: true }); addEventListener('keydown', () => Audio.init(), { once: true });
  // ---- network messages
  onMsg('_open', () => {});
  onMsg('authok', (m) => { api('/voice/config').then((c) => { if (c.discord) Net.discord = c.discord; }).catch(() => {}); me = m.player; Voice.myPid = me.id; if (!inBattle && !deploying) ui.showMenu(); ui.setLoading(false); });
  onMsg('authfail', () => { setToken(''); ui.setLoading(false); ui.showAuth('Session expired — please log in'); });
  onMsg('welcome', async (m) => {
    me = m.player; Voice.myPid = me.id; const prof = await api('/me').catch(() => null); if (prof) { Voice.hasAlliance = !!prof.alliance; m.alliance = prof.alliance?.tag || ''; game.allianceNames = {}; if (prof.alliance) game.allianceNames[prof.alliance.id] = prof.alliance.name; }
    inBattle = true; ui.clear(); controls.reset(); await game.enterBattle(m); if (m.recovered) ui.toast('Reconnected to your ship'); if (m.respawn) { ui.toast(m.fee ? `Respawned (repair fee 🪙${m.fee})` : 'Respawned'); deploying = false; }
    if (Voice.enabled) Voice.poll(); setTimeout(() => { if (inBattle) { deploying = false; ui.setLoading(false); } }, 3500);
  });
  onMsg('left', () => { inBattle = false; deploying = false; openChat(false); game.clearBattle(); Audio.updateAmbient?.({ speedFrac: 0, wind: 0.1, rain: 0, sea: 0.2 }); ui.setLoading(false); document.querySelector('.modal')?.remove(); ui.showMenu('home'); });
  onMsg('kicked', (m) => { ui.toast(m.msg, 'bad'); });
  onMsg('toast', (m) => { ui.toast(m.msg, m.bad ? 'bad' : ''); { const sm = /^🔥 ([A-Z ]+) x(\d+)/.exec(m.msg || ''); if (sm) { Audio.streak(+sm[2]); banner(`${sm[1]} x${sm[2]}`, 'streak'); } else if (/WEEKLY HUNT COMPLETE/.test(m.msg || '')) { Audio.win(); banner('WEEKLY HUNT COMPLETE', 'win'); } } const t = m.msg || ''; if (/^Mission started:/.test(t)) Callouts.say(/rescue|survivor/i.test(t) ? 'survivors' : 'accepted'); else if (/Fog is rolling in/.test(t)) Callouts.say('wraith'); });
  onMsg('err', (m) => { ui.toast(m.msg, 'bad'); if (deploying && !inBattle) { deploying = false; ui.setLoading(false); } });
  onMsg('reward', (m) => { const parts = []; if (m.gold) parts.push(`+${m.gold.toLocaleString()} gold`); if (m.tokens) parts.push(`+${m.tokens} tokens`); if (m.xp) parts.push(`+${m.xp} XP`); if (parts.length) { const r = String(m.reason || ''); const kn = r.startsWith('kill:') ? r.slice(5).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : null; ui.toast(kn ? `☠ ${kn} destroyed!  ${parts.join('  ')}` : `${r || 'Reward'}: ${parts.join(' ')}`, 'gold'); if (kn) Audio.sfx?.('heal', null, 0.6); } if (m.lvl) { ui.toast(`LEVEL UP! You are now level ${m.lvl}`, 'gold'); Callouts.say('levelup'); } if (m.bal) me = { ...me, ...m.bal }; });
  onMsg('ach', (m) => ui.toast(`🏅 Achievement: ${m.title}  +${m.gold} gold${m.tokens ? ' +' + m.tokens + ' tokens' : ''}`, 'gold'));
  onMsg('missionEnd', (m) => { Callouts.say(m.ok ? 'complete' : 'failed'); if (m.ok) { Audio.win(); banner(`MISSION COMPLETE · ${m.title}`, 'win'); if (m.camp) { ui.toast(`📖 ${m.camp.title}: ${m.camp.n} / ${m.camp.of} chapters${m.camp.done ? ' — CAMPAIGN COMPLETE! Bonus paid' : ''}`, 'gold'); if (m.camp.next) ui.toast('📖 NEXT: ' + m.camp.next, ''); } } ui.toast(m.ok ? `✔ Mission complete: ${m.title}  +${m.gold} gold` : `✖ Mission failed: ${m.title} — ${m.reason}`, m.ok ? 'gold' : 'bad'); });
  onMsg('pcallReq', (m) => ui.modal(`<h2 class="tg" style="margin:0 0 8px">📞 Private call</h2><p><b>${m.name}</b> wants to start a private voice call.</p><div class="row"><button class="pri" id="pc-y">Accept</button><button id="pc-n">Decline</button></div>`, (mm) => { mm.querySelector('#pc-y').onclick = () => { Voice.answerCall(m.from, true); mm.remove(); }; mm.querySelector('#pc-n').onclick = () => { Voice.answerCall(m.from, false); mm.remove(); }; }));
  onMsg('_close', (m) => { if (inBattle) ui.toast('Connection lost — reconnecting…', 'bad'); });
  if (typeof __PARTY__ !== 'undefined' && __PARTY__) { ui.setLoading(false); await partyGate(); ui.setLoading(true, 'Joining…'); }
  ld(80, 'Contacting server…');
  if (Net.token) { try { await api('/me'); connect(); } catch { setToken(''); ui.showAuth(); } } else ui.showAuth();
  ld(100, 'Ready'); setTimeout(() => { if (!Net.token) ui.setLoading(false); }, 300); setTimeout(() => ui.setLoading(false), 6000);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('/sw.js').catch(() => {});
}
main().catch((e) => { console.error(e); ld(100, 'Startup error: ' + e.message); });
