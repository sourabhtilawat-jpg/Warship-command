// Menus: auth, main menu, deploy, shipyard (3D preview), missions/quests, alliance, leaderboards, profile, settings, pause.
import { api, setToken, Net, send, discordUrl, openDiscord, DISCORD_RE } from './net.js';
import { SHIPS, SHIP_BY_ID, CATEGORIES, CAT_UNLOCK, UPGRADE_CATS, UPGRADE_TIERS, upgradeCost, swapOptions, slotLoadout, WEAPONS, shipSlots, LOGIN_REWARDS, TAGLINE, MISSION_HOW, CAMPAIGN } from '../../shared/data.js';
import { Audio } from './audio.js';
import { Ads } from './ads.js';
import { speedMul } from '../../shared/physics.js';
import { Tutorial } from './tutorial.js';
import { Voice } from './voice.js';
import { HudCfg } from './hudcfg.js';
// Exit the app: Android (Capacitor App plugin) -> closes the app; Electron/desktop -> closes the window; plain browser tab -> best effort.
export function quitGame() { if (!confirm('Exit the game?')) return; try { const A = window.Capacitor?.Plugins?.App; if (A?.exitApp) return A.exitApp(); } catch {} window.close(); setTimeout(() => { document.body.innerHTML = '<div style="display:grid;place-items:center;height:100vh;color:#9bd;font:20px system-ui">You can close this tab now.</div>'; }, 400); }
import { PRESETS } from './game.js';
import { FLAGS } from './ships.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Number(n || 0).toLocaleString('en-US');
const SPAWNS = [['spawn', 'Starter Bay', 1], ['port', 'Port Haven', 5], ['drydock', 'Drydock Island', 5], ['fort', 'Fort Anchor', 8]];
const FLAG_IDS = Object.keys(FLAGS);

export class UI {
  constructor(ctx) { this.c = ctx; this.root = document.getElementById('app'); this.me = null; this.panel = 'home'; this.sel = null; this.lbType = 'xp'; this.alTab = 'info'; this.missionTab = 'campaign'; }
  get settings() { return this.c.settings; }
  // Toasts are compact, de-duplicated (x2, x3) and capped, so a burst of rewards / achievements can never cover the battle view.
  toast(msg, cls = '') {
    const box = $('#toasts'); if (!box) return; const same = [...box.children].find((e) => e.dataset.m === msg);
    if (same) { const n = (+same.dataset.n || 1) + 1; same.dataset.n = n; same.textContent = `${msg}  ×${n}`; clearTimeout(same._t); same._t = setTimeout(() => same.remove(), 2600); return; }
    const t = document.createElement('div'); t.className = 'toast ' + cls; t.textContent = msg; t.dataset.m = msg; box.appendChild(t);
    const max = document.body.classList.contains('touch') ? 2 : 3; while (box.children.length > max) box.firstChild.remove();
    t._t = setTimeout(() => t.remove(), cls === 'ach' ? 3600 : 2800); if (cls === 'gold' || cls === 'ach') Audio.sfx('coin');
  }
  async run(p, ok) { try { const r = await p; if (ok) this.toast(ok); return r; } catch (e) { this.toast(e.message, 'bad'); return null; } }
  clear() { this.root.querySelectorAll('.screen,#menu,#yard,.modal').forEach((e) => e.remove()); }
  modal(html, onMount) { const m = document.createElement('div'); m.className = 'modal'; m.innerHTML = `<div class="card">${html}</div>`; document.body.appendChild(m); m.addEventListener('pointerdown', (e) => { if (e.target === m && !m.dataset.sticky) m.remove(); }); onMount?.(m); return m; }
  setLoading(v, msg) { const l = $('#loading'); if (!l) return; if (msg) $('#ldmsg').textContent = msg; if (v) { l.style.display = 'flex'; l.style.opacity = 1; } else { l.style.opacity = 0; setTimeout(() => (l.style.display = 'none'), 600); } }

