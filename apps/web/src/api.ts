import type { LeaderboardEntry, ProfileResponse, PublicUser, Variant, VariantRating } from '@belote/engine';
import { SERVER_URL, Session, saveSession, store } from './state';

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = store.get().session?.token;
  const res = await fetch(`${SERVER_URL}/api${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    if (res.status === 401 && path === '/me') saveSession(null);
    throw new Error(body.error ?? `Erreur ${res.status}`);
  }
  return body as T;
}

export interface AdminStats {
  generatedAt: number;
  live: { online: number; playing: number };
  days: { day: string; visitors: number; players: number; signups: number; online: number; practice: number }[];
  periods: Record<'today' | 'week' | 'month', { visitors: number; players: number; signups: number; online: number; practice: number; loyal: number }>;
  totals: { accounts: number; guests: number; games: number };
}

/** Fréquentation anonyme : identifiant aléatoire propre à cet appareil (aucune donnée personnelle). */
export function hit(event: 'visit' | 'practice' = 'visit') {
  if (import.meta.env.MODE === 'demo') return;
  let vid = localStorage.getItem('ba.vid');
  if (!vid) {
    vid = crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
    localStorage.setItem('ba.vid', vid);
  }
  fetch(`${SERVER_URL}/api/hit`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ vid, event }), keepalive: true }).catch(() => {});
}

type AuthResponse = { token: string; user: PublicUser; ratings: VariantRating[] };

const post = (path: string, body: unknown) => req<AuthResponse>(path, { method: 'POST', body: JSON.stringify(body) });

export const api = {
  register: (username: string, password: string) => post('/auth/register', { username, password }),
  login: (username: string, password: string) => post('/auth/login', { username, password }),
  guest: () => post('/auth/guest', {}),
  upgrade: (username: string, password: string) => post('/auth/upgrade', { username, password }),
  me: () => req<{ user: PublicUser; ratings: VariantRating[] }>('/me'),
  leaderboard: (variant: Variant) => req<{ variant: Variant; entries: LeaderboardEntry[] }>(`/leaderboard?variant=${variant}`),
  adminStats: () => req<AdminStats>('/admin/stats'),
  deleteAccount: (password: string) => req<{ ok: true }>('/me', { method: 'DELETE', body: JSON.stringify({ password }) }),
  profile: (name: string) => req<ProfileResponse>(`/profile/${encodeURIComponent(name)}`),
};

export async function refreshMe() {
  const s = store.get().session;
  if (!s) return;
  try {
    const me = await api.me();
    const next: Session = { ...s, user: me.user, ratings: me.ratings };
    saveSession(next);
  } catch {
    /* hors-ligne : on garde la session */
  }
}
