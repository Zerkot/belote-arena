import type { Action, GameOverInfo, PlayerView, RoomMeta } from '@belote/engine';

export interface GameSnapshot {
  view: PlayerView;
  meta: RoomMeta;
  over: GameOverInfo | null;
  /** Décalage horloge serveur - horloge locale (ms). */
  clockOffset: number;
}

/** Une partie, en ligne (serveur) ou hors-ligne (IA locale) : l'interface est la même. */
export interface GameSource {
  readonly kind: 'online' | 'local';
  get(): GameSnapshot | null;
  subscribe(fn: () => void): () => void;
  act(a: Action): void;
  /** Passer l'attente de fin de donne (hors-ligne seulement). */
  skip?(): void;
  /** "Je suis là" : reprendre la main après une absence. */
  back?(): void;
  leave(): void;
}
