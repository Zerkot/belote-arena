// Partie hors-ligne : le moteur et l'IA tournent dans le navigateur.
import {
  Action, BotLevel, GameMode, LEVEL_ELO, GameOverInfo, GameState, RoomMeta, actorToPlay, advance, applyAction, botAction,
  announcePause, createGame, dealDuration, viewFor,
} from '@belote/engine';
import type { GameSnapshot, GameSource } from './source';
import { addPracticeStats, loadPractice, savePractice, updateLevel } from './practice';
import { characterFor, charById } from './characters';

/** Une IA à la table : un personnage et sa cote Elo. */
export interface BotSeat {
  char: string;
  elo: number;
}
/** Les 3 IA, par siège : 1 = à ta gauche, 2 = ton partenaire, 3 = à ta droite. */
export type TableSetup = [null, BotSeat, BotSeat, BotSeat];

export function setupFromLevel(level: BotLevel): TableSetup {
  const elo = LEVEL_ELO[level];
  const taken: string[] = [];
  const seat = (): BotSeat => {
    const c = characterFor(elo, taken);
    taken.push(c.id);
    return { char: c.id, elo };
  };
  return [null, seat(), seat(), seat()];
}
const T = { trickEnd: 1600, handEnd: 5000, allPassed: 2000, botMin: 950, botMax: 1700 };

export interface LocalSave {
  state: GameState;
  /** Anciennes sauvegardes : un seul niveau pour les 3 IA. */
  level?: BotLevel;
  setup?: TableSetup;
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
  private dealShown = 0;
  private callShown = 0;

  readonly setup: TableSetup;

  constructor(setup: TableSetup, readonly mode: GameMode, saved?: LocalSave) {
    this.setup = saved?.setup ?? (saved?.level ? setupFromLevel(saved.level) : setup);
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
      this.names = [loadPractice().name, ...this.setup.slice(1).map((b) => charById(b!.char)?.name ?? 'IA')];
      this.id = `local-${Date.now()}`;
    }
    this.step();
  }

  save(): LocalSave {
    return { state: this.state, setup: this.setup, mode: this.mode, names: this.names, id: this.id };
  }

  get() {
    return this.snap;
  }

  subscribe(fn: () => void) {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  private meta(): RoomMeta {
    // Pas de cote contre l'IA : l'ELO ne compte qu'en multijoueur classé.
    return {
      roomId: this.id,
      kind: 'practice',
      mode: this.mode.id,
      players: this.names.map((name, seat) => {
        const bot = this.setup[seat];
        return {
          seat,
          name,
          userId: null,
          isBot: seat !== 0,
          connected: true,
          // L'Elo affiché d'un personnage règle sa force ; il ne bouge pas et ne change pas ta cote.
          rating: bot ? bot.elo : null,
          rd: null,
          avatar: bot?.char,
        };
      }),
      mySeat: 0,
      turnDeadline: null,
      turnSeconds: this.mode.turnSeconds,
      serverNow: Date.now(),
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
        applyAction(this.state, actor, botAction(viewFor(this.state, actor, { history: true }), this.setup[actor]!.elo));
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
    const winner = this.state.winner!;
    p.games++;
    if (winner === 0) p.wins++;
    addPracticeStats(p, this.state.history, 0);
    // Bilan contre chaque personnage adverse (sièges 1 et 3)
    p.vs ??= {};
    for (const s of [1, 3]) {
      const b = this.setup[s]!;
      const r = (p.vs[b.char] ??= { w: 0, l: 0, best: 0 });
      if (winner === 0) {
        r.w++;
        r.best = Math.max(r.best, b.elo);
      } else r.l++;
    }
    updateLevel(p, this.setup[2]!.elo, (this.setup[1]!.elo + this.setup[3]!.elo) / 2, winner === 0);
    savePractice(p);
    this.over = {
      roomId: this.id,
      winner,
      scores: this.state.scores,
      ranked: false,
      ratingChanges: [],
    };
  }

  leave() {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.subs.clear();
  }
}
