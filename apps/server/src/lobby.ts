import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  FriendEntry, FriendInvite, FriendsState, GameOverInfo, MODES, ModeId, OnlineStats, PrivateLobby, QueueStatus, Rating, isModeId, isValidActionShape,
} from '@belote/engine';
import { GameRoom, RoomSeat, TIMINGS } from './room.js';
import type { Store, UserRow } from './store.js';

interface QueueEntry {
  userId: number;
  name: string;
  rating: Rating;
  joinedAt: number;
}

interface PrivateState {
  code: string;
  mode: ModeId;
  hostUserId: number;
  ranked: boolean;
  seats: ({ userId: number | null; name: string; isBot: boolean; isGuest?: boolean } | null)[];
}

/** Pourquoi une table privée ne peut pas être lancée en classé (null si elle le peut). */
export function rankedBlocker(seats: PrivateState['seats']): string | null {
  if (seats.some((s) => !s)) return 'Il faut 4 joueurs à la table pour jouer en classé';
  if (seats.some((s) => s!.isBot)) return 'Pas d’IA dans une partie classée : retire-la ou invite un ami';
  if (seats.some((s) => s!.isGuest)) return 'Tous les joueurs doivent avoir un compte pour jouer en classé';
  return null;
}

const BOT_NAMES = ['Marcel', 'Josette', 'Raymond', 'Ginette', 'Lucien', 'Paulette', 'Gaston', 'Simone', 'René', 'Odette', 'Fernand', 'Huguette'];

export interface LobbyOptions {
  /** Attente avant de compléter une partie non classée avec des bots (ms). */
  casualBotFillMs: number;
  timings?: typeof TIMINGS;
}

export class Lobby {
  private sockets = new Map<number, Set<Socket>>();
  private names = new Map<number, string>();
  readonly rooms = new Map<string, GameRoom>();
  private userRoom = new Map<number, string>();
  private queues = new Map<string, QueueEntry[]>();
  private privates = new Map<string, PrivateState>();
  private userPrivate = new Map<number, string>();
  /** Anti-spam des invitations : dernière invitation par paire « hôte:ami ». */
  private lastInvite = new Map<string, number>();
  private tickTimer: NodeJS.Timeout;
  private statsTimer: NodeJS.Timeout;

  constructor(private io: Server, private store: Store, private opts: LobbyOptions = { casualBotFillMs: 6000 }) {
    this.tickTimer = setInterval(() => this.matchmake(), 1000);
    this.statsTimer = setInterval(() => this.io.emit('stats:online', this.onlineStats()), 5000);
  }

  close() {
    clearInterval(this.tickTimer);
    clearInterval(this.statsTimer);
    for (const r of this.rooms.values()) r.dispose();
  }

  onlineStats(): OnlineStats {
    const queues: Record<string, number> = {};
    for (const [k, v] of this.queues) queues[k] = v.length;
    let playing = 0;
    for (const r of this.rooms.values()) playing += r.humanIds().length;
    return { online: this.sockets.size, playing, queues };
  }

  // ------------------------------------------------------------------ connexions

