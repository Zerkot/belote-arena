// Classement Glicko-2 (Glickman, 2012) adapté au jeu par équipes de 2.
// C'est l'algorithme utilisé par la plupart des plateformes d'échecs modernes : chaque joueur a
//   - une cote (rating), - un écart de fiabilité (RD), - une volatilité.
// Un joueur nouveau (RD élevé) bouge vite ; un joueur établi bouge peu, sauf résultats surprenants.

export interface Rating {
  rating: number;
  rd: number;
  vol: number;
}

export const DEFAULT_RATING: Rating = { rating: 1500, rd: 200, vol: 0.06 };
export const MIN_RD = 45;
export const MAX_RD = 200;
/** Au-dessus de ce RD, la cote est "provisoire" (affichée avec un "?"). */
export const PROVISIONAL_RD = 110;

const SCALE = 173.7178;
const TAU = 0.5;
const EPS = 0.000001;

const g = (phi: number) => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));
const E = (mu: number, muj: number, phij: number) => 1 / (1 + Math.exp(-g(phij) * (mu - muj)));

export interface Opponent {
  rating: number;
  rd: number;
  /** 1 = victoire, 0.5 = nul, 0 = défaite */
  score: number;
}

export function glicko2(player: Rating, games: Opponent[]): Rating {
  const mu = (player.rating - 1500) / SCALE;
  const phi = player.rd / SCALE;
  const sigma = player.vol;
  if (!games.length) {
    const phiStar = Math.sqrt(phi * phi + sigma * sigma);
    return { ...player, rd: clampRd(phiStar * SCALE) };
  }
  let vInv = 0;
  let sum = 0;
  for (const o of games) {
    const muj = (o.rating - 1500) / SCALE;
    const phij = o.rd / SCALE;
    const e = E(mu, muj, phij);
    vInv += g(phij) ** 2 * e * (1 - e);
    sum += g(phij) * (o.score - e);
  }
  const v = 1 / vInv;
  const delta = v * sum;

  // Nouvelle volatilité (algorithme d'Illinois)
  const a = Math.log(sigma * sigma);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A);
  let fB = f(B);
  let guard = 0;
  while (Math.abs(B - A) > EPS && guard++ < 100) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else fA /= 2;
    B = C;
    fB = fC;
  }
  const newSigma = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + newSigma * newSigma);
  const newPhi = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const newMu = mu + newPhi * newPhi * sum;
  return { rating: newMu * SCALE + 1500, rd: clampRd(newPhi * SCALE), vol: newSigma };
}

function clampRd(rd: number) {
  return Math.min(MAX_RD, Math.max(MIN_RD, rd));
}

/** Le RD remonte quand un joueur ne joue plus (sa cote devient moins sûre). Une "période" = 7 jours. */
export function decayForInactivity(r: Rating, daysInactive: number): Rating {
  const periods = Math.max(0, daysInactive / 7);
  if (periods <= 0) return r;
  const phi = r.rd / SCALE;
  const phiNew = Math.sqrt(phi * phi + periods * r.vol * r.vol);
  return { ...r, rd: clampRd(phiNew * SCALE) };
}

function teamComposite(team: Rating[]) {
  const rating = team.reduce((s, p) => s + p.rating, 0) / team.length;
  const rd = Math.sqrt(team.reduce((s, p) => s + p.rd * p.rd, 0) / team.length);
  return { rating, rd };
}

/** Probabilité de victoire de l'équipe A contre l'équipe B. */
export function winProbability(teamA: Rating[], teamB: Rating[]): number {
  const a = teamComposite(teamA);
  const b = teamComposite(teamB);
  const muDiff = (a.rating - b.rating) / SCALE;
  const phi = Math.sqrt(a.rd * a.rd + b.rd * b.rd) / SCALE;
  return 1 / (1 + Math.exp(-g(phi) * muDiff));
}

/**
 * Mise à jour par équipe. Chaque joueur est évalué contre un "adversaire composite" :
 * l'écart de cote utilisé est l'écart moyen entre les deux équipes, mais c'est le RD
 * personnel du joueur qui détermine l'ampleur de sa variation.
 */
export function updateTeams(teams: [Rating[], Rating[]], winnerTeam: 0 | 1 | null): [Rating[], Rating[]] {
  const comp = [teamComposite(teams[0]), teamComposite(teams[1])];
  return teams.map((team, t) => {
    const o = 1 - t;
    const diff = comp[t]!.rating - comp[o]!.rating;
    const score = winnerTeam === null ? 0.5 : winnerTeam === t ? 1 : 0;
    return team.map((p) => glicko2(p, [{ rating: p.rating - diff, rd: comp[o]!.rd, score }]));
  }) as [Rating[], Rating[]];
}

/** Aperçu "+X / -Y" avant la partie (comme sur les sites d'échecs). */
export function previewDeltas(teams: [Rating[], Rating[]]): { win: number; loss: number }[][] {
  const winA = updateTeams(teams, 0);
  const winB = updateTeams(teams, 1);
  return teams.map((team, t) =>
    team.map((p, i) => {
      const w = (t === 0 ? winA : winB)[t]![i]!.rating - p.rating;
      const l = (t === 0 ? winB : winA)[t]![i]!.rating - p.rating;
      return { win: Math.round(w), loss: Math.round(l) };
    }),
  );
}

export const isProvisional = (r: Pick<Rating, 'rd'>) => r.rd > PROVISIONAL_RD;

// ---------------------------------------------------------------------------
// Rangs

export interface Tier {
  id: string;
  name: string;
  min: number;
  color: string;
}

export const TIERS: Tier[] = [
  { id: 'bois', name: 'Bois', min: -Infinity, color: '#8d6e63' },
  { id: 'bronze', name: 'Bronze', min: 1100, color: '#cd7f32' },
  { id: 'argent', name: 'Argent', min: 1300, color: '#b0bec5' },
  { id: 'or', name: 'Or', min: 1500, color: '#f5c542' },
  { id: 'platine', name: 'Platine', min: 1700, color: '#4dd0e1' },
  { id: 'diamant', name: 'Diamant', min: 1900, color: '#7c9cff' },
  { id: 'maitre', name: 'Maître', min: 2100, color: '#c77dff' },
  { id: 'grandmaitre', name: 'Grand Maître', min: 2300, color: '#ff5d73' },
  { id: 'legende', name: 'Légende', min: 2500, color: '#ffd166' },
];

export function tierFor(rating: number): Tier {
  let t = TIERS[0]!;
  for (const x of TIERS) if (rating >= x.min) t = x;
  return t;
}

/** Progression (0..1) dans le rang actuel, pour les barres de progression. */
export function tierProgress(rating: number): number {
  const i = TIERS.indexOf(tierFor(rating));
  const next = TIERS[i + 1];
  if (!next) return 1;
  const min = i === 0 ? next.min - 200 : TIERS[i]!.min;
  return Math.max(0, Math.min(1, (rating - min) / (next.min - min)));
}
