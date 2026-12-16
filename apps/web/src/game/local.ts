// Partie hors-ligne : le moteur et l'IA tournent dans le navigateur.
import {
  Action, BotLevel, GameMode, GameOverInfo, GameState, RoomMeta, actorToPlay, advance, applyAction, botAction,
  announcePause, createGame, dealDuration, previewDeltas, updateTeams, viewFor, winProbability,
} from '@belote/engine';
import type { GameSnapshot, GameSource } from './source';
import { BOT_LEVELS, addPracticeStats, loadPractice, savePractice } from './practice';

const NAMES = ['Marcel', 'Josette', 'Raymond', 'Ginette', 'Lucien', 'Paulette', 'Gaston', 'Simone'];
const T = { trickEnd: 1600, handEnd: 5000, allPassed: 2000, botMin: 950, botMax: 1700 };

export interface LocalSave {
  state: GameState;
  level: BotLevel;
  mode: GameMode;
  names: string[];
  id: string;
}

export class LocalGame implements GameSource {
  readonly kind = 'local' as const;
  readonly id: string;
  private state: GameState;
  private names: string[];
  private subs = new Set<() => void>();
  private snap: GameSnapshot | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private over: GameOverInfo | null = null;
  private disposed = false;
  private botRating: number;
  private dealShown = 0;
  private callShown = 0;

  constructor(readonly level: BotLevel, readonly mode: GameMode, saved?: LocalSave) {
    this.botRating = BOT_LEVELS.find((l) => l.id === level)!.rating;
    if (saved) {
      this.state = saved.state;
      // Sauvegarde d'une version précédente : champs ajoutés depuis
      this.state.deal ??= { seq: 0, kind: 'initial', pattern: [], packets: [] };
      this.state.dealSeq ??= 0;
      this.state.declarations ??= [];
      this.state.declTeam ??= null;
      this.dealShown = this.state.deal.seq;
      this.callShown = this.state.lastCall?.seq ?? 0;
      this.names = saved.names;
      this.id = saved.id;
    } else {
      this.state = createGame({ targetScore: mode.targetScore, variant: mode.variant ?? 'belote' }, Math.random);
      const pool = NAMES.slice().sort(() => Math.random() - 0.5);
      this.names = [loadPractice().name, pool[0]!, pool[1]!, pool[2]!];
      this.id = `local-${Date.now()}`;
    }
    this.step();
  }

  save(): LocalSave {
    return { state: this.state, level: this.level, mode: this.mode, names: this.names, id: this.id };
  }

  get() {
    return this.snap;
  }

  subscribe(fn: () => void) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  private ratings() {
    const me = loadPractice().rating;
    const bot = { rating: this.botRating, rd: 60, vol: 0.06 };
    return [me, bot, bot, bot];
  }

  private meta(): RoomMeta {
    const r = this.ratings();
    const preview = previewDeltas([
      [r[0]!, r[2]!],
      [r[1]!, r[3]!],
    ])[0]![0]!;
    const wp = winProbability([r[0]!, r[2]!], [r[1]!, r[3]!]);
    return {
      roomId: this.id,
      kind: 'practice',
      mode: this.mode.id,
      players: this.names.map((name, seat) => ({
        seat,
        name: seat === 0 ? name : `${name} (IA)`,
        userId: null,
        isBot: seat !== 0,
        connected: true,
        rating: Math.round(r[seat]!.rating),
        rd: Math.round(r[seat]!.rd),
        preview: seat === 0 ? preview : undefined,
      })),
      mySeat: 0,
      turnDeadline: null,
      turnSeconds: this.mode.turnSeconds,
      serverNow: Date.now(),
      winProbability: [wp, 1 - wp],
    };
  }

  private emit() {
    this.snap = { view: viewFor(this.state, 0), meta: this.meta(), over: this.over, clockOffset: 0 };
    this.subs.forEach((f) => f());
  }

  private step() {
    if (this.disposed) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const st = this.state;
    if (st.phase === 'gameOver') {
      this.finish();
      this.emit();
      return;
    }
    const pause = announcePause(st, this.callShown);
    if (st.lastCall) this.callShown = st.lastCall.seq;
    if (st.phase === 'trickEnd' || st.phase === 'handEnd') {
      const d = pause + (st.phase === 'trickEnd' ? T.trickEnd : st.lastResult?.allPassed ? T.allPassed : T.handEnd);
      this.timer = setTimeout(() => {
        advance(this.state, Math.random);
        this.step();
      }, d);
      this.emit();
      return;
    }
    if (pause > 0) {
      this.timer = setTimeout(() => this.step(), pause);
      this.emit();
      return;
    }
    if (st.deal.seq !== this.dealShown) {
      // Laisse l'animation de distribution se jouer avant la suite
      this.dealShown = st.deal.seq;
      this.timer = setTimeout(() => this.step(), dealDuration(st.deal));
      this.emit();
      return;
    }
    const actor = actorToPlay(st)!;
    if (actor !== 0) {
      const d = T.botMin + Math.random() * (T.botMax - T.botMin);
      this.timer = setTimeout(() => {
        applyAction(this.state, actor, botAction(viewFor(this.state, actor), this.level));
        this.step();
      }, d);
    }
    this.emit();
  }

  act(a: Action) {
    if (this.disposed || actorToPlay(this.state) !== 0) return;
    try {
      applyAction(this.state, 0, a);
    } catch {
      return;
    }
    this.step();
  }

  skip() {
    if (this.state.phase === 'handEnd' && !this.disposed) {
      advance(this.state, Math.random);
      this.step();
    }
  }

  private finish() {
    if (this.over) return;
    const p = loadPractice();
    const r = this.ratings();
    const winner = this.state.winner!;
    const [teamA] = updateTeams(
      [
        [r[0]!, r[2]!],
        [r[1]!, r[3]!],
      ],
      winner,
    );
    const before = p.rating.rating;
    p.rating = teamA[0]!;
    p.games++;
    if (winner === 0) p.wins++;
    p.peak = Math.max(p.peak, p.rating.rating);
    p.history.push({ t: Date.now(), rating: p.rating.rating });
    if (p.history.length > 500) p.history.shift();
    addPracticeStats(p, this.state.history, 0);
    savePractice(p);
    this.over = {
      roomId: this.id,
      winner,
      scores: this.state.scores,
      ranked: true,
      ratingChanges: [{ seat: 0, userId: null, name: p.name, before, after: p.rating.rating, delta: p.rating.rating - before, rdAfter: p.rating.rd }],
    };
  }

  leave() {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.subs.clear();
  }
}
