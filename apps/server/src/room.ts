import crypto from 'node:crypto';
import type { Server } from 'socket.io';
import {
  Action, BotLevel, GameMode, GameOverInfo, GameState, GameUpdate, IllegalAction, Rating, RatingChange, RoomKind, RoomMeta,
  SeatPlayer, actorToPlay, advance, announcePause, dealDuration, applyAction, botAction, createGame, previewDeltas, viewFor, winProbability,
} from '@belote/engine';
import type { Store } from './store.js';

export interface RoomSeat {
  userId: number | null;
  name: string;
  isBot: boolean;
  botLevel: BotLevel;
  connected: boolean;
  rating: Rating | null;
  /** Délais dépassés d'affilée. */
  timeouts: number;
  /** Absent : l'IA joue à sa place jusqu'à son retour. */
  afk: boolean;
  abandoned: boolean;
}

/** Aléa cryptographique : les donnes ne sont pas prévisibles. */
const cryptoRng = () => crypto.randomInt(0, 2 ** 47) / 2 ** 47;

export const TIMINGS = {
  trickEnd: 1700,
  handEnd: 5200,
  allPassed: 2200,
  botMin: 1000,
  botMax: 1800,
  /** Multiplicateur de la durée d'animation de la distribution (0 en test). */
  deal: 1,
  afkDelay: 700,
  grace: 400,
};

export class GameRoom {
  readonly id = crypto.randomUUID();
  readonly createdAt = Date.now();
  state: GameState;
  deadline: number | null = null;
  finished = false;
  private timer: NodeJS.Timeout | null = null;
  private previews: { win: number; loss: number }[][] | null = null;
  private dealShown = 0;
  private callShown = 0;

  constructor(
    private io: Server,
    private store: Store,
    readonly kind: RoomKind,
    readonly mode: GameMode,
    readonly seats: RoomSeat[],
    private onFinish: (room: GameRoom, info: GameOverInfo) => void,
    private timings = TIMINGS,
  ) {
    this.state = createGame({ targetScore: mode.targetScore, variant: mode.variant }, cryptoRng);
    if (kind === 'ranked' && seats.every((s) => s.rating)) {
      const r = seats.map((s) => s.rating!);
      this.previews = previewDeltas([
        [r[0]!, r[2]!],
        [r[1]!, r[3]!],
      ]);
    }
  }

  start() {
    this.step();
  }

  seatOf(userId: number): number {
    return this.seats.findIndex((s) => s.userId === userId && !s.isBot);
  }

  humanIds(): number[] {
    return this.seats.filter((s) => s.userId !== null && !s.isBot).map((s) => s.userId!);
  }

  // ------------------------------------------------------------------ boucle

