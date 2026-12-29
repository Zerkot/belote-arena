import { GameState, Variant, actorToPlay, advance, applyAction, botAction, createGame, seededRng, viewFor } from '../src/index.js';

/** Joue une partie complète : équipe 0 (sièges 0 et 2) à eloA, équipe 1 à eloB. Renvoie l'équipe gagnante. */
export function simulate(eloA: number, eloB: number, seed: number, variant: Variant = 'belote', target = 501): 0 | 1 {
  const rng = seededRng(seed);
  const g: GameState = createGame({ targetScore: target, variant }, rng);
  for (let guard = 0; guard < 5000 && g.phase !== 'gameOver'; guard++) {
    const actor = actorToPlay(g);
    if (actor === null) {
      advance(g, rng);
      continue;
    }
    const elo = actor % 2 === 0 ? eloA : eloB;
    applyAction(g, actor, botAction(viewFor(g, actor, { history: true }), elo, rng));
  }
  return g.winner as 0 | 1;
}