  onConnection(socket: Socket, user: UserRow) {
    const uid = user.id;
    this.names.set(uid, user.username);
    let set = this.sockets.get(uid);
    const firstSocket = !set;
    if (!set) this.sockets.set(uid, (set = new Set()));
    set.add(socket);
    void socket.join(`u:${uid}`);
    this.store.touch(uid);

    socket.emit('stats:online', this.onlineStats());
    const roomId = this.userRoom.get(uid);
    const room = roomId ? this.rooms.get(roomId) : undefined;
    if (room) {
      room.setConnected(uid, true);
      socket.emit('game:update', room.update(room.seatOf(uid)));
    }
    const pcode = this.userPrivate.get(uid);
    if (pcode && this.privates.has(pcode)) socket.emit('private:lobby', this.privateView(this.privates.get(pcode)!));
    socket.emit('friends:state', this.friendsState(uid));
    if (firstSocket) this.notifyFriends(uid);

    const guard = (fn: (...args: any[]) => void) => (...args: any[]) => {
      try {
        fn(...args);
      } catch (e) {
        console.error('[lobby]', e);
        socket.emit('error:msg', 'Erreur serveur');
      }
    };

    socket.on('queue:join', guard((p: { mode: unknown; ranked: unknown }) => this.joinQueue(socket, user, p)));
    socket.on('queue:leave', guard(() => this.leaveQueues(uid, true)));
    socket.on('game:action', guard((p: { roomId: unknown; action: unknown }) => {
      const room = this.rooms.get(String(p?.roomId));
      if (!room || this.userRoom.get(uid) !== room.id) return socket.emit('error:msg', 'Partie introuvable');
      if (!isValidActionShape(p.action)) return socket.emit('error:msg', 'Action invalide');
      const err = room.handleAction(uid, p.action);
      if (err) {
        socket.emit('error:msg', err);
        socket.emit('game:update', room.update(room.seatOf(uid)));
      }
    }));
    socket.on('game:back', guard(() => {
      const r = this.roomOf(uid);
      r?.setBack(uid);
    }));
    socket.on('game:sync', guard(() => {
      const r = this.roomOf(uid);
      if (r) socket.emit('game:update', r.update(r.seatOf(uid)));
      else socket.emit('game:none');
    }));
    socket.on('game:leave', guard(() => {
      const r = this.roomOf(uid);
      if (!r) return;
      r.abandon(uid);
      this.userRoom.delete(uid);
    }));
    socket.on('private:create', guard((p: { mode: unknown }) => this.createPrivate(socket, user, p?.mode)));
    socket.on('private:join', guard((p: { code: unknown }) => this.joinPrivate(socket, user, p?.code)));
    socket.on('private:seat', guard((p: { seat: unknown }) => this.privateSeat(uid, p?.seat)));
    socket.on('private:bot', guard((p: { seat: unknown }) => this.privateBot(uid, p?.seat)));
    socket.on('private:kick', guard((p: { seat: unknown }) => this.privateKick(uid, p?.seat)));
    socket.on('private:start', guard(() => this.privateStart(socket, uid)));
    socket.on('private:ranked', guard((p: { ranked: unknown }) => this.privateRanked(socket, user, p?.ranked)));
    socket.on('private:leave', guard(() => this.leavePrivate(uid)));
    socket.on('friends:list', guard(() => socket.emit('friends:state', this.friendsState(uid))));
    socket.on('friends:request', guard((p: { username: unknown }) => this.friendRequest(socket, user, p?.username)));
    socket.on('friends:accept', guard((p: { userId: unknown }) => this.friendAccept(socket, user, p?.userId)));
    socket.on('friends:remove', guard((p: { userId: unknown }) => this.friendRemove(uid, p?.userId)));
    socket.on('friends:invite', guard((p: { userId: unknown; mode: unknown }) => this.friendInvite(socket, user, p?.userId, p?.mode)));
    socket.on('friends:decline', guard((p: { fromId: unknown }) => {
      const from = Number(p?.fromId);
      if (Number.isInteger(from) && this.store.areFriends(uid, from)) this.emitUser(from, 'friends:declined', user.username);
    }));

    socket.on('disconnect', () => {
      set!.delete(socket);
      if (set!.size > 0) return;
      this.sockets.delete(uid);
      this.notifyFriends(uid);
      this.leaveQueues(uid, false);
      const r = this.roomOf(uid);
      r?.setConnected(uid, false);
      const code = this.userPrivate.get(uid);
      if (code) this.leavePrivate(uid);
    });
  }

  markConnectedActive() {
    for (const uid of this.sockets.keys()) this.store.markActive(uid);
  }

  isPlaying(uid: number) {
    return !!this.roomOf(uid);
  }

  /** Compte supprimé : on le retire des files et tables, on coupe ses connexions, on prévient ses anciens amis. */
  dropUser(uid: number, formerFriends: number[]) {
    this.leaveQueues(uid, false);
    this.leavePrivate(uid);
    for (const s of [...(this.sockets.get(uid) ?? [])]) {
      s.emit('account:deleted');
      s.disconnect(true);
    }
    for (const f of formerFriends) this.emitUser(f, 'friends:state', this.friendsState(f));
  }

  private roomOf(uid: number): GameRoom | undefined {
    const id = this.userRoom.get(uid);
    return id ? this.rooms.get(id) : undefined;
  }

