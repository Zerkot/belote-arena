// IA de belote : heuristiques avec comptage des cartes et détection des coupes.
// L'IA n'utilise QUE la vue joueur (aucune triche possible).

import { Card, Rank, Suit, SUITS, cardPoints, cardStrength, fullDeck, rankOf, suitOf } from './cards.js';
import { Action, PlayerView, Seat, TrickCard, beats, partnerOf, teamOf, trickWinnerIndex } from './game.js';

export type BotLevel = 'easy' | 'normal' | 'hard';

const TRUMP_VALUE: Record<Rank, number> = { J: 20, '9': 14, A: 10, T: 8, K: 5, Q: 5, '8': 3, '7': 3 };

/** Évalue une main de 6 cartes (5 + retourne) pour un atout donné. */
export function handValue(cards: Card[], trump: Suit): number {
  let v = 0;
  let nTrumps = 0;
  const has = (r: Rank, s: Suit) => cards.includes(`${r}${s}`);
  for (const c of cards) {
    const s = suitOf(c);
    const r = rankOf(c);
    if (s === trump) {
      nTrumps++;
      v += TRUMP_VALUE[r];
    } else if (r === 'A') v += 10;
    else if (r === 'T') v += has('A', s) ? 7 : 2;
    else if (r === 'K' && has('A', s) && has('T', s)) v += 2;
  }
  if (has('K', trump) && has('Q', trump)) v += 8;
  if (nTrumps >= 3) v += (nTrumps - 2) * 6;
  if (nTrumps >= 2) for (const s of SUITS) if (s !== trump && !cards.some((c) => suitOf(c) === s)) v += 4;
  return v;
}

export const THRESHOLD: Record<BotLevel, number> = { easy: 44, normal: 42, hard: 40 };

export function botAction(view: PlayerView, level: BotLevel = 'normal', rand: () => number = Math.random): Action {
  const seat = view.seat!;
  if (view.bidOptions) return botBid(view, seat, level, rand);
  const legal = view.legal;
  if (!legal.length) throw new Error('Bot appelé hors de son tour');
  if (legal.length === 1) return { type: 'play', card: legal[0]! };
  if (level === 'easy' && rand() < 0.45) return { type: 'play', card: legal[Math.floor(rand() * legal.length)]! };
  return { type: 'play', card: choosePlay(view, seat) };
}

function botBid(view: PlayerView, seat: Seat, level: BotLevel, rand: () => number): Action {
  const opts = view.bidOptions!;
  const turned = view.turned!;
  const cards = [...view.hand, turned];
  let threshold = THRESHOLD[level];
  if (level === 'easy') threshold += Math.round((rand() - 0.5) * 16);
  // Le partenaire du donneur prend un peu moins de risques s'il parle en premier
  if (opts.round === 1) {
    const v = handValue(cards, suitOf(turned));
    if (v >= threshold) return { type: 'bid', take: true };
    return { type: 'bid', take: false };
  }
  let best: Suit | null = null;
  let bestV = -1;
  for (const s of opts.suits) {
    const v = handValue(cards, s);
    if (v > bestV) {
      bestV = v;
      best = s;
    }
  }
  if (best && bestV >= threshold + 2) return { type: 'bid', take: true, suit: best };
  void seat;
  return { type: 'bid', take: false };
}

// ---------------------------------------------------------------------------
// Jeu de la carte

interface Knowledge {
  trump: Suit;
  unseen: Set<Card>;
  /** voids[seat] = couleurs que ce joueur n'a plus (déduites). */
  voids: Set<Suit>[];
}

function analyse(view: PlayerView, seat: Seat): Knowledge {
  const trump = view.trump!;
  const played = new Set<Card>();
  const voids: Set<Suit>[] = [new Set(), new Set(), new Set(), new Set()];
  const tricks: TrickCard[][] = [...view.tricks.map((t) => t.cards), view.trick];
  for (const cards of tricks) {
    if (!cards.length) continue;
    const led = suitOf(cards[0]!.card);
    for (let i = 0; i < cards.length; i++) {
      const { seat: s, card } = cards[i]!;
      played.add(card);
      if (i === 0) continue;
      const cs = suitOf(card);
      if (cs !== led) {
        voids[s]!.add(led);
        if (cs !== trump) {
          if (led === trump) voids[s]!.add(trump);
          else {
            // Ne pas couper alors que le partenaire n'était pas maître = plus d'atout
            const before = cards.slice(0, i);
            const w = before[trickWinnerIndex(before, trump)]!.seat;
            if (w !== partnerOf(s)) voids[s]!.add(trump);
          }
        }
      }
    }
  }
  const unseen = new Set<Card>();
  for (const c of fullDeck()) if (!played.has(c) && !view.hand.includes(c)) unseen.add(c);
  return { trump, unseen, voids };
}

