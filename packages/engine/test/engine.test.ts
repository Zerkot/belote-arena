import { describe, expect, it } from 'vitest';
import {
  Card, GameState, advance, applyAction, botAction, cardPoints, createGame, fullDeck, legalCards,
  scoreHand, seededRng, teamOf, viewFor, actorToPlay, IllegalAction, Trump, auctionOptions, findDeclarations, winningDeclTeam, Declaration,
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
    expect(g.hands[2]).toContain(turned!);
    expect(g.trump).toBe(turned![1]);
    const all = g.hands.flat();
    expect(new Set(all).size).toBe(32);
    expect(g.turn).toBe(1);
  });
  it('au 2e tour on ne peut pas prendre la couleur retournée', () => {
    const g = createGame({ targetScore: 1001 }, seededRng(7), 0);
    for (const s of [1, 2, 3, 0]) applyAction(g, s, { type: 'bid', take: false });
    expect(g.phase).toBe('bidding2');
    expect(() => applyAction(g, 1, { type: 'bid', take: true, suit: g.turned![1] as 'S' })).toThrow(IllegalAction);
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
      else applyAction(g, actor, botAction(viewFor(g, actor), 1450));
    }
  }
  it('une donne totalise 162 points (ou 252 en capot) + belote', () => {
    for (let seed = 1; seed < 150; seed++) {
      const g = createGame({ targetScore: 1001 }, seededRng(seed), seed % 4);
      while (g.phase === 'bidding1' || g.phase === 'bidding2') applyAction(g, g.turn, botAction(viewFor(g, g.turn), 1450));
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
        // 1450 : IA sans calcul (rapide) ; quelques parties avec l'IA qui calcule
        const a = botAction(v, seed % 3 === 0 ? 'easy' : seed % 10 === 1 ? 'hard' : 1450, rng);
        if (a.type === 'play') expect(v.legal).toContain(a.card);
        applyAction(g, actor, a);
      }
      expect(g.phase).toBe('gameOver');
      expect(Math.max(...g.scores)).toBeGreaterThanOrEqual(501);
    }
    const rate = takesMade / takes;
    // Les bots doivent réussir la majorité de leurs contrats
    expect(rate).toBeGreaterThan(0.55);
  }, 120_000);
});

// ---------------------------------------------------------------------------
// Coinche

function coincheGame(seed = 3, dealer = 3) {
  return createGame({ targetScore: 2000, variant: 'coinche' }, seededRng(seed), dealer);
}

function playToHandEnd(g: GameState, seed = 0) {
  const rng = seededRng(seed);
  let guard = 0;
  while (g.phase !== 'handEnd' && guard++ < 400) {
    const actor = actorToPlay(g);
    if (actor === null) advance(g, rng);
    else applyAction(g, actor, botAction(viewFor(g, actor), 1450, rng));
  }
}

describe('coinche : cartes', () => {
  it('Tout Atout et Sans Atout totalisent aussi 152 (+10 de der)', () => {
    for (const t of ['TA', 'SA'] as Trump[]) expect(fullDeck().reduce((s, c) => s + cardPoints(c, t), 0)).toBe(152);
    expect(cardPoints('JH', 'TA')).toBe(14);
    expect(cardPoints('9H', 'TA')).toBe(9);
    expect(cardPoints('AH', 'TA')).toBe(6);
    expect(cardPoints('AH', 'SA')).toBe(19);
    expect(cardPoints('TS', 'SA')).toBe(10);
  });
  it('Tout Atout : il faut monter dans la couleur demandée, sans couper', () => {
    expect(legalCards(['7H', 'JH', 'AS'], [{ seat: 0, card: '9H' }], 'TA', 1)).toEqual(['JH']);
    expect(legalCards(['7H', '8H'], [{ seat: 0, card: '9H' }], 'TA', 1).sort()).toEqual(['7H', '8H']);
    expect(legalCards(['7S', 'AD'], [{ seat: 0, card: '9H' }], 'TA', 1).sort()).toEqual(['7S', 'AD']);
  });
  it('Sans Atout : on fournit, sinon défausse libre ; le 10 bat le Roi', () => {
    expect(legalCards(['7H', 'AH', 'JS'], [{ seat: 0, card: 'KH' }], 'SA', 1).sort()).toEqual(['7H', 'AH']);
    expect(legalCards(['7S', 'JC'], [{ seat: 0, card: 'KH' }], 'SA', 1).sort()).toEqual(['7S', 'JC']);
  });
});