  private emitUser(uid: number, ev: string, payload?: unknown) {
    this.io.to(`u:${uid}`).emit(ev, payload);
  }

  // ------------------------------------------------------------------ amis

  private statusOf(uid: number): FriendEntry['status'] {
    if (!this.sockets.has(uid)) return 'offline';
    return this.roomOf(uid) ? 'playing' : 'online';
  }

  friendsState(uid: number): FriendsState {
    const l = this.store.friendLists(uid);
    const order = { online: 0, playing: 1, offline: 2 } as const;
    const friends: FriendEntry[] = l.friends
      .map((f) => ({ id: f.id, username: f.username, status: this.statusOf(f.id), rating: this.store.bestRating(f.id) }))
      .sort((a, b) => order[a.status] - order[b.status] || a.username.localeCompare(b.username));
    return { friends, incoming: l.incoming, outgoing: l.outgoing };
  }

  /** Renvoie la liste à jour à moi et à mes amis connectés (présence, demandes). */
  private notifyFriends(uid: number, extra: number[] = []) {
    const targets = new Set([...this.store.friendIds(uid), ...extra]);
    for (const f of targets) if (this.sockets.has(f)) this.emitUser(f, 'friends:state', this.friendsState(f));
    if (this.sockets.has(uid)) this.emitUser(uid, 'friends:state', this.friendsState(uid));
  }

  private friendRequest(socket: Socket, user: UserRow, nameRaw: unknown) {
    if (user.is_guest) return socket.emit('error:msg', 'Crée un compte pour ajouter des amis');
    const name = String(nameRaw ?? '').trim();
    const target = name ? this.store.userByName(name) : undefined;
    if (!target || target.is_guest) return socket.emit('error:msg', 'Joueur introuvable');
    if (target.id === user.id) return socket.emit('error:msg', 'Tu ne peux pas t’ajouter toi-même');
    const r = this.store.requestFriend(user.id, target.id);
    if (r === 'full') return socket.emit('error:msg', 'Liste d’amis pleine');
    if (r === 'already') return socket.emit('friends:info', `Déjà ami ou demande déjà envoyée à ${target.username}`);
    socket.emit('friends:info', r === 'accepted' ? `${target.username} et toi êtes maintenant amis` : `Demande envoyée à ${target.username}`);
    if (r === 'sent') this.emitUser(target.id, 'friends:info', `${user.username} veut t’ajouter en ami`);
    this.notifyFriends(user.id, [target.id]);
  }

  private friendAccept(socket: Socket, user: UserRow, fromRaw: unknown) {
    const from = Number(fromRaw);
    if (!Number.isInteger(from) || !this.store.acceptFriend(user.id, from)) return socket.emit('error:msg', 'Demande introuvable');
    this.emitUser(from, 'friends:info', `${user.username} a accepté ta demande d’ami`);
    this.notifyFriends(user.id, [from]);
  }

  private friendRemove(uid: number, otherRaw: unknown) {
    const other = Number(otherRaw);
    if (!Number.isInteger(other)) return;
    this.store.removeFriend(uid, other);
    this.notifyFriends(uid, [other]);
  }

  /** Invite un ami à ma table privée (créée au besoin dans le mode choisi). */
  private friendInvite(socket: Socket, user: UserRow, friendRaw: unknown, mode: unknown) {
    const fid = Number(friendRaw);
    if (!Number.isInteger(fid) || !this.store.areFriends(user.id, fid)) return socket.emit('error:msg', 'Ce joueur n’est pas dans tes amis');
    if (!this.sockets.has(fid)) return socket.emit('error:msg', 'Ton ami n’est pas connecté');
    if (this.roomOf(fid)) return socket.emit('error:msg', 'Ton ami est déjà en partie');
    if (this.roomOf(user.id)) return socket.emit('error:msg', 'Tu as déjà une partie en cours');
    let p = this.privateOf(user.id);
    if (!p) {
      this.createPrivate(socket, user, mode);
      p = this.privateOf(user.id);
      if (!p) return;
    }
    if (p.seats.some((x) => x?.userId === fid)) return;
    const key = `${user.id}:${fid}`;
    const now = Date.now();
    if (now - (this.lastInvite.get(key) ?? 0) < 3000) return;
    this.lastInvite.set(key, now);
    const inv: FriendInvite = { fromId: user.id, from: user.username, code: p.code, mode: p.mode, at: now };
    this.emitUser(fid, 'friends:invite', inv);
    socket.emit('friends:info', `Invitation envoyée à ${this.names.get(fid) ?? 'ton ami'}`);
  }

