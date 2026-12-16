// Moteur de belote classique (4 joueurs, 2 équipes, retourne + 2 tours d'enchères).
// Le moteur est pur et sérialisable : le serveur fait autorité, le client l'utilise pour le mode hors-ligne.

import {
  Card, Rng, Suit, SUITS, cardPoints, cardStrength, fullDeck, isCard, rankOf, shuffle, sortHand, suitOf,
} from './cards.js';

export type Seat = number; // 0..3 — le joueur suivant est (seat + 1) % 4
export type Team = 0 | 1;
export const teamOf = (s: Seat): Team => (s % 2) as Team;
export const nextSeat = (s: Seat): Seat => (s + 1) % 4;
export const partnerOf = (s: Seat): Seat => (s + 2) % 4;

export interface GameConfig {
  /** Score à atteindre pour gagner la partie (501, 1000…). */
  targetScore: number;
}

export type Phase = 'bidding1' | 'bidding2' | 'playing' | 'trickEnd' | 'handEnd' | 'gameOver';

export interface BidRecord { seat: Seat; round: 1 | 2; take: boolean; suit?: Suit }
export interface TrickCard { seat: Seat; card: Card }
export interface CompletedTrick { leader: Seat; cards: TrickCard[]; winner: Seat; points: number }

export type Outcome = 'made' | 'dedans' | 'litige';

export interface HandResult {
  handNumber: number;
  dealer: Seat;
  allPassed: boolean;
  taker: Seat | null;
  trump: Suit | null;
  turned: Card;
  /** Points de cartes (avec dix de der, ou 252 en cas de capot). */
  cardPoints: [number, number];
  beloteTeam: Team | null;
  beloteSeat: Seat | null;
  tricks: [number, number];
  tricksBySeat: number[];
  capot: Team | null;
  outcome: Outcome | null;
  /** Points marqués par chaque équipe sur cette donne (litige inclus). */
  scored: [number, number];
  /** Points mis en suspens (litige) sur cette donne. */
  litigeAdded: number;
  /** Points de litige précédents attribués sur cette donne. */
  litigeAwarded: number;
  scoresAfter: [number, number];
}

export interface BeloteCall { seat: Seat; word: 'Belote' | 'Rebelote'; seq: number }

export interface GameState {
  config: GameConfig;
  phase: Phase;
  handNumber: number;
  dealer: Seat;
  hands: Card[][];
  stock: Card[];
  turned: Card;
  bids: BidRecord[];
  trump: Suit | null;
  taker: Seat | null;
  turn: Seat;
  leader: Seat;
  trick: TrickCard[];
  trickWinner: Seat | null;
  tricks: CompletedTrick[];
  beloteSeat: Seat | null;
  beloteCount: number;
  lastCall: BeloteCall | null;
  callSeq: number;
  scores: [number, number];
  litigePot: number;
  history: HandResult[];
  lastResult: HandResult | null;
  winner: Team | null;
}

export type Action =
  | { type: 'bid'; take: false }
  | { type: 'bid'; take: true; suit?: Suit }
  | { type: 'play'; card: Card };

export class IllegalAction extends Error {}

// ---------------------------------------------------------------------------
// Création & distribution

export function createGame(config: GameConfig, rng: Rng, firstDealer?: Seat): GameState {
  const dealer = firstDealer ?? Math.floor(rng() * 4);
  const state: GameState = {
    config,
    phase: 'bidding1',
    handNumber: 0,
    dealer,
    hands: [[], [], [], []],
    stock: [],
    turned: '7S',
    bids: [],
    trump: null,
    taker: null,
    turn: nextSeat(dealer),
    leader: nextSeat(dealer),
    trick: [],
    trickWinner: null,
    tricks: [],
    beloteSeat: null,
    beloteCount: 0,
    lastCall: null,
    callSeq: 0,
    scores: [0, 0],
    litigePot: 0,
    history: [],
    lastResult: null,
    winner: null,
  };
  dealHand(state, dealer, rng);
  return state;
}

function dealHand(state: GameState, dealer: Seat, rng: Rng) {
  const deck = shuffle(fullDeck(), rng);
  const hands: Card[][] = [[], [], [], []];
  let i = 0;
  for (const n of [3, 2]) {
    for (let k = 1; k <= 4; k++) {
      const s = (dealer + k) % 4;
      hands[s]!.push(...deck.slice(i, i + n));
      i += n;
    }
  }
  state.handNumber += 1;
  state.dealer = dealer;
  state.hands = hands;
  state.turned = deck[20]!;
  state.stock = deck.slice(21);
  state.bids = [];
  state.trump = null;
  state.taker = null;
  state.turn = nextSeat(dealer);
  state.leader = nextSeat(dealer);
  state.trick = [];
  state.trickWinner = null;
  state.tricks = [];
  state.beloteSeat = null;
  state.beloteCount = 0;
  state.lastResult = null;
  state.phase = 'bidding1';
}

