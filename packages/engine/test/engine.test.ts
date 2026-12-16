import { describe, expect, it } from 'vitest';
import {
  Card, GameState, advance, applyAction, botAction, cardPoints, createGame, fullDeck, legalCards,
  scoreHand, seededRng, teamOf, viewFor, actorToPlay, IllegalAction,
} from '../src/index.js';

describe('cartes', () => {
  it('le total des points vaut 152 (+10 de der = 162)', () => {
    for (const trump of ['S', 'H', 'D', 'C'] as const) {
      expect(fullDeck().reduce((s, c) => s + cardPoints(c, trump), 0)).toBe(152);
    }
  });
});

describe('règles du jeu de la carte', () => {
  it('oblige à fournir la couleur', () => {
    const hand: Card[] = ['AS', '7S', 'JH', 'KD'];
    expect(legalCards(hand, [{ seat: 0, card: 'TS' }], 'H', 1).sort()).toEqual(['7S', 'AS']);
  });
  it("oblige à monter à l'atout", () => {
    const hand: Card[] = ['JH', '7H', 'AS'];
    expect(legalCards(hand, [{ seat: 0, card: '9H' }], 'H', 1)).toEqual(['JH']);
  });
  it("sans atout plus fort, on fournit quand même de l'atout", () => {
    const hand: Card[] = ['8H', '7H', 'AS'];
    expect(legalCards(hand, [{ seat: 0, card: '9H' }], 'H', 1).sort()).toEqual(['7H', '8H']);
  });
  it("oblige à couper quand l'adversaire est maître", () => {
    const hand: Card[] = ['7H', 'AD', 'KC'];
    expect(legalCards(hand, [{ seat: 0, card: 'AS' }], 'H', 1)).toEqual(['7H']);
  });
  it('défausse libre si le partenaire est maître', () => {
    const hand: Card[] = ['7H', 'AD', 'KC'];
    // seat 1 joue, seat 3 est son partenaire et mène le pli
    const trick = [{ seat: 3, card: 'AS' as Card }, { seat: 0, card: '7S' as Card }];
    expect(legalCards(hand, trick, 'H', 1).sort()).toEqual(['7H', 'AD', 'KC'].sort());
  });
  it('oblige à surcouper, sinon à sous-couper', () => {
    const trick = [{ seat: 0, card: 'AS' as Card }, { seat: 1, card: 'QH' as Card }];
    expect(legalCards(['KH', '8H', 'AD'], trick, 'H', 2)).toEqual(['KH']);
    expect(legalCards(['8H', '7H', 'AD'], [{ seat: 0, card: 'AS' }, { seat: 1, card: 'JH' }], 'H', 2).sort()).toEqual(['7H', '8H']);
  });
});

function freshPlaying(): GameState {
  const g = createGame({ targetScore: 1001 }, seededRng(1), 3);
  applyAction(g, 0, { type: 'bid', take: true });
  return g;
}

describe('enchères et distribution', () => {
  it('le preneur reçoit la retourne et tout le monde a 8 cartes', () => {
    const g = createGame({ targetScore: 1001 }, seededRng(42), 0);
    const turned = g.turned;
    expect(g.hands.every((h) => h.length === 5)).toBe(true);
    applyAction(g, 1, { type: 'bid', take: false });
    applyAction(g, 2, { type: 'bid', take: true });
    expect(g.hands.every((h) => h.length === 8)).toBe(true);
    expect(g.hands[2]).toContain(turned);
    expect(g.trump).toBe(turned[1]);
    const all = g.hands.flat();
    expect(new Set(all).size).toBe(32);
    expect(g.turn).toBe(1);
  });
  it('au 2e tour on ne peut pas prendre la couleur retournée', () => {
    const g = createGame({ targetScore: 1001 }, seededRng(7), 0);
    for (const s of [1, 2, 3, 0]) applyAction(g, s, { type: 'bid', take: false });
    expect(g.phase).toBe('bidding2');
    expect(() => applyAction(g, 1, { type: 'bid', take: true, suit: g.turned[1] as 'S' })).toThrow(IllegalAction);
  });
  it('si tout le monde passe deux fois, on redistribue', () => {
    const g = createGame({ targetScore: 1001 }, seededRng(7), 0);
    for (let i = 0; i < 8; i++) applyAction(g, g.turn, { type: 'bid', take: false });
    expect(g.phase).toBe('handEnd');
    expect(g.lastResult?.allPassed).toBe(true);
    advance(g, seededRng(8));
    expect(g.dealer).toBe(1);
    expect(g.phase).toBe('bidding1');
  });
  it('refuse une action hors tour', () => {
    const g = freshPlaying();
    const other = (g.turn + 1) % 4;
    expect(() => applyAction(g, other, { type: 'play', card: g.hands[other]![0]! })).toThrow(IllegalAction);
  });
});

