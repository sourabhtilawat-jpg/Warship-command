// Alliance system: creation, membership, roles, wars, ceasefires, donations, tournaments.
import * as DB from './db.js';

const now = DB.nowSec;
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _-]{2,19}$/;
const TAG_RE = /^[A-Za-z0-9]{2,4}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const LOGOS = ['anchor', 'skull', 'star', 'eagle', 'shield', 'trident', 'wave', 'crown'];
export const PATTERNS = ['stripes', 'cross', 'diagonal', 'solid', 'quarters'];
export const CREATE_COST = 15000;
const E = (m) => { throw new Error(m); };

export const allianceOf = (pid) => DB.q.get('SELECT m.alliance_id AS id, m.role, a.name, a.tag FROM alliance_members m JOIN alliances a ON a.id=m.alliance_id WHERE m.player_id=?', pid);
const isOfficer = (m) => m && (m.role === 'leader' || m.role === 'officer');
export const levelOfXp = (xp) => 1 + Math.floor(Math.sqrt(xp / 400));

export function create(pid, a) {
  const p = DB.q.get('SELECT level, access FROM players WHERE id=?', pid);
  if (DB.gateLevel(p) < 5) E('Reach level 5 to found an alliance');
  if (allianceOf(pid)) E('Leave your current alliance first');
  if (!NAME_RE.test(a.name || '')) E('Name: 3-20 letters, numbers, space, _ or -');
  if (!TAG_RE.test(a.tag || '')) E('Tag: 2-4 letters or numbers');
  const logo = LOGOS.includes(a.logo) ? a.logo : 'anchor', pat = PATTERNS.includes(a.pattern) ? a.pattern : 'stripes';
  const c1 = COLOR_RE.test(a.color1 || '') ? a.color1 : '#1f6feb', c2 = COLOR_RE.test(a.color2 || '') ? a.color2 : '#ffffff';
  return DB.tx(() => {
    if (DB.q.get('SELECT 1 FROM alliances WHERE name=?', a.name)) E('Alliance name already taken');
    DB.addCurrency(pid, 'gold', -CREATE_COST, 'alliance:create');
    const r = DB.q.run('INSERT INTO alliances(name,tag,logo,color1,color2,flag_pattern,leader_id,created) VALUES(?,?,?,?,?,?,?,?)', a.name, a.tag.toUpperCase(), logo, c1, c2, pat, pid, now());
    const id = Number(r.lastInsertRowid);
    DB.q.run('INSERT INTO alliance_members(player_id,alliance_id,role,joined) VALUES(?,?,?,?)', pid, id, 'leader', now());
    return id;
  });
}
export function info(aid, onlineSet = new Set()) {
  const a = DB.q.get('SELECT * FROM alliances WHERE id=?', aid); if (!a) E('Alliance not found');
  const members = DB.q.all('SELECT m.player_id AS pid, m.role, m.contribution, p.username, p.level FROM alliance_members m JOIN players p ON p.id=m.player_id WHERE m.alliance_id=? ORDER BY CASE m.role WHEN \'leader\' THEN 0 WHEN \'officer\' THEN 1 ELSE 2 END, m.contribution DESC', aid)
    .map((m) => ({ ...m, online: onlineSet.has(m.pid) }));
  const wars = DB.q.all(`SELECT w.*, a1.name AS a_name, a2.name AS b_name FROM alliance_wars w JOIN alliances a1 ON a1.id=w.a_id JOIN alliances a2 ON a2.id=w.b_id WHERE (w.a_id=? OR w.b_id=?) AND w.status!='ended' AND w.ends>?`, aid, aid, now())
    .map((w) => ({ id: w.id, enemyId: w.a_id === aid ? w.b_id : w.a_id, enemy: w.a_id === aid ? w.b_name : w.a_name, status: w.cf_until > now() ? 'ceasefire' : w.status, ends: w.ends, cfUntil: w.cf_until, myScore: w.a_id === aid ? w.score_a : w.score_b, theirScore: w.a_id === aid ? w.score_b : w.score_a, cfRequestedByMe: w.cf_req === aid }));
  const terr = DB.q.all('SELECT id FROM territories WHERE owner=?', aid).map((t) => t.id);
  return { ...a, level: levelOfXp(a.xp), members, wars, territories: terr };
}
export function list() {
  return DB.q.all('SELECT a.id,a.name,a.tag,a.logo,a.color1,a.color2,a.flag_pattern,a.xp,a.kills,a.war_score,a.territory_points,(SELECT COUNT(*) FROM alliance_members m WHERE m.alliance_id=a.id) AS members FROM alliances a ORDER BY a.war_score DESC, a.xp DESC LIMIT 50')
    .map((a) => ({ ...a, level: levelOfXp(a.xp) }));
}
export function request(pid, aid) {
  if (allianceOf(pid)) E('Already in an alliance');
  if (!DB.q.get('SELECT 1 FROM alliances WHERE id=?', aid)) E('Alliance not found');
  DB.q.run('INSERT OR REPLACE INTO alliance_invites(alliance_id,player_id,kind,ts) VALUES(?,?,?,?)', aid, pid, 'request', now());
}
export function invite(by, username) {
  const m = allianceOf(by); if (!isOfficer(m)) E('Only leaders/officers can invite');
  const t = DB.q.get('SELECT id FROM players WHERE username=?', username); if (!t) E('Player not found');
  if (allianceOf(t.id)) E('Player already in an alliance');
  DB.q.run('INSERT OR REPLACE INTO alliance_invites(alliance_id,player_id,kind,ts) VALUES(?,?,?,?)', m.id, t.id, 'invite', now());
  return t.id;
}
export function myInvites(pid) { return DB.q.all(`SELECT i.alliance_id AS id, a.name, a.tag FROM alliance_invites i JOIN alliances a ON a.id=i.alliance_id WHERE i.player_id=? AND i.kind='invite'`, pid); }
export function requests(by) {
  const m = allianceOf(by); if (!isOfficer(m)) E('Only leaders/officers can view requests');
  return DB.q.all(`SELECT i.player_id AS pid, p.username, p.level FROM alliance_invites i JOIN players p ON p.id=i.player_id WHERE i.alliance_id=? AND i.kind='request'`, m.id);
}
function addMember(pid, aid) {
  const n = DB.q.get('SELECT COUNT(*) AS n FROM alliance_members WHERE alliance_id=?', aid).n;
  const a = DB.q.get('SELECT xp FROM alliances WHERE id=?', aid);
  if (n >= 20 + levelOfXp(a.xp) * 5) E('Alliance is full');
  DB.q.run('INSERT INTO alliance_members(player_id,alliance_id,role,joined) VALUES(?,?,?,?)', pid, aid, 'member', now());
  DB.q.run('DELETE FROM alliance_invites WHERE player_id=?', pid);
}
export function acceptInvite(pid, aid) {
  if (allianceOf(pid)) E('Already in an alliance');
  if (!DB.q.get(`SELECT 1 FROM alliance_invites WHERE alliance_id=? AND player_id=? AND kind='invite'`, aid, pid)) E('No such invite');
  DB.tx(() => addMember(pid, aid));
}
export function declineInvite(pid, aid) { DB.q.run(`DELETE FROM alliance_invites WHERE alliance_id=? AND player_id=? AND kind='invite'`, aid, pid); }
export function acceptRequest(by, targetPid) {
  const m = allianceOf(by); if (!isOfficer(m)) E('Only leaders/officers can accept requests');
  if (!DB.q.get(`SELECT 1 FROM alliance_invites WHERE alliance_id=? AND player_id=? AND kind='request'`, m.id, targetPid)) E('No such request');
  if (allianceOf(targetPid)) { DB.q.run('DELETE FROM alliance_invites WHERE player_id=?', targetPid); E('Player already joined another alliance'); }
  DB.tx(() => addMember(targetPid, m.id));
}
export function rejectRequest(by, targetPid) { const m = allianceOf(by); if (!isOfficer(m)) E('No permission'); DB.q.run(`DELETE FROM alliance_invites WHERE alliance_id=? AND player_id=? AND kind='request'`, m.id, targetPid); }
export function kick(by, targetPid) {
  const m = allianceOf(by), t = allianceOf(targetPid);
  if (!isOfficer(m) || !t || t.id !== m.id) E('No permission');
  if (t.role === 'leader' || (t.role === 'officer' && m.role !== 'leader')) E('Cannot remove this member');
  DB.q.run('DELETE FROM alliance_members WHERE player_id=?', targetPid);
}
export function setRole(by, targetPid, role) {
  const m = allianceOf(by), t = allianceOf(targetPid);
  if (!m || m.role !== 'leader' || !t || t.id !== m.id) E('Only the leader can change roles');
  if (!['officer', 'member', 'leader'].includes(role)) E('Bad role');
  DB.tx(() => {
    if (role === 'leader') { DB.q.run(`UPDATE alliance_members SET role='officer' WHERE player_id=?`, by); DB.q.run('UPDATE alliances SET leader_id=? WHERE id=?', targetPid, m.id); }
    DB.q.run('UPDATE alliance_members SET role=? WHERE player_id=?', role, targetPid);
  });
}
export function leave(pid) {
  const m = allianceOf(pid); if (!m) E('Not in an alliance');
  const n = DB.q.get('SELECT COUNT(*) AS n FROM alliance_members WHERE alliance_id=?', m.id).n;
  if (m.role === 'leader' && n > 1) E('Transfer leadership before leaving');
  DB.tx(() => {
    DB.q.run('DELETE FROM alliance_members WHERE player_id=?', pid);
    if (n === 1) { DB.q.run('DELETE FROM alliance_invites WHERE alliance_id=?', m.id); DB.q.run(`UPDATE alliance_wars SET status='ended' WHERE a_id=? OR b_id=?`, m.id, m.id); DB.q.run('UPDATE territories SET owner=0 WHERE owner=?', m.id); DB.q.run('DELETE FROM alliances WHERE id=?', m.id); }
  });
}
export function announce(by, text) {
  const m = allianceOf(by); if (!isOfficer(m)) E('Only leaders/officers can post announcements');
  text = String(text || '').slice(0, 300);
  DB.q.run('UPDATE alliances SET announcement=? WHERE id=?', text, m.id);
  return { aid: m.id, text };
}
export function donate(pid, amount) {
  const m = allianceOf(pid); if (!m) E('Not in an alliance');
  amount = Math.trunc(amount); if (!(amount >= 100)) E('Minimum donation is 100 gold');
  DB.tx(() => {
    DB.addCurrency(pid, 'gold', -amount, 'alliance:donate');
    DB.q.run('UPDATE alliances SET gold=gold+?, xp=xp+? WHERE id=?', amount, Math.round(amount / 10), m.id);
    DB.q.run('UPDATE alliance_members SET contribution=contribution+? WHERE player_id=?', amount, pid);
  });
}
export function declareWar(by, enemyId) {
  const m = allianceOf(by); if (!isOfficer(m)) E('Only leaders/officers can declare war');
  if (enemyId === m.id) E('Cannot declare war on yourself');
  if (!DB.q.get('SELECT 1 FROM alliances WHERE id=?', enemyId)) E('Alliance not found');
  const ex = DB.q.get(`SELECT id FROM alliance_wars WHERE status!='ended' AND ends>? AND ((a_id=? AND b_id=?) OR (a_id=? AND b_id=?))`, now(), m.id, enemyId, enemyId, m.id);
  if (ex) E('A war already exists between these alliances');
  DB.q.run(`INSERT INTO alliance_wars(a_id,b_id,status,started,ends) VALUES(?,?,'war',?,?)`, m.id, enemyId, now(), now() + 3 * 86400);
}
export function ceasefire(by, warId) {
  const m = allianceOf(by); if (!isOfficer(m)) E('Only leaders/officers can negotiate');
  const w = DB.q.get(`SELECT * FROM alliance_wars WHERE id=? AND status='war' AND ends>?`, warId, now());
  if (!w || (w.a_id !== m.id && w.b_id !== m.id)) E('War not found');
  if (w.cf_req && w.cf_req !== m.id) { DB.q.run('UPDATE alliance_wars SET cf_until=?, cf_req=0 WHERE id=?', now() + 2 * 3600, warId); return 'Ceasefire active for 2 hours'; }
  DB.q.run('UPDATE alliance_wars SET cf_req=? WHERE id=?', m.id, warId); return 'Ceasefire proposed. The enemy leadership must accept.';
}
export function standings() {
  return DB.q.all('SELECT id,name,tag,logo,color1,war_score,territory_points,kills,xp FROM alliances ORDER BY war_score + territory_points*5 + kills DESC LIMIT 25').map((a, i) => ({ ...a, rank: i + 1, score: a.war_score + a.territory_points * 5 + a.kills }));
}
