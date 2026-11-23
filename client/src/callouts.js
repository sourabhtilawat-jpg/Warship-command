// Bridge-officer voice callouts (ElevenLabs "Stray – Deep and Grounded"). Real recorded lines only — nothing is synthesised or faked.
// Lines are inlined as data URIs. A line that has no file yet (see PENDING) is silently skipped. Toggle: Settings → "Voice callouts".
import contact from './vo/contact.mp3?inline'; import torpedo from './vo/torpedo.mp3?inline'; import damage from './vo/damage.mp3?inline'; import abandon from './vo/abandon.mp3?inline';
import icehull from './vo/icehull.mp3?inline'; import lightning from './vo/lightning.mp3?inline'; import accepted from './vo/accepted.mp3?inline'; import wraith from './vo/wraith.mp3?inline';
import survivors from './vo/survivors.mp3?inline'; import welcome from './vo/welcome.mp3?inline'; import levelup from './vo/levelup.mp3?inline'; import locked from './vo/locked.mp3?inline'; import hit from './vo/hit.mp3?inline';
import fire from './vo/fire.mp3?inline'; import rogue from './vo/rogue.mp3?inline'; import failed from './vo/failed.mp3?inline';
import complete from './vo/complete.mp3?inline'; import floes from './vo/floes.mp3?inline'; import missile from './vo/missile.mp3?inline';
import { Audio } from './audio.js';
// optional direction lines: drop client/src/vo/atk_front.mp3, atk_port.mp3, atk_starboard.mp3, atk_aft.mp3 and rebuild — they are picked up automatically
const ATK = import.meta.glob('./vo/atk_*.mp3', { query: '?inline', import: 'default', eager: true });
const atk = {}; for (const [path, url] of Object.entries(ATK)) atk[path.match(/vo\/(atk_\w+)\.mp3/)[1]] = url;
export const LINES = { ...atk, contact, torpedo, damage, abandon, icehull, lightning, accepted, wraith, survivors, welcome, levelup, locked, hit, fire, rogue, failed, complete, floes, missile };
// generated on ElevenLabs but not yet supplied as files — add client/src/vo/<name>.mp3 + an import above to enable
export const PENDING = []; // every generated line now has a file
const COOLDOWN = { atk_front: 7, atk_port: 7, atk_starboard: 7, atk_aft: 7, contact: 90, torpedo: 20, damage: 45, abandon: 5, icehull: 60, lightning: 20, accepted: 5, wraith: 120, survivors: 5, welcome: 600, levelup: 5, locked: 12, hit: 30, fire: 40, rogue: 30, failed: 5, complete: 5, floes: 60, missile: 15 };
const PRIO = { atk_front: 3, atk_port: 3, atk_starboard: 3, atk_aft: 3, abandon: 5, rogue: 4, fire: 3, missile: 4, torpedo: 4, damage: 4, lightning: 3, wraith: 3, contact: 2, icehull: 2, hit: 1, locked: 1 };
const KEY = new Set(['abandon', 'damage', 'torpedo', 'missile', 'rogue', 'wraith', 'accepted', 'complete', 'failed', 'survivors', 'welcome', 'levelup']);
const MAXLEN = 3.2, RATE = 1.05, GAP = 5; // seconds: max spoken length, slight speed-up, and minimum silence between ANY two lines // hard cap on spoken length (seconds) + slightly quicker delivery
export const Callouts = {
  volume() { try { const v = JSON.parse(localStorage.getItem('wc_settings') || '{}').voiceVol; return v == null ? 1 : Math.max(0, Math.min(1.5, +v)); } catch { return 1; } },
  buf: {}, last: {}, lastAny: -1e9, playing: null, endAt: 0, loading: false,
  enabled() { try { return JSON.parse(localStorage.getItem('wc_settings') || '{}').callouts !== false; } catch { return true; } },
  async load() { // called once the AudioContext exists
    if (this.loading || !Audio.ctx) return; this.loading = true;
    for (const [k, url] of Object.entries(LINES)) { try { this.buf[k] = await Audio.ctx.decodeAudioData(await (await fetch(url)).arrayBuffer()); } catch { /* skip */ } }
  },
  mode() { try { return JSON.parse(localStorage.getItem('wc_settings') || '{}').voiceMode || 'key'; } catch { return 'key'; } }, // 'key' = only urgent alerts + mission lines, 'all' = every line
  say(key) { // returns true if the line started
    const c = Audio.ctx, b = this.buf[key]; if (!c || !b || !this.enabled() || c.state === 'suspended') return false;
    if (this.mode() === 'key' && !KEY.has(key)) return false;
    const now = c.currentTime; if (now - this.lastAny < GAP && (PRIO[key] || 0) < 4) return false; // no chatter: one line, then quiet if (now - (this.last[key] ?? -1e9) < (COOLDOWN[key] ?? 10)) return false;
    if (this.playing && now < this.endAt) { if ((PRIO[key] || 0) <= (PRIO[this.playing] || 0)) return false; try { this.src.stop(); } catch { /* ended */ } } // never overlap; urgent lines interrupt
    const s = c.createBufferSource(), g = c.createGain(), vol = this.volume(), dur = Math.min(b.duration / RATE, MAXLEN); g.gain.setValueAtTime(vol, now); g.gain.setValueAtTime(vol, now + dur - 0.15); g.gain.linearRampToValueAtTime(0, now + dur); s.buffer = b; s.playbackRate.value = RATE; s.connect(g); g.connect(Audio.voxG || c.destination); s.start(); s.stop(now + dur); Audio.voiceDuck?.(dur);
    this.src = s; this.playing = key; this.endAt = now + Math.min(b.duration / RATE, MAXLEN); this.last[key] = now; this.lastAny = this.endAt; return true;
  },
};
