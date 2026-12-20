import { useSyncExternalStore } from 'react';
import { BACK_COLORS, BackColor, DECK_STYLES, DeckStyle } from './game/cardArt';
import { safeStorage } from './state';

export interface Prefs {
  deck: DeckStyle;
  back: BackColor;
  /** 4 couleurs : pique noir, cœur rouge, carreau bleu, trèfle vert. */
  four: boolean;
  /** Musique d'ambiance à table. */
  music: boolean;
}

const KEY = 'ba.prefs';

function load(): Prefs {
  const def: Prefs = { deck: 'classique', back: 'bordeaux', four: true, music: true };
  try {
    const raw = JSON.parse(safeStorage.get(KEY) ?? '{}') as Partial<Prefs> & { deck?: string };
    return {
      deck: DECK_STYLES.some((d) => d.id === raw.deck) ? (raw.deck as DeckStyle) : def.deck,
      back: BACK_COLORS.some((b) => b.id === raw.back) ? raw.back! : def.back,
      four: typeof raw.four === 'boolean' ? raw.four : def.four,
      music: typeof raw.music === 'boolean' ? raw.music : def.music,
    };
  } catch {
    return def;
  }
}

let prefs = load();
const subs = new Set<() => void>();

function applyBack() {
  const c = BACK_COLORS.find((b) => b.id === prefs.back)!;
  const root = document.documentElement.style;
  root.setProperty('--back-a', c.a);
  root.setProperty('--back-b', c.b);
  document.documentElement.dataset.suits = prefs.four ? '4' : '2';
}
applyBack();

export function setPrefs(patch: Partial<Prefs>) {
  prefs = { ...prefs, ...patch };
  safeStorage.set(KEY, JSON.stringify(prefs));
  applyBack();
  subs.forEach((f) => f());
}

export const getPrefs = () => prefs;

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => prefs,
    () => prefs,
  );
}
