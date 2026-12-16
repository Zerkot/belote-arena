import type { Action, GameOverInfo, GameUpdate } from '@belote/engine';
import type { Socket } from 'socket.io-client';
import type { GameSnapshot, GameSource } from './source';

export class OnlineGame implements GameSource {
  readonly kind = 'online' as const;
  private snap: GameSnapshot | null = null;
  private subs = new Set<() => void>();

  constructor(private socket: Socket, readonly roomId: string, first?: GameUpdate) {
    if (first) this.update(first);
  }

  update(u: GameUpdate) {
    const offset = u.meta.serverNow - Date.now();
    this.snap = { view: u.view, meta: u.meta, over: this.snap?.over ?? null, clockOffset: offset };
    this.subs.forEach((f) => f());
  }

  gameOver(info: GameOverInfo) {
    if (!this.snap) return;
    this.snap = { ...this.snap, over: info };
    this.subs.forEach((f) => f());
  }

  get() {
    return this.snap;
  }

  subscribe(fn: () => void) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  act(action: Action) {
    this.socket.emit('game:action', { roomId: this.roomId, action });
  }

  back() {
    this.socket.emit('game:back');
  }

  leave() {
    if (this.snap && !this.snap.over) this.socket.emit('game:leave');
    this.subs.clear();
  }
}