// ---------------------------------------------------------------------------
// Règles de jeu

export function beats(a: Card, b: Card, led: Suit, trump: Suit): boolean {
  const ta = suitOf(a) === trump;
  const tb = suitOf(b) === trump;
  if (ta !== tb) return ta;
  if (ta && tb) return cardStrength(a, trump) > cardStrength(b, trump);
  if (suitOf(a) !== led) return false;
  if (suitOf(b) !== led) return true;
  return cardStrength(a, trump) > cardStrength(b, trump);
}

export function trickWinnerIndex(trick: TrickCard[], trump: Suit): number {
  const led = suitOf(trick[0]!.card);
  let best = 0;
  for (let i = 1; i < trick.length; i++) if (beats(trick[i]!.card, trick[best]!.card, led, trump)) best = i;
  return best;
}

/**
 * Cartes jouables (règles officielles) :
 * - fournir la couleur demandée ; à l'atout, monter si possible ;
 * - sans la couleur : couper, sauf si le partenaire est maître ;
 * - si on coupe après une coupe adverse : surcouper si possible, sinon sous-couper ;
 * - sans atout : défausse libre.
 */
export function legalCards(hand: Card[], trick: TrickCard[], trump: Suit, seat: Seat): Card[] {
  if (trick.length === 0) return hand.slice();
  const led = suitOf(trick[0]!.card);
  const follow = hand.filter((c) => suitOf(c) === led);
  const trumps = hand.filter((c) => suitOf(c) === trump);
  const highestTrump = Math.max(-1, ...trick.filter((t) => suitOf(t.card) === trump).map((t) => cardStrength(t.card, trump)));
  const overTrumps = trumps.filter((c) => cardStrength(c, trump) > highestTrump);

  if (led === trump) {
    if (trumps.length) return overTrumps.length ? overTrumps : trumps;
    return hand.slice();
  }
  if (follow.length) return follow;
  const winnerSeat = trick[trickWinnerIndex(trick, trump)]!.seat;
  if (winnerSeat === partnerOf(seat)) return hand.slice();
  if (trumps.length) return overTrumps.length ? overTrumps : trumps;
  return hand.slice();
}

export function legalPlays(state: GameState, seat: Seat): Card[] {
  if (state.phase !== 'playing' || state.turn !== seat || !state.trump) return [];
  return legalCards(state.hands[seat]!, state.trick, state.trump, seat);
}

export interface BidOptions { canTake: boolean; suits: Suit[]; round: 1 | 2 }

export function bidOptions(state: GameState, seat: Seat): BidOptions | null {
  if (state.turn !== seat) return null;
  if (state.phase === 'bidding1') return { canTake: true, suits: [suitOf(state.turned)], round: 1 };
  if (state.phase === 'bidding2') return { canTake: true, suits: SUITS.filter((s) => s !== suitOf(state.turned)), round: 2 };
  return null;
}

// ---------------------------------------------------------------------------
// Actions

export function isValidActionShape(a: unknown): a is Action {
  if (!a || typeof a !== 'object') return false;
  const o = a as Record<string, unknown>;
  if (o.type === 'play') return isCard(o.card);
  if (o.type === 'bid') {
    if (o.take === false) return true;
    if (o.take === true) return o.suit === undefined || (typeof o.suit === 'string' && (SUITS as string[]).includes(o.suit));
  }
  return false;
}

export function applyAction(state: GameState, seat: Seat, action: Action): void {
  if (action.type === 'bid') return applyBid(state, seat, action);
  return playCard(state, seat, action.card);
}