describe('coinche : enchères', () => {
  it('distribue 8 cartes à chacun, sans retourne', () => {
    const g = coincheGame();
    expect(g.phase).toBe('auction');
    expect(g.hands.every((h) => h.length === 8)).toBe(true);
    expect(new Set(g.hands.flat()).size).toBe(32);
    expect(viewFor(g, 0).turned).toBeNull();
  });
  it('il faut monter, et 3 passes après une annonce lancent le jeu', () => {
    const g = coincheGame();
    applyAction(g, 0, { type: 'contract', value: 90, trump: 'H' });
    expect(() => applyAction(g, 1, { type: 'contract', value: 90, trump: 'S' })).toThrow(IllegalAction);
    applyAction(g, 1, { type: 'contract', value: 100, trump: 'SA' });
    expect(auctionOptions(g, 2)!.values[0]).toBe(110);
    for (const s of [2, 3, 0]) applyAction(g, s, { type: 'pass' });
    expect(g.phase).toBe('playing');
    expect(g.trump).toBe('SA');
    expect(g.taker).toBe(1);
    expect(g.turn).toBe(0); // entame : le joueur après le donneur
  });
  it('4 passes sans annonce : on redistribue', () => {
    const g = coincheGame();
    for (const s of [0, 1, 2, 3]) applyAction(g, s, { type: 'pass' });
    expect(g.phase).toBe('handEnd');
    expect(g.lastResult!.allPassed).toBe(true);
  });
  it('seule la défense peut coincher ; le camp du contrat peut surcoincher', () => {
    const g = coincheGame();
    applyAction(g, 0, { type: 'contract', value: 80, trump: 'C' });
    expect(auctionOptions(g, 1)!.canCoinche).toBe(true);
    applyAction(g, 1, { type: 'pass' });
    expect(() => applyAction(g, 2, { type: 'coinche' })).toThrow(IllegalAction);
    applyAction(g, 2, { type: 'pass' });
    applyAction(g, 3, { type: 'coinche' });
    expect(g.contract!.coinche).toBe(2);
    expect(g.turn).toBe(0);
    const opts = auctionOptions(g, 0)!;
    expect(opts.canSurcoinche).toBe(true);
    expect(opts.values).toEqual([]);
    applyAction(g, 0, { type: 'surcoinche' });
    expect(g.contract!.coinche).toBe(4);
    expect(g.phase).toBe('playing');
  });
});

describe('coinche : score', () => {
  function forced(value: number, trump: Trump, coinche: 0 | 1 | 2 = 0) {
    const g = coincheGame(5);
    applyAction(g, 0, { type: 'contract', value, trump });
    if (coinche) {
      applyAction(g, 1, { type: 'coinche' });
      applyAction(g, 2, coinche === 2 ? { type: 'surcoinche' } : { type: 'pass' });
    } else for (const s of [1, 2, 3]) applyAction(g, s, { type: 'pass' });
    g.beloteSeat = null;
    g.declarations = [];
    g.declTeam = null;
    return g;
  }
  function fake(g: GameState, attackPts: number, attackTricks = 4) {
    g.tricks = [];
    for (let i = 0; i < 8; i++) {
      const att = i < attackTricks;
      g.tricks.push({ leader: 0, cards: [], winner: att ? 0 : 1, points: 0 });
    }
    // répartit les points : l'attaque fait attackPts, la défense le reste (162)
    g.tricks[0]!.points = attackTricks ? attackPts : 0;
    g.tricks[7]!.points = 162 - attackPts;
    scoreHand(g);
    return g.lastResult!;
  }
  it('contrat réussi : contrat + points faits', () => {
    const r = fake(forced(100, 'H'), 110);
    expect(r.outcome).toBe('made');
    expect(r.scored).toEqual([210, 52]);
  });
  it('contrat chuté : 160 + contrat pour la défense', () => {
    const r = fake(forced(120, 'S'), 110);
    expect(r.outcome).toBe('dedans');
    expect(r.scored).toEqual([0, 280]);
  });
  it('il faut aussi faire plus que la défense (82 à 80 : 81/81 chute)', () => {
    const r = fake(forced(80, 'TA'), 82);
    expect(r.outcome).toBe('made');
    const r2 = fake(forced(80, 'TA'), 81);
    expect(r2.outcome).toBe('dedans');
  });
  it('coinché : ×2 et 160, surcoinché : ×4', () => {
    expect(fake(forced(90, 'D', 1), 120).scored).toEqual([340, 0]);
    expect(fake(forced(90, 'D', 1), 60).scored).toEqual([0, 340]);
    expect(fake(forced(90, 'D', 2), 120).scored).toEqual([520, 0]);
  });
  it('capot annoncé : il faut tous les plis (250 + 250)', () => {
    const g = forced(250, 'H');
    g.tricks = [];
    for (let i = 0; i < 8; i++) g.tricks.push({ leader: 0, cards: [], winner: i % 2 === 0 ? 0 : 2, points: 20 });
    scoreHand(g);
    expect(g.lastResult!.capot).toBe(0);
    expect(g.lastResult!.scored).toEqual([500, 0]);
    const g2 = forced(250, 'H');
    const r = fake(g2, 150, 7);
    expect(r.outcome).toBe('dedans');
    expect(r.scored[1]).toBe(410);
  });
  it('une donne entre bots totalise 162 (ou 250 en capot) et les règles sont respectées', () => {
    for (let seed = 1; seed < 120; seed++) {
      const g = coincheGame(seed, seed % 4);
      playToHandEnd(g, seed);
      const r = g.lastResult!;
      if (r.allPassed) continue;
      expect(r.cardPoints[0] + r.cardPoints[1]).toBe(r.capot !== null ? 250 : 162);
      expect(r.tricks[0] + r.tricks[1]).toBe(8);
    }
  });
});

