// IA de belote : heuristiques avec comptage des cartes et détection des coupes.
// L'IA n'utilise QUE la vue joueur (aucune triche possible).

import { Card, Rank, Suit, SUITS, Trump, cardPoints, cardStrength, fullDeck, isSuit, rankOf, suitOf } from './cards.js';
import { findDeclarations } from './declarations.js';
import { Action, CAPOT_VALUE, PlayerView, Seat, TrickCard, beats, legalCards, partnerOf, teamOf, trickWinnerIndex } from './game.js';

export type BotLevel = 'easy' | 'normal' | 'hard';

/** Niveau d'une IA : un ancien niveau nommé, ou une cote Elo (200 à 2000). */
export type BotStrength = BotLevel | number;

export const BOT_ELO_MIN = 200;
export const BOT_ELO_MAX = 2000;
/** Correspondance des anciens niveaux (IA de secours en ligne, vieilles sauvegardes). */
export const LEVEL_ELO: Record<BotLevel, number> = { easy: 500, normal: 1600, hard: 2000 };

/** Ce que fait (ou rate) une IA d'un niveau donné. */
export interface BotSkill {
  elo: number;
  /** Probabilité de jouer une carte au hasard parmi les cartes permises. */
  randomPlay: number;
  /** Nombre de plis passés dont l'IA se souvient (comptage des cartes). */
  memory: number;
  /** Déduit qui n'a plus d'une couleur (coupes, défausses). */
  deduceVoids: boolean;
  /** Amplitude de l'erreur d'évaluation aux enchères (en points d'évaluation). */
  bidNoise: number;
  bidThreshold: number;
  coincheNoise: number;
  bidMargin: number;
  coincheBar: number;
  capot: boolean;
  /**
   * Nombre de donnes imaginées avant chaque carte (0 = jeu « au feeling »). Les IA fortes
   * répartissent au hasard les cartes qu'elles n'ont pas vues (en respectant ce qu'elles savent :
   * coupes, annonces), jouent la fin de la donne dans leur tête pour chaque carte possible,
   * et gardent celle qui rapporte le plus en moyenne.
   */
  search: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

export function skillFor(strength: BotStrength = 'normal'): BotSkill {
  const elo = Math.max(BOT_ELO_MIN, Math.min(BOT_ELO_MAX, typeof strength === 'number' ? strength : LEVEL_ELO[strength]));
  const t = clamp01((elo - 200) / 1400); // 0 à 200, 1 à 1600
  const u = clamp01((elo - 1600) / 400); // finesse des enchères, de 1600 à 2000
  return {
    elo,
    randomPlay: elo >= 1600 ? 0 : 0.6 * Math.pow(1 - t, 1.5),
    memory: elo < 600 ? 0 : elo < 1000 ? 1 : elo < 1400 ? 3 : 8,
    deduceVoids: elo >= 900,
    bidNoise: 22 * (1 - t),
    bidThreshold: 42 - 2 * u,
    coincheNoise: 30 * (1 - t),
    bidMargin: 14 - 2 * u,
    coincheBar: 66 - 6 * u,
    capot: elo >= 1000,
    search: elo < 1500 ? 0 : Math.round(4 + ((elo - 1500) / 500) * 36),
  };
}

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

export function botAction(view: PlayerView, strength: BotStrength = 'normal', rand: () => number = Math.random): Action {
  const seat = view.seat!;
  const skill = skillFor(strength);
  if (view.auctionOptions) return botAuction(view, seat, skill, rand);
  if (view.bidOptions) return botBid(view, seat, skill, rand);
  const legal = view.legal;
  if (!legal.length) throw new Error('Bot appelé hors de son tour');
  if (legal.length === 1) return { type: 'play', card: legal[0]! };
  if (skill.randomPlay > 0 && rand() < skill.randomPlay) return { type: 'play', card: legal[Math.floor(rand() * legal.length)]! };
  if (skill.search > 0) return { type: 'play', card: searchPlay(view, seat, skill, rand) };
  return { type: 'play', card: choosePlay(view, seat, skill) };
}

function botBid(view: PlayerView, seat: Seat, skill: BotSkill, rand: () => number): Action {
  const opts = view.bidOptions!;
  const turned = view.turned!;
  const cards = [...view.hand, turned];
  let threshold = skill.bidThreshold;
  if (skill.bidNoise) threshold += Math.round((rand() - 0.5) * 2 * skill.bidNoise);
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
// Coinche : enchères

/**
 * Estimation (en points de cartes) de ce que l'équipe peut faire en attaque avec cet atout,
 * à partir des 8 cartes du joueur (le partenaire est compté « en moyenne »).
 */
export function coincheEstimate(hand: Card[], trump: Trump): number {
  const has = (r: Rank, s: Suit) => hand.includes(`${r}${s}`);
  const bySuit = (s: Suit) => hand.filter((c) => suitOf(c) === s);
  let v = 0;
  if (isSuit(trump)) {
    const tr = bySuit(trump);
    const n = tr.length;
    for (const c of tr) {
      const r = rankOf(c);
      v += r === 'J' ? 26 : r === '9' ? (has('J', trump) || n >= 3 ? 18 : 8) : r === 'A' ? 11 : r === 'T' ? 9 : 5;
    }
    if (n >= 4) v += (n - 3) * 10;
    if (has('K', trump) && has('Q', trump)) v += 20;
    for (const s of SUITS) {
      if (s === trump) continue;
      const cs = bySuit(s);
      if (has('A', s)) v += 16;
      if (has('T', s)) v += has('A', s) ? 11 : cs.length >= 3 ? 4 : 0;
      if (!cs.length && n >= 3) v += 8;
      else if (cs.length === 1 && n >= 3 && !has('A', s)) v += 3;
    }
    return v;
  }
  for (const s of SUITS) {
    const cs = bySuit(s);
    if (trump === 'TA') {
      if (has('J', s)) v += 24 + (has('9', s) ? 16 : 0) + Math.max(0, cs.length - 3) * 6;
      else if (has('9', s)) v += cs.length >= 3 ? 8 : 2;
      if (has('A', s) && has('J', s) && has('9', s)) v += 6;
    } else {
      if (has('A', s)) v += 30 + (has('T', s) ? 16 : 0) + Math.max(0, cs.length - 3) * 7;
      else if (has('T', s)) v += cs.length >= 3 ? 6 : 1;
      if (has('A', s) && has('T', s) && has('K', s)) v += 6;
    }
  }
  return v;
}

/** Points espérés de l'attaque pour une estimation donnée (calibré par simulation). */
export const COINCHE_CALIB: Record<'suit' | 'TA' | 'SA', [number, number]> = { suit: [54, 0.8], TA: [65, 0.46], SA: [65, 0.45] };

function expectedAttack(hand: Card[], trump: Trump, withAnnonces = true): number {
  const [base, slope] = COINCHE_CALIB[isSuit(trump) ? 'suit' : trump];
  // Les annonces comptent pour le contrat (on en garde une part : l'adversaire peut avoir mieux)
  const annonces = withAnnonces ? findDeclarations(hand, 0).reduce((t, d) => t + d.value, 0) : 0;
  return base + slope * coincheEstimate(hand, trump) + annonces * 0.75;
}

const TRUMP_CHOICES: readonly Trump[] = ['S', 'H', 'D', 'C', 'TA', 'SA'];

function botAuction(view: PlayerView, seat: Seat, skill: BotSkill, rand: () => number): Action {
  const opts = view.auctionOptions!;
  const c = view.contract;
  const hand = view.hand;
  const myTeam = teamOf(seat);
  const pass: Action = { type: 'pass' };
  const noise = skill.coincheNoise ? (rand() - 0.5) * 2 * skill.coincheNoise : 0;

  if (opts.canSurcoinche) {
    const est = expectedAttack(hand, c!.trump) + noise;
    return est >= c!.value + 30 && c!.value < CAPOT_VALUE ? { type: 'surcoinche' } : pass;
  }

  // Coinche : la défense est longue et forte dans l'atout adverse (calibré : ~60 % de chutes)
  if (opts.canCoinche && c && c.value <= 110) {
    const strength = coincheEstimate(hand, c.trump) + c.value - 100 + noise;
    if (strength >= skill.coincheBar) return { type: 'coinche' };
  }

  // Soutien du partenaire
  if (c && teamOf(c.seat) === myTeam) {
    if (c.seat !== partnerOf(seat)) return pass;
    // On ne soutient qu'une fois : sa propre main a déjà été comptée si on a annoncé
    if (view.auction.some((b) => b.seat === seat && b.kind === 'bid')) return pass;
    const support = supportValue(hand, c.trump);
    const raise = Math.floor(support / 10) * 10;
    const target = c.value + raise;
    const value = opts.values.filter((v) => v <= Math.min(160, target) && v !== CAPOT_VALUE).pop();
    if (raise >= 20 && value !== undefined) return { type: 'contract', value, trump: c.trump };
    return pass;
  }

  let best: Trump = 'S';
  let bestPts = -1;
  for (const t of TRUMP_CHOICES) {
    const p = expectedAttack(hand, t);
    if (p > bestPts) {
      bestPts = p;
      best = t;
    }
  }
  bestPts += noise - skill.bidMargin;
  // Un adversaire a déjà annoncé : on ne surenchérit qu'avec une vraie marge
  if (c) bestPts -= 6;
  const capot = expectedAttack(hand, best, false) >= 200 && skill.capot;
  const want = capot ? CAPOT_VALUE : Math.floor(bestPts / 10) * 10;
  const value = opts.values.filter((v) => v <= want).pop();
  if (value !== undefined && value >= 80) return { type: 'contract', value, trump: best };
  return pass;
}

/** Ce que le joueur ajoute au contrat de son partenaire. */
function supportValue(hand: Card[], trump: Trump): number {
  const has = (r: Rank, s: Suit) => hand.includes(`${r}${s}`);
  let v = 0;
  for (const s of SUITS) {
    if (trump === 'TA') {
      if (has('J', s)) v += 12;
      if (has('9', s) && has('J', s)) v += 8;
    } else if (trump === 'SA') {
      if (has('A', s)) v += 14;
      if (has('T', s) && has('A', s)) v += 6;
    } else if (s === trump) {
      if (has('J', s)) v += 20;
      if (has('9', s)) v += 10;
      if (has('K', s) && has('Q', s)) v += 20;
      if (hand.filter((c) => suitOf(c) === s).length >= 3) v += 5;
    } else if (has('A', s)) v += 10;
  }
  return v;
}

// ---------------------------------------------------------------------------
// Jeu de la carte

interface Knowledge {
  trump: Trump;
  unseen: Set<Card>;
  /** voids[seat] = couleurs que ce joueur n'a plus (déduites). */
  voids: Set<Trump>[];
}

function analyse(view: PlayerView, seat: Seat, skill: BotSkill): Knowledge {
  const trump = view.trump!;
  const played = new Set<Card>();
  const voids: Set<Trump>[] = [new Set(), new Set(), new Set(), new Set()];
  // Un joueur faible ne se souvient que des derniers plis
  const past = view.tricks.map((t) => t.cards);
  const remembered = skill.memory >= past.length ? past : skill.memory > 0 ? past.slice(-skill.memory) : [];
  const tricks: TrickCard[][] = [...remembered, view.trick];
  for (const cards of tricks) {
    if (!cards.length) continue;
    const led = suitOf(cards[0]!.card);
    for (let i = 0; i < cards.length; i++) {
      const { seat: s, card } = cards[i]!;
      played.add(card);
      if (i === 0) continue;
      const cs = suitOf(card);
      if (cs !== led && skill.deduceVoids) {
        voids[s]!.add(led);
        if (isSuit(trump) && cs !== trump) {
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

function opponentsMayHave(suit: Trump, seat: Seat, k: Knowledge): boolean {
  const opps = [(seat + 1) % 4, (seat + 3) % 4];
  const anyUnseen = [...k.unseen].some((c) => suitOf(c) === suit);
  return anyUnseen && opps.some((o) => !k.voids[o]!.has(suit));
}

function opponentsCanRuff(suit: Suit, seat: Seat, k: Knowledge): boolean {
  const trump = k.trump;
  if (!isSuit(trump)) return false;
  const opps = [(seat + 1) % 4, (seat + 3) % 4];
  return opps.some((o) => k.voids[o]!.has(suit) && !k.voids[o]!.has(trump)) && [...k.unseen].some((c) => suitOf(c) === trump);
}

const byPointsAsc = (trump: Trump) => (a: Card, b: Card) =>
  cardPoints(a, trump) - cardPoints(b, trump) || cardStrength(a, trump) - cardStrength(b, trump);

function cheapest(cards: Card[], trump: Trump): Card {
  // Évite de gaspiller de l'atout si possible
  const nonTrump = cards.filter((c) => suitOf(c) !== trump);
  const pool = nonTrump.length ? nonTrump : cards;
  return pool.slice().sort(byPointsAsc(trump))[0]!;
}

function choosePlay(view: PlayerView, seat: Seat, skill: BotSkill): Card {
  const k = analyse(view, seat, skill);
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

// ---------------------------------------------------------------------------
// Jeu calculé (IA fortes) : donnes imaginées et fin de donne jouée « de tête »

/** Politique de jeu utilisée pendant les fins de donne imaginées : le jeu « au feeling », sans oubli. */
const ROLLOUT_SKILL: BotSkill = { ...skillFor(1600), memory: 8, randomPlay: 0, search: 0 };
/** Temps de réflexion maximal par carte (ms) : au-delà, on joue avec les donnes déjà imaginées. */
const SEARCH_BUDGET_MS = 160;

interface SimTrick {
  leader: Seat;
  cards: TrickCard[];
  winner: Seat;
  points: number;
}

/** Répartit les cartes non vues entre les trois autres joueurs, en respectant les coupes connues. */
function sampleHands(view: PlayerView, seat: Seat, k: Knowledge, rand: () => number): Card[][] | null {
  const trump = k.trump;
  const known = new Map<Card, Seat>();
  // Cartes annoncées (tierce, carré…) et pas encore jouées : on sait qui les a
  for (const d of view.declarations) if (d.seat !== seat) for (const c of d.cards) if (k.unseen.has(c)) known.set(c, d.seat);
  // Belote : le preneur a ramassé la retourne
  if (view.turned && view.taker !== null && view.taker !== seat && k.unseen.has(view.turned)) known.set(view.turned, view.taker);
  const others = [0, 1, 2, 3].filter((s) => s !== seat);
  // Celui qui a pris (ou annoncé le contrat) a presque toujours de l'atout
  const bidder = view.contract?.seat ?? view.taker;
  const minTrumps = !isSuit(trump) || bidder === null || bidder === seat ? 0 : view.contract ? 3 : 2;
  const trumpsOf = (hands: Card[][], s: Seat) =>
    hands[s]!.filter((c) => suitOf(c) === trump).length +
    view.tricks.reduce((n, t) => n + t.cards.filter((x) => x.seat === s && suitOf(x.card) === trump).length, 0) +
    view.trick.filter((x) => x.seat === s && suitOf(x.card) === trump).length;
  for (let attempt = 0; attempt < 40; attempt++) {
    const useVoids = attempt < 30;
    const usePrior = attempt < 20;
    const hands: Card[][] = [[], [], [], []];
    const room = view.handCounts.slice();
    room[seat] = 0;
    for (const [c, s] of known) {
      hands[s]!.push(c);
      room[s]!--;
    }
    if (others.some((s) => room[s]! < 0)) return null;
    const pool = [...k.unseen].filter((c) => !known.has(c));
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    const can = (s: Seat, c: Card) => !useVoids || !k.voids[s]!.has(suitOf(c));
    // Les cartes les plus contraintes d'abord
    pool.sort((a, b) => others.filter((s) => can(s, a)).length - others.filter((s) => can(s, b)).length);
    let ok = true;
    for (const c of pool) {
      const eligible = others.filter((s) => room[s]! > 0 && can(s, c));
      if (!eligible.length) {
        ok = false;
        break;
      }
      const total = eligible.reduce((n, s) => n + room[s]!, 0);
      let r = rand() * total;
      let pick = eligible[0]!;
      for (const s of eligible) {
        r -= room[s]!;
        if (r < 0) {
          pick = s;
          break;
        }
      }
      hands[pick]!.push(c);
      room[pick]!--;
    }
    if (ok && others.every((s) => room[s] === 0)) {
      if (usePrior && minTrumps && trumpsOf(hands, bidder!) < minTrumps && rand() < 0.85) continue;
      hands[seat] = view.hand.slice();
      return hands;
    }
  }
  return null;
}

/** Joue la fin de la donne avec ces mains ; renvoie l'écart de score (mon équipe − l'autre) de la donne. */
function rollout(view: PlayerView, seat: Seat, hands: Card[][], first: Card | null, leader: Seat = seat): number {
  const trump = view.trump!;
  const h = hands.map((x) => x.slice());
  const tricks: SimTrick[] = view.tricks.map((t) => ({ leader: t.leader, cards: t.cards, winner: t.winner, points: t.points }));
  let trick: TrickCard[] = view.trick.slice();
  const play = (s: Seat, c: Card) => {
    h[s]!.splice(h[s]!.indexOf(c), 1);
    trick.push({ seat: s, card: c });
  };
  if (first) play(seat, first);
  for (let guard = 0; guard < 40; guard++) {
    if (trick.length === 4) {
      const winner = trick[trickWinnerIndex(trick, trump)]!.seat;
      let points = trick.reduce((n, t) => n + cardPoints(t.card, trump), 0);
      if (tricks.length === 7) points += 10;
      tricks.push({ leader: trick[0]!.seat, cards: trick, winner, points });
      trick = [];
      if (tricks.length === 8) break;
      continue;
    }
    const s = trick.length ? (trick[0]!.seat + trick.length) % 4 : tricks.length ? tricks[tricks.length - 1]!.winner : leader;
    const legal = legalCards(h[s]!, trick, trump, s);
    const card =
      legal.length === 1
        ? legal[0]!
        : choosePlay({ ...view, seat: s, hand: h[s]!, legal, trick, tricks: tricks as PlayerView['tricks'], turn: s } as PlayerView, s, ROLLOUT_SKILL);
    play(s, card);
  }
  return handSwing(view, seat, tricks, hands);
}

/** Score de la donne (approximation des règles de décompte), du point de vue de mon équipe. */
function handSwing(view: PlayerView, seat: Seat, tricks: SimTrick[], hands: Card[][]): number {
  const trump = view.trump!;
  const me = teamOf(seat);
  const pts = [0, 0];
  const won = [0, 0];
  for (const t of tricks) {
    pts[teamOf(t.winner)]! += t.points;
    won[teamOf(t.winner)]! += 1;
  }
  const capot = won[0] === 8 ? 0 : won[1] === 8 ? 1 : null;
  // Belote-rebelote : à l'équipe qui avait la dame et le roi d'atout
  const bel = [0, 0];
  if (isSuit(trump)) {
    for (let s = 0; s < 4; s++) {
      const had = (c: Card) => hands[s]!.includes(c) || tricks.some((t) => t.cards.some((x) => x.seat === s && x.card === c));
      if (had(`K${trump}`) && had(`Q${trump}`)) bel[teamOf(s)] = 20;
    }
  }
  const ann = [0, 0];
  if (view.declTeam !== null) for (const d of view.declarations) if (teamOf(d.seat) === view.declTeam) ann[teamOf(d.seat)]! += d.value;
  const scored = [0, 0];
  if (view.contract) {
    const c = view.contract;
    const T = teamOf(c.seat);
    const D = 1 - T;
    const cardPts = [pts[0]!, pts[1]!];
    if (capot !== null) {
      cardPts[capot] = CAPOT_VALUE;
      cardPts[1 - capot] = 0;
    }
    const attack = cardPts[T]! + bel[T]! + ann[T]!;
    const defense = cardPts[D]! + bel[D]! + ann[D]!;
    const made = c.value === CAPOT_VALUE ? capot === T : attack >= c.value && attack > defense;
    if (made) {
      scored[T] = c.value * c.coinche + (c.coinche === 1 ? cardPts[T]! : 160) + bel[T]! + ann[T]!;
      scored[D] = c.coinche === 1 ? cardPts[D]! + bel[D]! + ann[D]! : bel[D]!;
    } else {
      scored[D] = c.value * c.coinche + 160 + bel[D]! + ann[D]! + ann[T]!;
      scored[T] = bel[T]!;
    }
  } else {
    const T = view.taker !== null ? teamOf(view.taker) : me;
    const D = 1 - T;
    if (capot !== null) {
      pts[capot] = 252;
      pts[1 - capot] = 0;
    }
    const tot = [pts[0]! + bel[0]!, pts[1]! + bel[1]!];
    if (tot[T]! > tot[D]!) {
      scored[T] = tot[T]!;
      scored[D] = tot[D]!;
    } else if (tot[T]! < tot[D]!) {
      scored[D] = (capot === D ? 252 : 162) + bel[D]!;
      scored[T] = bel[T]!;
    } else {
      scored[D] = tot[D]!;
      scored[T] = bel[T]!;
    }
  }
  return scored[me]! - scored[1 - me]!;
}

function searchPlay(view: PlayerView, seat: Seat, skill: BotSkill, rand: () => number): Card {
  const legal = view.legal;
  const k = analyse(view, seat, ROLLOUT_SKILL);
  const total = new Map<Card, number>(legal.map((c) => [c, 0]));
  const start = Date.now();
  let n = 0;
  for (let i = 0; i < skill.search; i++) {
    if (i >= 4 && Date.now() - start > SEARCH_BUDGET_MS) break;
    const hands = sampleHands(view, seat, k, rand);
    if (!hands) break;
    // Mêmes donnes imaginées pour toutes les cartes : on compare à chance égale
    for (const c of legal) total.set(c, total.get(c)! + rollout(view, seat, hands, c));
    n++;
  }
  if (!n) return choosePlay(view, seat, skill);
  // À égalité, la carte que le jeu « au feeling » aurait choisie
  const instinct = choosePlay(view, seat, skill);
  let best = instinct;
  let bestV = total.get(instinct)!;
  for (const [c, v] of total) if (v > bestV + 1e-9) {
    best = c;
    bestV = v;
  }
  return best;
}