  private step() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.deadline = null;
    if (this.finished) return;
    const st = this.state;
    if (st.phase === 'gameOver') {
      this.broadcast();
      this.finish();
      return;
    }
    // Annonces affichées en plein écran chez les joueurs : on leur laisse le temps
    const pause = announcePause(st, this.callShown) * this.timings.deal;
    if (st.lastCall) this.callShown = st.lastCall.seq;
    if (st.phase === 'trickEnd' || st.phase === 'handEnd') {
      const delay = pause + (st.phase === 'trickEnd' ? this.timings.trickEnd : st.lastResult?.allPassed ? this.timings.allPassed : this.timings.handEnd);
      this.timer = setTimeout(() => {
        advance(this.state, cryptoRng);
        this.step();
      }, delay);
      this.broadcast();
      return;
    }
    if (pause > 0) {
      this.timer = setTimeout(() => this.step(), pause);
      this.broadcast();
      return;
    }
    // Nouvelle distribution : on laisse le temps aux clients de l'animer
    if (st.deal.seq !== this.dealShown) {
      this.dealShown = st.deal.seq;
      this.timer = setTimeout(() => this.step(), dealDuration(st.deal) * this.timings.deal);
      this.broadcast();
      return;
    }
    const actor = actorToPlay(st)!;
    const seat = this.seats[actor]!;
    if (seat.isBot || seat.afk) {
      const delay = seat.isBot ? this.timings.botMin + Math.random() * (this.timings.botMax - this.timings.botMin) : this.timings.afkDelay;
      this.timer = setTimeout(() => this.autoPlay(actor, seat.isBot ? seat.botLevel : 'normal'), delay);
    } else {
      const ms = this.mode.turnSeconds * 1000;
      this.deadline = Date.now() + ms;
      this.timer = setTimeout(() => this.onTimeout(actor), ms + this.timings.grace);
    }
    this.broadcast();
  }

  private autoPlay(seat: number, level: BotLevel) {
    if (this.finished || actorToPlay(this.state) !== seat) return;
    try {
      const action = botAction(viewFor(this.state, seat, { history: true }), level);
      applyAction(this.state, seat, action);
    } catch (e) {
      console.error('[room] erreur IA, carte de secours', e);
      const v = viewFor(this.state, seat);
      if (v.bidOptions || v.auctionOptions) applyAction(this.state, seat, { type: 'pass' });
      else applyAction(this.state, seat, { type: 'play', card: v.legal[0]! });
    }
    this.step();
  }

  private onTimeout(seat: number) {
    const s = this.seats[seat]!;
    s.timeouts += 1;
    // 2 délais dépassés d'affilée (ou déconnecté) : l'IA prend le relais
    if (s.timeouts >= 2 || !s.connected) s.afk = true;
    // Aux enchères, un simple retard vaut « passe » : l'IA n'annonce pas à la place du joueur
    const v = viewFor(this.state, seat);
    if (!s.afk && (v.bidOptions || v.auctionOptions) && actorToPlay(this.state) === seat) {
      applyAction(this.state, seat, { type: 'pass' });
      this.step();
      return;
    }
    this.autoPlay(seat, 'normal');
  }

  handleAction(userId: number, action: Action): string | null {
    if (this.finished) return 'Partie terminée';
    const seat = this.seatOf(userId);
    if (seat < 0) return "Vous n'êtes pas à cette table";
    if (actorToPlay(this.state) !== seat) return "Ce n'est pas votre tour";
    try {
      applyAction(this.state, seat, action);
    } catch (e) {
      if (e instanceof IllegalAction) return e.message;
      throw e;
    }
    const s = this.seats[seat]!;
    s.timeouts = 0;
    s.afk = false;
    this.step();
    return null;
  }

  /** Le joueur revient (clic sur "Je suis là"). */
  setBack(userId: number) {
    const seat = this.seatOf(userId);
    if (seat < 0) return;
    const s = this.seats[seat]!;
    if (s.abandoned) return;
    s.afk = false;
    s.timeouts = 0;
    if (actorToPlay(this.state) === seat) this.step();
    else this.broadcast();
  }

  setConnected(userId: number, connected: boolean) {
    const seat = this.seatOf(userId);
    if (seat < 0) return;
    const s = this.seats[seat]!;
    s.connected = connected;
    if (connected && !s.abandoned) {
      s.afk = false;
      s.timeouts = 0;
    }
    if (actorToPlay(this.state) === seat) this.step();
    else this.broadcast();
  }

  abandon(userId: number) {
    const seat = this.seatOf(userId);
    if (seat < 0) return;
    const s = this.seats[seat]!;
    s.abandoned = true;
    s.afk = true;
    s.connected = false;
    if (this.seats.every((x) => x.isBot || x.abandoned)) {
      // plus aucun humain : on termine sans attendre
      this.finishEarly();
      return;
    }
    if (actorToPlay(this.state) === seat) this.step();
    else this.broadcast();
  }

  // ------------------------------------------------------------------ diffusion

  meta(seat: number | null): RoomMeta {
    const players: SeatPlayer[] = this.seats.map((s, i) => ({
      seat: i,
      name: s.name,
      userId: s.userId,
      isBot: s.isBot,
      connected: s.isBot || (s.connected && !s.afk),
      rating: s.rating ? Math.round(s.rating.rating) : null,
      rd: s.rating ? Math.round(s.rating.rd) : null,
      preview: this.previews ? this.previews[i % 2]![i < 2 ? 0 : 1] : undefined,
    }));
    const r = this.seats.map((s) => s.rating);
    const wp = r.every(Boolean) ? winProbability([r[0]!, r[2]!], [r[1]!, r[3]!]) : null;
    return {
      roomId: this.id,
      kind: this.kind,
      mode: this.mode.id,
      players,
      mySeat: seat,
      turnDeadline: this.deadline,
      turnSeconds: this.mode.turnSeconds,
      serverNow: Date.now(),
      winProbability: wp !== null ? [wp, 1 - wp] : undefined,
    };
  }

  update(seat: number): GameUpdate {
    return { view: viewFor(this.state, seat), meta: this.meta(seat) };
  }

  broadcast() {
    this.seats.forEach((s, i) => {
      if (s.userId === null || s.isBot || s.abandoned) return;
      this.io.to(`u:${s.userId}`).emit('game:update', this.update(i));
    });
  }

  // ------------------------------------------------------------------ fin

  private finishEarly() {
    // Tous les humains sont partis : la partie est perdue pour l'équipe ayant le moins de points
    const [a, b] = this.state.scores;
    this.state.winner = a >= b ? 0 : 1;
    this.state.phase = 'gameOver';
    this.finish();
  }

  private finish() {
    if (this.finished) return;
    this.finished = true;
    if (this.timer) clearTimeout(this.timer);
    const winner = this.state.winner!;
    let ratingChanges: RatingChange[] = [];
    try {
      ratingChanges = this.store.recordGame({
        id: this.id,
        kind: this.kind,
        mode: this.mode.id,
        createdAt: this.createdAt,
        winner,
        scores: this.state.scores,
        history: this.state.history,
        seats: this.seats.map((s, i) => ({ seat: i, userId: s.userId, name: s.name, isBot: s.isBot, abandoned: s.abandoned })),
      });
    } catch (e) {
      console.error('[room] échec enregistrement partie', e);
    }
    const info: GameOverInfo = {
      roomId: this.id,
      winner,
      scores: this.state.scores,
      ranked: this.kind === 'ranked',
      ratingChanges,
    };
    for (const s of this.seats) {
      if (s.userId !== null && !s.isBot && !s.abandoned) this.io.to(`u:${s.userId}`).emit('game:over', info);
    }
    this.onFinish(this, info);
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.finished = true;
  }
}
