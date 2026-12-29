import {
  DEFAULT_RATING, HandResult, HistoryPoint, LeaderboardEntry, MODES, ModeId, ProfileResponse, PublicUser,
  Rating, RatingChange, RecentGame, RoomKind, Team, UserStats, VARIANTS, Variant, VariantRating, decayForInactivity, isVariant, teamOf, updateTeams,
} from '@belote/engine';
import { DB, tx } from './db.js';

export interface UserRow {
  id: number;
  username: string;
  pass_hash: string | null;
  is_guest: number;
  created_at: number;
  last_seen: number;
}

export const toPublicUser = (u: UserRow): PublicUser => ({
  id: u.id,
  username: u.username,
  isGuest: !!u.is_guest,
  createdAt: u.created_at,
});

export interface SeatRecord {
  seat: number;
  userId: number | null;
  name: string;
  isBot: boolean;
  abandoned: boolean;
}

export interface GameRecordInput {
  id: string;
  kind: RoomKind;
  mode: ModeId;
  createdAt: number;
  winner: Team;
  scores: [number, number];
  history: HandResult[];
  seats: SeatRecord[];
}

const DAY = 86_400_000;

/** Jour calendaire à Paris, « AAAA-MM-JJ ». */
const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
export const dayKey = (t: number = Date.now()) => dayFmt.format(t);

export interface AdminStats {
  generatedAt: number;
  days: { day: string; visitors: number; players: number; signups: number; online: number; practice: number }[];
  periods: Record<'today' | 'week' | 'month', { visitors: number; players: number; signups: number; online: number; practice: number; loyal: number }>;
  totals: { accounts: number; guests: number; games: number };
}

export class Store {
  constructor(private db: DB) {}

  // ---------------- Utilisateurs

  createUser(username: string, passHash: string | null, isGuest: boolean): UserRow {
    const now = Date.now();
    const r = this.db
      .prepare('INSERT INTO users (username, pass_hash, is_guest, created_at, last_seen) VALUES (?, ?, ?, ?, ?)')
      .run(username, passHash, isGuest ? 1 : 0, now, now);
    this.db.prepare('INSERT INTO user_stats (user_id) VALUES (?)').run(Number(r.lastInsertRowid));
    return this.userById(Number(r.lastInsertRowid))!;
  }

