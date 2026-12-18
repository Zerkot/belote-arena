// Annonces de la coinche : tierce, cinquante, cent et carrés.
// Elles se déclarent au premier pli. Seule l'équipe qui a la meilleure annonce marque les siennes.

import { Card, Rank, SUITS, Suit, Trump, rankOf, suitOf } from './cards.js';

export type DeclKind = 'tierce' | 'cinquante' | 'cent' | 'carre';

export interface Declaration {
  seat: number;
  kind: DeclKind;
  value: number;
  cards: Card[];
  /** Plus haute carte de la suite, ou rang du carré. */
  top: Rank;
  /** Couleur de la suite (null pour un carré). */
  suit: Suit | null;
}

/** Ordre naturel des suites : 7 8 9 10 V D R A. */
const NATURAL: readonly Rank[] = ['7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const CARRE_VALUE: Partial<Record<Rank, number>> = { J: 200, '9': 150, A: 100, T: 100, K: 100, Q: 100 };
/** Départage des carrés de même valeur. */
const CARRE_ORDER: readonly Rank[] = ['Q', 'K', 'T', 'A', '9', 'J'];

const RANK_NAME: Record<Rank, string> = { '7': '7', '8': '8', '9': '9', T: '10', J: 'valets', Q: 'dames', K: 'rois', A: 'as' };

const HEIGHT: Record<Rank, string> = { '7': 'au 7', '8': 'au 8', '9': 'au 9', T: 'au 10', J: 'au valet', Q: 'à la dame', K: 'au roi', A: "à l'as" };

/** « Tierce au roi », « Cinquante à la dame »… La hauteur n'est donnée que si les cartes sont connues. */
export function declarationName(d: Declaration): string {
  if (d.kind === 'carre') return d.top === 'A' ? "Carré d'as" : `Carré de ${RANK_NAME[d.top]}`;
  const base = d.kind === 'tierce' ? 'Tierce' : d.kind === 'cinquante' ? 'Cinquante' : 'Cent';
  return d.cards.length ? `${base} ${HEIGHT[d.top]}` : base;
}

/** Toutes les annonces d'une main de 8 cartes. Une carte peut servir à une suite et à un carré. */
export function findDeclarations(hand: Card[], seat: number): Declaration[] {
  const out: Declaration[] = [];
  for (const s of SUITS) {
    const idx = hand
      .filter((c) => suitOf(c) === s)
      .map((c) => NATURAL.indexOf(rankOf(c)))
      .sort((a, b) => a - b);
    let start = 0;
    for (let i = 1; i <= idx.length; i++) {
      if (i < idx.length && idx[i] === idx[i - 1]! + 1) continue;
      const len = i - start;
      if (len >= 3) {
        const ranks = idx.slice(start, i).map((k) => NATURAL[k]!);
        const kind: DeclKind = len === 3 ? 'tierce' : len === 4 ? 'cinquante' : 'cent';
        out.push({
          seat,
          kind,
          value: len === 3 ? 20 : len === 4 ? 50 : 100,
          cards: ranks.map((r) => `${r}${s}` as Card),
          top: ranks[ranks.length - 1]!,
          suit: s,
        });
      }
      start = i;
    }
  }
  for (const r of Object.keys(CARRE_VALUE) as Rank[]) {
    if (SUITS.every((s) => hand.includes(`${r}${s}`))) {
      out.push({ seat, kind: 'carre', value: CARRE_VALUE[r]!, cards: SUITS.map((s) => `${r}${s}` as Card), top: r, suit: null });
    }
  }
  return out;
}

function strength(d: Declaration, trump: Trump): number[] {
  const carre = d.kind === 'carre' ? 1 : 0;
  const top = carre ? CARRE_ORDER.indexOf(d.top) : NATURAL.indexOf(d.top);
  return [d.value, carre, top, d.suit !== null && d.suit === trump ? 1 : 0];
}

/**
 * Équipe qui marque ses annonces : la plus forte annonce l'emporte (valeur, carré, hauteur,
 * suite à l'atout). À égalité parfaite, la première équipe à parler à partir de l'entameur.
 */
export function winningDeclTeam(decls: Declaration[], trump: Trump, leader: number): 0 | 1 | null {
  if (!decls.length) return null;
  let best: Declaration | null = null;
  let bestKey: number[] = [];
  let bestOrder = 9;
  for (const d of decls) {
    const key = strength(d, trump);
    const order = (d.seat - leader + 4) % 4;
    let cmp = 0;
    for (let i = 0; i < key.length && cmp === 0; i++) cmp = key[i]! - (bestKey[i] ?? -1);
    if (!best || cmp > 0 || (cmp === 0 && order < bestOrder)) {
      best = d;
      bestKey = key;
      bestOrder = order;
    }
  }
  return (best!.seat % 2) as 0 | 1;
}
