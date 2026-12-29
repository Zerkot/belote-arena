// Profil d'entraînement hors-ligne : cote Glicko-2 contre l'IA, gardée dans le navigateur.
import { DEFAULT_RATING, HandResult, Rating, teamOf } from '@belote/engine';
import { safeStorage } from '../state';

export interface PracticeProfile {
  name: string;
  rating: Rating;
  games: number;
  wins: number;
  peak: number;
  history: { t: number; rating: number }[];
  stats: { hands: number; takes: number; takesMade: number; capots: number; belotes: number; tricks: number };
  /** Bilan contre chaque personnage adverse : victoires, défaites, plus haut Elo battu. */
  vs?: Record<string, { w: number; l: number; best: number }>;
  /** Niveau estimé contre l'IA (pas une cote classée) et son évolution, partie après partie. */
  level?: number;
  levelHistory?: { t: number; rating: number }[];
}

export const LEVEL_START = 800;

/**
 * Niveau estimé façon Elo : ton équipe vaut la moyenne de ton niveau et de celui de ton partenaire,
 * comparée à la moyenne des deux adversaires. Ta part de l'écart compte double (tu es la moitié de l'équipe).
 */
export function updateLevel(p: PracticeProfile, partnerElo: number, oppAvg: number, won: boolean) {
  const before = p.level ?? LEVEL_START;
  const n = p.levelHistory?.length ?? 0;
  if (!p.levelHistory?.length) p.levelHistory = [{ t: Date.now() - 1, rating: before }];
  const team = (before + partnerElo) / 2;
  const expected = 1 / (1 + 10 ** ((oppAvg - team) / 400));
  const k = n < 10 ? 48 : 24;
  const after = Math.max(100, Math.min(2600, Math.round(before + 2 * k * ((won ? 1 : 0) - expected))));
  p.level = after;
  p.levelHistory!.push({ t: Date.now(), rating: after });
  if (p.levelHistory!.length > 1000) p.levelHistory!.splice(1, p.levelHistory!.length - 1000);
  return after - before;
}


const KEY = 'ba.practice';

export function loadPractice(): PracticeProfile {
  try {
    const raw = safeStorage.get(KEY);
    if (raw) return JSON.parse(raw) as PracticeProfile;
  } catch {
    /* profil corrompu : on repart à zéro */
  }
  return {
    name: 'Toi',
    rating: { ...DEFAULT_RATING },
    games: 0,
    wins: 0,
    peak: DEFAULT_RATING.rating,
    history: [],
    stats: { hands: 0, takes: 0, takesMade: 0, capots: 0, belotes: 0, tricks: 0 },
  };
}

export function savePractice(p: PracticeProfile) {
  safeStorage.set(KEY, JSON.stringify(p));
}

export function addPracticeStats(p: PracticeProfile, history: HandResult[], seat: number) {
  for (const h of history) {
    if (h.allPassed) continue;
    p.stats.hands++;
    p.stats.tricks += h.tricksBySeat[seat] ?? 0;
    if (h.taker === seat) {
      p.stats.takes++;
      if (h.outcome === 'made') p.stats.takesMade++;
    }
    if (h.capot !== null && h.capot === teamOf(seat)) p.stats.capots++;
    if (h.beloteSeat === seat && h.beloteTeam !== null) p.stats.belotes++;
  }
}
