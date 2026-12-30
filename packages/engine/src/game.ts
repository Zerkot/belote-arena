// Moteur de belote : belote classique (retourne + 2 tours d'enchères) et belote coinchée
// (enchères 80 → 160 / capot, Tout Atout, Sans Atout, coinche et surcoinche).
// Le moteur est pur et sérialisable : le serveur fait autorité, le client l'utilise pour le mode hors-ligne.

import {
  Card, Rng, Suit, SUITS, Trump, cardPoints, cardStrength, fullDeck, isCard, isSuit, isTrump, rankOf, shuffle, sortHand, suitOf,
} from './cards.js';
import type { Variant } from './modes.js';
import { Declaration, declarationName, findDeclarations, winningDeclTeam } from './declarations.js';

export type Seat = number; // 0..3 — le joueur suivant est (seat + 1) % 4
export type Team = 0 | 1;
export const teamOf = (s: Seat): Team => (s % 2) as Team;
export const nextSeat = (s: Seat): Seat => (s + 1) % 4;
export const partnerOf = (s: Seat): Seat => (s + 2) % 4;

export interface GameConfig {
  /** Score à atteindre pour gagner la partie (501 à 2001 en belote, 701 à 3001 en coinche). */
  targetScore: number;
  /** Variante (belote classique par défaut). */
  variant?: Variant;
}

export type Phase = 'bidding1' | 'bidding2' | 'auction' | 'playing' | 'trickEnd' | 'handEnd' | 'gameOver';

export interface BidRecord { seat: Seat; round: 1 | 2; take: boolean; suit?: Suit }

/** Coinche : paliers d'enchères (250 = capot). */
export const CONTRACT_VALUES: readonly number[] = [80, 90, 100, 110, 120, 130, 140, 150, 160, 250];
export const CAPOT_VALUE = 250;
export const contractLabel = (v: number) => (v === CAPOT_VALUE ? 'Capot' : String(v));

export interface AuctionBid { seat: Seat; kind: 'pass' | 'bid' | 'coinche' | 'surcoinche'; value?: number; trump?: Trump }
export interface Contract {
  seat: Seat;
  value: number;
  trump: Trump;
  /** 1 = normal, 2 = coinché, 4 = surcoinché. */
  coinche: 1 | 2 | 4;
  coinchedBy: Seat | null;
}
export interface AuctionOptions {
  /** Paliers encore disponibles (vide si plus aucune enchère possible). */
  values: number[];
  canCoinche: boolean;
  canSurcoinche: boolean;
}
export interface TrickCard { seat: Seat; card: Card }
export interface CompletedTrick { leader: Seat; cards: TrickCard[]; winner: Seat; points: number }

export type Outcome = 'made' | 'dedans' | 'litige';