  // ------------------------------------------------------------------ file d'attente

  private joinQueue(socket: Socket, user: UserRow, p: { mode: unknown; ranked: unknown }) {
    if (!isModeId(p?.mode)) return socket.emit('error:msg', 'Mode inconnu');
    const ranked = p.ranked === true;
    if (ranked && user.is_guest) return socket.emit('error:msg', 'Crée un compte pour jouer en classé');
    if (this.roomOf(user.id)) return socket.emit('error:msg', 'Tu as déjà une partie en cours');
    this.leaveQueues(user.id, false);
    this.leavePrivate(user.id);
    const key = `${ranked ? 'ranked' : 'casual'}:${p.mode}`;
    const list = this.queues.get(key) ?? [];
    list.push({ userId: user.id, name: user.username, rating: this.store.rating(user.id, MODES[p.mode].variant), joinedAt: Date.now() });
    this.queues.set(key, list);
    this.emitQueueStatus(key);
  }

  leaveQueues(uid: number, notify: boolean) {
    for (const [key, list] of this.queues) {
      const i = list.findIndex((e) => e.userId === uid);
      if (i >= 0) {
        list.splice(i, 1);
        this.emitQueueStatus(key);
      }
    }
    if (notify) this.emitUser(uid, 'queue:left');
  }

  private windowFor(e: QueueEntry, now: number) {
    const waited = (now - e.joinedAt) / 1000;
    return Math.min(700, 100 + waited * 20);
  }

  private emitQueueStatus(key: string) {
    const list = this.queues.get(key) ?? [];
    const [kind, mode] = key.split(':') as [string, ModeId];
    const now = Date.now();
    for (const e of list) {
      const status: QueueStatus = { mode, ranked: kind === 'ranked', since: e.joinedAt, inQueue: list.length, window: Math.round(this.windowFor(e, now)) };
      this.emitUser(e.userId, 'queue:status', status);
    }
  }

  matchmake() {
    const now = Date.now();
    for (const [key, list] of this.queues) {
      if (!list.length) continue;
      const [kind, mode] = key.split(':') as ['ranked' | 'casual', ModeId];
      list.sort((a, b) => a.joinedAt - b.joinedAt);
      if (kind === 'ranked') {
        let formed = true;
        while (formed && list.length >= 4) {
          formed = false;
          for (const anchor of list) {
            const candidates = list
              .filter((e) => e !== anchor)
              .filter((e) => Math.abs(e.rating.rating - anchor.rating.rating) <= Math.max(this.windowFor(anchor, now), this.windowFor(e, now)))
              .sort((a, b) => Math.abs(a.rating.rating - anchor.rating.rating) - Math.abs(b.rating.rating - anchor.rating.rating));
            if (candidates.length >= 3) {
              const group = [anchor, ...candidates.slice(0, 3)];
              for (const g of group) list.splice(list.indexOf(g), 1);
              this.startRanked(mode, group);
              formed = true;
              break;
            }
          }
        }
      } else {
        while (list.length >= 4) this.startCasual(mode, list.splice(0, 4));
        if (list.length && now - list[0]!.joinedAt >= this.opts.casualBotFillMs) this.startCasual(mode, list.splice(0, list.length));
      }
      this.emitQueueStatus(key);
    }
  }

  private humanSeat(e: { userId: number; name: string; rating: Rating | null }): RoomSeat {
    return {
      userId: e.userId, name: e.name, isBot: false, botLevel: 'normal', connected: this.sockets.has(e.userId),
      rating: e.rating, timeouts: 0, afk: false, abandoned: false,
    };
  }

  private botSeat(used: Set<string>): RoomSeat {
    const pool = BOT_NAMES.filter((n) => !used.has(n));
    const name = pool[Math.floor(Math.random() * pool.length)] ?? 'Bot';
    used.add(name);
    return { userId: null, name: `${name} (IA)`, isBot: true, botLevel: 'normal', connected: true, rating: null, timeouts: 0, afk: false, abandoned: false };
  }

