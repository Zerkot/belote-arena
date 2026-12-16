// Modes de jeu classés : chacun a sa propre cote, comme Bullet / Blitz / Rapide aux échecs.

export type ModeId = 'blitz' | 'rapide' | 'classique';

export interface GameMode {
  id: ModeId;
  name: string;
  targetScore: number;
  /** Secondes pour jouer chaque action. */
  turnSeconds: number;
  description: string;
}

export const MODES: Record<ModeId, GameMode> = {
  blitz: { id: 'blitz', name: 'Blitz', targetScore: 501, turnSeconds: 8, description: '501 pts · 8 s par coup' },
  rapide: { id: 'rapide', name: 'Rapide', targetScore: 1001, turnSeconds: 15, description: '1001 pts · 15 s par coup' },
  classique: { id: 'classique', name: 'Classique', targetScore: 1001, turnSeconds: 30, description: '1001 pts · 30 s par coup' },
};

export const MODE_IDS = Object.keys(MODES) as ModeId[];
export const isModeId = (x: unknown): x is ModeId => typeof x === 'string' && x in MODES;