/** Plus aucune carte non vue de la même couleur ne bat cette carte. */
function isMaster(card: Card, k: Knowledge): boolean {
  const s = suitOf(card);
  const st = cardStrength(card, k.trump);
  for (const c of k.unseen) if (suitOf(c) === s && cardStrength(c, k.trump) > st) return false;
  return true;
}

function opponentsMayHave(suit: Suit, seat: Seat, k: Knowledge): boolean {
  const opps = [(seat + 1) % 4, (seat + 3) % 4];
  const anyUnseen = [...k.unseen].some((c) => suitOf(c) === suit);
  return anyUnseen && opps.some((o) => !k.voids[o]!.has(suit));
}

function opponentsCanRuff(suit: Suit, seat: Seat, k: Knowledge): boolean {
  const opps = [(seat + 1) % 4, (seat + 3) % 4];
  return opps.some((o) => k.voids[o]!.has(suit) && !k.voids[o]!.has(k.trump)) && [...k.unseen].some((c) => suitOf(c) === k.trump);
}

const byPointsAsc = (trump: Suit) => (a: Card, b: Card) =>
  cardPoints(a, trump) - cardPoints(b, trump) || cardStrength(a, trump) - cardStrength(b, trump);

function cheapest(cards: Card[], trump: Suit): Card {
  // Évite de gaspiller de l'atout si possible
  const nonTrump = cards.filter((c) => suitOf(c) !== trump);
  const pool = nonTrump.length ? nonTrump : cards;
  return pool.slice().sort(byPointsAsc(trump))[0]!;
}