export interface HandResult {
  handNumber: number;
  dealer: Seat;
  allPassed: boolean;
  taker: Seat | null;
  trump: Trump | null;
  turned: Card | null;
  /** Coinche : le contrat joué. */
  contract: Contract | null;
  /** Coinche : annonces qui ont compté (celles de l'équipe la mieux annoncée). */
  declarations: Declaration[];
  declTeam: Team | null;
  /** Points d'annonces marqués par équipe (hors belote). */
  annonces: [number, number];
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

export interface BeloteCall { seat: Seat; word: string; seq: number; /** Contient une annonce (tierce, carré…) */ decl?: boolean }

/** Pauses laissées aux clients pour afficher les annonces en plein écran (ms). */
export const ANNOUNCE_TIMING = { declare: 2600, reveal: 4200 };

/** Distribution : paquets donnés dans l'ordre (le client les anime, le serveur attend la fin). */
export interface DealInfo {
  seq: number;
  kind: 'initial' | 'complement';
  /** Ex. [3, 2, 3] : paquets donnés à chaque joueur, tour par tour. */
  pattern: number[];
  packets: { seat: Seat; n: number }[];
}

/** Durées de l'animation de distribution (ms), partagées client / serveur. */
export const DEAL_TIMING = { start: 450, packet: 330, end: 450 };
export const dealDuration = (d: DealInfo) => DEAL_TIMING.start + d.packets.length * DEAL_TIMING.packet + DEAL_TIMING.end;

export interface GameState {
  config: GameConfig;
  phase: Phase;
  handNumber: number;
  dealer: Seat;
  hands: Card[][];
  stock: Card[];
  /** Belote : la retourne. Coinche : null (tout est distribué). */
  turned: Card | null;
  bids: BidRecord[];
  auction: AuctionBid[];
  contract: Contract | null;
  trump: Trump | null;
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
  deal: DealInfo;
  dealSeq: number;
  /** Coinche : toutes les annonces de la donne (révélées au fil du premier pli). */
  declarations: Declaration[];
  declTeam: Team | null;
  scores: [number, number];
  litigePot: number;
  history: HandResult[];
  lastResult: HandResult | null;
  winner: Team | null;
}

export type Action =
  | { type: 'bid'; take: false }
  | { type: 'bid'; take: true; suit?: Suit }
  | { type: 'pass' }
  | { type: 'contract'; value: number; trump: Trump }
  | { type: 'coinche' }
  | { type: 'surcoinche' }
  /** announce : au premier pli, déclarer ses annonces (oui par défaut). */
  | { type: 'play'; card: Card; announce?: boolean };

export const variantOf = (s: { config: GameConfig }): Variant => s.config.variant ?? 'belote';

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
    turned: null,
    bids: [],
    auction: [],
    contract: null,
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
    deal: { seq: 0, kind: 'initial', pattern: [], packets: [] },
    dealSeq: 0,
    declarations: [],
    declTeam: null,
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
  const coinche = variantOf(state) === 'coinche';
  const patterns = coinche ? [[3, 2, 3], [3, 3, 2], [2, 3, 3]] : [[3, 2], [2, 3]];
  const pattern = patterns[Math.floor(rng() * patterns.length)]!;
  const packets: { seat: Seat; n: number }[] = [];
  let i = 0;
  for (const n of pattern) {
    for (let k = 1; k <= 4; k++) {
      const s = (dealer + k) % 4;
      hands[s]!.push(...deck.slice(i, i + n));
      packets.push({ seat: s, n });
      i += n;
    }
  }
  state.dealSeq += 1;
  state.deal = { seq: state.dealSeq, kind: 'initial', pattern, packets };
  state.declarations = [];
  state.declTeam = null;
  state.lastCall = null;
  state.handNumber += 1;
  state.dealer = dealer;
  state.hands = hands;
  state.turned = coinche ? null : deck[20]!;
  state.stock = coinche ? [] : deck.slice(21);
  state.bids = [];
  state.auction = [];
  state.contract = null;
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
  state.phase = coinche ? 'auction' : 'bidding1';
}

// ---------------------------------------------------------------------------
// Règles de jeu

export function beats(a: Card, b: Card, led: Suit, trump: Trump): boolean {
  const ta = suitOf(a) === trump;
  const tb = suitOf(b) === trump;
  if (ta !== tb) return ta;
  if (ta && tb) return cardStrength(a, trump) > cardStrength(b, trump);
  if (suitOf(a) !== led) return false;
  if (suitOf(b) !== led) return true;
  return cardStrength(a, trump) > cardStrength(b, trump);
}

