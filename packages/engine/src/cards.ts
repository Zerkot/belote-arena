// Cartes, ordres et valeurs de la belote (jeu de 32 cartes).

export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = '7' | '8' | '9' | 'T' | 'J' | 'Q' | 'K' | 'A';
/** Une carte est codée sur 2 caractères : rang + couleur. Ex : "JH" = Valet de cœur, "TS" = 10 de pique. */
export type Card = `${Rank}${Suit}`;

export const SUITS: readonly Suit[] = ['S', 'H', 'C', 'D'];
export const RANKS: readonly Rank[] = ['7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_NAME: Record<Suit, string> = { S: 'Pique', H: 'Cœur', D: 'Carreau', C: 'Trèfle' };
export const RANK_LABEL: Record<Rank, string> = {
  '7': '7', '8': '8', '9': '9', T: '10', J: 'V', Q: 'D', K: 'R', A: 'A',
};
export const isRed = (s: Suit) => s === 'H' || s === 'D';

export const rankOf = (c: Card) => c[0] as Rank;
export const suitOf = (c: Card) => c[1] as Suit;

/** Ordre à l'atout, du plus faible au plus fort. */
const TRUMP_ORDER: readonly Rank[] = ['7', '8', 'Q', 'K', 'T', 'A', '9', 'J'];
/** Ordre hors atout, du plus faible au plus fort. */
const PLAIN_ORDER: readonly Rank[] = ['7', '8', '9', 'J', 'Q', 'K', 'T', 'A'];

const TRUMP_POINTS: Record<Rank, number> = { J: 20, '9': 14, A: 11, T: 10, K: 4, Q: 3, '8': 0, '7': 0 };
const PLAIN_POINTS: Record<Rank, number> = { A: 11, T: 10, K: 4, Q: 3, J: 2, '9': 0, '8': 0, '7': 0 };

export function cardPoints(c: Card, trump: Suit | null): number {
  return suitOf(c) === trump ? TRUMP_POINTS[rankOf(c)] : PLAIN_POINTS[rankOf(c)];
}

/** Force d'une carte dans sa couleur (0..7). Les atouts gagnent +100 pour pouvoir comparer directement. */
export function cardStrength(c: Card, trump: Suit | null): number {
  return suitOf(c) === trump ? 100 + TRUMP_ORDER.indexOf(rankOf(c)) : PLAIN_ORDER.indexOf(rankOf(c));
}

export function isCard(x: unknown): x is Card {
  return typeof x === 'string' && x.length === 2 && (RANKS as string[]).includes(x[0]!) && (SUITS as string[]).includes(x[1]!);
}

export function fullDeck(): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(`${r}${s}`);
  return deck;
}

export type Rng = () => number;

/** Fisher–Yates. `rng` doit renvoyer un nombre dans [0, 1). */
export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** PRNG déterministe (tests / simulations). Ne PAS l'utiliser côté serveur en partie classée. */
export function seededRng(seed: number): Rng {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tri d'une main : atout à gauche, couleurs alternées noir/rouge, puis force décroissante. */
export function sortHand(cards: Card[], trump: Suit | null): Card[] {
  const present = SUITS.filter((s) => cards.some((c) => suitOf(c) === s));
  let best: Suit[] = present;
  let bestScore = -Infinity;
  for (const order of permutations(present)) {
    let score = 0;
    for (let i = 1; i < order.length; i++) if (isRed(order[i]!) !== isRed(order[i - 1]!)) score += 2;
    if (trump && order[0] === trump) score += 10;
    if (score > bestScore) {
      bestScore = score;
      best = order;
    }
  }
  return cards.slice().sort((x, y) => {
    const sx = best.indexOf(suitOf(x));
    const sy = best.indexOf(suitOf(y));
    if (sx !== sy) return sx - sy;
    return cardStrength(y, trump) - cardStrength(x, trump);
  });
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items.slice()];
  const out: T[][] = [];
  items.forEach((it, i) => {
    for (const rest of permutations([...items.slice(0, i), ...items.slice(i + 1)])) out.push([it, ...rest]);
  });
  return out;
}