describe('vue joueur', () => {
  it("ne révèle jamais les cartes des autres", () => {
    const g = freshPlaying();
    const v = viewFor(g, 1);
    expect(v.hand.length).toBe(8);
    expect(JSON.stringify(v)).not.toContain(JSON.stringify(g.hands[0]));
    for (const c of g.hands[0]!) expect(v.hand).not.toContain(c);
  });
});

describe('comptage des points', () => {
  function playOut(g: GameState) {
    // Termine la donne avec les bots
    let guard = 0;
    while (g.phase !== 'handEnd' && guard++ < 200) {
      const actor = actorToPlay(g);
      if (actor === null) advance(g, seededRng(0));
      else applyAction(g, actor, botAction(viewFor(g, actor)));
    }
  }
  it('une donne totalise 162 points (ou 252 en capot) + belote', () => {
    for (let seed = 1; seed < 150; seed++) {
      const g = createGame({ targetScore: 1001 }, seededRng(seed), seed % 4);
      while (g.phase === 'bidding1' || g.phase === 'bidding2') applyAction(g, g.turn, botAction(viewFor(g, g.turn)));
      if (g.phase === 'handEnd') continue;
      playOut(g);
      const r = g.lastResult!;
      const total = r.cardPoints[0] + r.cardPoints[1];
      expect(total).toBe(r.capot !== null ? 252 : 162);
      expect(r.tricks[0] + r.tricks[1]).toBe(8);
    }
  });
  it('dedans : la défense marque 162 + ses annonces', () => {
    const g = freshPlaying();
    g.tricks = [];
    const T = teamOf(g.taker!);
    // la défense remporte 6 plis riches, le preneur 2 plis pauvres
    for (let i = 0; i < 8; i++) {
      const winner = i < 6 ? (g.taker! + 1) % 4 : g.taker!;
      g.tricks.push({ leader: 0, cards: [], winner, points: i < 6 ? 25 : 1 });
    }
    g.tricks[7]!.points += 10;
    g.beloteSeat = null;
    scoreHand(g);
    const r = g.lastResult!;
    expect(r.outcome).toBe('dedans');
    expect(r.scored[1 - T]).toBe(162);
    expect(r.scored[T]).toBe(0);
  });
  it('litige : les points du preneur sont mis en suspens et vont au gagnant de la donne suivante', () => {
    const g = freshPlaying();
    g.beloteSeat = null;
    g.tricks = [];
    const T = teamOf(g.taker!);
    // 81 / 81
    for (let i = 0; i < 8; i++) {
      g.tricks.push({ leader: 0, cards: [], winner: i % 2 === 0 ? g.taker! : (g.taker! + 1) % 4, points: i < 2 ? 81 : 0 });
    }
    scoreHand(g);
    expect(g.lastResult!.outcome).toBe('litige');
    expect(g.litigePot).toBe(81);
    expect(g.lastResult!.scored[T]).toBe(0);
    expect(g.lastResult!.scored[1 - T]).toBe(81);
  });
  it('capot : 252 points', () => {
    const g = freshPlaying();
    g.beloteSeat = null;
    g.tricks = [];
    for (let i = 0; i < 8; i++) g.tricks.push({ leader: 0, cards: [], winner: g.taker!, points: 20 });
    scoreHand(g);
    expect(g.lastResult!.capot).toBe(teamOf(g.taker!));
    expect(g.lastResult!.scored[teamOf(g.taker!)]).toBe(252);
  });
});

describe('parties complètes entre bots', () => {
  it('300 parties se terminent sans erreur et respectent les règles', () => {
    let takesMade = 0;
    let takes = 0;
    for (let seed = 0; seed < 300; seed++) {
      const rng = seededRng(seed * 7 + 1);
      const g = createGame({ targetScore: 501 }, rng);
      let guard = 0;
      while (g.phase !== 'gameOver' && guard++ < 20000) {
        const actor = actorToPlay(g);
        if (actor === null) {
          if (g.phase === 'handEnd' && !g.lastResult!.allPassed) {
            takes++;
            if (g.lastResult!.outcome === 'made') takesMade++;
          }
          advance(g, rng);
          continue;
        }
        const v = viewFor(g, actor);
        const a = botAction(v, seed % 3 === 0 ? 'easy' : 'normal', rng);
        if (a.type === 'play') expect(v.legal).toContain(a.card);
        applyAction(g, actor, a);
      }
      expect(g.phase).toBe('gameOver');
      expect(Math.max(...g.scores)).toBeGreaterThanOrEqual(501);
    }
    const rate = takesMade / takes;
    // Les bots doivent réussir la majorité de leurs contrats
    expect(rate).toBeGreaterThan(0.55);
  });
});