export function trickWinnerIndex(trick: TrickCard[], trump: Trump): number {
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
 * Coinche : en Tout Atout, on fournit et on monte dans la couleur demandée ; en Sans Atout, on fournit.
 * Sans la couleur, défausse libre (on ne coupe pas).
 */
export function legalCards(hand: Card[], trick: TrickCard[], trump: Trump, seat: Seat): Card[] {
  if (trick.length === 0) return hand.slice();
  const led = suitOf(trick[0]!.card);
  const follow = hand.filter((c) => suitOf(c) === led);
  if (!isSuit(trump)) {
    if (!follow.length) return hand.slice();
    if (trump === 'SA') return follow;
    const best = Math.max(...trick.filter((t) => suitOf(t.card) === led).map((t) => cardStrength(t.card, trump)));
    const over = follow.filter((c) => cardStrength(c, trump) > best);
    return over.length ? over : follow;
  }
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
  if (state.phase === 'bidding1') return { canTake: true, suits: [suitOf(state.turned!)], round: 1 };
  if (state.phase === 'bidding2') return { canTake: true, suits: SUITS.filter((s) => s !== suitOf(state.turned!)), round: 2 };
  return null;
}

export function auctionOptions(state: GameState, seat: Seat): AuctionOptions | null {
  if (state.phase !== 'auction' || state.turn !== seat) return null;
  const c = state.contract;
  if (c && c.coinche > 1) return { values: [], canCoinche: false, canSurcoinche: c.coinche === 2 && teamOf(seat) === teamOf(c.seat) };
  return {
    values: CONTRACT_VALUES.filter((v) => !c || v > c.value),
    canCoinche: !!c && teamOf(seat) !== teamOf(c.seat),
    canSurcoinche: false,
  };
}

// ---------------------------------------------------------------------------
// Actions

export function isValidActionShape(a: unknown): a is Action {
  if (!a || typeof a !== 'object') return false;
  const o = a as Record<string, unknown>;
  if (o.type === 'play') return isCard(o.card) && (o.announce === undefined || typeof o.announce === 'boolean');
  if (o.type === 'pass' || o.type === 'coinche' || o.type === 'surcoinche') return true;
  if (o.type === 'contract') return typeof o.value === 'number' && CONTRACT_VALUES.includes(o.value) && isTrump(o.trump);
  if (o.type === 'bid') {
    if (o.take === false) return true;
    if (o.take === true) return o.suit === undefined || (typeof o.suit === 'string' && (SUITS as string[]).includes(o.suit));
  }
  return false;
}

export function applyAction(state: GameState, seat: Seat, action: Action): void {
  if (action.type === 'play') return playCard(state, seat, action.card, action.announce !== false);
  if (state.phase === 'auction') return applyAuction(state, seat, action);
  if (action.type === 'pass') return applyBid(state, seat, { type: 'bid', take: false });
  if (action.type === 'bid') return applyBid(state, seat, action);
  throw new IllegalAction('Action impossible en belote classique');
}

function applyAuction(state: GameState, seat: Seat, action: Exclude<Action, { type: 'play' }>) {
  const opts = auctionOptions(state, seat);
  if (!opts) throw new IllegalAction("Ce n'est pas votre tour d'annoncer");
  const c = state.contract;
  const pass = action.type === 'pass' || (action.type === 'bid' && !action.take);
  // Après une coinche : l'équipe du contrat surcoinche ou non, puis on joue.
  if (c && c.coinche > 1) {
    if (pass) {
      state.auction.push({ seat, kind: 'pass' });
      return startPlay(state);
    }
    if (action.type !== 'surcoinche' || !opts.canSurcoinche) throw new IllegalAction('Seule la surcoinche est possible');
    c.coinche = 4;
    state.auction.push({ seat, kind: 'surcoinche' });
    return startPlay(state);
  }
  if (pass) {
    state.auction.push({ seat, kind: 'pass' });
    let passes = 0;
    for (let i = state.auction.length - 1; i >= 0 && state.auction[i]!.kind === 'pass'; i--) passes++;
    if (!c && passes === 4) return finishAllPassed(state);
    if (c && passes === 3) return startPlay(state);
    state.turn = nextSeat(seat);
    return;
  }
  if (action.type === 'coinche') {
    if (!opts.canCoinche || !c) throw new IllegalAction('Coinche impossible');
    c.coinche = 2;
    c.coinchedBy = seat;
    state.auction.push({ seat, kind: 'coinche' });
    state.turn = nextSeat(seat); // un joueur du camp adverse : il peut surcoincher
    return;
  }
  if (action.type !== 'contract') throw new IllegalAction('Enchère invalide');
  if (!opts.values.includes(action.value) || !isTrump(action.trump)) throw new IllegalAction('Enchère trop basse');
  state.auction.push({ seat, kind: 'bid', value: action.value, trump: action.trump });
  state.contract = { seat, value: action.value, trump: action.trump, coinche: 1, coinchedBy: null };
  state.turn = nextSeat(seat);
}

function startPlay(state: GameState) {
  const c = state.contract!;
  state.trump = c.trump;
  state.taker = c.seat;
  state.beloteSeat = null;
  if (isSuit(c.trump)) {
    for (let s = 0; s < 4; s++) {
      const h = state.hands[s]!;
      if (h.includes(`K${c.trump}`) && h.includes(`Q${c.trump}`)) state.beloteSeat = s;
    }
  }
  state.phase = 'playing';
  state.leader = nextSeat(state.dealer);
  state.turn = state.leader;
  // Annonces possibles : chacun choisit de les déclarer (ou non) en posant sa première carte
  state.declarations = [];
  for (let s = 0; s < 4; s++) state.declarations.push(...findDeclarations(state.hands[s]!, s));
  state.declTeam = null;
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
  const suit = round === 1 ? suitOf(state.turned!) : action.suit;
  if (!suit || !opts.suits.includes(suit)) throw new IllegalAction('Couleur invalide');
  state.bids.push({ seat, round, take: true, suit });
  state.trump = suit;
  state.taker = seat;
  // Fin de la distribution : le preneur reçoit la retourne + 2 cartes, les autres 3.
  const hands = state.hands;
  hands[seat]!.push(state.turned!);
  let idx = 0;
  const packets: { seat: Seat; n: number }[] = [];
  for (let k = 1; k <= 4; k++) {
    const s = (state.dealer + k) % 4;
    const n = s === seat ? 2 : 3;
    hands[s]!.push(...state.stock.slice(idx, idx + n));
    packets.push({ seat: s, n });
    idx += n;
  }
  state.stock = [];
  state.dealSeq += 1;
  state.deal = { seq: state.dealSeq, kind: 'complement', pattern: [3], packets };
  for (let s = 0; s < 4; s++) {
    const h = hands[s]!;
    if (h.includes(`K${suit}`) && h.includes(`Q${suit}`)) state.beloteSeat = s;
  }
  state.phase = 'playing';
  state.leader = nextSeat(state.dealer);
  state.turn = state.leader;
}

function playCard(state: GameState, seat: Seat, card: Card, announce = true) {
  if (state.phase !== 'playing') throw new IllegalAction('Pas en phase de jeu');
  if (state.turn !== seat) throw new IllegalAction("Ce n'est pas votre tour");
  const hand = state.hands[seat]!;
  if (!hand.includes(card)) throw new IllegalAction("Vous n'avez pas cette carte");
  if (!legalCards(hand, state.trick, state.trump!, seat).includes(card)) throw new IllegalAction('Carte non autorisée');
  hand.splice(hand.indexOf(card), 1);
  state.trick.push({ seat, card });
  const words: string[] = [];
  // Coinche : on annonce (ou non, c'est au joueur de choisir) en jouant sa première carte
  let declared = false;
  if (state.tricks.length === 0) {
    const mine = state.declarations.filter((d) => d.seat === seat);
    if (mine.length && announce) {
      words.push(mine.map(declarationName).join(' + '));
      declared = true;
    } else if (mine.length) state.declarations = state.declarations.filter((d) => d.seat !== seat);
  }
  if (seat === state.beloteSeat && suitOf(card) === state.trump && (rankOf(card) === 'K' || rankOf(card) === 'Q')) {
    state.beloteCount += 1;
    words.push(state.beloteCount === 1 ? 'Belote' : 'Rebelote');
  }
  if (words.length) {
    state.callSeq += 1;
    state.lastCall = { seat, word: words.join(' · '), seq: state.callSeq, decl: declared };
  }
  if (state.trick.length === 4) {
    // Fin du premier pli : on compare les annonces réellement faites
    if (state.tricks.length === 0) state.declTeam = winningDeclTeam(state.declarations, state.trump!, state.leader);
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
    contract: null,
    declarations: [],
    declTeam: null,
    annonces: [0, 0],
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
  if (variantOf(state) === 'coinche') return scoreCoinche(state);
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
    contract: null,
    declarations: [],
    declTeam: null,
    annonces: [0, 0],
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

/**
 * Score coinche :
 * - contrat réussi si l'attaque (belote comprise) atteint le contrat ET fait plus que la défense
 *   (capot annoncé : tous les plis) ;
 * - réussi : attaque = contrat + ses points, défense = ses points ; coinché/surcoinché :
 *   attaque = contrat × 2 (×4) + 160, défense = 0 ;
 * - chuté : défense = contrat × multiplicateur + 160 ;
 * - capot = 250 points de cartes ; la belote (20) reste toujours à l'équipe qui l'a.
 */
function scoreCoinche(state: GameState) {
  const c = state.contract!;
  const T = teamOf(c.seat);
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
    pts[capot] = CAPOT_VALUE;
    pts[(1 - capot) as Team] = 0;
  }
  const beloteTeam = state.beloteSeat !== null && state.beloteCount === 2 ? teamOf(state.beloteSeat) : null;
  const bel: [number, number] = [0, 0];
  if (beloteTeam !== null) bel[beloteTeam] = 20;
  const ann: [number, number] = [0, 0];
  const counted = state.declTeam === null ? [] : state.declarations.filter((d) => teamOf(d.seat) === state.declTeam);
  for (const d of counted) ann[teamOf(d.seat)] += d.value;
  const attack = pts[T] + bel[T] + ann[T];
  const defense = pts[D] + bel[D] + ann[D];
  const made = c.value === CAPOT_VALUE ? capot === T : attack >= c.value && attack > defense;
  const m = c.coinche;
  const scored: [number, number] = [0, 0];
  if (made) {
    if (m === 1) {
      scored[T] = c.value + pts[T] + bel[T] + ann[T];
      scored[D] = pts[D] + bel[D] + ann[D];
    } else {
      scored[T] = c.value * m + (capot === T ? CAPOT_VALUE : 160) + bel[T] + ann[T];
      scored[D] = bel[D];
    }
  } else {
    // Chute : la défense prend le contrat, 160 et toutes les annonces qui comptaient
    scored[D] = c.value * m + (capot === D ? CAPOT_VALUE : 160) + bel[D] + ann[D] + ann[T];
    scored[T] = bel[T];
  }
  state.scores = [state.scores[0] + scored[0], state.scores[1] + scored[1]];
  const result: HandResult = {
    handNumber: state.handNumber,
    dealer: state.dealer,
    allPassed: false,
    taker: c.seat,
    trump: c.trump,
    turned: null,
    contract: { ...c },
    declarations: counted,
    declTeam: state.declTeam,
    annonces: made ? ann : ([T === 0 ? 0 : ann[0] + ann[1], T === 1 ? 0 : ann[0] + ann[1]] as [number, number]),
    cardPoints: pts,
    beloteTeam,
    beloteSeat: state.beloteSeat,
    tricks,
    tricksBySeat,
    capot,
    outcome: made ? 'made' : 'dedans',
    scored,
    litigeAdded: 0,
    litigeAwarded: 0,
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
  variant: Variant;
  phase: Phase;
  handNumber: number;
  dealer: Seat;
  hand: Card[];
  handCounts: number[];
  turned: Card | null;
  bids: BidRecord[];
  auction: AuctionBid[];
  contract: Contract | null;
  trump: Trump | null;
  taker: Seat | null;
  turn: Seat | null;
  leader: Seat;
  trick: TrickCard[];
  trickWinner: Seat | null;
  tricks: CompletedTrick[];
  tricksWon: [number, number];
  lastCall: BeloteCall | null;
  deal: DealInfo;
  /** Annonces déjà déclarées (au premier pli). */
  declarations: Declaration[];
  /** Équipe dont les annonces comptent (connue à la fin du premier pli). */
  declTeam: Team | null;
  /** Mes annonces possibles, tant que je n'ai pas posé ma première carte. */
  myDeclarations: Declaration[];
  scores: [number, number];
  target: number;
  litigePot: number;
  lastResult: HandResult | null;
  history: HandResult[];
  winner: Team | null;
  legal: Card[];
  bidOptions: BidOptions | null;
  auctionOptions: AuctionOptions | null;
}

/**
 * Ce qu'un joueur a le droit de voir. Règle du jeu : on peut regarder le dernier pli ramassé,
 * pas les précédents ; de ceux-là, on ne garde que le gagnant et les points.
 * `history` (réservé à l'IA, qui « compte les cartes » de tête comme un bon joueur) donne tous les plis.
 */
export function viewFor(state: GameState, seat: Seat | null, opts: { history?: boolean } = {}): PlayerView {
  const bidding = state.phase === 'bidding1' || state.phase === 'bidding2';
  const variant = variantOf(state);
  const showTurned = bidding || (state.phase === 'handEnd' && !!state.lastResult?.allPassed);
  const tricksWon: [number, number] = [0, 0];
  for (const t of state.tricks) tricksWon[teamOf(t.winner)] += 1;
  const waiting = state.phase === 'trickEnd' || state.phase === 'handEnd' || state.phase === 'gameOver';
  return {
    seat,
    variant,
    phase: state.phase,
    handNumber: state.handNumber,
    dealer: state.dealer,
    hand: seat === null ? [] : sortHand(state.hands[seat]!, state.trump),
    handCounts: state.hands.map((h) => h.length),
    // La retourne a été vue de tous : l'IA (vue `history`) s'en souvient pendant le jeu
    turned: showTurned || (opts.history && state.phase === 'playing') ? state.turned : null,
    bids: state.bids.slice(),
    auction: state.auction.slice(),
    contract: state.contract ? { ...state.contract } : null,
    trump: state.trump,
    taker: state.taker,
    turn: waiting ? null : state.turn,
    leader: state.leader,
    trick: state.trick.slice(),
    trickWinner: state.trickWinner,
    tricks: state.tricks.map((t, i) => ({ ...t, cards: opts.history || i === state.tricks.length - 1 ? t.cards.slice() : [] })),
    tricksWon,
    lastCall: state.lastCall,
    deal: { ...state.deal, packets: state.deal.packets.slice() },
    declarations: revealedDeclarations(state),
    declTeam: state.tricks.length > 0 || state.phase === 'handEnd' || state.phase === 'trickEnd' ? state.declTeam : null,
    myDeclarations:
      seat !== null && state.phase === 'playing' && state.tricks.length === 0 && !state.trick.some((t) => t.seat === seat)
        ? state.declarations.filter((d) => d.seat === seat)
        : [],
    scores: [...state.scores] as [number, number],
    target: state.config.targetScore,
    litigePot: state.litigePot,
    lastResult: state.lastResult,
    history: state.history.slice(),
    winner: state.winner,
    legal: seat === null ? [] : legalPlays(state, seat),
    bidOptions: seat === null ? null : bidOptions(state, seat),
    auctionOptions: seat === null ? null : auctionOptions(state, seat),
  };
}

/**
 * Pendant le premier pli, on n'entend que le nom de l'annonce (« Cinquante ») : les cartes restent cachées.
 * À la fin du premier pli, l'équipe qui l'emporte montre ses cartes ; l'autre garde les siennes.
 */
function revealedDeclarations(state: GameState): Declaration[] {
  if (!state.declarations.length) return [];
  const hide = (d: Declaration): Declaration => ({ ...d, cards: [], suit: null });
  if (state.tricks.length > 0 || state.phase === 'trickEnd' || state.phase === 'handEnd' || state.phase === 'gameOver') {
    return state.declarations.map((d) => (teamOf(d.seat) === state.declTeam ? { ...d, cards: d.cards.slice() } : hide(d)));
  }
  const played = new Set(state.trick.map((t) => t.seat));
  return state.declarations.filter((d) => played.has(d.seat)).map(hide);
}

/** Pause supplémentaire à marquer après cet état, pour laisser voir les annonces. */
export function announcePause(state: GameState, lastCallSeqShown: number): number {
  let ms = 0;
  if (state.lastCall?.decl && state.lastCall.seq !== lastCallSeqShown) ms += ANNOUNCE_TIMING.declare;
  if (state.phase === 'trickEnd' && state.tricks.length === 0 && state.declTeam !== null) ms += ANNOUNCE_TIMING.reveal;
  return ms;
}

/** Joueur qui doit agir (ou null si le moteur attend un `advance`). */
export function actorToPlay(state: GameState): Seat | null {
  if (state.phase === 'bidding1' || state.phase === 'bidding2' || state.phase === 'auction' || state.phase === 'playing') return state.turn;
  return null;
}
