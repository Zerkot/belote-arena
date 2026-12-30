// Les IA plus fortes (Elo plus haut) doivent battre les plus faibles, et l'écart doit grandir avec l'Elo.
import { describe, expect, it } from 'vitest';
import { Variant, skillFor } from '../src/index.js';
import { simulate } from './sim.js';

function winRate(eloA: number, eloB: number, games: number, variant: Variant = 'belote', target = 501) {
  let w = 0;
  for (let i = 0; i < games; i++) {
    // On alterne les sièges pour annuler l'avantage du premier donneur
    const flip = i % 2 === 1;
    const winner = flip ? simulate(eloB, eloA, 1000 + i, variant, target) : simulate(eloA, eloB, 1000 + i, variant, target);
    if ((flip ? 1 : 0) === winner) w++;
  }
  return w / games;
}

describe('force des IA selon l’Elo', () => {
  it('le niveau suit l’Elo', () => {
    const lo = skillFor(300);
    const hi = skillFor(1800);
    expect(lo.randomPlay).toBeGreaterThan(hi.randomPlay);
    expect(lo.memory).toBeLessThan(hi.memory);
    expect(skillFor('normal').elo).toBe(1600);
  });

  it('une IA forte bat nettement une IA faible', () => {
    // La belote laisse beaucoup de place à la chance : ~75 % sur une partie en 501 (mesuré sur 400 parties)
    expect(winRate(1400, 200, 120)).toBeGreaterThan(0.65);
  });

  it('les IA qui calculent (1500 et plus) battent le jeu « au feeling »', () => {
    expect(skillFor(1450).search).toBe(0);
    expect(skillFor(2000).search).toBeGreaterThan(skillFor(1600).search);
    // Mesuré : ~65 % sur 400 parties en 501 (2000 contre 1450)
    expect(winRate(2000, 1450, 100)).toBeGreaterThan(0.55);
  }, 240_000);

});