  userById(id: number): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
  }

  userByName(username: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM users WHERE username = ?').get(username) as UserRow | undefined;
  }

  upgradeGuest(id: number, username: string, passHash: string): UserRow {
    this.db.prepare('UPDATE users SET username = ?, pass_hash = ?, is_guest = 0 WHERE id = ?').run(username, passHash, id);
    return this.userById(id)!;
  }

  /**
   * Supprime un compte : cotes, statistiques et amitiés partent avec lui ; dans l'historique
   * des parties des autres joueurs, il devient « Joueur supprimé ».
   */
  deleteUser(id: number) {
    tx(this.db, () => {
      this.db.prepare("UPDATE game_players SET name = 'Joueur supprimé' WHERE user_id = ?").run(id);
      this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
  }

  touch(id: number) {
    this.db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(Date.now(), id);
    this.markActive(id);
  }

  // ---------------- Fréquentation

  /** Le joueur a été actif aujourd'hui. */
  markActive(id: number) {
    this.db.prepare('INSERT OR IGNORE INTO activity (day, user_id) VALUES (?, ?)').run(dayKey(), id);
  }

  /** Visite anonyme (identifiant aléatoire du navigateur) ou évènement compté (partie contre l'IA). */
  hit(vid: string, event: 'visit' | 'practice') {
    const day = dayKey();
    this.db.prepare('INSERT OR IGNORE INTO visits (day, vid) VALUES (?, ?)').run(day, vid);
    if (event === 'practice') {
      this.db.prepare('INSERT INTO daily_counts (day, key, n) VALUES (?, ?, 1) ON CONFLICT(day, key) DO UPDATE SET n = n + 1').run(day, 'practice');
    }
  }

  /** On ne garde les visites anonymes que 90 jours. */
  pruneVisits() {
    this.db.prepare('DELETE FROM visits WHERE day < ?').run(dayKey(Date.now() - 90 * DAY));
  }

  adminStats(): AdminStats {
    const now = Date.now();
    const keys = Array.from({ length: 30 }, (_, i) => dayKey(now - (29 - i) * DAY));
    const from = keys[0]!;
    const count = (sql: string, ...args: (string | number)[]) => (this.db.prepare(sql).get(...args) as { n: number }).n;
    const byDay = (sql: string) => new Map((this.db.prepare(sql).all(from) as { day: string; n: number }[]).map((r) => [r.day, r.n]));
    const visitors = byDay('SELECT day, COUNT(*) AS n FROM visits WHERE day >= ? GROUP BY day');
    const players = byDay('SELECT day, COUNT(*) AS n FROM activity WHERE day >= ? GROUP BY day');
    const practice = byDay("SELECT day, n FROM daily_counts WHERE key = 'practice' AND day >= ?");
    const signups = new Map<string, number>();
    for (const r of this.db.prepare('SELECT created_at AS t FROM users WHERE is_guest = 0 AND created_at >= ?').all(now - 31 * DAY) as { t: number }[]) {
      const d = dayKey(r.t);
      signups.set(d, (signups.get(d) ?? 0) + 1);
    }
    const online = new Map<string, number>();
    for (const r of this.db.prepare('SELECT ended_at AS t FROM games WHERE ended_at >= ?').all(now - 31 * DAY) as { t: number }[]) {
      const d = dayKey(r.t);
      online.set(d, (online.get(d) ?? 0) + 1);
    }
    const days = keys.map((day) => ({
      day,
      visitors: visitors.get(day) ?? 0,
      players: players.get(day) ?? 0,
      signups: signups.get(day) ?? 0,
      online: online.get(day) ?? 0,
      practice: practice.get(day) ?? 0,
    }));
    const period = (n: number) => {
      const since = keys[30 - n]!;
      const sum = (k: 'signups' | 'online' | 'practice') => days.slice(30 - n).reduce((s, d) => s + d[k], 0);
      return {
        visitors: count('SELECT COUNT(DISTINCT vid) AS n FROM visits WHERE day >= ?', since),
        players: count('SELECT COUNT(DISTINCT user_id) AS n FROM activity WHERE day >= ?', since),
        signups: sum('signups'),
        online: sum('online'),
        practice: sum('practice'),
        // Visiteurs revenus au moins 2 jours différents sur la période
        loyal: count('SELECT COUNT(*) AS n FROM (SELECT vid FROM visits WHERE day >= ? GROUP BY vid HAVING COUNT(*) >= 2)', since),
      };
    };
    return {
      generatedAt: now,
      days,
      periods: { today: period(1), week: period(7), month: period(30) },
      totals: {
        accounts: count('SELECT COUNT(*) AS n FROM users WHERE is_guest = 0'),
        guests: count('SELECT COUNT(*) AS n FROM users WHERE is_guest = 1'),
        games: count('SELECT COUNT(*) AS n FROM games'),
      },
    };
  }

  // ---------------- Cotes

  /** Cote actuelle d'une variante (avec remontée du RD si le joueur a été inactif). */
  rating(userId: number, variant: Variant): Rating & { games: number; wins: number; peak: number } {
    const row = this.db.prepare('SELECT * FROM ratings WHERE user_id = ? AND mode = ?').get(userId, variant) as
      | { rating: number; rd: number; vol: number; games: number; wins: number; peak: number; last_game_at: number | null }
      | undefined;
    if (!row) return { ...DEFAULT_RATING, games: 0, wins: 0, peak: DEFAULT_RATING.rating };
    const base: Rating = { rating: row.rating, rd: row.rd, vol: row.vol };
    const decayed = row.last_game_at ? decayForInactivity(base, (Date.now() - row.last_game_at) / DAY) : base;
    return { ...decayed, games: row.games, wins: row.wins, peak: row.peak };
  }

  ratings(userId: number): VariantRating[] {
    const rows = this.db.prepare('SELECT mode FROM ratings WHERE user_id = ?').all(userId) as { mode: string }[];
    return rows
      .map((r) => r.mode)
      .filter(isVariant)
      .sort((a, b) => VARIANTS.indexOf(a) - VARIANTS.indexOf(b))
      .map((variant) => {
        const x = this.rating(userId, variant);
        return { variant, rating: x.rating, rd: x.rd, games: x.games, wins: x.wins, peak: x.peak };
      });
  }

  // ---------------- Fin de partie

  /**
   * Enregistre une partie terminée, met à jour les cotes (parties classées) et les statistiques.
   * Règles anti-abandon : celui qui quitte prend une défaite quoi qu'il arrive ;
   * son partenaire ne perd pas de points si l'équipe perd.
   */
  recordGame(g: GameRecordInput): RatingChange[] {
    return tx(this.db, () => {
      const now = Date.now();
      const changes: RatingChange[] = [];
      const ratedSeats = new Map<number, { before: Rating; after: Rating }>();

      const allHumans = g.seats.every((s) => !s.isBot && s.userId !== null);
      if (g.kind === 'ranked' && allHumans) {
        const before = g.seats.map((s) => this.rating(s.userId!, MODES[g.mode].variant));
        const teams: [Rating[], Rating[]] = [
          [before[0]!, before[2]!],
          [before[1]!, before[3]!],
        ];
        const normal = updateTeams(teams, g.winner);
        const asLoss = updateTeams(teams, (1 - g.winner) as Team);
        for (const s of g.seats) {
          const t = teamOf(s.seat);
          const idx = s.seat < 2 ? 0 : 1;
          let after = normal[t]![idx]!;
          if (s.abandoned) after = t === g.winner ? asLoss[t]![idx]! : normal[t]![idx]!;
          else {
            const partner = g.seats[(s.seat + 2) % 4]!;
            if (partner.abandoned && t !== g.winner) {
              after = { ...after, rating: before[s.seat]!.rating };
            }
          }
          ratedSeats.set(s.seat, { before: before[s.seat]!, after });
        }
      }

      this.db
        .prepare('INSERT INTO games (id, kind, mode, created_at, ended_at, score0, score1, winner_team, hands) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(g.id, g.kind, g.mode, g.createdAt, now, g.scores[0], g.scores[1], g.winner, JSON.stringify(g.history));

      for (const s of g.seats) {
        const r = ratedSeats.get(s.seat);
        this.db
          .prepare(
            'INSERT INTO game_players (game_id, seat, user_id, name, team, is_bot, abandoned, rating_before, rating_after, rd_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          )
          .run(g.id, s.seat, s.userId, s.name, teamOf(s.seat), s.isBot ? 1 : 0, s.abandoned ? 1 : 0, r?.before.rating ?? null, r?.after.rating ?? null, r?.after.rd ?? null);
        if (s.userId === null || s.isBot) continue;

        if (r) {
          const won = teamOf(s.seat) === g.winner && !s.abandoned;
          const prev = this.rating(s.userId, MODES[g.mode].variant);
          this.db
            .prepare(
              `INSERT INTO ratings (user_id, mode, rating, rd, vol, games, wins, peak, last_game_at)
               VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
               ON CONFLICT(user_id, mode) DO UPDATE SET rating = excluded.rating, rd = excluded.rd, vol = excluded.vol,
                 games = games + 1, wins = wins + excluded.wins, peak = MAX(peak, excluded.rating), last_game_at = excluded.last_game_at`,
            )
            .run(s.userId, MODES[g.mode].variant, r.after.rating, r.after.rd, r.after.vol, won ? 1 : 0, Math.max(prev.peak, r.after.rating), now);
          changes.push({
            seat: s.seat,
            userId: s.userId,
            name: s.name,
            before: r.before.rating,
            after: r.after.rating,
            delta: r.after.rating - r.before.rating,
            rdAfter: r.after.rd,
          });
        }

        // Statistiques
        let hands = 0, takes = 0, takesMade = 0, capots = 0, belotes = 0, tricks = 0;
        for (const h of g.history) {
          if (h.allPassed) continue;
          hands++;
          tricks += h.tricksBySeat[s.seat] ?? 0;
          if (h.taker === s.seat) {
            takes++;
            if (h.outcome === 'made') takesMade++;
          }
          if (h.capot !== null && h.capot === teamOf(s.seat)) capots++;
          if (h.beloteSeat === s.seat && h.beloteTeam !== null) belotes++;
        }
        this.db
          .prepare(
            `UPDATE user_stats SET hands = hands + ?, takes = takes + ?, takes_made = takes_made + ?, capots = capots + ?,
             belotes = belotes + ?, tricks = tricks + ?, abandons = abandons + ? WHERE user_id = ?`,
          )
          .run(hands, takes, takesMade, capots, belotes, tricks, s.abandoned ? 1 : 0, s.userId);
      }
      return changes;
    });
  }

  // ---------------- Lecture

  leaderboard(variant: Variant, limit = 100): LeaderboardEntry[] {
    const rows = this.db
      .prepare(
        `SELECT u.username, r.rating, r.rd, r.games, r.wins, r.peak FROM ratings r JOIN users u ON u.id = r.user_id
         WHERE r.mode = ? AND u.is_guest = 0 AND r.games > 0 ORDER BY r.rating DESC LIMIT ?`,
      )
      .all(variant, limit) as Omit<LeaderboardEntry, 'rank'>[];
    return rows.map((r, i) => ({ ...r, rank: i + 1 }));
  }

  stats(userId: number): UserStats {
    const r = this.db.prepare('SELECT * FROM user_stats WHERE user_id = ?').get(userId) as Record<string, number> | undefined;
    return {
      hands: r?.hands ?? 0,
      takes: r?.takes ?? 0,
      takesMade: r?.takes_made ?? 0,
      capots: r?.capots ?? 0,
      belotes: r?.belotes ?? 0,
      tricks: r?.tricks ?? 0,
      abandons: r?.abandons ?? 0,
    };
  }

  profile(username: string): ProfileResponse | null {
    const u = this.userByName(username);
    if (!u) return null;
    const history = this.db
      .prepare(
        `SELECT g.ended_at AS t, gp.rating_after AS rating, g.mode AS mode FROM game_players gp JOIN games g ON g.id = gp.game_id
         WHERE gp.user_id = ? AND gp.rating_after IS NOT NULL ORDER BY g.ended_at ASC LIMIT 1000`,
      )
      .all(u.id) as unknown as HistoryPoint[];
    const recentRows = this.db
      .prepare(
        `SELECT g.id, g.mode, g.kind, g.ended_at, g.score0, g.score1, g.winner_team, gp.seat, gp.rating_before, gp.rating_after
         FROM game_players gp JOIN games g ON g.id = gp.game_id WHERE gp.user_id = ? ORDER BY g.ended_at DESC LIMIT 20`,
      )
      .all(u.id) as Record<string, number | string | null>[];
    const recent: RecentGame[] = recentRows.map((row) => {
      const players = this.db.prepare('SELECT seat, name FROM game_players WHERE game_id = ?').all(row.id as string) as {
        seat: number;
        name: string;
      }[];
      const seat = row.seat as number;
      const myTeam = teamOf(seat);
      const before = row.rating_before as number | null;
      const after = row.rating_after as number | null;
      return {
        id: row.id as string,
        mode: row.mode as ModeId,
        ranked: row.kind === 'ranked',
        endedAt: row.ended_at as number,
        won: (row.winner_team as number) === myTeam,
        scores: [row.score0 as number, row.score1 as number],
        myTeam,
        delta: before !== null && after !== null ? after - before : null,
        ratingAfter: after,
        partner: players.find((p) => p.seat === (seat + 2) % 4)?.name ?? '?',
        opponents: players.filter((p) => teamOf(p.seat) !== myTeam).map((p) => p.name),
      };
    });
    return { user: toPublicUser(u), ratings: this.ratings(u.id), stats: this.stats(u.id), history, recent };
  }

  // ---------------- Amis
  // Une demande A → B est une ligne (A, B, pending). Acceptée, elle devient (A, B) et (B, A) en « accepted ».

  static readonly MAX_FRIENDS = 200;

  friendIds(uid: number): number[] {
    return (this.db.prepare("SELECT friend_id FROM friendships WHERE user_id = ? AND status = 'accepted'").all(uid) as { friend_id: number }[]).map((r) => r.friend_id);
  }

  areFriends(a: number, b: number): boolean {
    return !!this.db.prepare("SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ? AND status = 'accepted'").get(a, b);
  }

  friendLists(uid: number) {
    const q = (sql: string) => this.db.prepare(sql).all(uid) as { id: number; username: string }[];
    return {
      friends: q("SELECT u.id, u.username FROM friendships f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? AND f.status = 'accepted' ORDER BY u.username"),
      incoming: q("SELECT u.id, u.username FROM friendships f JOIN users u ON u.id = f.user_id WHERE f.friend_id = ? AND f.status = 'pending' ORDER BY f.created_at DESC"),
      outgoing: q("SELECT u.id, u.username FROM friendships f JOIN users u ON u.id = f.friend_id WHERE f.user_id = ? AND f.status = 'pending' ORDER BY f.created_at DESC"),
    };
  }

  /** Demande d'ami. Si l'autre m'avait déjà demandé, on devient amis directement. */
  requestFriend(uid: number, target: number): 'sent' | 'accepted' | 'already' | 'full' {
    if (this.areFriends(uid, target)) return 'already';
    const reverse = this.db.prepare("SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ? AND status = 'pending'").get(target, uid);
    if (reverse) {
      this.acceptFriend(uid, target);
      return 'accepted';
    }
    if (this.db.prepare('SELECT 1 FROM friendships WHERE user_id = ? AND friend_id = ?').get(uid, target)) return 'already';
    const n = (this.db.prepare('SELECT COUNT(*) AS n FROM friendships WHERE user_id = ?').get(uid) as { n: number }).n;
    if (n >= Store.MAX_FRIENDS) return 'full';
    this.db.prepare("INSERT INTO friendships (user_id, friend_id, status, created_at) VALUES (?, ?, 'pending', ?)").run(uid, target, Date.now());
    return 'sent';
  }

  /** J'accepte la demande de `from`. */
  acceptFriend(uid: number, from: number): boolean {
    return tx(this.db, () => {
      const r = this.db.prepare("UPDATE friendships SET status = 'accepted' WHERE user_id = ? AND friend_id = ? AND status = 'pending'").run(from, uid);
      if (!r.changes) return false;
      this.db
        .prepare("INSERT INTO friendships (user_id, friend_id, status, created_at) VALUES (?, ?, 'accepted', ?) ON CONFLICT (user_id, friend_id) DO UPDATE SET status = 'accepted'")
        .run(uid, from, Date.now());
      return true;
    });
  }

  /** Retire un ami, refuse ou annule une demande. */
  removeFriend(uid: number, other: number) {
    this.db.prepare('DELETE FROM friendships WHERE (user_id = ? AND friend_id = ?) OR (user_id = ? AND friend_id = ?)').run(uid, other, other, uid);
  }

  bestRating(uid: number): number | null {
    const best = this.ratings(uid).sort((a, b) => b.games - a.games)[0];
    return best && best.games > 0 ? Math.round(best.rating) : null;
  }
}
