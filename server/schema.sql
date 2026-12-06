-- WARSHIP COMMAND database schema (SQLite dialect; PostgreSQL-compatible with minor type changes:
--   INTEGER PRIMARY KEY AUTOINCREMENT -> BIGSERIAL, TEXT stats/upgrades -> JSONB)
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL COLLATE NOCASE,
  salt TEXT NOT NULL, hash TEXT NOT NULL,
  gold INTEGER NOT NULL DEFAULT 0 CHECK (gold >= 0),
  tokens INTEGER NOT NULL DEFAULT 0 CHECK (tokens >= 0),
  xp INTEGER NOT NULL DEFAULT 0, level INTEGER NOT NULL DEFAULT 1,
  active_ship TEXT, created INTEGER, last_seen INTEGER,
  online INTEGER NOT NULL DEFAULT 0,
  banned INTEGER NOT NULL DEFAULT 0, muted INTEGER NOT NULL DEFAULT 0, is_mod INTEGER NOT NULL DEFAULT 0,
  login_streak INTEGER NOT NULL DEFAULT 0, last_login_day TEXT,
  stats TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, player_id INTEGER NOT NULL REFERENCES players(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS ships_owned (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id INTEGER NOT NULL REFERENCES players(id),
  ship_id TEXT NOT NULL, upgrades TEXT NOT NULL DEFAULT '{}',
  paint TEXT DEFAULT '#808080', flag TEXT DEFAULT 'flag_default',
  hp REAL NOT NULL DEFAULT 1, bought_ts INTEGER,
  UNIQUE(player_id, ship_id)
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT, player_id INTEGER NOT NULL, currency TEXT NOT NULL,
  delta INTEGER NOT NULL, reason TEXT, balance_after INTEGER, ts INTEGER
);
CREATE INDEX IF NOT EXISTS tx_player ON transactions(player_id, ts);
CREATE TABLE IF NOT EXISTS mission_progress (player_id INTEGER, mission_id TEXT, completions INTEGER DEFAULT 0, last_ts INTEGER, PRIMARY KEY(player_id, mission_id));
CREATE TABLE IF NOT EXISTS quests (player_id INTEGER, quest_id TEXT, period TEXT, progress REAL DEFAULT 0, claimed INTEGER DEFAULT 0, PRIMARY KEY(player_id, quest_id, period));
CREATE TABLE IF NOT EXISTS achievements (player_id INTEGER, ach_id TEXT, ts INTEGER, PRIMARY KEY(player_id, ach_id));
CREATE TABLE IF NOT EXISTS discoveries (player_id INTEGER, site_id TEXT, ts INTEGER, PRIMARY KEY(player_id, site_id));
CREATE TABLE IF NOT EXISTS alliances (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL COLLATE NOCASE, tag TEXT NOT NULL,
  logo TEXT DEFAULT 'anchor', color1 TEXT DEFAULT '#1f6feb', color2 TEXT DEFAULT '#ffffff', flag_pattern TEXT DEFAULT 'stripes',
  leader_id INTEGER NOT NULL, level INTEGER DEFAULT 1, xp INTEGER DEFAULT 0, gold INTEGER DEFAULT 0, tokens INTEGER DEFAULT 0,
  announcement TEXT DEFAULT '', kills INTEGER DEFAULT 0, war_score INTEGER DEFAULT 0, territory_points INTEGER DEFAULT 0, created INTEGER
);
CREATE TABLE IF NOT EXISTS alliance_members (player_id INTEGER PRIMARY KEY, alliance_id INTEGER NOT NULL REFERENCES alliances(id), role TEXT DEFAULT 'member', joined INTEGER, contribution INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS alliance_invites (id INTEGER PRIMARY KEY AUTOINCREMENT, alliance_id INTEGER, player_id INTEGER, kind TEXT, ts INTEGER, UNIQUE(alliance_id, player_id, kind));
CREATE TABLE IF NOT EXISTS alliance_wars (id INTEGER PRIMARY KEY AUTOINCREMENT, a_id INTEGER, b_id INTEGER, status TEXT, started INTEGER, ends INTEGER, score_a INTEGER DEFAULT 0, score_b INTEGER DEFAULT 0, cf_until INTEGER DEFAULT 0, cf_req INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS territories (id TEXT PRIMARY KEY, owner INTEGER, since INTEGER);
CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER, target_id INTEGER, kind TEXT, reason TEXT, evidence TEXT, ts INTEGER, status TEXT DEFAULT 'open');
CREATE TABLE IF NOT EXISTS blocks (player_id INTEGER, blocked_id INTEGER, PRIMARY KEY(player_id, blocked_id));
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS salvage_runs (player_id INTEGER, secs REAL, ts INTEGER);
CREATE TABLE IF NOT EXISTS ad_rewards (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id INTEGER NOT NULL, nonce TEXT NOT NULL UNIQUE, issued INTEGER NOT NULL, claimed INTEGER);
CREATE INDEX IF NOT EXISTS ad_rewards_player ON ad_rewards(player_id, issued);
