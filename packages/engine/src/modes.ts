// Modes de jeu classés : chacun a sa propre cote, selon la cadence (Blitz / Rapide / Classique).
// Belote en 501 points, coinche en 701 : la cadence ne change que le temps par coup.

export type Variant = 'belote' | 'coinche';
export const VARIANTS: readonly Variant[] = ['belote', 'coinche'];
export const VARIANT_NAME: Record<Variant, string> = { belote: 'Belote', coinche: 'Coinche' };
export const isVariant = (x: unknown): x is Variant => x === 'belote' || x === 'coinche';

export type ModeId = 'blitz' | 'rapide' | 'classique' | 'coinche-blitz' | 'coinche-rapide' | 'coinche-classique';

export interface GameMode {
  id: ModeId;
  variant: Variant;
  name: string;
  targetScore: number;
  /** Secondes pour jouer chaque action. */
  turnSeconds: number;
  description: string;
}

export const MODES: Record<ModeId, GameMode> = {
  blitz: { id: 'blitz', variant: 'belote', name: 'Blitz', targetScore: 501, turnSeconds: 8, description: '501 pts · 8 s par coup' },
  rapide: { id: 'rapide', variant: 'belote', name: 'Rapide', targetScore: 501, turnSeconds: 15, description: '501 pts · 15 s par coup' },
  classique: { id: 'classique', variant: 'belote', name: 'Classique', targetScore: 501, turnSeconds: 30, description: '501 pts · 30 s par coup' },
  'coinche-blitz': {
    id: 'coinche-blitz',
    variant: 'coinche',
    name: 'Blitz',
    targetScore: 701,
    turnSeconds: 10,
    description: '701 pts · 10 s par coup',
  },
  'coinche-rapide': {
    id: 'coinche-rapide',
    variant: 'coinche',
    name: 'Rapide',
    targetScore: 701,
    turnSeconds: 15,
    description: '701 pts · 15 s par coup',
  },
  'coinche-classique': {
    id: 'coinche-classique',
    variant: 'coinche',
    name: 'Classique',
    targetScore: 701,
    turnSeconds: 30,
    description: '701 pts · 30 s par coup',
  },
};

export const MODE_IDS = Object.keys(MODES) as ModeId[];
export const modesOf = (v: Variant): ModeId[] => MODE_IDS.filter((m) => MODES[m].variant === v);
export const isModeId = (x: unknown): x is ModeId => typeof x === 'string' && x in MODES;
export const modeLabel = (m: ModeId) => `${VARIANT_NAME[MODES[m].variant]} ${MODES[m].name}`;