function applyBid(state: GameState, seat: Seat, action: Extract<Action, { type: 'bid' }>) {
  const opts = bidOptions(state, seat);
  if (!opts) throw new IllegalAction("Ce n'est pas votre tour d'annoncer");
  const round = opts.round;
  if (!action.take) {
    state.bids.push({ seat, round, take: false });
    const passes = state.bids.filter((b) => b.round === round && !b.take).length;
    if (passes === 4) {
      if (round === 1) {
        state.phase = 'bidding2';
        state.turn = nextSeat(state.dealer);
      } else {
        finishAllPassed(state);
      }
    } else {
      state.turn = nextSeat(seat);
    }
    return;
  }
  const suit = round === 1 ? suitOf(state.turned) : action.suit;
  if (!suit || !opts.suits.includes(suit)) throw new IllegalAction('Couleur invalide');
  state.bids.push({ seat, round, take: true, suit });
  state.trump = suit;
  state.taker = seat;
  // Fin de la distribution : le preneur reçoit la retourne + 2 cartes, les autres 3.
  const hands = state.hands;
  hands[seat]!.push(state.turned);
  let idx = 0;
  for (let k = 1; k <= 4; k++) {
    const s = (state.dealer + k) % 4;
    const n = s === seat ? 2 : 3;
    hands[s]!.push(...state.stock.slice(idx, idx + n));
    idx += n;
  }
  state.stock = [];
  for (let s = 0; s < 4; s++) {
    const h = hands[s]!;
    if (h.includes(`K${suit}`) && h.includes(`Q${suit}`)) state.beloteSeat = s;
  }
  state.phase = 'playing';
  state.leader = nextSeat(state.dealer);
  state.turn = state.leader;
}

function playCard(state: GameState, seat: Seat, card: Card) {
  if (state.phase !== 'playing') throw new IllegalAction('Pas en phase de jeu');
  if (state.turn !== seat) throw new IllegalAction("Ce n'est pas votre tour");
  const hand = state.hands[seat]!;
  if (!hand.includes(card)) throw new IllegalAction("Vous n'avez pas cette carte");
  if (!legalCards(hand, state.trick, state.trump!, seat).includes(card)) throw new IllegalAction('Carte non autorisée');
  hand.splice(hand.indexOf(card), 1);
  state.trick.push({ seat, card });
  if (seat === state.beloteSeat && suitOf(card) === state.trump && (rankOf(card) === 'K' || rankOf(card) === 'Q')) {
    state.beloteCount += 1;
    state.callSeq += 1;
    state.lastCall = { seat, word: state.beloteCount === 1 ? 'Belote' : 'Rebelote', seq: state.callSeq };
  }
  if (state.trick.length === 4) {
    state.trickWinner = state.trick[trickWinnerIndex(state.trick, state.trump!)]!.seat;
    state.turn = state.trickWinner;
    state.phase = 'trickEnd';
  } else {
    state.turn = nextSeat(seat);
  }
}

/**
 * Fait avancer les états "pause" (fin de pli, fin de donne). Le serveur l'appelle après
 * un court délai pour laisser les animations se jouer.
 */
export function advance(state: GameState, rng: Rng): void {
  if (state.phase === 'trickEnd') {
    const trump = state.trump!;
    let points = state.trick.reduce((s, t) => s + cardPoints(t.card, trump), 0);
    if (state.tricks.length === 7) points += 10; // dix de der
    const winner = state.trickWinner!;
    state.tricks.push({ leader: state.leader, cards: state.trick, winner, points });
    state.trick = [];
    state.trickWinner = null;
    state.leader = winner;
    state.turn = winner;
    if (state.tricks.length === 8) scoreHand(state);
    else state.phase = 'playing';
    return;
  }
  if (state.phase === 'handEnd') {
    const [a, b] = state.scores;
    const target = state.config.targetScore;
    if ((a >= target || b >= target) && a !== b) {
      state.winner = a > b ? 0 : 1;
      state.phase = 'gameOver';
      return;
    }
    dealHand(state, nextSeat(state.dealer), rng);
  }
}

function finishAllPassed(state: GameState) {
  const result: HandResult = {
    handNumber: state.handNumber,
    dealer: state.dealer,
    allPassed: true,
    taker: null,
    trump: null,
    turned: state.turned,
    cardPoints: [0, 0],
    beloteTeam: null,
    beloteSeat: null,
    tricks: [0, 0],
    tricksBySeat: [0, 0, 0, 0],
    capot: null,
    outcome: null,
    scored: [0, 0],
    litigeAdded: 0,
    litigeAwarded: 0,
    scoresAfter: [...state.scores] as [number, number],
  };
  state.lastResult = result;
  state.history.push(result);
  state.phase = 'handEnd';
}