describe('coinche : parties complètes entre bots', () => {
  it('200 parties se terminent, avec des contrats majoritairement réussis', () => {
    let made = 0;
    let played = 0;
    for (let seed = 0; seed < 200; seed++) {
      const rng = seededRng(seed * 13 + 5);
      const g = createGame({ targetScore: 1000, variant: 'coinche' }, rng);
      let guard = 0;
      while (g.phase !== 'gameOver' && guard++ < 40000) {
        const actor = actorToPlay(g);
        if (actor === null) {
          if (g.phase === 'handEnd' && !g.lastResult!.allPassed) {
            played++;
            if (g.lastResult!.outcome === 'made') made++;
          }
          advance(g, rng);
          continue;
        }
        const v = viewFor(g, actor);
        const a = botAction(v, seed % 3 === 0 ? 'easy' : seed % 10 === 1 ? 'hard' : 1450, rng);
        if (a.type === 'play') expect(v.legal).toContain(a.card);
        applyAction(g, actor, a);
      }
      expect(g.phase).toBe('gameOver');
    }
    expect(made / played).toBeGreaterThan(0.6);
  }, 120_000);
});

describe('coinche : annonces', () => {
  it('trouve tierce, cinquante, cent et carrés', () => {
    const d = findDeclarations(['7H', '8H', '9H', 'JS', 'JH', 'JD', 'JC', 'AS'], 0);
    expect(d.map((x) => `${x.kind}:${x.value}`).sort()).toEqual(['carre:200', 'tierce:20']);
    const c = findDeclarations(['9S', 'TS', 'JS', 'QS', 'KS', '7D', '8C', 'AH'], 1);
    expect(c).toHaveLength(1);
    expect(c[0]!.kind).toBe('cent');
    expect(c[0]!.top).toBe('K');
    expect(findDeclarations(['7S', '8S', '7D', '8D', '7C', '8C', '7H', '8H'], 0)).toHaveLength(0);
    expect(findDeclarations(['TS', 'JS', 'QS', 'KS', '7D', '8C', 'AH', '9H'], 0)[0]!.value).toBe(50);
  });
  it("seule l'équipe la mieux annoncée marque ; à égalité, la suite à l'atout gagne", () => {
    const t = (seat: number, top: 'K' | 'A', suit: 'H' | 'S'): Declaration => ({ seat, kind: 'tierce', value: 20, cards: [], top, suit });
    expect(winningDeclTeam([t(0, 'K', 'S'), t(1, 'A', 'S')], 'H', 0)).toBe(1);
    expect(winningDeclTeam([t(0, 'A', 'S'), t(1, 'A', 'H')], 'H', 0)).toBe(1);
    expect(winningDeclTeam([t(1, 'A', 'S'), t(2, 'A', 'S')], 'H', 2)).toBe(0);
    expect(winningDeclTeam([], 'H', 0)).toBeNull();
  });
  it('les annonces comptent pour faire le contrat et sont ajoutées au score', () => {
    const g = coincheGame(9);
    applyAction(g, 0, { type: 'contract', value: 100, trump: 'H' });
    for (const s of [1, 2, 3]) applyAction(g, s, { type: 'pass' });
    g.beloteSeat = null;
    g.declarations = [{ seat: 2, kind: 'cinquante', value: 50, cards: [], top: 'A', suit: 'S' }];
    g.declTeam = 0;
    g.tricks = [];
    for (let i = 0; i < 8; i++) g.tricks.push({ leader: 0, cards: [], winner: i < 4 ? 0 : 1, points: 0 });
    g.tricks[0]!.points = 70; // 70 + 50 d'annonce = 120 ≥ 100 et > 92
    g.tricks[7]!.points = 92;
    scoreHand(g);
    expect(g.lastResult!.outcome).toBe('made');
    expect(g.lastResult!.scored).toEqual([220, 92]);
    expect(g.lastResult!.annonces).toEqual([50, 0]);
  });
  it("l'annonce est révélée quand le joueur pose sa première carte", () => {
    for (let seed = 1; seed < 400; seed++) {
      const g = coincheGame(seed, 3);
      applyAction(g, 0, { type: 'contract', value: 80, trump: 'H' });
      for (const s of [1, 2, 3]) applyAction(g, s, { type: 'pass' });
      const d = g.declarations.find((x) => x.seat === 1);
      if (!d) continue;
      expect(viewFor(g, 2).declarations.some((x) => x.seat === 1)).toBe(false);
      applyAction(g, 0, { type: 'play', card: viewFor(g, 0).legal[0]! });
      applyAction(g, 1, { type: 'play', card: viewFor(g, 1).legal[0]! });
      expect(viewFor(g, 2).declarations.some((x) => x.seat === 1)).toBe(true);
      expect(g.lastCall!.seat === 1 || g.lastCall!.word.includes('elote')).toBe(true);
      expect(g.lastCall!.decl || g.lastCall!.seat !== 1).toBe(true);
      // on entend « Tierce », mais les cartes restent cachées jusqu'à la fin du premier pli
      expect(viewFor(g, 2).declarations.every((x) => x.cards.length === 0)).toBe(true);
      for (const s of [2, 3]) applyAction(g, s, { type: 'play', card: viewFor(g, s).legal[0]! });
      advance(g, seededRng(1));
      const after = viewFor(g, 0).declarations;
      for (const x of after) expect(x.cards.length > 0).toBe(teamOf(x.seat) === g.declTeam);
      return;
    }
    throw new Error('aucune annonce trouvée');
  });
  it("un joueur peut choisir de ne pas annoncer", () => {
    for (let seed = 1; seed < 400; seed++) {
      const g = coincheGame(seed, 3);
      applyAction(g, 0, { type: 'contract', value: 80, trump: 'H' });
      for (const s of [1, 2, 3]) applyAction(g, s, { type: 'pass' });
      if (!g.declarations.some((x) => x.seat === 1)) continue;
      expect(viewFor(g, 1).myDeclarations.length).toBeGreaterThan(0);
      expect(viewFor(g, 2).myDeclarations.some((x) => x.seat === 1)).toBe(false);
      applyAction(g, 0, { type: 'play', card: viewFor(g, 0).legal[0]!, announce: false });
      applyAction(g, 1, { type: 'play', card: viewFor(g, 1).legal[0]!, announce: false });
      expect(g.declarations.some((x) => x.seat === 1 || x.seat === 0)).toBe(false);
      expect(viewFor(g, 1).myDeclarations).toHaveLength(0);
      for (const s of [2, 3]) applyAction(g, s, { type: 'play', card: viewFor(g, s).legal[0]! });
      expect(g.declTeam === null || g.declTeam === 1).toBe(true);
      return;
    }
    throw new Error('aucune annonce trouvée');
  });
  it('distribution 3-2-3, 3-3-2 ou 2-3-3 : 12 paquets', () => {
    const seen = new Set<string>();
    for (let seed = 0; seed < 30; seed++) {
      const g = coincheGame(seed);
      expect(g.deal.packets).toHaveLength(12);
      expect(g.deal.packets.reduce((t, p) => t + p.n, 0)).toBe(32);
      seen.add(g.deal.pattern.join('-'));
    }
    expect(seen.size).toBe(3);
  });
});

describe('dernier pli', () => {
  it("on ne voit que le dernier pli ramassé, pas les précédents (l'IA, elle, garde sa mémoire)", () => {
    const g = coincheGame(5, 3);
    const rng = seededRng(2);
    applyAction(g, 0, { type: 'contract', value: 80, trump: 'H' });
    for (const s of [1, 2, 3]) applyAction(g, s, { type: 'pass' });
    let guard = 0;
    while (g.tricks.length < 3 && guard++ < 200) {
      const actor = actorToPlay(g);
      if (actor === null) advance(g, rng);
      else applyAction(g, actor, botAction(viewFor(g, actor, { history: true }), 1450, rng));
    }
    const v = viewFor(g, 0);
    expect(v.tricks).toHaveLength(3);
    expect(v.tricks[0]!.cards).toEqual([]);
    expect(v.tricks[1]!.cards).toEqual([]);
    expect(v.tricks[2]!.cards).toHaveLength(4);
    // gagnant et points restent connus (le score de la donne en dépend)
    expect(v.tricks.every((t) => t.points === g.tricks[v.tricks.indexOf(t)]!.points)).toBe(true);
    expect(viewFor(g, 0, { history: true }).tricks.every((t) => t.cards.length === 4)).toBe(true);
  });
});
