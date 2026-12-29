// Modes de jeu classés : chacun a sa propre cote, selon la longueur de la partie (points à atteindre).
// Belote : 501, 1001 ou 2001 points. Coinche : 701, 1501 ou 3001. Toujours 15 s par coup.
// Les identifiants (blitz / rapide / classique) sont historiques : ils gardent les cotes déjà enregistrées.

export type Variant = 'belote' | 'coinche';
export const VARIANTS: readonly Variant[] = ['belote', 'coinche'];
export const VARIANT_NAME: Record<Variant, string> = { belote: 'Belote', coinche: 'Coinche' };
export const isVariant = (x: unknown): x is Variant => x === 'belote' || x === 'coinche';

export type ModeId = 'blitz' | 'rapide' | 'classique' | 'coinche-blitz' | 'coinche-rapide' | 'coinche-classique';

export interface GameMode {
  id: ModeId;
  variant: Variant;
  /** Nom affiché : le nombre de points, ex. « 1001 pts ». */
  name: string;
  /** 1 = courte, 2 = moyenne, 3 = longue. */
  length: 1 | 2 | 3;
  targetScore: number;
  /** Secondes pour jouer chaque action. */
  turnSeconds: number;
  description: string;
}

const LENGTH_NAME = { 1: 'Partie courte', 2: 'Partie moyenne', 3: 'Partie longue' } as const;
const TURN = 15;
function mode(id: ModeId, variant: Variant, length: 1 | 2 | 3, targetScore: number): GameMode {
  return { id, variant, length, targetScore, turnSeconds: TURN, name: `${targetScore} pts`, description: `${LENGTH_NAME[length]} · ${TURN} s par coup` };
}

export const MODES: Record<ModeId, GameMode> = {
  blitz: mode('blitz', 'belote', 1, 501),
  rapide: mode('rapide', 'belote', 2, 1001),
  classique: mode('classique', 'belote', 3, 2001),
  'coinche-blitz': mode('coinche-blitz', 'coinche', 1, 701),
  'coinche-rapide': mode('coinche-rapide', 'coinche', 2, 1501),
  'coinche-classique': mode('coinche-classique', 'coinche', 3, 3001),
};

/** Mode par défaut d'une variante : la partie courte. */
export const defaultMode = (v: Variant): ModeId => (v === 'coinche' ? 'coinche-blitz' : 'blitz');

export const MODE_IDS = Object.keys(MODES) as ModeId[];
export const modesOf = (v: Variant): ModeId[] => MODE_IDS.filter((m) => MODES[m].variant === v);
export const isModeId = (x: unknown): x is ModeId => typeof x === 'string' && x in MODES;
export const modeLabel = (m: ModeId) => `${VARIANT_NAME[MODES[m].variant]} ${MODES[m].name}`;
