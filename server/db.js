// Persistence layer. Uses Node's built-in SQLite (no native build step).
// For production scale, swap this module for PostgreSQL - see docs/ARCHITECTURE.md and server/schema.sql.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { levelFromXp, START_GOLD, START_TOKENS, SHIP_BY_ID, SHIPS, MAX_LEVEL } from '../shared/data.js';

const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'data', 'warship.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
db.exec(fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
// access: 0 = normal, 1 = full-open (everything unlocked, granted by the owner), 2 = owner. Added by migration so old databases keep working.
if (!db.prepare('PRAGMA table_info(players)').all().some((c) => c.name === 'access')) db.exec('ALTER TABLE players ADD COLUMN access INTEGER NOT NULL DEFAULT 0');

export const q = {
  get: (sql, ...a) => db.prepare(sql).get(...a),
  all: (sql, ...a) => db.prepare(sql).all(...a),
  run: (sql, ...a) => db.prepare(sql).run(...a),
};
let txDepth = 0;
export function tx(fn) { // re-entrant: outermost = BEGIN IMMEDIATE, nested = SAVEPOINT
  const outer = txDepth === 0, sp = 'sp' + txDepth;
  db.exec(outer ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${sp}`); txDepth++;
  try { const r = fn(); txDepth--; db.exec(outer ? 'COMMIT' : `RELEASE ${sp}`); return r; }
  catch (e) { txDepth--; db.exec(outer ? 'ROLLBACK' : `ROLLBACK TO ${sp}; RELEASE ${sp}`); throw e; }
}

// ---------- accounts ----------
const now = () => Math.floor(Date.now() / 1000);
export function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  const h = crypto.scryptSync(pw, salt, 64).toString('hex');
  return { salt, hash: h };
}
export function verifyPassword(pw, salt, hash) {
  const h = crypto.scryptSync(pw, salt, 64);
  const b = Buffer.from(hash, 'hex');
  return b.length === h.length && crypto.timingSafeEqual(h, b);
}
export function createPlayer(username, password) {
  const { salt, hash } = hashPassword(password);
  const uid = 'WC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  return tx(() => {
    const r = q.run('INSERT INTO players(uid,username,salt,hash,gold,tokens,xp,level,created,last_seen,stats) VALUES(?,?,?,?,?,?,0,1,?,?,?)',
      uid, username, salt, hash, START_GOLD, START_TOKENS, now(), now(), '{}');
    const id = Number(r.lastInsertRowid);
    q.run('INSERT INTO transactions(player_id,currency,delta,reason,balance_after,ts) VALUES(?,?,?,?,?,?)', id, 'gold', START_GOLD, 'starting funds', START_GOLD, now());
    q.run('INSERT INTO ships_owned(player_id,ship_id,upgrades,paint,flag,hp,bought_ts) VALUES(?,?,?,?,?,?,?)', id, 'viper', '{}', '#b5322b', 'flag_default', 1, now());
    q.run('UPDATE players SET active_ship=? WHERE id=?', 'viper', id);
    return id;
  });
}
export function newSession(playerId) {
  const token = crypto.randomBytes(32).toString('hex');
  q.run('INSERT INTO sessions(token,player_id,expires) VALUES(?,?,?)', token, playerId, now() + 7 * 86400);
  return token;
}
export function playerByToken(token) {
  if (!token || typeof token !== 'string' || token.length !== 64) return null;
  const s = q.get('SELECT player_id, expires FROM sessions WHERE token=?', token);
  if (!s || s.expires < now()) return null;
  return q.get('SELECT * FROM players WHERE id=?', s.player_id);
}

// ---------- economy: ALL currency changes go through here (server-authoritative, logged) ----------
export function addCurrency(playerId, currency, delta, reason) {
  if (currency !== 'gold' && currency !== 'tokens') throw new Error('bad currency');
  delta = Math.trunc(delta);
  if (!delta) return null;
  return tx(() => {
    const p = q.get(`SELECT ${currency} AS bal FROM players WHERE id=?`, playerId);
    if (!p) throw new Error('no player');
    const nb = p.bal + delta;
    if (nb < 0) throw new Error('Insufficient ' + currency);
    q.run(`UPDATE players SET ${currency}=? WHERE id=?`, nb, playerId);
    q.run('INSERT INTO transactions(player_id,currency,delta,reason,balance_after,ts) VALUES(?,?,?,?,?,?)', playerId, currency, delta, reason, nb, now());
    return nb;
  });
}
export function addXp(playerId, xp) {
  const p = q.get('SELECT xp, level FROM players WHERE id=?', playerId);
  const nx = p.xp + Math.max(0, Math.trunc(xp));
  const lv = levelFromXp(nx).level;
  q.run('UPDATE players SET xp=?, level=? WHERE id=?', nx, lv, playerId);
  return { xp: nx, level: lv, leveledUp: lv > p.level };
}

// ---------- stats ----------
export function getStats(playerId) { return JSON.parse(q.get('SELECT stats FROM players WHERE id=?', playerId)?.stats || '{}'); }
export function bumpStat(playerId, key, n = 1) {
  const st = getStats(playerId);
  st[key] = (st[key] || 0) + n;
  q.run('UPDATE players SET stats=? WHERE id=?', JSON.stringify(st), playerId);
  return st;
}
export function setStatMax(playerId, key, v) {
  const st = getStats(playerId);
  if ((st[key] || 0) < v) { st[key] = v; q.run('UPDATE players SET stats=? WHERE id=?', JSON.stringify(st), playerId); }
  return st;
}

// ---------- period keys for daily/weekly quests ----------
export function dayKey(d = new Date()) { return d.toISOString().slice(0, 10); }
export function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return t.getUTCFullYear() + '-W' + Math.ceil(((t - y0) / 86400000 + 1) / 7);
}

export function ownedShips(playerId) {
  return q.all('SELECT * FROM ships_owned WHERE player_id=?', playerId).map((r) => ({
    id: r.id, shipId: r.ship_id, upgrades: JSON.parse(r.upgrades || '{}'), paint: r.paint, flag: r.flag, hp: r.hp, def: SHIP_BY_ID[r.ship_id],
  }));
}
export function maxTierOwned(playerId) {
  let m = 0; for (const s of ownedShips(playerId)) m = Math.max(m, s.def?.tierRank || 0); return m;
}
export const nowSec = now;

// ---------- owner / full-open access (server-authoritative) ----------
export const OWNER_NAME = (process.env.OWNER_USERNAME || 'Sourabhtilawat').toLowerCase();
export const isOwnerName = (u) => String(u || '').toLowerCase() === OWNER_NAME;
export let PARTY_OPEN = false;                       // room-code (party) games: every player gets every ship, max level, plenty of gold
export const setPartyOpen = (v) => { PARTY_OPEN = !!v; };
export const fullOpen = (p) => !!p && (PARTY_OPEN || (p.access | 0) >= 1);
/** Level used for every unlock gate: full-open accounts are treated as max level, everyone else gets their real level. */
export const gateLevel = (p) => (fullOpen(p) ? MAX_LEVEL : p.level);
export const ownerExists = () => !!q.get('SELECT 1 FROM players WHERE access=2');
/** Make sure a full-open account owns every ship (adds missing ones, never removes anything). Returns number added. */
export function syncFullOpen(playerId) {
  const p = q.get('SELECT access FROM players WHERE id=?', playerId); if (!fullOpen(p)) return 0;
  if (PARTY_OPEN) { const g = q.get('SELECT gold FROM players WHERE id=?', playerId); if (g && g.gold < 2000000) addCurrency(playerId, 'gold', 2000000 - g.gold, 'party_open'); }
  let n = 0; const have = new Set(q.all('SELECT ship_id FROM ships_owned WHERE player_id=?', playerId).map((r) => r.ship_id));
  tx(() => { for (const s of SHIPS) if (!have.has(s.id)) { q.run('INSERT INTO ships_owned(player_id,ship_id,upgrades,paint,flag,hp,bought_ts) VALUES(?,?,?,?,?,?,?)', playerId, s.id, '{}', '#b5322b', 'flag_default', 1, now()); n++; } });
  return n;
}
/** Owner-only: grant or revoke full-open access. Owner accounts can't be changed. */
export function setAccess(username, on) {
  const t = q.get('SELECT id, access, username FROM players WHERE username=?', String(username || '')); if (!t) throw new Error('No such player');
  if (t.access === 2) throw new Error('The owner account cannot be changed');
  q.run('UPDATE players SET access=? WHERE id=?', on ? 1 : 0, t.id); const added = on ? syncFullOpen(t.id) : 0;
  return { username: t.username, access: on ? 1 : 0, shipsAdded: added };
}
export const listFullOpen = () => q.all('SELECT username, access FROM players WHERE access>=1 ORDER BY access DESC, username');
