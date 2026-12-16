// Simule des parties entre IA pour calibrer les enchères et le jeu.
// Usage : npm run simulate -- [nombre de parties]
import { actorToPlay, advance, applyAction, botAction, createGame, seededRng, viewFor, BotLevel, teamOf } from '@belote/engine';

const N = Number(process.argv[2] ?? 500);
function run(levels: [BotLevel, BotLevel]) {
  let hands = 0, allPassed = 0, made = 0, dedans = 0, litige = 0, capots = 0, wins = [0, 0];
  for (let i = 0; i < N; i++) {
    const rng = seededRng(i * 13 + 5);
    const g = createGame({ targetScore: 1001 }, rng);
    while (g.phase !== 'gameOver') {
      const a = actorToPlay(g);
      if (a === null) {
        if (g.phase === 'handEnd') {
          const r = g.lastResult!;
          hands++;
          if (r.allPassed) allPassed++;
          else if (r.outcome === 'made') made++;
          else if (r.outcome === 'dedans') dedans++;
          else litige++;
          if (r.capot !== null) capots++;
        }
        advance(g, rng);
        continue;
      }
      applyAction(g, a, botAction(viewFor(g, a), levels[teamOf(a)], rng));
    }
    wins[g.winner!]++;
  }
  const played = hands - allPassed;
  console.log(`${levels.join(' vs ')} : ${N} parties, ${(hands / N).toFixed(1)} donnes/partie`);
  console.log(`  tout le monde passe : ${(100 * allPassed / hands).toFixed(1)}%  | contrats réussis : ${(100 * made / played).toFixed(1)}%  | dedans : ${(100 * dedans / played).toFixed(1)}%  | litiges : ${litige}  | capots : ${(100 * capots / played).toFixed(1)}%`);
  console.log(`  victoires équipe 0 / 1 : ${wins[0]} / ${wins[1]}`);
}
const t = Date.now();
run(['normal', 'normal']);
run(['normal', 'easy']);
console.log(`(${Date.now() - t} ms)`);
