// Optional ElevenLabs-generated samples (inlined as data URIs so the single-file party build stays self-contained).
// Each sfx name maps to a file + base gain. If a sample fails to decode the procedural synth in audio.js is used instead.
// To swap a sound, replace the mp3 in client/src/sfx/ (same name) and rebuild. Mapping was identified from the audio itself — see README.
import horn from './sfx/horn.mp3?inline'; import cannon from './sfx/cannon.mp3?inline'; import explosion from './sfx/explosion.mp3?inline';
import splash from './sfx/splash.mp3?inline'; import thunder from './sfx/thunder.mp3?inline'; import wind from './sfx/wind.mp3?inline';
import icecrack from './sfx/icecrack.mp3?inline'; import bell from './sfx/bell.mp3?inline'; import rogue from './sfx/rogue.mp3?inline';
import missile from './sfx/missile.mp3?inline'; import heal from './sfx/heal.mp3?inline'; import sonar from './sfx/sonar.mp3?inline';
import ocean from './sfx/ocean.mp3?inline'; import creak from './sfx/creak.mp3?inline';
export const SAMPLE_URLS = { horn, cannon, explosion, splash, thunder, wind, icecrack, bell, rogue, missile, heal, sonar, ocean, creak };
// sfx name -> [sample, gain]
export const SAMPLE_MAP = { horn: ['horn', 1], big: ['cannon', 1], gun: ['cannon', 0.55], expl: ['explosion', 1], splash: ['splash', 0.7], thunder: ['thunder', 1],
  missile: ['missile', 0.8], ping: ['sonar', 0.5], bell: ['bell', 0.9], creak: ['creak', 0.7], groan: ['creak', 1], rogue: ['rogue', 1], crack: ['icecrack', 0.8], calve: ['icecrack', 1], heal: ['heal', 0.6], sink: ['explosion', 0.8] };