  // ================================================================ auth
  showAuth(msg = '') {
    Ads.banner(false); this.clear(); this.c.game.showMenu();
    const d = document.createElement('div'); d.className = 'screen'; d.innerHTML = `<div class="card" style="width:min(380px,92vw)"><div class="logo" style="font-size:26px;text-align:center">WARSHIP COMMAND</div><div class="tag" style="text-align:center;margin-bottom:14px">${TAGLINE}</div>
      <div class="tabs"><button class="on" data-m="login">Login</button><button data-m="register">Register</button></div>
      <input id="au-u" type="text" placeholder="Username" maxlength="16" autocomplete="username" style="margin-bottom:8px"><input id="au-p" type="password" placeholder="Password" autocomplete="current-password" style="margin-bottom:8px">
      <input id="au-k" class="hidden" type="password" placeholder="Owner key (reserved name)" autocomplete="off" style="margin-bottom:8px"><div id="au-e" class="tr sm" style="min-height:18px">${esc(msg)}</div><button class="pri" id="au-go" style="width:100%;margin-top:6px">Login</button>
      <div class="tag" style="text-align:center;margin-top:12px;font-size:12px">Developed by Sourabh Tilawat</div><div class="hint" style="margin-top:10px">Your account, fleet and currency are stored on the server. Nothing is client-side.</div></div>`;
    this.root.appendChild(d); let mode = 'login';
    d.querySelectorAll('.tabs button').forEach((b) => (b.onclick = () => { mode = b.dataset.m; d.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b)); $('#au-go').textContent = mode === 'login' ? 'Login' : 'Create account'; }));
    const go = async () => { $('#au-e').textContent = ''; try { const body = { username: $('#au-u').value.trim(), password: $('#au-p').value }; if (mode === 'register' && $('#au-k').value) body.ownerKey = $('#au-k').value; const r = await api('/' + mode, body); setToken(r.token); this.c.onLoggedIn(); } catch (e) { $('#au-e').textContent = e.message; if (/reserved/.test(e.message)) $('#au-k').classList.remove('hidden'); } };
    $('#au-go').onclick = go; d.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  }

  // ================================================================ main menu shell
  async showMenu(panel) {
    if (panel) this.panel = panel; this.clear(); this.c.game.showMenu(); this.c.controls.showTouch(false);
    this.me = await this.run(api('/me')); if (!this.me) return;
    this.c.voiceFlags?.(this.me);
    const m = this.me; const pct = Math.round((m.lvInto / m.lvNeed) * 100);
    const el = document.createElement('div'); el.id = 'menu';
    el.innerHTML = `<div class="top"><div><div class="logo">WARSHIP COMMAND</div><div class="tag">${TAGLINE}</div></div>
      <div class="cur"><span class="chip gold">🪙 ${fmt(m.gold)}</span><span class="chip tok">◈ ${fmt(m.tokens)}</span><span class="chip lv">LV ${m.level}<div class="xpbar"><i style="width:${pct}%"></i></div></span><span class="chip">${esc(m.username)}${m.alliance ? ' [' + esc(m.alliance.tag) + ']' : ''}</span><button class="sm" id="m-out">Logout</button><button class="dng" id="m-exit" title="Exit game">⏻ Exit</button></div></div>
      <div class="row" style="align-items:flex-start;flex:1;min-height:0"><div class="nav" id="nav"></div><div id="panel" class="card"></div></div>`;
    this.root.appendChild(el);
    if (discordUrl()) { const b = document.createElement('button'); b.className = 'sm'; b.textContent = '🎧 Discord voice'; b.title = 'Open the Discord voice channel'; b.onclick = () => openDiscord(); el.querySelector('.cur')?.appendChild(b); }
    const nav = [['home', '🏠 Home'], ['deploy', '⚓ Deploy'], ['yard', '🛠 Shipyard'], ['missions', '🎯 Missions'], ['alliance', '🤝 Alliance'], ['board', '🏆 Leaderboard'], ['profile', '👤 Profile'], ['settings', '⚙ Settings']];
    $('#nav').innerHTML = nav.map(([k, l]) => `<button data-p="${k}" class="${k === this.panel ? 'on' : ''}">${l}</button>`).join('');
    $('#nav').querySelectorAll('button').forEach((b) => (b.onclick = () => { Audio.sfx('ui'); if (b.dataset.p === 'yard') this.showYard(); else this.showMenu(b.dataset.p); }));
    $('#m-out').onclick = () => this.c.onLogout(); $('#m-exit').onclick = () => quitGame();
    await this['p_' + this.panel]?.($('#panel')); Ads.banner(this.panel === 'home');
    if (m.loginAvailable && !this.shownDaily) { this.shownDaily = true; this.dailyModal(); }
  }
  dailyModal() {
    const m = this.me; const day = (m.loginStreak % 7) + 1;
    this.modal(`<h2 class="tg" style="margin:0 0 8px">DAILY LOGIN REWARD</h2><div class="grid" style="grid-template-columns:repeat(7,1fr);gap:6px">${LOGIN_REWARDS.map((r, i) => `<div class="tile ${i + 1 === day ? 'sel' : ''}" style="text-align:center;padding:6px"><div class="sm dim">DAY ${i + 1}</div><div class="ta">🪙${fmt(r.gold)}</div>${r.tokens ? `<div class="tb">◈${r.tokens}</div>` : ''}</div>`).join('')}</div><div class="row" style="margin-top:12px;justify-content:flex-end"><button class="pri" id="dl-go">Claim day ${day}</button></div>`, (mm) => {
      $('#dl-go', mm).onclick = async () => { const r = await this.run(api('/daily', {})); if (r) { this.toast(`Day ${r.streak}: +${fmt(r.reward.gold)} gold${r.reward.tokens ? ' +' + r.reward.tokens + ' tokens' : ''}`, 'gold'); mm.remove(); this.showMenu(); } };
    });
  }

  // ================================================================ deploy
  async p_home(p) {
    const m = this.me; const tiles = [['deploy', '⚓', 'Deploy', 'Pick spawn & mission'], ['yard', '🛠', 'Shipyard', 'Buy & upgrade ships'], ['missions', '🎯', 'Missions', '31 operations'], ['alliance', '🤝', 'Alliance', 'Fleets & wars'], ['board', '🏆', 'Leaderboard', 'Rankings & salvage'], ['profile', '👤', 'Profile', 'Stats & achievements'], ['settings', '⚙', 'Settings', 'Controls, sound, graphics']];
    const ms = (await this.run(api('/missions')))?.missions || []; const by = Object.fromEntries(ms.map((x) => [x.id, x])); const cdone = CAMPAIGN.chapters.filter((c) => by[c.m]?.completions > 0).length;
    const nxt = CAMPAIGN.chapters.find((c) => !(by[c.m]?.completions > 0)), nm = nxt && by[nxt.m];
    const hero = nm ? `<div class="hero"><div><small>📖 ${esc(CAMPAIGN.title)} · chapter ${cdone + 1} of ${CAMPAIGN.chapters.length}</small><b>${esc(nm.title)}</b><div class="sm dim">${esc(nxt.story.replace(/^[^:]*:\s*/, ''))}</div><div class="bar"><i style="width:${cdone / CAMPAIGN.chapters.length * 100}%"></i></div></div><button class="pri" id="home-camp" ${nm.locked ? 'disabled' : ''}>${nm.locked ? '🔒 LV ' + nm.minLevel : '▶ CONTINUE'}</button></div>` : `<div class="hero"><div><small>📖 ${esc(CAMPAIGN.title)}</small><b>Campaign complete — well done, Admiral</b></div></div>`;
    p.innerHTML = `<h2>WELCOME, ${esc(m.username).toUpperCase()}</h2><div class="pstrip"><span>⭐ Level <b>${m.level}</b></span><span>🪙 <b>${fmt(m.gold)}</b></span><span>🔥 Login streak <b>${m.loginStreak || 0}</b></span><span>🎯 Missions cleared <b>${ms.filter((x) => x.completions > 0).length}</b>/${ms.length}</span></div>${hero}
      <button class="pri" id="home-play" style="width:100%;font-size:22px;padding:16px;margin:4px 0 12px">▶ PLAY</button>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px">${tiles.map(([k, i, t, d]) => `<button class="tile" data-go="${k}" style="text-align:left;cursor:pointer"><div style="font-size:22px">${i}</div><b>${t}</b><div class="hint sm">${d}</div></button>`).join('')}
      <button class="tile" id="home-tut" style="text-align:left;cursor:pointer"><div style="font-size:22px">❓</div><b>How to play</b><div class="hint sm">Replay the tutorial</div></button>${Ads.available ? `<button class="tile" id="home-ad" style="text-align:left;cursor:pointer"><div style="font-size:22px">📺</div><b>Watch an ad</b><div class="hint sm" id="home-ad-h">Free gold (optional)</div></button>` : ''}</div>
      <div class="tag" style="margin-top:12px;font-size:12px">Developed by Sourabh Tilawat</div>`;
    const go = (k) => { Audio.sfx('ui'); if (k === 'yard') this.showYard(); else this.showMenu(k); };
    const hc = $('#home-camp', p); if (hc && nm) hc.onclick = () => this.c.deploy({ spawn: 'spawn', mission: nm.id, fleet: localStorage.getItem('wc_fleet') || '' });
    $('#home-play', p).onclick = () => go('deploy'); p.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => go(b.dataset.go)));
    $('#home-tut', p).onclick = () => { document.querySelectorAll('.modal').forEach((x) => x.remove()); Tutorial.show(); };
    const ad = $('#home-ad', p); if (ad) { const h = $('#home-ad-h', p), st = await api('/ads/status').catch(() => null);
      const lab = (s) => (h.textContent = !s ? 'Free gold (optional)' : s.left <= 0 ? 'Daily limit reached' : s.wait > 0 ? `Next in ${Math.ceil(s.wait / 60)} min` : `+${s.gold} gold`); lab(st);
      ad.onclick = async () => { if (ad.disabled) return; ad.disabled = true; try { const r = await Ads.watchForReward(); if (r) { this.toast(`+${r.gold} gold`, 'gold'); this.showMenu('home'); return; } this.toast('Ad closed before it finished, no reward'); } catch (e) { this.toast(e.message || 'Ad failed'); } ad.disabled = false; lab(await api('/ads/status').catch(() => null)); }; }
  }
  async p_deploy(p) {
    const m = this.me; const ow = m.owned.find((o) => o.shipId === m.activeShip); const def = SHIP_BY_ID[m.activeShip]; const rooms = (await this.run(api('/rooms'))) || [];
    const mis = (await this.run(api('/missions')))?.missions || []; this.missions = mis;
    p.innerHTML = `<h2>DEPLOY</h2><div class="row" style="align-items:stretch"><div class="tile" style="flex:1;min-width:230px"><div class="sm dim">ACTIVE SHIP</div><div class="nm" style="font-size:20px">${def ? esc(def.name) : 'None'}</div>${def ? `<div class="sm dim">${CATEGORIES[def.cat]}</div><div class="bar r" style="margin:6px 0"><i style="width:${(ow?.hp ?? 1) * 100}%"></i></div><div class="sm">Hull condition ${(Math.round((ow?.hp ?? 1) * 100))}%${ow && ow.hp < 0.99 ? ' — repair in the Shipyard' : ''}</div>` : '<div class="tr">Buy a ship first</div>'}</div>
      <div class="tile" style="flex:1;min-width:230px"><div class="sm dim">SPAWN POINT</div><select id="d-spawn">${SPAWNS.map(([k, n, lv]) => `<option value="${k}" ${m.level < lv ? 'disabled' : ''}>${n}${m.level < lv ? ' (Lv ' + lv + ')' : ''}</option>`).join('')}</select>
      <div class="sm dim" style="margin-top:8px">SERVER</div><select id="d-room"><option value="">Auto (best match)</option>${rooms.map((r) => `<option value="${r.id}">${esc(r.name)} — ${r.players}/${r.max} players${r.storm > 0.5 ? ' ⛈' : ''}</option>`).join('')}</select>
      <div class="sm dim" style="margin-top:8px">FLEET CODE (private voice + chat group)</div><input id="d-fleet" type="text" maxlength="16" placeholder="optional, e.g. wolfpack" value="${esc(localStorage.getItem('wc_fleet') || '')}"></div>
      <div class="tile" style="flex:1;min-width:230px"><div class="sm dim">START WITH MISSION (optional)</div><select id="d-mis"><option value="">Free roam</option>${mis.filter((x) => !x.locked).map((x) => `<option value="${x.id}">${esc(x.title)} (★${x.diff})</option>`).join('')}</select></div></div>
      <div class="row" style="margin-top:14px"><button class="pri" id="d-go" style="font-size:20px;padding:12px 40px" ${def ? '' : 'disabled'}>⚓ DEPLOY</button><span class="hint">Free roam: hunt pirates, escort convoys, find treasure, fight the Iron Colossus boss, or take on other players in the PvP zone.</span></div>
      <h3>HOW TO PLAY</h3><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(260px,1fr))"><div class="tile sm"><b>Desktop</b><br>W/S throttle · A/D rudder · mouse aim · LMB fire · 1-9/Q/E weapons · T lock · R sonar · M map · Shift boost · Space brake (hold Space + turn at speed = handbrake DRIFT) · V push-to-talk · Enter chat · Z/B dive/surface (subs)</div><div class="tile sm"><b>Touch</b><br>Left stick steers + sets throttle · drag the right side to aim · FIRE/BOOST/BRAKE buttons · customise the layout in Settings</div><div class="tile sm"><b>Gamepad</b><br>Left stick drive · right stick camera · RT fire · A boost · B brake · LB/RB weapons · Y lock · X sonar · Back map</div></div>`;
    $('#d-go').onclick = () => { const fleet = $('#d-fleet').value.trim(); localStorage.setItem('wc_fleet', fleet); this.c.deploy({ spawn: $('#d-spawn').value, room: $('#d-room').value || undefined, mission: $('#d-mis').value || undefined, fleet }); };
  }

  // ================================================================ shipyard
  async showYard() {
    Ads.banner(false); this.clear(); this.c.game.showYard(); this.me = await this.run(api('/me')); if (!this.me) return this.showMenu();
    const m = this.me; this.sel = this.sel && SHIP_BY_ID[this.sel] ? this.sel : m.activeShip; const el = document.createElement('div'); el.id = 'yard'; this.root.appendChild(el); this.yardEl = el; this.renderYard();
  }
  renderYard() {
    const m = this.me, el = this.yardEl; const def = SHIP_BY_ID[this.sel]; const ow = m.owned.find((o) => o.shipId === this.sel); const up = ow?.upgrades || {};
    const owned = new Set(m.owned.map((o) => o.shipId));
    const list = Object.entries(CATEGORIES).map(([c, n]) => `<div class="sm dim" style="margin:6px 0 2px">${n.toUpperCase()}${m.level < CAT_UNLOCK[c] ? ` · 🔒 Lv ${CAT_UNLOCK[c]}` : ''}</div>` + SHIPS.filter((s) => s.cat === c).map((s) => `<div class="tile ${s.id === this.sel ? 'sel' : ''} ${m.level < s.level || m.level < CAT_UNLOCK[c] ? 'lock' : ''}" data-s="${s.id}" style="cursor:pointer;padding:6px 8px"><div class="row sp"><b>${esc(s.name)}</b>${owned.has(s.id) ? '<span class="badge tg">OWNED</span>' : ''}</div><div class="sm dim">Lv ${s.level} · ${s.cost.gold ? '🪙' + fmt(s.cost.gold) : 'Free'}${s.cost.tokens ? ' ◈' + s.cost.tokens : ''}</div></div>`).join('')).join('');
    let side = '';
    if (def) {
      const stat = (a, b) => `<div class="stat"><span class="dim">${a}</span><span>${b}</span></div>`; const canBuy = !owned.has(def.id) && m.level >= def.level && m.level >= CAT_UNLOCK[def.cat];
      side = `<div class="card"><div class="logo" style="font-size:18px">${esc(def.name)}</div><div class="sm dim">${CATEGORIES[def.cat]} · tier ${def.tierRank}</div><p class="sm" style="margin:6px 0">${esc(def.desc)}</p>
        ${stat('Length', def.len + ' m')}${stat('Top speed', Math.round(def.speed * speedMul(def) * 1.944) + ' kn')}${stat('Hull', fmt(def.hp))}${stat('Armor', def.armor + ' (' + def.armorType + ')')}${stat('Radar', fmt(def.radar) + ' m')}${def.sonar ? stat('Sonar', fmt(def.sonar) + ' m') : ''}${stat('Turning', def.turn.toFixed(2))}
        <div class="sm dim" style="margin-top:6px">ARMAMENT</div>${slotLoadout(def, up).map(([w, n]) => `<div class="stat"><span>${esc(WEAPONS[w].name)}</span><span>×${n}</span></div>`).join('')}
        <div class="row" style="margin-top:10px">${owned.has(def.id) ? `<button class="pri" id="y-sel" ${m.activeShip === def.id ? 'disabled' : ''}>${m.activeShip === def.id ? 'ACTIVE' : 'SELECT'}</button>` : `<button class="pri" id="y-buy" ${canBuy ? '' : 'disabled'}>BUY ${def.cost.gold ? '🪙' + fmt(def.cost.gold) : 'FREE'}${def.cost.tokens ? ' ◈' + def.cost.tokens : ''}</button>`}${owned.has(def.id) && ow.hp < 0.99 ? `<button id="y-rep">Repair 🪙${fmt(Math.round((1 - ow.hp) * Math.max(100, def.cost.gold * 0.04)))}</button>` : ''}</div>
        ${!owned.has(def.id) && !canBuy ? `<div class="hint tr">${m.level < def.level ? 'Requires level ' + def.level : m.level < CAT_UNLOCK[def.cat] ? 'Category unlocks at level ' + CAT_UNLOCK[def.cat] : ''}</div>` : ''}<div class="hint">Ship slots: ${m.owned.length}/${shipSlots(m.level)}</div></div>`;
      if (owned.has(def.id)) {
        side += `<div class="card"><div class="sm dim">WEAPON REFIT — replace a mount</div>${slotLoadout(def, up).map(([w, n], i) => { const opts = swapOptions(def, i, up); return `<div style="margin:6px 0"><div class="row sp"><b>${esc(WEAPONS[w].name)} ×${n}</b><span class="hint">slot ${i + 1}</span></div>${opts.length ? `<div class="row" style="flex-wrap:wrap;gap:4px">${opts.map((o) => `<button class="sm" data-wp="${i}:${o.id}">${esc(WEAPONS[o.id].name)} ${o.gold ? '🪙' + fmt(o.gold) : '(stock)'}</button>`).join('')}</div>` : '<div class="hint">No compatible alternatives</div>'}</div>`; }).join('')}</div>
        <div class="card"><div class="sm dim">UPGRADES</div>${Object.entries(UPGRADE_CATS).map(([k, c]) => { const t = up[k] || 0, nx = t < 4 ? upgradeCost(def, t + 1) : null; return `<div style="margin:6px 0"><div class="row sp"><b>${c.name}</b><span class="ta">${UPGRADE_TIERS[t]}</span></div><div class="bar a"><i style="width:${t * 25}%"></i></div><div class="row sp"><span class="hint">${c.desc}</span>${nx ? `<button class="sm" data-up="${k}">${UPGRADE_TIERS[t + 1]} 🪙${fmt(nx.gold)}${nx.tokens ? ' ◈' + nx.tokens : ''}</button>` : '<span class="tg sm">MAX</span>'}</div></div>`; }).join('')}</div>
        <div class="card"><div class="sm dim">PAINT & FLAG (paint costs 🪙250)</div><div class="row"><input type="color" id="y-col" value="${ow.paint || '#808080'}" style="width:56px;padding:2px;height:34px"><select id="y-flag" style="flex:1">${FLAG_IDS.map((f) => `<option value="${f}" ${f === ow.flag ? 'selected' : ''}>${f.replace('flag_', '').toUpperCase()}</option>`).join('')}</select><button id="y-paint">Apply</button></div></div>`;
      }
    }
    el.innerHTML = `<div class="list card" style="overflow:auto"><div class="row sp"><button id="y-back">◂ BACK</button><span class="chip gold">🪙 ${fmt(m.gold)}</span><span class="chip tok">◈ ${fmt(m.tokens)}</span></div>${list}</div><div class="side">${side}</div>`;
    this.c.game.setShowcase({ id: this.sel, paint: ow?.paint, flag: ow?.flag, up });
    $('#y-back', el).onclick = () => this.showMenu('deploy');
    el.querySelectorAll('[data-s]').forEach((n) => (n.onclick = () => { Audio.sfx('ui'); this.sel = n.dataset.s; this.renderYard(); }));
    const refresh = async (p, ok) => { const r = await this.run(p, ok); if (r) { this.me = r.me || r; this.renderYard(); } };
    $('#y-buy', el)?.addEventListener('click', () => refresh(api('/ships/buy', { shipId: def.id }), 'Ship purchased!'));
    $('#y-sel', el)?.addEventListener('click', () => refresh(api('/ships/select', { shipId: def.id }), 'Ship selected'));
    $('#y-rep', el)?.addEventListener('click', () => refresh(api('/ships/repair', { shipId: def.id }), 'Repaired'));
    el.querySelectorAll('[data-wp]').forEach((b) => (b.onclick = () => { const [slot, weapon] = b.dataset.wp.split(':'); refresh(api('/ships/weapon', { shipId: def.id, slot: +slot, weapon }), 'Weapon refitted'); }));
    el.querySelectorAll('[data-up]').forEach((b) => (b.onclick = () => refresh(api('/ships/upgrade', { shipId: def.id, cat: b.dataset.up }), 'Upgrade installed')));
    $('#y-paint', el)?.addEventListener('click', () => refresh(api('/ships/paint', { shipId: def.id, paint: $('#y-col').value, flag: $('#y-flag').value }), 'Livery updated'));
  }

  // ================================================================ missions / quests / achievements
  async p_missions(p) {
    const d = await this.run(api('/missions')); if (!d) return; const tab = this.missionTab;
    const tabs = `<div class="tabs">${[['campaign', '📖 Campaign'], ['missions', 'Missions'], ['quests', 'Daily & Weekly'], ['ach', 'Achievements']].map(([k, l]) => `<button data-t="${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    let body = '';
    if (tab === 'campaign') { const by = Object.fromEntries(d.missions.map((x) => [x.id, x])); const done = CAMPAIGN.chapters.filter((c) => by[c.m]?.completions > 0).length; let nextI = CAMPAIGN.chapters.findIndex((c) => !(by[c.m]?.completions > 0));
      body = `<div class="tile sel"><div class="row sp"><b>📖 ${esc(CAMPAIGN.title)}</b><span class="ta">${done} / ${CAMPAIGN.chapters.length}</span></div><div class="bar" style="margin:6px 0"><i style="width:${done / CAMPAIGN.chapters.length * 100}%"></i></div><div class="sm dim">Clear every chapter for a one-time bonus: 🪙${fmt(CAMPAIGN.bonus.gold)} ◈${CAMPAIGN.bonus.tokens} ✦${fmt(CAMPAIGN.bonus.xp)}XP${done >= CAMPAIGN.chapters.length ? ' — <b class="tg">CAMPAIGN COMPLETE</b>' : ''}</div></div><div class="grid">${CAMPAIGN.chapters.map((c, i) => { const x = by[c.m]; if (!x) return ''; const ok = x.completions > 0, cur = i === nextI; return `<div class="tile ${x.locked ? 'lock' : ''} ${cur ? 'sel' : ''}"><div class="row sp"><b>${ok ? '✅' : cur ? '▶' : '○'} ${i + 1}. ${esc(x.title)}</b><span class="ta">${'★'.repeat(x.diff)}</span></div><div class="sm dim">${esc(c.story.replace(/^[^:]*:\s*/, ''))}</div><div class="sm" style="margin:4px 0"><b class="tg">🎯</b> ${esc(x.obj)} · 🪙${fmt(x.gold)} ✦${x.xp}XP</div><div class="row sp"><span class="hint">${x.locked ? '🔒 Level ' + x.minLevel : ok ? 'Cleared ×' + x.completions : cur ? 'NEXT CHAPTER' : 'Available'}</span><button class="sm pri" data-m="${x.id}" ${x.locked ? 'disabled' : ''}>${ok ? 'Replay' : 'Launch'}</button></div></div>`; }).join('')}</div>`; }
    else if (tab === 'missions') body = `<div class="grid">${d.missions.map((x) => `<div class="tile ${x.locked ? 'lock' : ''}"><div class="row sp"><b>${esc(x.title)}</b><span class="ta">${'★'.repeat(x.diff)}</span></div><div class="sm dim">${esc(x.desc)}</div><div class="sm" style="margin-top:4px"><b class="tg">🎯 GOAL:</b> ${esc(x.obj)}</div><div class="sm dim" style="margin-bottom:2px"><b>HOW:</b> ${esc(MISSION_HOW[x.kind] || '')}</div><div class="sm" style="margin:4px 0">🪙${fmt(x.gold)} ${x.tokens ? '◈' + x.tokens : ''} ✦${x.xp}XP · ${Math.round(x.time / 60)} min</div><div class="row sp"><span class="hint">${x.locked ? '🔒 Level ' + x.minLevel : 'Done ×' + x.completions}</span><button class="sm pri" data-m="${x.id}" ${x.locked ? 'disabled' : ''}>Launch</button></div></div>`).join('')}</div>`;
    else if (tab === 'quests') body = ['daily', 'weekly'].map((per) => `<h3>${per.toUpperCase()}</h3><div class="grid">${d.quests.filter((q) => q.period === per).map((q) => `<div class="tile"><b>${esc(q.title)}</b><div class="bar" style="margin:6px 0"><i style="width:${Math.min(100, (q.progress / q.goal) * 100)}%"></i></div><div class="row sp"><span class="sm dim">${fmt(Math.min(q.progress, q.goal))}/${fmt(q.goal)} · 🪙${fmt(q.gold)}${q.tokens ? ' ◈' + q.tokens : ''}</span><button class="sm" data-q="${q.id}" ${q.done && !q.claimed ? '' : 'disabled'}>${q.claimed ? 'Claimed' : 'Claim'}</button></div></div>`).join('')}</div>`).join('');
    else body = `<div class="grid">${d.achievements.map((a) => `<div class="tile ${a.done ? 'sel' : ''}"><b>${a.done ? '🏅 ' : ''}${esc(a.title)}</b><div class="bar" style="margin:6px 0"><i style="width:${(a.progress / a.goal) * 100}%"></i></div><div class="sm dim">${fmt(a.progress)}/${fmt(a.goal)} · 🪙${fmt(a.gold)} ◈${a.tokens}</div></div>`).join('')}</div>`;
    p.innerHTML = `<h2>MISSIONS</h2>${tabs}${body}`;
    p.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { this.missionTab = b.dataset.t; this.p_missions(p); }));
    p.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => this.c.deploy({ spawn: 'spawn', mission: b.dataset.m, fleet: localStorage.getItem('wc_fleet') || '' })));
    p.querySelectorAll('[data-q]').forEach((b) => (b.onclick = async () => { const r = await this.run(api('/quests/claim', { id: b.dataset.q })); if (r) { this.toast(`Quest reward: +${fmt(r.quest.gold)} gold`, 'gold'); this.showMenu('missions'); } }));
  }

  // ================================================================ alliance
  async p_alliance(p) {
    const d = await this.run(api('/alliance/mine')); if (!d) return; const re = () => this.showMenu('alliance'); const post = async (path, body, ok) => { const r = await this.run(api('/alliance/' + path, body), ok); if (r) re(); };
    if (!d.alliance) {
      const list = (await this.run(api('/alliance/list'))) || [];
      p.innerHTML = `<h2>ALLIANCE</h2>${d.invites.length ? `<h3>INVITES</h3>${d.invites.map((i) => `<div class="row sp tile"><b>[${esc(i.tag)}] ${esc(i.name)}</b><span><button class="sm pri" data-ai="${i.id}">Accept</button> <button class="sm" data-di="${i.id}">Decline</button></span></div>`).join('')}` : ''}
        <h3>FOUND AN ALLIANCE (level 5+, 🪙${fmt(d.createCost)})</h3><div class="row"><input id="al-n" type="text" placeholder="Alliance name" maxlength="20" style="flex:2"><input id="al-t" type="text" placeholder="TAG" maxlength="4" style="flex:1"><select id="al-l" style="flex:1">${d.logos.map((x) => `<option>${x}</option>`).join('')}</select><select id="al-p" style="flex:1">${d.patterns.map((x) => `<option>${x}</option>`).join('')}</select><input type="color" id="al-c1" value="#1f6feb" style="width:50px"><input type="color" id="al-c2" value="#ffffff" style="width:50px"><button class="pri" id="al-create">Create</button></div>
        <h3>JOIN AN ALLIANCE</h3><table><tr><th>Alliance</th><th>Lv</th><th>Members</th><th>War score</th><th></th></tr>${list.map((a) => `<tr><td><span style="color:${a.color1}">■</span> [${esc(a.tag)}] ${esc(a.name)}</td><td>${a.level}</td><td>${a.members}</td><td>${a.war_score}</td><td><button class="sm" data-req="${a.id}">Request</button></td></tr>`).join('') || '<tr><td colspan=5 class="dim">No alliances yet — found the first one!</td></tr>'}</table>`;
      $('#al-create', p).onclick = () => post('create', { name: $('#al-n').value, tag: $('#al-t').value, logo: $('#al-l').value, pattern: $('#al-p').value, color1: $('#al-c1').value, color2: $('#al-c2').value }, 'Alliance founded!');
      p.querySelectorAll('[data-req]').forEach((b) => (b.onclick = () => post('request', { id: +b.dataset.req }, 'Request sent')));
      p.querySelectorAll('[data-ai]').forEach((b) => (b.onclick = () => post('accept-invite', { id: +b.dataset.ai }, 'Joined!')));
      p.querySelectorAll('[data-di]').forEach((b) => (b.onclick = () => post('decline-invite', { id: +b.dataset.di })));
      return;
    }
    const a = d.alliance, role = d.role, off = role !== 'member', lead = role === 'leader'; const standings = (await this.run(api('/alliance/list'))) || [];
    p.innerHTML = `<h2><span style="color:${a.color1}">■</span> [${esc(a.tag)}] ${esc(a.name)} <span class="dim sm">Lv ${a.level} · ${a.members.length} members · treasury 🪙${fmt(a.gold)} ◈${a.tokens}</span></h2>
      ${a.announcement ? `<div class="tile ta sm">📢 ${esc(a.announcement)}</div>` : ''}
      <div class="row" style="margin:8px 0"><input id="al-don" type="number" placeholder="Donate gold" style="width:140px"><button id="al-donate">Donate</button>${off ? '<input id="al-ann" type="text" placeholder="Announcement" maxlength="160" style="flex:1"><button id="al-annb">Post</button><input id="al-inv" type="text" placeholder="Invite username" style="width:160px"><button id="al-invb">Invite</button>' : ''}<button class="dng" id="al-leave">Leave</button></div>
      ${d.requests?.length ? `<h3>JOIN REQUESTS</h3>${d.requests.map((r) => `<div class="row sp tile"><b>${esc(r.username)} <span class="dim">Lv ${r.level}</span></b><span><button class="sm pri" data-acc="${r.pid}">Accept</button> <button class="sm" data-rej="${r.pid}">Reject</button></span></div>`).join('')}` : ''}
      <h3>MEMBERS</h3><table><tr><th>Player</th><th>Rank</th><th>Lv</th><th>Contribution</th><th></th></tr>${a.members.map((m) => `<tr><td>${m.online ? '<span class="tg">●</span>' : '<span class="dim">○</span>'} ${esc(m.username)}</td><td>${m.role}</td><td>${m.level}</td><td>${fmt(m.contribution)}</td><td>${off && m.role !== 'leader' ? `<button class="sm" data-kick="${m.pid}">Kick</button>` : ''}${lead && m.role === 'member' ? ` <button class="sm" data-role="${m.pid}:officer">Promote</button>` : ''}${lead && m.role === 'officer' ? ` <button class="sm" data-role="${m.pid}:member">Demote</button>` : ''}</td></tr>`).join('')}</table>
      <h3>TERRITORIES</h3><div class="sm">${a.territories.length ? a.territories.join(', ') : 'None held. Capture zones by staying inside them on the map (Fort Anchor, Port Haven, Alpha Oil, Tempest Strait, Skull Cove).'}</div>
      <h3>WARS</h3>${a.wars.map((w) => `<div class="row sp tile"><span><b>vs ${esc(w.enemy)}</b> · <span class="${w.status === 'war' ? 'tr' : 'tg'}">${w.status.toUpperCase()}</span> · ${w.myScore}–${w.theirScore}</span>${off ? `<button class="sm" data-cf="${w.id}">${w.cfRequestedByMe ? 'Ceasefire requested' : 'Propose ceasefire'}</button>` : ''}</div>`).join('') || '<div class="dim sm">No active wars.</div>'}
      ${off ? `<div class="row" style="margin-top:6px"><select id="al-wt">${standings.filter((x) => x.id !== a.id).map((x) => `<option value="${x.id}">[${esc(x.tag)}] ${esc(x.name)}</option>`).join('')}</select><button class="dng" id="al-war">Declare war</button></div>` : ''}
      <h3>WEEKLY TOURNAMENT STANDINGS</h3><table><tr><th>#</th><th>Alliance</th><th>War</th><th>Territory</th></tr>${standings.slice(0, 8).map((x, i) => `<tr><td>${i + 1}</td><td>[${esc(x.tag)}] ${esc(x.name)}</td><td>${x.war_score}</td><td>${x.territory_points}</td></tr>`).join('')}</table><div class="hint">Top 3 alliances share the weekly gold + token prize pool. Friendly fire is disabled inside an alliance.</div>`;
    const v = (s) => $(s, p)?.value;
    $('#al-donate', p).onclick = () => post('donate', { amount: +v('#al-don') }, 'Donated');
    $('#al-leave', p).onclick = () => confirm('Leave the alliance?') && post('leave', {}, 'Left alliance');
    $('#al-annb', p)?.addEventListener('click', () => post('announce', { text: v('#al-ann') }, 'Announced'));
    $('#al-invb', p)?.addEventListener('click', () => post('invite', { username: v('#al-inv') }, 'Invite sent'));
    $('#al-war', p)?.addEventListener('click', () => confirm('Declare war? PvP is enabled between you outside safe zones.') && post('war', { id: +v('#al-wt') }, 'War declared'));
    p.querySelectorAll('[data-acc]').forEach((b) => (b.onclick = () => post('accept-request', { pid: +b.dataset.acc })));
    p.querySelectorAll('[data-rej]').forEach((b) => (b.onclick = () => post('reject-request', { pid: +b.dataset.rej })));
    p.querySelectorAll('[data-kick]').forEach((b) => (b.onclick = () => confirm('Kick this member?') && post('kick', { pid: +b.dataset.kick })));
    p.querySelectorAll('[data-role]').forEach((b) => { const [pid, r] = b.dataset.role.split(':'); b.onclick = () => post('role', { pid: +pid, role: r }); });
    p.querySelectorAll('[data-cf]').forEach((b) => (b.onclick = () => post('ceasefire', { warId: +b.dataset.cf }, 'Ceasefire updated')));
  }

  // ================================================================ leaderboard
  async p_board(p) {
    const rows = (await this.run(api('/leaderboard?type=' + this.lbType))) || []; const types = [['xp', 'Level / XP'], ['kills', 'Kills'], ['pvp', 'PvP'], ['wins', 'Victories'], ['bosses', 'Bosses'], ['salvage', '⚓ Salvage'], ['alliances', 'Alliances']];
    p.innerHTML = `<h2>LEADERBOARD</h2><div class="tabs">${types.map(([k, l]) => `<button data-l="${k}" class="${k === this.lbType ? 'on' : ''}">${l}</button>`).join('')}</div>` + (this.lbType === 'alliances' ? `<table><tr><th>#</th><th>Alliance</th><th>War</th><th>Terr.</th><th>Members</th></tr>${rows.map((a, i) => `<tr><td>${i + 1}</td><td>[${esc(a.tag)}] ${esc(a.name)}</td><td>${a.war_score}</td><td>${a.territory_points}</td><td>${a.members}</td></tr>`).join('')}</table>` : `<table><tr><th>#</th><th>Player</th><th>Level</th><th>${this.lbType === 'xp' ? 'XP' : this.lbType === 'salvage' ? 'Best time (s)' : 'Score'}</th></tr>${rows.map((r) => `<tr><td>${r.rank}</td><td>${esc(r.username)}</td><td>${r.level}</td><td>${fmt(r.value)}</td></tr>`).join('')}</table>`);
    p.querySelectorAll('[data-l]').forEach((b) => (b.onclick = () => { this.lbType = b.dataset.l; this.p_board(p); }));
  }

  // ================================================================ profile (+ moderation for mods)
  async p_profile(p) {
    const m = this.me, st = m.stats || {}; const tx = (await this.run(api('/transactions'))) || [];
    p.innerHTML = `<h2>${esc(m.username)} <span class="dim sm">UID ${esc(m.uid)}</span></h2><div class="grid"><div class="tile"><b>Career</b>${['kills', 'pvpKills', 'bossKills', 'wins', 'missions', 'deaths', 'discoveries'].map((k) => `<div class="stat"><span class="dim">${k}</span><span>${fmt(st[k] || 0)}</span></div>`).join('')}<div class="stat"><span class="dim">damage dealt</span><span>${fmt(st.damage || 0)}</span></div><div class="stat"><span class="dim">distance sailed</span><span>${(((st.sailed || 0) / 1000)).toFixed(1)} km</span></div><div class="stat"><span class="dim">highest ship tier</span><span>${st.maxTier || 0}</span></div></div>
      <div class="tile"><b>Fleet (${m.owned.length}/${shipSlots(m.level)})</b>${m.owned.map((o) => `<div class="stat"><span>${esc(SHIP_BY_ID[o.shipId]?.name)}</span><span>${Math.round(o.hp * 100)}%</span></div>`).join('')}</div></div>
      <h3>RECENT TRANSACTIONS (server ledger)</h3><table><tr><th>Reason</th><th>Currency</th><th>Δ</th><th>Balance</th></tr>${tx.slice(0, 15).map((t) => `<tr><td>${esc(t.reason)}</td><td>${t.currency}</td><td class="${t.delta < 0 ? 'tr' : 'tg'}">${t.delta > 0 ? '+' : ''}${fmt(t.delta)}</td><td>${fmt(t.balance_after)}</td></tr>`).join('')}</table>
      <h3>REPORT / BLOCK A PLAYER</h3><div class="row"><input id="rp-u" type="text" placeholder="Username" style="width:160px"><select id="rp-k" style="width:130px"><option value="voice">Voice abuse</option><option value="chat">Chat abuse</option><option value="player">Griefing</option><option value="cheat">Cheating</option></select><input id="rp-r" type="text" placeholder="Reason" style="flex:1"><button id="rp-go">Report</button><button id="rp-block">Block</button></div>
      ${m.isMod ? '<h3>MODERATION</h3><div id="mod"></div>' : ''}`;
    $('#rp-go', p).onclick = () => this.run(api('/report', { username: $('#rp-u').value, kind: $('#rp-k').value, reason: $('#rp-r').value }), 'Report submitted');
    $('#rp-block', p).onclick = () => this.run(api('/block', { username: $('#rp-u').value }), 'Player blocked');
    if (m.isMod) { const rep = (await this.run(api('/mod/reports'))) || []; $('#mod', p).innerHTML = `<table><tr><th>#</th><th>Kind</th><th>Target</th><th>By</th><th>Reason</th><th></th></tr>${rep.filter((r) => r.status !== 'closed').map((r) => `<tr><td>${r.id}</td><td>${r.kind}</td><td>${esc(r.target)}</td><td>${esc(r.reporter)}</td><td>${esc(r.reason)}</td><td><button class="sm" data-mu="${esc(r.target)}">Mute 30m</button> <button class="sm dng" data-ban="${esc(r.target)}">Ban</button> <button class="sm" data-rs="${r.id}">Close</button></td></tr>`).join('')}</table>`;
      p.querySelectorAll('[data-mu]').forEach((b) => (b.onclick = () => this.run(api('/mod/mute', { username: b.dataset.mu, minutes: 30 }), 'Muted')));
      p.querySelectorAll('[data-ban]').forEach((b) => (b.onclick = () => confirm('Ban ' + b.dataset.ban + '?') && this.run(api('/mod/ban', { username: b.dataset.ban }), 'Banned')));
      p.querySelectorAll('[data-rs]').forEach((b) => (b.onclick = async () => { await this.run(api('/mod/resolve', { id: +b.dataset.rs })); this.p_profile(p); })); }
  }

  // ================================================================ settings
  p_settings(p) { p.innerHTML = this.settingsHtml(); this.bindSettings(p); }
  settingsHtml() {
    const s = this.settings, a = Audio.vol, touch = this.c.controls.touchOn;
    const rg = (id, label, v, min, max, step) => `<div style="margin:6px 0"><div class="row sp sm"><span>${label}</span><b id="${id}-v">${v}</b></div><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></div>`;
    return `<h2>SETTINGS</h2><div class="tabs" id="st-tabs"><button data-st="gen" class="on">General</button><button data-st="btn">🎮 Button layout</button></div><div id="st-gen"><div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(280px,1fr))"><div class="tile"><b>Discord voice</b><div class="sm dim" style="margin:6px 0">Paste a Discord voice-channel invite link. A 🎧 button appears in the menu; chat command /discord opens it.</div><input id="s-dc" placeholder="https://discord.gg/yourcode" value="${esc(localStorage.getItem('wc_discord') || '')}"><div id="s-dce" class="sm tr"></div></div><div class="tile"><b>Graphics</b><div class="sm dim" style="margin-top:6px">Quality preset (reloads the game)</div><select id="s-preset">${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${k === s.preset ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
      <div class="hint" style="margin-top:8px">WARSHIP COMMAND — Developed by Sourabh Tilawat</div><label class="row sm" style="margin-top:8px"><input type="checkbox" id="s-glb" ${s.glb !== false ? 'checked' : ''} style="width:auto"> Custom 3D models (GLB ships, mountains, marine life)</label><label class="row sm"><input type="checkbox" id="s-callouts" ${s.callouts !== false ? 'checked' : ''} style="width:auto"> Voice callouts (bridge officer)</label><label class="row sm">Voice lines <select id="s-voicemode"><option value="key" ${(s.voiceMode || 'key') === 'key' ? 'selected' : ''}>Key alerts only</option><option value="all" ${s.voiceMode === 'all' ? 'selected' : ''}>All lines</option></select></label><label class="row sm">Voice volume <input type="range" id="s-voicevol" min="0" max="150" value="${Math.round((s.voiceVol ?? 1) * 100)}" style="flex:1"></label><label class="row sm"><input type="checkbox" id="s-cine" ${s.cinematic !== false ? 'checked' : ''} style="width:auto"> Cinematic slow-motion on kills and big hits</label><label class="row sm"><input type="checkbox" id="s-aim" ${s.aimAssist !== false ? 'checked' : ''} style="width:auto"> Aim assist (snaps aim to enemies near the crosshair, with lead)</label><label class="row sm"><input type="checkbox" id="s-perf" ${s.perf ? 'checked' : ''} style="width:auto"> Performance mode (low detail, no sea life/crew/aurora — for weak phones)</label><div class="row" style="margin:4px 0"><button id="s-tut" class="sm">▶ Replay tutorial</button></div><label class="row sm"><input type="checkbox" id="s-auto" ${s.autoQuality !== false ? 'checked' : ''} style="width:auto"> Auto-adjust resolution to keep FPS</label><label class="row sm"><input type="checkbox" id="s-fps" ${s.showFps ? 'checked' : ''} style="width:auto"> Show FPS / ping</label>${rg('s-fov', 'Field of view', s.fov || 65, 50, 90, 1)}${rg('s-shake', 'Camera shake', s.shake ?? 1, 0, 1.5, 0.1)}</div>
      <div class="tile"><b>Audio</b>${rg('s-vm', 'Master', a.master, 0, 1, 0.05)}${rg('s-vs', 'Effects', a.sfx, 0, 1, 0.05)}${rg('s-vu', 'Music', a.music, 0, 1, 0.05)}</div>
      <div class="tile"><b>Controls</b>${rg('s-sens', 'Look sensitivity', s.sens || 1, 0.3, 3, 0.1)}<label class="row sm"><input type="checkbox" id="s-inv" ${s.invertY ? 'checked' : ''} style="width:auto"> Invert Y</label></div>'}</div>
      ${this.me?.access === 2 ? `<div class="tile" style="grid-column:1/-1"><b class="tg">⭐ Owner panel</b><div class="hint">Give any username the full game (every ship, mission, region and slot unlocked), or take it back. Enforced on the server.</div><div class="row" style="gap:6px;margin-top:6px"><input id="ow-u" type="text" placeholder="Username" maxlength="16" style="flex:1"><button class="pri" id="ow-give">Give full game</button><button id="ow-take">Remove</button></div><div id="ow-msg" class="sm" style="min-height:18px;margin-top:4px"></div><div id="ow-list" class="sm"></div></div>` : this.me?.access === 1 ? '<div class="tile" style="grid-column:1/-1"><b class="tg">⭐ Full game unlocked</b><div class="hint">The owner has unlocked every ship, mission and region for your account.</div></div>' : ''}
      <div class="tile"><b>Voice chat</b><div class="hint">Real WebRTC voice. Hold <kbd>V</kbd> (or the PTT button) to talk. Nothing is transmitted until you press it.</div>${rg('s-vv', 'Voice volume', Voice.vol, 0, 1, 0.05)}<div class="row" style="margin-top:6px"><button id="s-mic">Enable microphone</button><span id="s-micst" class="hint">${Voice.micOk ? 'Microphone ready' : Voice.supported ? 'Not enabled' : 'Not supported in this browser'}</span></div></div></div></div><div id="st-btn" class="hidden">${HudCfg.settingsHtml(this.c.controls)}<div class="tile"><b>🎮 Button layout</b><div class="sm dim" style="margin:6px 0">Move, resize and re-colour every on-screen control (joystick, fire, boost, brake, weapon slots…) exactly where your thumbs want them - like PUBG. Changes are saved on this device.</div>
      <label class="sm dim">Show on-screen buttons</label><select id="s-touch">${['auto', 'on', 'off'].map((k) => `<option value="${k}" ${(localStorage.getItem('wc_touchmode') || 'auto') === k ? 'selected' : ''}>${k === 'auto' ? 'Auto-detect (touch screens)' : k === 'on' ? 'Always on' : 'Off (keyboard / gamepad)'}</option>`).join('')}</select>
      <button id="s-edit" class="pri" style="margin-top:10px;width:100%">✎ Customise button layout</button>
      <div class="row" style="margin-top:10px;gap:6px"><button id="s-sc1">Buttons bigger</button><button id="s-sc2">Buttons smaller</button><button id="s-rst">Reset layout</button></div>
      <label class="row sm" style="margin-top:10px"><input type="checkbox" id="s-lh" ${localStorage.getItem('wc_lefthand') === '1' ? 'checked' : ''} style="width:auto"> Left-handed layout (swap joystick and fire sides)</label>
      ${rg('s-bop', 'Button opacity', +(localStorage.getItem('wc_touch_op') || 0.85), 0.25, 1, 0.05)}
      <div class="hint">In the editor: tap a control to select it, drag to move, use the slider to resize. Controls never overlap the HUD panels - the editor keeps them on screen.</div></div></div>`;
  }
  bindSettings(p) {
    const s = this.settings, save = () => this.c.saveSettings(); const rv = (id, fn) => { const e = $('#' + id, p); if (!e) return; e.oninput = () => { $('#' + id + '-v', p).textContent = e.value; fn(+e.value); }; };
    $('#s-dc', p).onchange = (e) => { const v = e.target.value.trim(); if (v && !DISCORD_RE.test(v)) { $('#s-dce', p).textContent = 'Must be a discord.gg/… or discord.com/invite/… link'; return; } $('#s-dce', p).textContent = ''; localStorage.setItem('wc_discord', v); this.toast(v ? 'Discord link saved' : 'Discord link cleared'); };
    $('#s-preset', p).onchange = (e) => { s.preset = e.target.value; save(); location.reload(); };
    if ($('#ow-u', p)) { const msg = (t, bad) => { const m = $('#ow-msg', p); m.textContent = t; m.style.color = bad ? '#ff6b5e' : '#2fd47a'; };
      const refresh = async () => { try { const r = await api('/admin/access'); $('#ow-list', p).innerHTML = 'Full-open accounts: ' + (r.users.map((u) => `<b>${u.username}</b>${u.access === 2 ? ' (owner)' : ''}`).join(', ') || 'none'); } catch (e) { /* ignore */ } };
      const act = (on) => async () => { try { const r = await api('/admin/access', { username: $('#ow-u', p).value.trim(), on }); msg(on ? `${r.username} now has the full game${r.shipsAdded ? ' (+' + r.shipsAdded + ' ships)' : ''}` : `${r.username}: full-open removed`); refresh(); } catch (e) { msg(e.message, true); } };
      $('#ow-give', p).onclick = act(true); $('#ow-take', p).onclick = act(false); refresh(); }
    $('#s-callouts', p).onchange = (e) => { s.callouts = e.target.checked; save(); }; $('#s-voicemode', p).onchange = (e) => { s.voiceMode = e.target.value; save(); }; $('#s-voicevol', p).oninput = (e) => { s.voiceVol = e.target.value / 100; save(); };
    $('#s-cine', p).onchange = (e) => { s.cinematic = e.target.checked; save(); };
    $('#s-aim', p).onchange = (e) => { s.aimAssist = e.target.checked; save(); };
    $('#s-perf', p).onchange = (e) => { s.perf = e.target.checked; save(); location.reload(); };
    $('#s-tut', p).onclick = () => { document.querySelectorAll('.modal').forEach((m) => m.remove()); Tutorial.show(); };
    $('#s-glb', p).onchange = (e) => { s.glb = e.target.checked; save(); location.reload(); };
    $('#s-auto', p).onchange = (e) => { s.autoQuality = e.target.checked; save(); if (!e.target.checked) this.c.game.setPixelScale(1); };
    $('#s-fps', p).onchange = (e) => { s.showFps = e.target.checked; save(); };
    rv('s-fov', (v) => { s.fov = v; save(); }); rv('s-shake', (v) => { s.shake = v; save(); });
    rv('s-vm', (v) => { Audio.setVolumes({ master: v }); save(); }); rv('s-vs', (v) => { Audio.setVolumes({ sfx: v }); save(); }); rv('s-vu', (v) => { Audio.setVolumes({ music: v }); save(); });
    rv('s-sens', (v) => { s.sens = v; this.c.controls.s.sens = v; save(); }); $('#s-inv', p).onchange = (e) => { s.invertY = e.target.checked; this.c.controls.s.invertY = e.target.checked; save(); };
    rv('s-vv', (v) => { Voice.setVol(v); s.voiceVol = v; save(); });
    $('#s-mic', p).onclick = async () => { Audio.init(); await Voice.init(); try { await Voice.enableMic(); Voice.start(); $('#s-micst', p).textContent = 'Microphone ready'; this.toast('Voice enabled'); } catch (e) { this.toast(e.message, 'bad'); } };
    const c = this.c.controls; const startEdit = (inBattle) => { if (!c.touchEl) c.buildTouch(); if (!c.touchEl) { this.toast('Touch controls are off — set Touch controls to On', 'bad'); return; } document.querySelectorAll('.modal').forEach((m) => m.remove()); document.getElementById('menu')?.classList.add('hidden'); c.onEditDone = () => { if (inBattle) { c.showTouch(true); } else { c.showTouch(false); document.getElementById('menu')?.classList.remove('hidden'); } }; c.setEditing(true); };
    for (const tb of p.querySelectorAll('#st-tabs button')) tb.onclick = () => { p.querySelectorAll('#st-tabs button').forEach((x) => x.classList.toggle('on', x === tb)); $('#st-gen', p).classList.toggle('hidden', tb.dataset.st !== 'gen'); $('#st-btn', p).classList.toggle('hidden', tb.dataset.st !== 'btn'); };
    HudCfg.bindSettings(p, this.c.controls);
    $('#s-lh', p)?.addEventListener('change', (e) => { localStorage.setItem('wc_lefthand', e.target.checked ? '1' : '0'); this.c.controls.mirror(!e.target.checked, false); });
    rv('s-bop', (v) => { this.c.controls.opacity = v; localStorage.setItem('wc_touch_op', v); this.c.controls.touchEl?.style.setProperty('--tbo', v); });
    $('#s-edit', p)?.addEventListener('click', () => startEdit(!!document.querySelector('#hud:not(.hidden)')));
    $('#s-touch', p)?.addEventListener('change', (e) => { localStorage.setItem('wc_touchmode', e.target.value); location.reload(); });
    $('#s-sc1', p)?.addEventListener('click', () => c.scaleAll(1.12)); $('#s-sc2', p)?.addEventListener('click', () => c.scaleAll(0.9)); $('#s-rst', p)?.addEventListener('click', () => c.resetLayout());
  }

  // ================================================================ in-battle pause
  showPause() {
    if (document.pointerLockElement) document.exitPointerLock();
    const m = this.modal(`<h2 class="tg" style="margin:0 0 10px">PAUSED</h2><div class="hint">The battle keeps running — your ship is vulnerable outside safe harbours.</div><div class="row" style="margin:12px 0;flex-wrap:wrap"><button class="pri" id="pz-res">Resume</button><button id="pz-ctl">✎ Controls</button><button id="pz-set">Settings</button><button class="dng" id="pz-leave">Leave battle</button><button class="dng" id="pz-exit">⏻ Exit game</button></div><div id="pz-body"></div>`, (mm) => {
      $('#pz-res', mm).onclick = () => mm.remove(); $('#pz-leave', mm).onclick = () => { mm.remove(); this.c.leave(); }; $('#pz-exit', mm).onclick = () => quitGame();
      $('#pz-ctl', mm).onclick = () => { mm.remove(); const c = this.c.controls; if (!c.touchEl) c.buildTouch(); if (!c.touchEl) return this.toast('Touch controls are off — enable them in Settings', 'bad'); c.onEditDone = () => c.showTouch(true); c.setEditing(true); };
      $('#pz-set', mm).onclick = () => { $('#pz-body', mm).innerHTML = this.settingsHtml(); this.bindSettings($('#pz-body', mm)); };
    }); m.dataset.sticky = ''; this.pauseEl = m; delete m.dataset.sticky;
  }
}
