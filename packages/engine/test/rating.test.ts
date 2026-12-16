import { describe, expect, it } from 'vitest';
import { DEFAULT_RATING, glicko2, previewDeltas, tierFor, updateTeams, winProbability } from '../src/index.js';

describe('Glicko-2', () => {
  it("reproduit l'exemple de l'article de Glickman", () => {
    const r = glicko2({ rating: 1500, rd: 200, vol: 0.06 }, [
      { rating: 1400, rd: 30, score: 1 },
      { rating: 1550, rd: 100, score: 0 },
      { rating: 1700, rd: 300, score: 0 },
    ]);
    expect(r.rating).toBeCloseTo(1464.06, 1);
    expect(r.rd).toBeCloseTo(151.52, 1);
    expect(r.vol).toBeCloseTo(0.05999, 4);
  });

  it('les gagnants montent, les perdants descendent', () => {
    const p = { ...DEFAULT_RATING };
    const [a, b] = updateTeams([[p, p], [p, p]], 0);
    expect(a[0]!.rating).toBeGreaterThan(1500);
    expect(b[0]!.rating).toBeLessThan(1500);
    expect(a[0]!.rd).toBeLessThan(200);
  });

  it('un nouveau joueur bouge plus qu’un joueur établi', () => {
    const newbie = { rating: 1600, rd: 190, vol: 0.06 };
    const vet = { rating: 1600, rd: 60, vol: 0.06 };
    const [a] = updateTeams([[newbie, vet], [{ rating: 1600, rd: 60, vol: 0.06 }, { rating: 1600, rd: 60, vol: 0.06 }]], 0);
    expect(a[0]!.rating - 1600).toBeGreaterThan(a[1]!.rating - 1600);
  });

  it("battre plus fort que soi rapporte plus", () => {
    const me = { rating: 1500, rd: 80, vol: 0.06 };
    const strong = { rating: 1800, rd: 80, vol: 0.06 };
    const weak = { rating: 1200, rd: 80, vol: 0.06 };
    const p1 = previewDeltas([[me, me], [strong, strong]])[0]![0]!;
    const p2 = previewDeltas([[me, me], [weak, weak]])[0]![0]!;
    expect(p1.win).toBeGreaterThan(p2.win);
    expect(Math.abs(p2.loss)).toBeGreaterThan(Math.abs(p1.loss));
    expect(winProbability([me, me], [strong, strong])).toBeLessThan(0.5);
  });

  it('rangs', () => {
    expect(tierFor(1500).name).toBe('Or');
    expect(tierFor(900).name).toBe('Bois');
    expect(tierFor(2600).name).toBe('Légende');
  });
});