function choosePlay(view: PlayerView, seat: Seat): Card {
  const k = analyse(view, seat);
  const trump = k.trump;
  const legal = view.legal;
  const trick = view.trick;
  const myTeam = teamOf(seat);
  const takerTeam = view.taker !== null ? teamOf(view.taker) : null;

  // ----- Entame
  if (trick.length === 0) {
    const myTrumps = legal.filter((c) => suitOf(c) === trump);
    const oppHaveTrumps = opponentsMayHave(trump, seat, k);
    if (takerTeam === myTeam && myTrumps.length && oppHaveTrumps) {
      const master = myTrumps.find((c) => isMaster(c, k));
      if (master && (view.taker === seat || myTrumps.length >= 2)) return master;
      if (view.taker === seat && myTrumps.length >= 3) return myTrumps.slice().sort((a, b) => cardStrength(a, trump) - cardStrength(b, trump))[0]!;
    }
    // Cartes maîtresses hors atout
    const masters = legal
      .filter((c) => suitOf(c) !== trump && isMaster(c, k) && !opponentsCanRuff(suitOf(c), seat, k))
      .sort((a, b) => cardPoints(b, trump) - cardPoints(a, trump));
    if (masters.length && cardPoints(masters[0]!, trump) >= 10) return masters[0]!;
    // Petite carte dans une couleur longue, sans dégarnir un 10
    const nonTrump = legal.filter((c) => suitOf(c) !== trump);
    if (nonTrump.length) {
      const scored = nonTrump.map((c) => {
        const s = suitOf(c);
        const inSuit = view.hand.filter((h) => suitOf(h) === s);
        const holdsUnguardedTen = inSuit.includes(`T${s}`) && !inSuit.includes(`A${s}`) && unseenHas(k, `A${s}`);
        let cost = cardPoints(c, trump) * 2 - inSuit.length;
        if (holdsUnguardedTen && inSuit.length <= 2) cost += 15;
        if (rankOf(c) === 'T' && unseenHas(k, `A${s}`)) cost += 25;
        if (masters.includes(c)) cost -= 6;
        return { c, cost };
      });
      scored.sort((a, b) => a.cost - b.cost);
      return scored[0]!.c;
    }
    return legal.slice().sort((a, b) => cardStrength(a, trump) - cardStrength(b, trump))[0]!;
  }

  // ----- Suite du pli
  const led = suitOf(trick[0]!.card);
  const wIdx = trickWinnerIndex(trick, trump);
  const winning = trick[wIdx]!;
  const partnerWinning = winning.seat === partnerOf(seat);
  const isLast = trick.length === 3;
  const trickPoints = trick.reduce((s, t) => s + cardPoints(t.card, trump), 0);

  if (partnerWinning) {
    const partnerSafe = isLast || isWinnerSafe(winning.card, led, seat, k, trick);
    if (partnerSafe) {
      // On "charge" : la carte hors atout qui rapporte le plus
      const nonTrump = legal.filter((c) => suitOf(c) !== trump);
      if (nonTrump.length) {
        const sorted = nonTrump.slice().sort((a, b) => cardPoints(b, trump) - cardPoints(a, trump));
        // Garde un As maître pour plus tard si on a un 10 à placer
        return sorted[0]!;
      }
      return legal.slice().sort((a, b) => cardStrength(a, trump) - cardStrength(b, trump))[0]!;
    }
    return cheapest(legal, trump);
  }

  const winners = legal.filter((c) => beats(c, winning.card, led, trump));
  if (winners.length) {
    const asc = winners.slice().sort((a, b) => cardStrength(a, trump) - cardStrength(b, trump));
    if (isLast) {
      // Gagner au moindre coût, mais un pli riche vaut une grosse carte
      return winners.slice().sort(byPointsAsc(trump))[0]!;
    }
    const safe = winners.filter((c) => isWinnerSafe(c, led, seat, k, [...trick, { seat, card: c }]));
    if (safe.length) {
      // Une carte maîtresse qui rapporte (As, 10) ou le plus petit atout sûr
      return safe.slice().sort((a, b) => {
        const ta = suitOf(a) === trump ? 1 : 0;
        const tb = suitOf(b) === trump ? 1 : 0;
        if (ta !== tb) return ta - tb;
        return ta ? cardStrength(a, trump) - cardStrength(b, trump) : cardPoints(b, trump) - cardPoints(a, trump);
      })[0]!;
    }
    // Coupe : le plus petit atout gagnant. Sinon, on tente le coup si le pli est riche.
    if (suitOf(asc[0]!) === trump) return asc[0]!;
    if (trickPoints >= 10) return asc[asc.length - 1]!;
    return cheapest(legal, trump);
  }
  return cheapest(legal, trump);
}

function unseenHas(k: Knowledge, c: Card) {
  return k.unseen.has(c);
}

/** La carte gagnante actuelle restera-t-elle maîtresse jusqu'à la fin du pli ? (approximation) */
function isWinnerSafe(card: Card, led: Suit, seat: Seat, k: Knowledge, trick: TrickCard[]): boolean {
  const trump = k.trump;
  const toPlay: Seat[] = [];
  const played = new Set(trick.map((t) => t.seat));
  for (let s = 0; s < 4; s++) if (!played.has(s) && s !== seat) toPlay.push(s);
  const opponents = toPlay.filter((s) => teamOf(s) !== teamOf(seat));
  if (!opponents.length) return true;
  for (const o of opponents) {
    const canFollow = !k.voids[o]!.has(led);
    for (const c of k.unseen) {
      const cs = suitOf(c);
      if (cs === led && canFollow && beats(c, card, led, trump)) return false;
      if (cs === trump && !canFollow && !k.voids[o]!.has(trump) && beats(c, card, led, trump)) return false;
    }
    // Il peut aussi être sans la couleur sans qu'on le sache encore : prudence sur les couleurs longues jouées
    if (canFollow && led !== trump && suitOf(card) !== trump) {
      const remainingInSuit = [...k.unseen].filter((c) => suitOf(c) === led).length;
      if (remainingInSuit <= 1 && !k.voids[o]!.has(trump) && [...k.unseen].some((c) => suitOf(c) === trump)) return false;
    }
  }
  return true;
}