/** Calcule le score d'une donne terminée. Exporté pour les tests. */
export function scoreHand(state: GameState) {
  const taker = state.taker!;
  const T = teamOf(taker);
  const D = (1 - T) as Team;
  const tricks: [number, number] = [0, 0];
  const pts: [number, number] = [0, 0];
  const tricksBySeat = [0, 0, 0, 0];
  for (const t of state.tricks) {
    const team = teamOf(t.winner);
    tricks[team] += 1;
    pts[team] += t.points;
    tricksBySeat[t.winner]! += 1;
  }
  let capot: Team | null = null;
  if (tricks[0] === 8) capot = 0;
  if (tricks[1] === 8) capot = 1;
  if (capot !== null) {
    pts[capot] = 252;
    pts[(1 - capot) as Team] = 0;
  }
  const beloteTeam = state.beloteSeat !== null && state.beloteCount === 2 ? teamOf(state.beloteSeat) : null;
  const bel: [number, number] = [0, 0];
  if (beloteTeam !== null) bel[beloteTeam] = 20;
  const total: [number, number] = [pts[0] + bel[0], pts[1] + bel[1]];

  const scored: [number, number] = [0, 0];
  let outcome: Outcome;
  let litigeAdded = 0;
  let litigeAwarded = 0;
  if (total[T] > total[D]) {
    outcome = 'made';
    scored[T] = total[T];
    scored[D] = total[D];
    litigeAwarded = state.litigePot;
    scored[T] += state.litigePot;
    state.litigePot = 0;
  } else if (total[T] < total[D]) {
    outcome = 'dedans';
    scored[D] = (capot === D ? 252 : 162) + bel[D];
    scored[T] = bel[T];
    litigeAwarded = state.litigePot;
    scored[D] += state.litigePot;
    state.litigePot = 0;
  } else {
    outcome = 'litige';
    scored[D] = total[D];
    scored[T] = bel[T];
    litigeAdded = pts[T];
    state.litigePot += pts[T];
  }
  state.scores = [state.scores[0] + scored[0], state.scores[1] + scored[1]];
  const result: HandResult = {
    handNumber: state.handNumber,
    dealer: state.dealer,
    allPassed: false,
    taker,
    trump: state.trump,
    turned: state.turned,
    cardPoints: pts,
    beloteTeam,
    beloteSeat: state.beloteSeat,
    tricks,
    tricksBySeat,
    capot,
    outcome,
    scored,
    litigeAdded,
    litigeAwarded,
    scoresAfter: [...state.scores] as [number, number],
  };
  state.lastResult = result;
  state.history.push(result);
  state.phase = 'handEnd';
}

// ---------------------------------------------------------------------------
// Vue joueur (ce qu'un joueur a le droit de voir : jamais les cartes des autres)

export interface PlayerView {
  seat: Seat | null;
  phase: Phase;
  handNumber: number;
  dealer: Seat;
  hand: Card[];
  handCounts: number[];
  turned: Card | null;
  bids: BidRecord[];
  trump: Suit | null;
  taker: Seat | null;
  turn: Seat | null;
  leader: Seat;
  trick: TrickCard[];
  trickWinner: Seat | null;
  tricks: CompletedTrick[];
  tricksWon: [number, number];
  lastCall: BeloteCall | null;
  scores: [number, number];
  target: number;
  litigePot: number;
  lastResult: HandResult | null;
  history: HandResult[];
  winner: Team | null;
  legal: Card[];
  bidOptions: BidOptions | null;
}

export function viewFor(state: GameState, seat: Seat | null): PlayerView {
  const bidding = state.phase === 'bidding1' || state.phase === 'bidding2';
  const showTurned = bidding || (state.phase === 'handEnd' && !!state.lastResult?.allPassed);
  const tricksWon: [number, number] = [0, 0];
  for (const t of state.tricks) tricksWon[teamOf(t.winner)] += 1;
  const waiting = state.phase === 'trickEnd' || state.phase === 'handEnd' || state.phase === 'gameOver';
  return {
    seat,
    phase: state.phase,
    handNumber: state.handNumber,
    dealer: state.dealer,
    hand: seat === null ? [] : sortHand(state.hands[seat]!, state.trump),
    handCounts: state.hands.map((h) => h.length),
    turned: showTurned ? state.turned : null,
    bids: state.bids.slice(),
    trump: state.trump,
    taker: state.taker,
    turn: waiting ? null : state.turn,
    leader: state.leader,
    trick: state.trick.slice(),
    trickWinner: state.trickWinner,
    tricks: state.tricks.map((t) => ({ ...t, cards: t.cards.slice() })),
    tricksWon,
    lastCall: state.lastCall,
    scores: [...state.scores] as [number, number],
    target: state.config.targetScore,
    litigePot: state.litigePot,
    lastResult: state.lastResult,
    history: state.history.slice(),
    winner: state.winner,
    legal: seat === null ? [] : legalPlays(state, seat),
    bidOptions: seat === null ? null : bidOptions(state, seat),
  };
}

/** Joueur qui doit agir (ou null si le moteur attend un `advance`). */
export function actorToPlay(state: GameState): Seat | null {
  if (state.phase === 'bidding1' || state.phase === 'bidding2' || state.phase === 'playing') return state.turn;
  return null;
}
