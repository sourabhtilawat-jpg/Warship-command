// Stat tracking, daily/weekly quests, achievements. All persisted + server-validated.
import * as DB from './db.js';
import { DAILY_QUESTS, WEEKLY_QUESTS, ACHIEVEMENTS } from '../shared/data.js';

const upsertQuest = (pid, qd, period, n) => {
  DB.q.run(`INSERT INTO quests(player_id,quest_id,period,progress,claimed) VALUES(?,?,?,?,0)
            ON CONFLICT(player_id,quest_id,period) DO UPDATE SET progress=MIN(?, progress+?) WHERE claimed=0`,
    pid, qd.id, period, Math.min(qd.goal, n), qd.goal, n);
};

/** Record a gameplay stat. Returns list of newly-unlocked achievements (already paid out). */
export function track(pid, stat, n = 1) {
  if (!pid || !n) return [];
  const st = DB.bumpStat(pid, stat, n);
  const d = DB.dayKey(), w = DB.weekKey();
  for (const qd of DAILY_QUESTS) if (qd.stat === stat) upsertQuest(pid, qd, d, n);
  for (const qd of WEEKLY_QUESTS) if (qd.stat === stat) upsertQuest(pid, qd, w, n);
  return checkAchievements(pid, st);
}
export function checkAchievements(pid, st = DB.getStats(pid)) {
  const out = [];
  st.maxTier = DB.maxTierOwned(pid);
  for (const a of ACHIEVEMENTS) {
    if ((st[a.stat] || 0) >= a.goal) {
      const r = DB.q.run('INSERT OR IGNORE INTO achievements(player_id,ach_id,ts) VALUES(?,?,?)', pid, a.id, DB.nowSec());
      if (r.changes > 0) {
        DB.addCurrency(pid, 'gold', a.gold, 'achievement:' + a.id);
        if (a.tokens) DB.addCurrency(pid, 'tokens', a.tokens, 'achievement:' + a.id);
        out.push(a);
      }
    }
  }
  return out;
}
export function questList(pid) {
  const d = DB.dayKey(), w = DB.weekKey();
  const get = (qd, period) => {
    const r = DB.q.get('SELECT progress, claimed FROM quests WHERE player_id=? AND quest_id=? AND period=?', pid, qd.id, period);
    return { ...qd, period: period === d ? 'daily' : 'weekly', progress: r?.progress || 0, claimed: !!r?.claimed, done: (r?.progress || 0) >= qd.goal };
  };
  return [...DAILY_QUESTS.map((q) => get(q, d)), ...WEEKLY_QUESTS.map((q) => get(q, w))];
}
export function claimQuest(pid, questId) {
  const qd = [...DAILY_QUESTS, ...WEEKLY_QUESTS].find((q) => q.id === questId);
  if (!qd) throw new Error('Unknown quest');
  const period = DAILY_QUESTS.includes(qd) ? DB.dayKey() : DB.weekKey();
  return DB.tx(() => {
    const r = DB.q.get('SELECT progress, claimed FROM quests WHERE player_id=? AND quest_id=? AND period=?', pid, qd.id, period);
    if (!r || r.progress < qd.goal) throw new Error('Quest not complete');
    if (r.claimed) throw new Error('Already claimed');
    DB.q.run('UPDATE quests SET claimed=1 WHERE player_id=? AND quest_id=? AND period=?', pid, qd.id, period);
    DB.addCurrency(pid, 'gold', qd.gold, 'quest:' + qd.id);
    if (qd.tokens) DB.addCurrency(pid, 'tokens', qd.tokens, 'quest:' + qd.id);
    DB.addXp(pid, qd.xp);
    return qd;
  });
}
export function achievementList(pid) {
  const st = DB.getStats(pid); st.maxTier = DB.maxTierOwned(pid);
  const got = new Set(DB.q.all('SELECT ach_id FROM achievements WHERE player_id=?', pid).map((r) => r.ach_id));
  return ACHIEVEMENTS.map((a) => ({ ...a, progress: Math.min(a.goal, st[a.stat] || 0), done: got.has(a.id) }));
}
