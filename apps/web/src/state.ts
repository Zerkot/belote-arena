import { useSyncExternalStore } from 'react';
import { MODES, isModeId, isVariant } from '@belote/engine';
import type { FriendInvite, FriendsState, ModeId, VariantRating, OnlineStats, PrivateLobby, PublicUser, QueueStatus, Variant } from '@belote/engine';
import type { GameSource } from './game/source';

/** Version démo : une seule page, sans serveur (jeu contre l'IA uniquement). */
export const DEMO = import.meta.env.MODE === 'demo';
/** URL du serveur. Vide = même origine (web). Obligatoire pour l'appli mobile Capacitor. */
export const SERVER_URL: string = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? '';

export type Screen = 'home' | 'game' | 'leaderboard' | 'profile' | 'friends' | 'bots' | 'stats';

export interface Session {
  token: string;
  user: PublicUser;
  ratings: VariantRating[];
}

export interface AppState {
  screen: Screen;
  profileName: string | null;
  session: Session | null;
  game: GameSource | null;
  queue: QueueStatus | null;
  lobby: PrivateLobby | null;
  friends: FriendsState | null;
  /** Invitations reçues à rejoindre la table d'un ami. */
  invites: FriendInvite[];
  online: OnlineStats | null;
  connected: boolean;
  authOpen: boolean;
  settingsOpen: boolean;
  toast: { id: number; text: string; tone?: 'error' | 'info' } | null;
  lastMode: ModeId;
  /** Variante affichée (belote / coinche) : partagée par l'accueil, le classement et l'entraînement. */
  variant: Variant;
}

function createStore<T extends object>(initial: T) {
  let state = initial;
  const subs = new Set<() => void>();
  return {
    get: () => state,
    set(patch: Partial<T> | ((s: T) => Partial<T>)) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...p };
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => subs.delete(f);
    },
  };
}

export const safeStorage = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* stockage indisponible */
    }
  },
  remove(key: string) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* rien */
    }
  },
};

function initialMode(): ModeId {
  const m = safeStorage.get('ba.mode');
  return isModeId(m) ? m : 'blitz';
}

function initialVariant(): Variant {
  const v = safeStorage.get('ba.variant');
  return isVariant(v) ? v : MODES[initialMode()].variant;
}

/** Même longueur dans l'autre variante (courte belote 501 ↔ courte coinche 701). */
export function sameSpeedIn(mode: ModeId, variant: Variant): ModeId {
  const speed = mode.replace('coinche-', '');
  return (variant === 'coinche' ? `coinche-${speed}` : speed) as ModeId;
}

export function setVariant(v: Variant) {
  safeStorage.set('ba.variant', v);
  store.set((s) => ({ variant: v, lastMode: sameSpeedIn(s.lastMode, v) }));
}

function loadSession(): Session | null {
  if (DEMO) return null;
  try {
    const raw = safeStorage.get('ba.session');
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export const store = createStore<AppState>({
  screen: 'home',
  profileName: null,
  session: loadSession(),
  game: null,
  queue: null,
  lobby: null,
  friends: null,
  invites: [],
  online: null,
  connected: false,
  authOpen: false,
  settingsOpen: false,
  toast: null,
  lastMode: initialMode(),
  variant: initialVariant(),
});

export function useApp<R>(sel: (s: AppState) => R): R {
  return useSyncExternalStore(store.subscribe, () => sel(store.get()), () => sel(store.get()));
}

let toastId = 0;
export function toast(text: string, tone: 'error' | 'info' = 'info') {
  const id = ++toastId;
  store.set({ toast: { id, text, tone } });
  setTimeout(() => {
    if (store.get().toast?.id === id) store.set({ toast: null });
  }, 3200);
}

export function saveSession(s: Session | null) {
  store.set({ session: s });
  if (s) safeStorage.set('ba.session', JSON.stringify(s));
  else safeStorage.remove('ba.session');
}

export function go(screen: Screen, profileName: string | null = null) {
  store.set({ screen, profileName });
  try {
    window.scrollTo({ top: 0 });
  } catch {
    /* rien */
  }
}
