// Types partagés entre le serveur et le client (messages Socket.IO et API REST).

import type { PlayerView, Team } from './game.js';
import type { ModeId, Variant } from './modes.js';

export type RoomKind = 'ranked' | 'casual' | 'private' | 'practice';

export interface SeatPlayer {
  seat: number;
  name: string;
  userId: number | null;
  isBot: boolean;
  connected: boolean;
  rating: number | null;
  rd: number | null;
  /** Personnage illustré (IA d'entraînement). */
  avatar?: string;
  /** Variation de cote si victoire / défaite (parties classées uniquement). */
  preview?: { win: number; loss: number };
}

export interface RoomMeta {
  roomId: string;
  kind: RoomKind;
  mode: ModeId;
  players: SeatPlayer[];
  mySeat: number | null;
  turnDeadline: number | null;
  turnSeconds: number;
  serverNow: number;
  winProbability?: [number, number];
}

export interface GameUpdate {
  view: PlayerView;
  meta: RoomMeta;
}

export interface RatingChange {
  seat: number;
  userId: number | null;
  name: string;
  before: number;
  after: number;
  delta: number;
  rdAfter: number;
}

export interface GameOverInfo {
  roomId: string;
  winner: Team;
  scores: [number, number];
  ranked: boolean;
  ratingChanges: RatingChange[];
}

export interface QueueStatus {
  mode: ModeId;
  ranked: boolean;
  since: number;
  inQueue: number;
  window: number;
}

export interface PrivateLobby {
  code: string;
  mode: ModeId;
  hostUserId: number;
  /** Partie classée entre amis : 4 joueurs inscrits, sans IA, l'ELO de chacun compte. */
  ranked: boolean;
  seats: ({ userId: number | null; name: string; isBot: boolean; isGuest?: boolean } | null)[];
}

export type FriendStatus = 'online' | 'playing' | 'offline';

export interface FriendEntry {
  id: number;
  username: string;
  status: FriendStatus;
  /** Meilleure cote (mode le plus joué), null si jamais classé. */
  rating: number | null;
}

export interface FriendsState {
  friends: FriendEntry[];
  /** Demandes reçues, en attente de ma réponse. */
  incoming: { id: number; username: string }[];
  /** Demandes envoyées, en attente. */
  outgoing: { id: number; username: string }[];
}

/** Invitation d'un ami à rejoindre sa table privée. */
export interface FriendInvite {
  fromId: number;
  from: string;
  code: string;
  mode: ModeId;
  at: number;
}

export interface OnlineStats {
  online: number;
  playing: number;
  queues: Record<string, number>;
}

// ---- REST

export interface PublicUser {
  id: number;
  username: string;
  isGuest: boolean;
  createdAt: number;
  /** Accès à la page Statistiques (seulement dans ta propre session). */
  isAdmin?: boolean;
}

/** Cote d'une variante : commune à toutes les longueurs de partie (501, 1001, 2001…). */
export interface VariantRating {
  variant: Variant;
  rating: number;
  rd: number;
  games: number;
  wins: number;
  peak: number;
}

export interface UserStats {
  hands: number;
  takes: number;
  takesMade: number;
  capots: number;
  belotes: number;
  tricks: number;
  abandons: number;
}

export interface HistoryPoint {
  t: number;
  rating: number;
  mode: ModeId;
}

export interface RecentGame {
  id: string;
  mode: ModeId;
  ranked: boolean;
  endedAt: number;
  won: boolean;
  scores: [number, number];
  myTeam: Team;
  delta: number | null;
  ratingAfter: number | null;
  partner: string;
  opponents: string[];
}

export interface ProfileResponse {
  user: PublicUser;
  ratings: VariantRating[];
  stats: UserStats;
  history: HistoryPoint[];
  recent: RecentGame[];
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  rating: number;
  rd: number;
  games: number;
  wins: number;
  peak: number;
}
