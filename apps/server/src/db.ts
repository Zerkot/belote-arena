import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export type DB = DatabaseSync;

export function openDb(file: string): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  migrate(db);
  return db;
}

const MIGRATIONS: string[] = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pass_hash TEXT,
    is_guest INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
  );
  CREATE TABLE ratings (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mode TEXT NOT NULL,
    rating REAL NOT NULL,
    rd REAL NOT NULL,
    vol REAL NOT NULL,
    games INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    peak REAL NOT NULL,
    last_game_at INTEGER,
    PRIMARY KEY (user_id, mode)
  );
  CREATE INDEX ratings_mode_rating ON ratings(mode, rating DESC);
  CREATE TABLE games (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    mode TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    ended_at INTEGER NOT NULL,
    score0 INTEGER NOT NULL,
    score1 INTEGER NOT NULL,
    winner_team INTEGER NOT NULL,
    hands TEXT NOT NULL
  );
  CREATE TABLE game_players (
    game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
    seat INTEGER NOT NULL,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    team INTEGER NOT NULL,
    is_bot INTEGER NOT NULL,
    abandoned INTEGER NOT NULL DEFAULT 0,
    rating_before REAL,
    rating_after REAL,
    rd_after REAL,
    PRIMARY KEY (game_id, seat)
  );
  CREATE INDEX game_players_user ON game_players(user_id);
  CREATE TABLE user_stats (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    hands INTEGER NOT NULL DEFAULT 0,
    takes INTEGER NOT NULL DEFAULT 0,
    takes_made INTEGER NOT NULL DEFAULT 0,
    capots INTEGER NOT NULL DEFAULT 0,
    belotes INTEGER NOT NULL DEFAULT 0,
    tricks INTEGER NOT NULL DEFAULT 0,
    abandons INTEGER NOT NULL DEFAULT 0
  );
  `,
  `
  CREATE TABLE friendships (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    friend_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
    created_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, friend_id)
  );
  CREATE INDEX friendships_friend ON friendships(friend_id, status);
  `,
  // Une seule cote par variante (belote, coinche) au lieu d'une par cadence : on garde la cote
  // la plus jouée, on additionne parties et victoires, on garde le meilleur record.
  `
  CREATE TABLE ratings_merge AS
    SELECT user_id, v AS mode, rating, rd, vol, tg AS games, tw AS wins, pk AS peak, last_game_at FROM (
      SELECT r.*, v,
        ROW_NUMBER() OVER (PARTITION BY user_id, v ORDER BY games DESC, last_game_at DESC) AS rn,
        SUM(games) OVER (PARTITION BY user_id, v) AS tg,
        SUM(wins) OVER (PARTITION BY user_id, v) AS tw,
        MAX(peak) OVER (PARTITION BY user_id, v) AS pk
      FROM (SELECT *, CASE WHEN mode LIKE 'coinche-%' THEN 'coinche' ELSE 'belote' END AS v FROM ratings
            WHERE mode IN ('blitz', 'rapide', 'classique', 'coinche-blitz', 'coinche-rapide', 'coinche-classique')) r
    ) WHERE rn = 1;
  DELETE FROM ratings WHERE mode IN ('blitz', 'rapide', 'classique', 'coinche-blitz', 'coinche-rapide', 'coinche-classique');
  INSERT INTO ratings (user_id, mode, rating, rd, vol, games, wins, peak, last_game_at)
    SELECT user_id, mode, rating, rd, vol, games, wins, peak, last_game_at FROM ratings_merge;
  DROP TABLE ratings_merge;
  `,
  // Statistiques de fréquentation (page réservée à l'éditeur) : joueurs actifs par jour,
  // visiteurs anonymes par jour (identifiant aléatoire), compteurs du jour (parties contre l'IA…).
  `
  CREATE TABLE IF NOT EXISTS activity (
    day TEXT NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (day, user_id)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS visits (
    day TEXT NOT NULL,
    vid TEXT NOT NULL,
    PRIMARY KEY (day, vid)
  ) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS daily_counts (
    day TEXT NOT NULL,
    key TEXT NOT NULL,
    n INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (day, key)
  ) WITHOUT ROWID;
  INSERT OR IGNORE INTO activity (day, user_id)
    SELECT DISTINCT date(g.ended_at / 1000 + 3600, 'unixepoch'), gp.user_id
    FROM game_players gp JOIN games g ON g.id = gp.game_id WHERE gp.user_id IS NOT NULL;
  `,
];

function migrate(db: DB) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
  const row = db.prepare('SELECT v FROM schema_version').get() as { v: number } | undefined;
  let v = row?.v ?? 0;
  if (!row) db.prepare('INSERT INTO schema_version (v) VALUES (0)').run();
  while (v < MIGRATIONS.length) {
    db.exec('BEGIN');
    try {
      db.exec(MIGRATIONS[v]!);
      v++;
      db.prepare('UPDATE schema_version SET v = ?').run(v);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }
}

export function tx<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