  private startRanked(mode: ModeId, group: QueueEntry[]) {
    // Équilibrage : le plus fort avec le plus faible
    const sorted = group.slice().sort((a, b) => b.rating.rating - a.rating.rating);
    let teamA = [sorted[0]!, sorted[3]!];
    let teamB = [sorted[1]!, sorted[2]!];
    if (Math.random() < 0.5) [teamA, teamB] = [teamB, teamA];
    if (Math.random() < 0.5) teamA.reverse();
    if (Math.random() < 0.5) teamB.reverse();
    const order = [teamA[0]!, teamB[0]!, teamA[1]!, teamB[1]!];
    this.launch('ranked', mode, order.map((e) => this.humanSeat(e)));
  }

  private startCasual(mode: ModeId, entries: QueueEntry[]) {
    const used = new Set<string>();
    const seats: RoomSeat[] = entries.map((e) => this.humanSeat({ ...e, rating: null }));
    while (seats.length < 4) seats.push(this.botSeat(used));
    // Mélange des places
    for (let i = seats.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [seats[i], seats[j]] = [seats[j]!, seats[i]!];
    }
    this.launch('casual', mode, seats);
  }

  private launch(kind: 'ranked' | 'casual' | 'private', mode: ModeId, seats: RoomSeat[]) {
    const room = new GameRoom(this.io, this.store, kind, MODES[mode], seats, (r, info) => this.onRoomFinished(r, info), this.opts.timings);
    this.rooms.set(room.id, room);
    for (const uid of room.humanIds()) {
      this.userRoom.set(uid, room.id);
      this.emitUser(uid, 'match:found', { roomId: room.id, kind, mode });
    }
    room.start();
    for (const uid of room.humanIds()) this.notifyFriends(uid);
    return room;
  }

  private onRoomFinished(room: GameRoom, _info: GameOverInfo) {
    for (const uid of room.humanIds()) if (this.userRoom.get(uid) === room.id) this.userRoom.delete(uid);
    for (const uid of room.humanIds()) this.notifyFriends(uid);
    setTimeout(() => this.rooms.delete(room.id), 60_000);
  }

  // ------------------------------------------------------------------ tables privées

  private privateView(p: PrivateState): PrivateLobby {
    return { code: p.code, mode: p.mode, hostUserId: p.hostUserId, ranked: p.ranked, seats: p.seats.map((s) => (s ? { ...s } : null)) };
  }

  private emitPrivate(p: PrivateState) {
    const v = this.privateView(p);
    for (const s of p.seats) if (s && !s.isBot && s.userId !== null) this.emitUser(s.userId, 'private:lobby', v);
  }

