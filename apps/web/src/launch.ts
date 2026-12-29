// Démarrer / reprendre / quitter une partie.
import { MODES, Variant } from '@belote/engine';
import { LocalGame, LocalSave, TableSetup, setupFromLevel } from './game/local';
import { OnlineGame } from './game/online';
import { net } from './net';
import { go, safeStorage, store } from './state';

const LOCAL_KEY = 'ba.local';
let unsub: (() => void) | null = null;
let pendingHot: LocalSave | null = null;

/** Sauvegarde fournie par l'hôte (rechargement à chaud de la page de démo). */
export function setHotSave(s: LocalSave | null) {
  pendingHot = s;
}

function readSave(): LocalSave | null {
  if (pendingHot && pendingHot.state.phase !== 'gameOver') return pendingHot;
  try {
    const raw = safeStorage.get(LOCAL_KEY);
    const s = raw ? (JSON.parse(raw) as LocalSave) : null;
    return s && s.state.phase !== 'gameOver' ? s : null;
  } catch {
    return null;
  }
}

export const hasLocalSave = () => !!readSave();

function attachLocal(g: LocalGame) {
  unsub?.();
  let last = 0;
  unsub = g.subscribe(() => {
    const now = Date.now();
    const snap = g.get();
    if (snap?.over) {
      safeStorage.remove(LOCAL_KEY);
      return;
    }
    if (now - last > 400) {
      last = now;
      safeStorage.set(LOCAL_KEY, JSON.stringify(g.save()));
    }
  });
  store.set({ game: g });
  go('game');
}

export function startPractice(setup: TableSetup, variant: Variant = 'belote') {
  store.get().game?.leave();
  pendingHot = null;
  attachLocal(new LocalGame(setup, variant === 'coinche' ? MODES['coinche-rapide'] : MODES.rapide));
}

export function resumeLocal() {
  const s = readSave();
  if (!s) return;
  pendingHot = null;
  store.get().game?.leave();
  attachLocal(new LocalGame(s.setup ?? setupFromLevel(s.level ?? 'normal'), s.mode, s));
}

export function exitGame() {
  const g = store.get().game;
  if (g) {
    if (g instanceof LocalGame && !g.get()?.over) {
      // On quitte volontairement : la partie d'entraînement est abandonnée
      safeStorage.remove(LOCAL_KEY);
    }
    g.leave();
  }
  unsub?.();
  unsub = null;
  store.set({ game: null });
  go('home');
}

export function replay() {
  const g = store.get().game;
  if (g instanceof LocalGame) {
    const { setup, mode } = g;
    exitGame();
    startPractice(setup, mode.variant ?? 'belote');
    return;
  }
  if (g instanceof OnlineGame) {
    const meta = g.get()?.meta;
    exitGame();
    if (meta && (meta.kind === 'ranked' || meta.kind === 'casual')) net.joinQueue(meta.mode, meta.kind === 'ranked');
  }
}
