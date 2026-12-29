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

type AuthResponse = { token: string; user: PublicUser; ratings: VariantRating[] };

const post = (path: string, body: unknown) => req<AuthResponse>(path, { method: 'POST', body: JSON.stringify(body) });

export const api = {
  register: (username: string, password: string) => post('/auth/register', { username, password }),
  login: (username: string, password: string) => post('/auth/login', { username, password }),
  guest: () => post('/auth/guest', {}),
  upgrade: (username: string, password: string) => post('/auth/upgrade', { username, password }),
  me: () => req<{ user: PublicUser; ratings: VariantRating[] }>('/me'),
  leaderboard: (variant: Variant) => req<{ variant: Variant; entries: LeaderboardEntry[] }>(`/leaderboard?variant=${variant}`),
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
