// Profil d'entraînement hors-ligne : cote Glicko-2 contre l'IA, gardée dans le navigateur.
import { BotLevel, DEFAULT_RATING, HandResult, Rating, teamOf } from '@belote/engine';
import { safeStorage } from '../state';

export interface PracticeProfile {
  name: string;
  rating: Rating;
  games: number;
  wins: number;
  peak: number;
  history: { t: number; rating: number }[];
  stats: { hands: number; takes: number; takesMade: number; capots: number; belotes: number; tricks: number };
}

export const BOT_LEVELS: { id: BotLevel; name: string; rating: number; blurb: string }[] = [
  { id: 'easy', name: 'Débutant', rating: 1150, blurb: 'Joue souvent au hasard' },
  { id: 'normal', name: 'Confirmé', rating: 1450, blurb: 'Compte les cartes, coupe juste' },
  { id: 'hard', name: 'Expert', rating: 1600, blurb: 'Prend plus de risques' },
];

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
