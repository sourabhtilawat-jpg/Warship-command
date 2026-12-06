// REST API: accounts, shipyard, economy, missions board, alliances, leaderboards, moderation.
import crypto from 'node:crypto';
import express from 'express';
import * as DB from './db.js';
import * as AL from './alliance.js';
import { SHIPS, SHIP_BY_ID, CAT_UNLOCK, UPGRADE_CATS, swapOptions, upgradeCost, shipSlots, levelFromXp, MISSIONS, LOGIN_REWARDS } from '../shared/data.js';
import { questList, claimQuest, achievementList, checkAchievements } from './progress.js';

const USER_RE = /^[A-Za-z0-9_]{3,16}$/;
export const FLAGS = ['flag_default', 'flag_usa', 'flag_uk', 'flag_pirate', 'flag_red', 'flag_blue', 'flag_green', 'flag_black', 'flag_gold'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const PAINT_COST = 250;

// -------- tiny rate limiter (per IP + bucket name)
const buckets = new Map();
function limit(name, perMin) {
  return (req, res, next) => {
    const k = name + ':' + req.ip; const now = Date.now(); let b = buckets.get(k);
    if (!b || now - b.t > 60000) b = { t: now, n: 0 }; b.n++; buckets.set(k, b);
    if (b.n > perMin) return res.status(429).json({ error: 'Too many requests, slow down.' });
    next();
  };
}
setInterval(() => { const n = Date.now(); for (const [k, b] of buckets) if (n - b.t > 120000) buckets.delete(k); }, 60000);

export function makeApi(hub) {
  const r = express.Router();
  r.use(express.json({ limit: '20kb' }));
  const wrap = (fn) => (req, res) => { try { const out = fn(req, res); if (out !== undefined) res.json(out); } catch (e) { res.status(400).json({ error: e.message }); } };
  const auth = (req, res, next) => {
    const h = req.headers.authorization || ''; const p = DB.playerByToken(h.startsWith('Bearer ') ? h.slice(7) : '');
    if (!p) return res.status(401).json({ error: 'Not logged in' });
    if (p.banned) return res.status(403).json({ error: 'Account banned' });
    req.p = p; next();
  };
  const mod = (req, res, next) => (req.p.is_mod ? next() : res.status(403).json({ error: 'Moderators only' }));

  // ---------- accounts
  r.post('/register', limit('reg', 8), wrap((req) => {
    const { username, password } = req.body || {};
    if (!USER_RE.test(username || '')) throw new Error('Username: 3-16 letters, numbers or _');
    if (typeof password !== 'string' || password.length < 6 || password.length > 100) throw new Error('Password must be at least 6 characters');
    if (DB.q.get('SELECT 1 FROM players WHERE username=?', username)) throw new Error('Username already taken');
    // the owner name is reserved: with OWNER_KEY set it needs that key; with no key configured only the very first registration can claim it
    const wantsOwner = DB.isOwnerName(username); const ok = process.env.OWNER_KEY;
    if (wantsOwner) { if (ok ? String(req.body?.ownerKey || '') !== ok : DB.ownerExists()) throw new Error('That username is reserved'); }
    const id = DB.createPlayer(username, password);
    if (wantsOwner) { DB.q.run('UPDATE players SET access=2 WHERE id=?', id); DB.syncFullOpen(id); }
    if ((process.env.MOD_USERS || '').split(',').map((s) => s.trim().toLowerCase()).includes(username.toLowerCase())) DB.q.run('UPDATE players SET is_mod=1 WHERE id=?', id);
    return { token: DB.newSession(id) };
  }));
  r.post('/login', limit('login', 15), wrap((req) => {
    const { username, password } = req.body || {};
    const p = DB.q.get('SELECT * FROM players WHERE username=?', String(username || ''));
    if (!p || !DB.verifyPassword(String(password || ''), p.salt, p.hash)) throw new Error('Invalid username or password');
    if (p.banned) throw new Error('This account is banned');
    DB.syncFullOpen(p.id);
    return { token: DB.newSession(p.id) };
  }));
  r.post('/logout', auth, wrap((req) => { DB.q.run('DELETE FROM sessions WHERE player_id=?', req.p.id); return { ok: true }; }));

  const profile = (p) => {
    DB.syncFullOpen(p.id); p = DB.q.get('SELECT * FROM players WHERE id=?', p.id) || p;   // party rooms: everything unlocked
    const lv = levelFromXp(p.xp); const owned = DB.ownedShips(p.id); const st = DB.getStats(p.id); st.maxTier = DB.maxTierOwned(p.id);
    const a = AL.allianceOf(p.id);
    return {
      id: p.id, uid: p.uid, username: p.username, gold: p.gold, tokens: p.tokens, xp: p.xp, level: lv.level, lvInto: lv.into, lvNeed: lv.need,
      activeShip: p.active_ship, slots: DB.fullOpen(p) ? 99 : shipSlots(lv.level), access: p.access | 0, stats: st, alliance: a ? { id: a.id, name: a.name, tag: a.tag, role: a.role } : null,
      isMod: !!p.is_mod, created: p.created, online: !!hub.byPid.get(p.id),
      owned: owned.map((o) => ({ id: o.id, shipId: o.shipId, upgrades: o.upgrades, paint: o.paint, flag: o.flag, hp: o.hp })),
      today: DB.dayKey(), loginAvailable: p.last_login_day !== DB.dayKey(), loginStreak: p.login_streak,
    };
  };
  r.get('/me', auth, wrap((req) => profile(req.p)));
  r.get('/profile/:name', limit('prof', 60), wrap((req) => {
    const p = DB.q.get('SELECT * FROM players WHERE username=?', req.params.name); if (!p) throw new Error('Player not found');
    const pr = profile(p); const a = AL.allianceOf(p.id);
    return { username: p.username, uid: p.uid, level: pr.level, stats: pr.stats, alliance: a ? { name: a.name, tag: a.tag } : null, online: pr.online, created: p.created, highestTier: pr.stats.maxTier, ships: pr.owned.length };
  }));
  r.get('/transactions', auth, wrap((req) => DB.q.all('SELECT currency,delta,reason,balance_after,ts FROM transactions WHERE player_id=? ORDER BY id DESC LIMIT 60', req.p.id)));
  r.get('/rooms', wrap(() => hub.listRooms()));

  r.post('/daily', auth, wrap((req) => {
    const today = DB.dayKey(), y = DB.dayKey(new Date(Date.now() - 86400000));
    return DB.tx(() => {
      const p = DB.q.get('SELECT last_login_day, login_streak FROM players WHERE id=?', req.p.id);
      if (p.last_login_day === today) throw new Error('Already claimed today');
      const streak = p.last_login_day === y ? p.login_streak + 1 : 1; const rw = LOGIN_REWARDS[(streak - 1) % 7];
      DB.q.run('UPDATE players SET last_login_day=?, login_streak=? WHERE id=?', today, streak, req.p.id);
      DB.addCurrency(req.p.id, 'gold', rw.gold, 'daily login');
      if (rw.tokens) DB.addCurrency(req.p.id, 'tokens', rw.tokens, 'daily login');
      return { streak, reward: rw };
    });
  }));

  // ---------- rewarded ads: the server owns the reward. A ticket is issued before the ad, claimed after it,
  // and must be at least AD_MIN_WATCH seconds old, single use, rate-limited (cooldown + daily cap).
  // NOTE: without AdMob server-side verification (needs a public callback URL) this caps abuse but cannot prove an ad was watched.
  const AD_REWARD = { gold: 300 }, AD_COOLDOWN = 300, AD_DAILY_MAX = 8, AD_MIN_WATCH = 12, AD_TICKET_TTL = 900;
  const adState = (pid) => { const now = DB.nowSec();
    const last = DB.q.get('SELECT claimed FROM ad_rewards WHERE player_id=? AND claimed IS NOT NULL ORDER BY claimed DESC LIMIT 1', pid)?.claimed || 0;
    const today = DB.q.get('SELECT COUNT(*) AS n FROM ad_rewards WHERE player_id=? AND claimed>=?', pid, now - (now % 86400)).n;
    return { now, wait: Math.max(0, last + AD_COOLDOWN - now), left: Math.max(0, AD_DAILY_MAX - today) }; };
  r.get('/ads/status', auth, wrap((req) => { const s = adState(req.p.id); return { gold: AD_REWARD.gold, wait: s.wait, left: s.left }; }));
  r.post('/ads/ticket', auth, limit('adt', 20), wrap((req) => {
    const s = adState(req.p.id); if (s.left <= 0) throw new Error('No more ad rewards today'); if (s.wait > 0) throw new Error(`Next ad reward in ${s.wait}s`);
    const nonce = crypto.randomBytes(12).toString('hex');
    DB.q.run('DELETE FROM ad_rewards WHERE player_id=? AND claimed IS NULL', req.p.id);
    DB.q.run('INSERT INTO ad_rewards(player_id,nonce,issued) VALUES(?,?,?)', req.p.id, nonce, s.now); return { nonce };
  }));
  r.post('/ads/claim', auth, limit('adc', 20), wrap((req) => DB.tx(() => {
    const t = DB.q.get('SELECT * FROM ad_rewards WHERE player_id=? AND nonce=?', req.p.id, String(req.body?.nonce || ''));
    if (!t || t.claimed) throw new Error('Invalid or used ad ticket'); const s = adState(req.p.id);
    if (s.now - t.issued < AD_MIN_WATCH) throw new Error('Ad not finished'); if (s.now - t.issued > AD_TICKET_TTL) throw new Error('Ad ticket expired');
    if (s.left <= 0 || s.wait > 0) throw new Error('Ad reward not available yet');
    DB.q.run('UPDATE ad_rewards SET claimed=? WHERE id=?', s.now, t.id); DB.addCurrency(req.p.id, 'gold', AD_REWARD.gold, 'rewarded ad');
    return { gold: AD_REWARD.gold, wait: AD_COOLDOWN, left: s.left - 1 };
  })));

  // ---------- shipyard (all purchases are validated + charged server-side in a DB transaction)
  const owned = (pid, shipId) => DB.q.get('SELECT * FROM ships_owned WHERE player_id=? AND ship_id=?', pid, shipId);
  r.post('/ships/buy', auth, limit('buy', 30), wrap((req) => {
    const def = SHIP_BY_ID[req.body?.shipId]; if (!def) throw new Error('Unknown ship');
    const lv = DB.gateLevel({ ...req.p, level: levelFromXp(req.p.xp).level });
    if (owned(req.p.id, def.id)) throw new Error('You already own this ship');
    if (lv < def.level) throw new Error(`Requires player level ${def.level}`);
    if (lv < CAT_UNLOCK[def.cat]) throw new Error(`Category unlocks at level ${CAT_UNLOCK[def.cat]}`);
    const count = DB.q.get('SELECT COUNT(*) AS n FROM ships_owned WHERE player_id=?', req.p.id).n;
    if (count >= shipSlots(lv)) throw new Error('No free ship slots - level up for more');
    DB.tx(() => {
      if (def.cost.gold) DB.addCurrency(req.p.id, 'gold', -def.cost.gold, 'buy:' + def.id);
      if (def.cost.tokens) DB.addCurrency(req.p.id, 'tokens', -def.cost.tokens, 'buy:' + def.id);
      DB.q.run('INSERT INTO ships_owned(player_id,ship_id,upgrades,paint,flag,hp,bought_ts) VALUES(?,?,?,?,?,?,?)', req.p.id, def.id, '{}', '#808080', 'flag_default', 1, DB.nowSec());
    });
    checkAchievements(req.p.id);
    return profile(DB.q.get('SELECT * FROM players WHERE id=?', req.p.id));
  }));
  r.post('/ships/select', auth, wrap((req) => {
    if (!owned(req.p.id, req.body?.shipId)) throw new Error('You do not own this ship');
    if (hub.byPid.get(req.p.id)?.room) throw new Error('Leave battle before changing ships');
    DB.q.run('UPDATE players SET active_ship=? WHERE id=?', req.body.shipId, req.p.id);
    return profile(DB.q.get('SELECT * FROM players WHERE id=?', req.p.id));
  }));
  r.post('/ships/upgrade', auth, limit('upg', 40), wrap((req) => {
    const { shipId, cat } = req.body || {}; const def = SHIP_BY_ID[shipId]; const row = owned(req.p.id, shipId);
    if (!def || !row) throw new Error('You do not own this ship'); if (!UPGRADE_CATS[cat]) throw new Error('Unknown upgrade');
    if (hub.byPid.get(req.p.id)?.room) throw new Error('Leave battle to upgrade');
    const up = JSON.parse(row.upgrades || '{}'); const next = (up[cat] || 0) + 1; if (next > 4) throw new Error('Already at Legendary');
    const cost = upgradeCost(def, next);
    DB.tx(() => {
      DB.addCurrency(req.p.id, 'gold', -cost.gold, `upgrade:${shipId}:${cat}:${next}`);
      if (cost.tokens) DB.addCurrency(req.p.id, 'tokens', -cost.tokens, `upgrade:${shipId}:${cat}:${next}`);
      up[cat] = next; DB.q.run('UPDATE ships_owned SET upgrades=? WHERE id=?', JSON.stringify(up), row.id);
    });
    return profile(DB.q.get('SELECT * FROM players WHERE id=?', req.p.id));
  }));
  r.post('/ships/weapon', auth, limit('wpn', 40), wrap((req) => {
    const { shipId, slot, weapon } = req.body || {}; const def = SHIP_BY_ID[shipId]; const row = owned(req.p.id, shipId);
    if (!def || !row) throw new Error('You do not own this ship'); if (hub.byPid.get(req.p.id)?.room) throw new Error('Leave battle to refit');
    const i = Math.floor(+slot); if (!(i >= 0 && i < def.loadout.length)) throw new Error('Bad slot');
    const up = JSON.parse(row.upgrades || '{}'); const opt = swapOptions(def, i, up).find((o) => o.id === weapon); if (!opt) throw new Error('That weapon cannot be mounted here');
    DB.tx(() => {
      if (opt.gold) DB.addCurrency(req.p.id, 'gold', -opt.gold, `refit:${shipId}:${i}:${weapon}`);
      up.slots = { ...(up.slots || {}) }; if (weapon === def.loadout[i][0]) delete up.slots[i]; else up.slots[i] = weapon;
      DB.q.run('UPDATE ships_owned SET upgrades=? WHERE id=?', JSON.stringify(up), row.id);
    });
    return profile(DB.q.get('SELECT * FROM players WHERE id=?', req.p.id));
  }));
  r.post('/ships/repair', auth, wrap((req) => {
    const row = owned(req.p.id, req.body?.shipId); if (!row) throw new Error('You do not own this ship');
    if (hub.byPid.get(req.p.id)?.room) throw new Error('Leave battle to repair');
    const def = SHIP_BY_ID[row.ship_id]; const cost = Math.round((1 - row.hp) * Math.max(100, def.cost.gold * 0.04));
    if (cost <= 0) throw new Error('Ship is undamaged');
    DB.tx(() => { DB.addCurrency(req.p.id, 'gold', -cost, 'repair:' + def.id); DB.q.run('UPDATE ships_owned SET hp=1 WHERE id=?', row.id); });
    return profile(DB.q.get('SELECT * FROM players WHERE id=?', req.p.id));
  }));
  r.post('/ships/paint', auth, wrap((req) => {
    const { shipId, paint, flag } = req.body || {}; const row = owned(req.p.id, shipId); if (!row) throw new Error('You do not own this ship');
    const newPaint = paint && HEX.test(paint) ? paint : row.paint; const newFlag = FLAGS.includes(flag) ? flag : row.flag;
    DB.tx(() => { if (newPaint !== row.paint) DB.addCurrency(req.p.id, 'gold', -PAINT_COST, 'paint'); DB.q.run('UPDATE ships_owned SET paint=?, flag=? WHERE id=?', newPaint, newFlag, row.id); });
    return profile(DB.q.get('SELECT * FROM players WHERE id=?', req.p.id));
  }));

  // ---------- missions / quests / achievements
  r.get('/missions', auth, wrap((req) => {
    const prog = Object.fromEntries(DB.q.all('SELECT mission_id, completions FROM mission_progress WHERE player_id=?', req.p.id).map((x) => [x.mission_id, x.completions]));
    return { missions: MISSIONS.map((m) => ({ ...m, completions: prog[m.id] || 0, locked: DB.gateLevel(req.p) < m.minLevel })), quests: questList(req.p.id), achievements: achievementList(req.p.id) };
  }));
  r.post('/quests/claim', auth, wrap((req) => { const q = claimQuest(req.p.id, req.body?.id); hub.refreshPlayer(req.p.id); return { quest: q, me: profile(DB.q.get('SELECT * FROM players WHERE id=?', req.p.id)) }; }));

  // ---------- leaderboards
  r.get('/leaderboard', wrap((req) => {
    const type = req.query.type || 'xp';
    if (type === 'alliances') return AL.standings();
    if (type === 'salvage') return DB.q.all('SELECT p.username AS username, p.level AS level, MIN(r.secs) AS value FROM salvage_runs r JOIN players p ON p.id = r.player_id GROUP BY r.player_id ORDER BY value ASC LIMIT 50').map((x, i) => ({ rank: i + 1, ...x, value: Math.round(x.value * 10) / 10 }));
    const col = { xp: 'xp', kills: 'kills', pvp: 'pvpKills', wins: 'wins', bosses: 'bossKills' }[type] || 'xp';
    const rows = DB.q.all('SELECT username, level, xp, stats FROM players').map((p) => { const st = JSON.parse(p.stats || '{}'); return { username: p.username, level: p.level, xp: p.xp, kills: st.kills || 0, pvpKills: st.pvpKills || 0, wins: st.wins || 0, bossKills: st.bossKills || 0, value: col === 'xp' ? p.xp : st[col] || 0 }; });
    return rows.sort((a, b) => b.value - a.value).slice(0, 50).map((x, i) => ({ rank: i + 1, ...x }));
  }));

  // ---------- alliances
  const refresh = (...pids) => pids.forEach((p) => hub.refreshPlayer(p));
  r.get('/alliance/list', auth, wrap(() => AL.list()));
  r.get('/alliance/mine', auth, wrap((req) => {
    const a = AL.allianceOf(req.p.id);
    const inv = AL.myInvites(req.p.id);
    if (!a) return { alliance: null, invites: inv, createCost: AL.CREATE_COST, logos: AL.LOGOS, patterns: AL.PATTERNS };
    const info = AL.info(a.id, hub.onlinePids());
    return { alliance: info, role: a.role, requests: a.role !== 'member' ? AL.requests(req.p.id) : [], invites: inv };
  }));
  r.get('/alliance/:id', auth, wrap((req) => AL.info(+req.params.id, hub.onlinePids())));
  r.post('/alliance/create', auth, limit('alcreate', 5), wrap((req) => { const id = AL.create(req.p.id, req.body || {}); refresh(req.p.id); return { id }; }));
  r.post('/alliance/request', auth, wrap((req) => { AL.request(req.p.id, +req.body?.id); return { ok: true }; }));
  r.post('/alliance/invite', auth, wrap((req) => { const pid = AL.invite(req.p.id, String(req.body?.username || '')); hub.sendToPid(pid, { t: 'toast', msg: 'You received an alliance invite!' }); return { ok: true }; }));
  r.post('/alliance/accept-invite', auth, wrap((req) => { AL.acceptInvite(req.p.id, +req.body?.id); refresh(req.p.id); return { ok: true }; }));
  r.post('/alliance/decline-invite', auth, wrap((req) => { AL.declineInvite(req.p.id, +req.body?.id); return { ok: true }; }));
  r.post('/alliance/accept-request', auth, wrap((req) => { AL.acceptRequest(req.p.id, +req.body?.pid); refresh(+req.body.pid); hub.sendToPid(+req.body.pid, { t: 'toast', msg: 'Your alliance request was accepted!' }); return { ok: true }; }));
  r.post('/alliance/reject-request', auth, wrap((req) => { AL.rejectRequest(req.p.id, +req.body?.pid); return { ok: true }; }));
  r.post('/alliance/kick', auth, wrap((req) => { AL.kick(req.p.id, +req.body?.pid); refresh(+req.body.pid); return { ok: true }; }));
  r.post('/alliance/role', auth, wrap((req) => { AL.setRole(req.p.id, +req.body?.pid, req.body?.role); return { ok: true }; }));
  r.post('/alliance/leave', auth, wrap((req) => { AL.leave(req.p.id); refresh(req.p.id); return { ok: true }; }));
  r.post('/alliance/announce', auth, wrap((req) => { const a = AL.announce(req.p.id, req.body?.text); for (const c of hub.allianceMembersOnline(a.aid)) hub.send(c, { t: 'chat', ch: 'alliance', from: 'ANNOUNCEMENT', text: a.text }); return { ok: true }; }));
  r.post('/alliance/donate', auth, wrap((req) => { AL.donate(req.p.id, +req.body?.amount); refresh(req.p.id); return { ok: true }; }));
  r.post('/alliance/war', auth, wrap((req) => { AL.declareWar(req.p.id, +req.body?.id); hub.warCache.t = 0; return { ok: true }; }));
  r.post('/alliance/ceasefire', auth, wrap((req) => { const m = AL.ceasefire(req.p.id, +req.body?.warId); hub.warCache.t = 0; return { msg: m }; }));

  // ---------- reports / moderation
  r.post('/report', auth, limit('report', 10), wrap((req) => {
    const { username, kind, reason } = req.body || {}; const t = DB.q.get('SELECT id FROM players WHERE username=?', String(username || ''));
    if (!t) throw new Error('Player not found'); if (!['player', 'voice', 'chat', 'cheat'].includes(kind)) throw new Error('Bad report kind');
    DB.q.run('INSERT INTO reports(reporter_id,target_id,kind,reason,ts) VALUES(?,?,?,?,?)', req.p.id, t.id, kind, String(reason || '').slice(0, 400), DB.nowSec());
    return { ok: true };
  }));
  // ---------- owner panel: grant / revoke full-open access to any username
  const ownerOnly = (req) => { if ((req.p.access | 0) !== 2) { const e = new Error('Owner only'); throw e; } };
  r.get('/admin/access', auth, wrap((req) => { ownerOnly(req); return { users: DB.listFullOpen() }; }));
  r.post('/admin/access', auth, limit('adm', 30), wrap((req) => { ownerOnly(req); const out = DB.setAccess(req.body?.username, !!req.body?.on); const c = hub.byPid.get(DB.q.get('SELECT id FROM players WHERE username=?', out.username).id); if (c) { c.p = DB.q.get('SELECT * FROM players WHERE id=?', c.p.id); hub.send(c, { t: 'toast', msg: out.access ? '⭐ Full game unlocked by the owner' : 'Full-open access removed' }); } return out; }));
  r.post('/block', auth, wrap((req) => { const t = DB.q.get('SELECT id FROM players WHERE username=?', String(req.body?.username || '')); if (!t) throw new Error('Player not found'); DB.q.run('INSERT OR IGNORE INTO blocks(player_id,blocked_id) VALUES(?,?)', req.p.id, t.id); const c = hub.byPid.get(req.p.id); if (c) c.blocked.add(t.id); return { ok: true }; }));
  r.get('/mod/reports', auth, mod, wrap(() => DB.q.all(`SELECT r.id,r.kind,r.reason,r.ts,r.status,a.username AS reporter,b.username AS target FROM reports r JOIN players a ON a.id=r.reporter_id JOIN players b ON b.id=r.target_id ORDER BY r.id DESC LIMIT 100`)));
  r.post('/mod/mute', auth, mod, wrap((req) => { const t = DB.q.get('SELECT id FROM players WHERE username=?', String(req.body?.username || '')); if (!t) throw new Error('Player not found'); const until = DB.nowSec() + Math.min(7 * 86400, Math.max(1, +req.body.minutes || 30) * 60); DB.q.run('UPDATE players SET muted=? WHERE id=?', until, t.id); const c = hub.byPid.get(t.id); if (c) c.mutedUntil = until; return { ok: true }; }));
  r.post('/mod/ban', auth, mod, wrap((req) => { const t = DB.q.get('SELECT id FROM players WHERE username=?', String(req.body?.username || '')); if (!t) throw new Error('Player not found'); DB.q.run('UPDATE players SET banned=1 WHERE id=?', t.id); DB.q.run('DELETE FROM sessions WHERE player_id=?', t.id); const c = hub.byPid.get(t.id); if (c) c.ws.close(4005, 'banned'); return { ok: true }; }));
  r.post('/mod/resolve', auth, mod, wrap((req) => { DB.q.run(`UPDATE reports SET status='closed' WHERE id=?`, +req.body?.id); return { ok: true }; }));

  // ---------- voice configuration (WebRTC ICE servers come from env; never hard-code secrets)
  r.get('/voice/config', auth, wrap(() => {
    const ice = [{ urls: (process.env.STUN_URLS || 'stun:stun.l.google.com:19302').split(',') }];
    if (process.env.TURN_URL) ice.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER || '', credential: process.env.TURN_PASS || '' });
    const dc = /^https:\/\/(discord\.gg|discord\.com\/invite|discordapp\.com\/invite)\/[A-Za-z0-9-]{2,40}$/.test(process.env.DISCORD_INVITE || '') ? process.env.DISCORD_INVITE : '';
    return { iceServers: ice, turnConfigured: !!process.env.TURN_URL, discord: dc };
  }));
  r.get('/health', wrap(() => ({ ok: true, rooms: hub.rooms.size, players: hub.byPid.size })));
  return r;
}