  private createPrivate(socket: Socket, user: UserRow, mode: unknown) {
    if (this.roomOf(user.id)) return socket.emit('error:msg', 'Tu as déjà une partie en cours');
    this.leaveQueues(user.id, false);
    this.leavePrivate(user.id);
    let code: string;
    do code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(0, 32)]).join('');
    while (this.privates.has(code));
    const p: PrivateState = {
      code,
      mode: isModeId(mode) ? mode : 'blitz',
      hostUserId: user.id,
      ranked: false,
      seats: [{ userId: user.id, name: user.username, isBot: false, isGuest: !!user.is_guest }, null, null, null],
    };
    this.privates.set(code, p);
    this.userPrivate.set(user.id, code);
    this.emitPrivate(p);
  }

  private joinPrivate(socket: Socket, user: UserRow, codeRaw: unknown) {
    const code = String(codeRaw ?? '').trim().toUpperCase();
    const p = this.privates.get(code);
    if (!p) return socket.emit('error:msg', 'Table introuvable');
    if (p.seats.some((s) => s?.userId === user.id)) return this.emitPrivate(p);
    if (this.roomOf(user.id)) return socket.emit('error:msg', 'Tu as déjà une partie en cours');
    const free = p.seats.findIndex((s) => s === null);
    if (free < 0) return socket.emit('error:msg', 'Table complète');
    this.leaveQueues(user.id, false);
    this.leavePrivate(user.id);
    p.seats[free] = { userId: user.id, name: user.username, isBot: false, isGuest: !!user.is_guest };
    this.userPrivate.set(user.id, code);
    this.emitPrivate(p);
  }

  private privateOf(uid: number) {
    const code = this.userPrivate.get(uid);
    return code ? this.privates.get(code) : undefined;
  }

  private privateSeat(uid: number, seatRaw: unknown) {
    const p = this.privateOf(uid);
    const seat = Number(seatRaw);
    if (!p || !Number.isInteger(seat) || seat < 0 || seat > 3 || p.seats[seat]) return;
    const cur = p.seats.findIndex((s) => s?.userId === uid);
    p.seats[seat] = p.seats[cur]!;
    p.seats[cur] = null;
    this.emitPrivate(p);
  }

  private privateBot(uid: number, seatRaw: unknown) {
    const p = this.privateOf(uid);
    const seat = Number(seatRaw);
    if (!p || p.hostUserId !== uid || !Number.isInteger(seat) || seat < 0 || seat > 3 || p.seats[seat]) return;
    if (p.ranked) return this.emitUser(uid, 'error:msg', 'Pas d’IA dans une partie classée');
    const used = new Set(p.seats.filter(Boolean).map((s) => s!.name.replace(' (IA)', '')));
    p.seats[seat] = { userId: null, name: this.botSeat(used).name, isBot: true };
    this.emitPrivate(p);
  }

  private privateKick(uid: number, seatRaw: unknown) {
    const p = this.privateOf(uid);
    const seat = Number(seatRaw);
    if (!p || p.hostUserId !== uid || !Number.isInteger(seat) || seat < 0 || seat > 3) return;
    const s = p.seats[seat];
    if (!s || s.userId === uid) return;
    if (s.userId !== null) {
      this.userPrivate.delete(s.userId);
      this.emitUser(s.userId, 'private:closed', 'Tu as été retiré de la table');
    }
    p.seats[seat] = null;
    this.emitPrivate(p);
  }

  private privateRanked(socket: Socket, user: UserRow, on: unknown) {
    const p = this.privateOf(user.id);
    if (!p || p.hostUserId !== user.id) return;
    if (on === true && user.is_guest) return socket.emit('error:msg', 'Crée un compte pour jouer en classé');
    p.ranked = on === true;
    this.emitPrivate(p);
  }

  private privateStart(socket: Socket, uid: number) {
    const p = this.privateOf(uid);
    if (!p || p.hostUserId !== uid) return;
    if (p.ranked) {
      const why = rankedBlocker(p.seats);
      if (why) return socket.emit('error:msg', why);
      const seats = p.seats.map((s) => this.humanSeat({ userId: s!.userId!, name: s!.name, rating: this.store.rating(s!.userId!, MODES[p.mode].variant) }));
      if (seats.some((s) => this.roomOf(s.userId!))) return socket.emit('error:msg', 'Un joueur est déjà en partie');
      this.privates.delete(p.code);
      for (const s of p.seats) if (s?.userId != null) this.userPrivate.delete(s.userId);
      this.launch('ranked', p.mode, seats);
      return;
    }
    const used = new Set<string>();
    const seats: RoomSeat[] = p.seats.map((s) => {
      if (!s) return this.botSeat(used);
      if (s.isBot) return { ...this.botSeat(used), name: s.name };
      return this.humanSeat({ userId: s.userId!, name: s.name, rating: null });
    });
    if (seats.some((s) => !s.isBot && this.roomOf(s.userId!))) return socket.emit('error:msg', 'Un joueur est déjà en partie');
    this.privates.delete(p.code);
    for (const s of p.seats) if (s?.userId != null) this.userPrivate.delete(s.userId);
    this.launch('private', p.mode, seats);
  }

  leavePrivate(uid: number) {
    const p = this.privateOf(uid);
    this.userPrivate.delete(uid);
    if (!p) return;
    const i = p.seats.findIndex((s) => s?.userId === uid);
    if (i >= 0) p.seats[i] = null;
    const humans = p.seats.filter((s) => s && !s.isBot);
    if (!humans.length) {
      this.privates.delete(p.code);
      return;
    }
    if (p.hostUserId === uid) p.hostUserId = humans[0]!.userId!;
    this.emitPrivate(p);
  }
}
