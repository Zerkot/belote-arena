import { io, Socket } from 'socket.io-client';
import type { FriendInvite, FriendsState, GameOverInfo, GameUpdate, ModeId, OnlineStats, PrivateLobby, QueueStatus } from '@belote/engine';
import { refreshMe } from './api';
import { OnlineGame } from './game/online';
import { DEMO, SERVER_URL, go, safeStorage, saveSession, store, toast } from './state';

let socket: Socket | null = null;

export function getSocket() {
  return socket;
}

export function connect() {
  if (DEMO) return;
  const token = store.get().session?.token;
  if (!token) return;
  if (socket) socket.disconnect();
  const s = io(SERVER_URL || undefined, { auth: { token }, transports: ['websocket', 'polling'], reconnectionDelayMax: 4000 });
  socket = s;

  s.on('connect', () => {
    store.set({ connected: true });
    s.emit('game:sync');
  });
  s.on('disconnect', () => store.set({ connected: false }));
  s.on('connect_error', (e) => {
    if (e.message === 'unauthorized') {
      saveSession(null);
      s.disconnect();
      toast('Session expirée, reconnecte-toi', 'error');
    }
  });
  s.on('stats:online', (o: OnlineStats) => store.set({ online: o }));
  s.on('queue:status', (q: QueueStatus) => store.set({ queue: q }));
  s.on('queue:left', () => store.set({ queue: null }));
  s.on('private:lobby', (l: PrivateLobby) => store.set({ lobby: l }));
  s.on('private:closed', (msg: string) => {
    store.set({ lobby: null });
    toast(msg);
  });
  s.on('error:msg', (msg: string) => toast(msg, 'error'));
  s.on('account:deleted', () => {
    saveSession(null);
    toast('Compte supprimé');
  });
  s.on('friends:state', (f: FriendsState) => store.set({ friends: f }));
  s.on('friends:info', (msg: string) => toast(msg));
  s.on('friends:declined', (name: string) => toast(`${name} a décliné ton invitation`));
  s.on('friends:invite', (inv: FriendInvite) => {
    store.set((st) => ({ invites: [...st.invites.filter((i) => i.fromId !== inv.fromId), inv] }));
  });
  s.on('match:found', () => store.set({ queue: null, lobby: null, invites: [] }));
  s.on('game:update', (u: GameUpdate) => {
    const cur = store.get().game;
    if (cur instanceof OnlineGame && cur.roomId === u.meta.roomId) {
      cur.update(u);
      return;
    }
    if (cur && cur.kind === 'local') return; // on ne coupe pas une partie d'entraînement
    const g = new OnlineGame(s, u.meta.roomId, u);
    store.set({ game: g, queue: null, lobby: null });
    go('game');
  });
  s.on('game:over', (info: GameOverInfo) => {
    const cur = store.get().game;
    if (cur instanceof OnlineGame && cur.roomId === info.roomId) cur.gameOver(info);
    void refreshMe();
  });
}

export function disconnect() {
  socket?.disconnect();
  socket = null;
  store.set({ connected: false, queue: null, lobby: null, friends: null, invites: [] });
}

export const net = {
  joinQueue(mode: ModeId, ranked: boolean) {
    if (!socket) return toast('Connecte-toi pour jouer en ligne', 'error');
    store.set({ lastMode: mode });
    safeStorage.set('ba.mode', mode);
    socket.emit('queue:join', { mode, ranked });
  },
  leaveQueue() {
    socket?.emit('queue:leave');
    store.set({ queue: null });
  },
  createPrivate(mode: ModeId) {
    socket?.emit('private:create', { mode });
  },
  joinPrivate(code: string) {
    socket?.emit('private:join', { code });
  },
  privateSeat(seat: number) {
    socket?.emit('private:seat', { seat });
  },
  privateBot(seat: number) {
    socket?.emit('private:bot', { seat });
  },
  privateKick(seat: number) {
    socket?.emit('private:kick', { seat });
  },
  privateRanked(ranked: boolean) {
    socket?.emit('private:ranked', { ranked });
  },
  privateStart() {
    socket?.emit('private:start');
  },
  addFriend(username: string) {
    if (!socket) return toast('Connecte-toi pour ajouter des amis', 'error');
    socket.emit('friends:request', { username });
  },
  acceptFriend(userId: number) {
    socket?.emit('friends:accept', { userId });
  },
  removeFriend(userId: number) {
    socket?.emit('friends:remove', { userId });
  },
  inviteFriend(userId: number, mode: ModeId) {
    if (!socket) return toast('Connecte-toi pour jouer avec tes amis', 'error');
    socket.emit('friends:invite', { userId, mode });
  },
  acceptInvite(inv: FriendInvite) {
    store.set((st) => ({ invites: st.invites.filter((i) => i !== inv) }));
    socket?.emit('private:join', { code: inv.code });
  },
  declineInvite(inv: FriendInvite) {
    store.set((st) => ({ invites: st.invites.filter((i) => i !== inv) }));
    socket?.emit('friends:decline', { fromId: inv.fromId });
  },
  leavePrivate() {
    socket?.emit('private:leave');
    store.set({ lobby: null });
  },
};
