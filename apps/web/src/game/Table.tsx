import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AuctionBid, Card, Contract, HandResult, MODES, PROVISIONAL_RD, PlayerView, RoomMeta, SUIT_NAME, SUIT_SYMBOL, SeatPlayer, Suit, TRUMP_NAME, Team, Trump,
  VARIANT_NAME, contractLabel, declarationName, isRed, isSuit, suitOf, teamOf, tierFor,
} from '@belote/engine';
import type { GameSnapshot, GameSource } from './source';
import { CardBack, CardFace, SuitIcon, TrumpIcon } from './Card';
import { DealLayer, useDealAnimation } from './deal';
import { useTicker } from './ticker';
import { AnnounceOverlay } from './AnnounceOverlay';
import { store } from '../state';
import { GearIcon } from '../screens/Settings';
import { isMuted, playBeloteSound, playCardSound, playLoseSound, playTurnSound, playWinSound, setMuted } from '../sound';
import { TierBadge, RatingDelta } from '../ui/Tier';
import { Dialog } from '../ui/Dialog';

// ---------------------------------------------------------------------------
// Géométrie

function useTableSize() {
  const get = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cw = Math.round(Math.max(52, Math.min(w * 0.17, h * 0.115, 108)));
    return { w, h, cw, ch: Math.round(cw * 1.42) };
  };
  const [s, setS] = useState(get);
  useEffect(() => {
    const on = () => setS(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return s;
}

/** Position relative : 0 = moi (bas), 1 = droite, 2 = haut, 3 = gauche (sens inverse des aiguilles d'une montre). */
const POS = ['bottom', 'right', 'top', 'left'] as const;

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return Math.abs(h);
}

// ---------------------------------------------------------------------------

export function Table({ source, onExit, onReplay }: { source: GameSource; onExit: () => void; onReplay: () => void }) {
  const snap = useSyncExternalStore(
    (f) => source.subscribe(f),
    () => source.get(),
    () => source.get(),
  );
  if (!snap) return <div className="table-loading">Connexion à la table…</div>;
  return <TableView snap={snap} source={source} onExit={onExit} onReplay={onReplay} />;
}

function TableView({ snap, source, onExit, onReplay }: { snap: GameSnapshot; source: GameSource; onExit: () => void; onReplay: () => void }) {
  const { view, meta, over } = snap;
  const me = view.seat ?? 0;
  const rel = (s: number) => (s - me + 4) % 4;
  const size = useTableSize();
  const { cw, ch, w, h } = size;
  const [premove, setPremove] = useState<Card | null>(null);
  const [showLast, setShowLast] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [call, setCall] = useState<{ seat: number; word: string; seq: number } | null>(null);
  const deal = useDealAnimation(view);
  const dealing = deal.active;
  const myTurn = view.turn === me && !dealing;
  const playing = view.phase === 'playing';
  const ticker = useTicker(view, meta);

  // Pré-sélection (comme un pré-coup aux échecs) : la carte part dès que c'est ton tour.
  useEffect(() => {
    if (!premove) return;
    if (!view.hand.includes(premove) || view.phase !== 'playing') {
      if (view.phase !== 'playing' && view.phase !== 'trickEnd') setPremove(null);
      if (!view.hand.includes(premove)) setPremove(null);
      return;
    }
    if (myTurn) {
      if (view.legal.includes(premove)) source.act({ type: 'play', card: premove });
      setPremove(null);
    }
  }, [myTurn, view.phase, view.trick.length, premove]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sons
  const prevTrickLen = useRef(view.trick.length);
  useEffect(() => {
    if (view.trick.length > prevTrickLen.current) playCardSound();
    prevTrickLen.current = view.trick.length;
  }, [view.trick.length]);
  useEffect(() => {
    if (myTurn && !premove) playTurnSound();
  }, [myTurn, view.phase]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!view.lastCall) return;
    setCall(view.lastCall);
    playBeloteSound();
    const t = setTimeout(() => setCall(null), 1700);
    return () => clearTimeout(t);
  }, [view.lastCall?.seq]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!over) return;
    if (teamOf(me) === over.winner) playWinSound();
    else playLoseSound();
  }, [!!over]); // eslint-disable-line react-hooks/exhaustive-deps

  // Raccourcis clavier : 1-8 pour jouer une carte, Espace = passer
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const n = Number(e.key);
      if (n >= 1 && n <= view.hand.length) onCard(view.hand[n - 1]!);
      if (e.key === ' ' && (view.bidOptions || view.auctionOptions)) {
        e.preventDefault();
        source.act({ type: 'pass' });
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  function onCard(c: Card) {
    if (playing && myTurn) {
      if (view.legal.includes(c)) source.act({ type: 'play', card: c });
      return;
    }
    if (view.phase === 'playing' || view.phase === 'trickEnd') setPremove((p) => (p === c ? null : c));
  }

  const lastTrick = view.tricks[view.tricks.length - 1];
  const collectTo = useMemo(() => {
    const winner = view.trickWinner ?? lastTrick?.winner ?? 0;
    const r = rel(winner);
    const d = [
      { x: 0, y: h * 0.45 },
      { x: w * 0.45, y: 0 },
      { x: 0, y: -h * 0.4 },
      { x: -w * 0.45, y: 0 },
    ][r]!;
    return d;
  }, [view.trickWinner, lastTrick?.winner, w, h, me]); // eslint-disable-line react-hooks/exhaustive-deps

  const myTeam = teamOf(me) as Team;
  const them = (1 - myTeam) as Team;
  const takerName = view.taker !== null ? meta.players[view.taker]?.name : null;
  const bidding = view.phase === 'bidding1' || view.phase === 'bidding2' || view.phase === 'auction';
  const meP = meta.players[me]!;
  const afk = !meP.connected && source.kind === 'online' && !over;

  return (
    <div className="table" style={{ ['--cw' as string]: `${cw}px`, ['--ch' as string]: `${ch}px` }}>
      <header className="tbar">
        <ScoreBoard view={view} myTeam={myTeam} them={them} />
        <div className="tinfo">
          {view.trump && view.contract ? (
            <span className="trump-chip" title={`Contrat ${contractLabel(view.contract.value)} ${TRUMP_NAME[view.trump]}`}>
              {contractLabel(view.contract.value)} <TrumpIcon trump={view.trump} />
              {view.contract.coinche > 1 && <em className="coinche-tag">×{view.contract.coinche}</em>}
              <small>{takerName ? `· ${shortName(takerName)}` : ''}</small>
            </span>
          ) : view.trump ? (
            <span className="trump-chip" title={`Atout ${TRUMP_NAME[view.trump]}`}>
              Atout <TrumpIcon trump={view.trump} /> <small>{takerName ? `· ${shortName(takerName)}` : ''}</small>
            </span>
          ) : view.phase === 'auction' ? (
            <span className="trump-chip muted">
              Enchères
              {view.contract && (
                <>
                  {' '}· {contractLabel(view.contract.value)} <TrumpIcon trump={view.contract.trump} />
                  {view.contract.coinche > 1 && <em className="coinche-tag">×{view.contract.coinche}</em>}
                </>
              )}
            </span>
          ) : (
            <span className="trump-chip muted">Enchères · tour {view.phase === 'bidding2' ? 2 : 1}</span>
          )}
          <span className="mode-chip">
            {kindLabel(meta)} · {VARIANT_NAME[MODES[meta.mode].variant]} {MODES[meta.mode].name}
          </span>
        </div>
        <div className="tactions">
          <button className="icon" onClick={() => setShowLast(true)} disabled={!lastTrick} aria-label="Dernier pli" title="Dernier pli">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M4 6h11v13H4zM8 3h11v13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            </svg>
          </button>
          <button
            className="icon"
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
            aria-label={muted ? 'Activer le son' : 'Couper le son'}
            title={muted ? 'Activer le son' : 'Couper le son'}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
              {muted ? (
                <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" />
              ) : (
                <path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
              )}
            </svg>
          </button>
          <button className="icon" onClick={() => store.set({ settingsOpen: true })} aria-label="Style des cartes" title="Style des cartes">
            <GearIcon />
          </button>
          <button className="icon" onClick={() => (over ? onExit() : setConfirmQuit(true))} aria-label="Quitter" title="Quitter">
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <div className="felt">
        {[1, 2, 3].map((r) => {
          const seat = (me + r) % 4;
          return (
            <SeatBadge
              key={r}
              pos={POS[r]!}
              player={meta.players[seat]!}
              view={view}
              meta={meta}
              seat={seat}
              offset={snap.clockOffset}
              call={call?.seat === seat ? call.word : null}
              count={deal.counts[seat] ?? 0}
              dealing={dealing}
            />
          );
        })}

        <div className="trick-zone">
          <DealLayer anim={deal} view={view} rel={rel} w={w} h={h} cw={cw} />
          {bidding && view.turned && !dealing && (
            <motion.div
              key={`turned-${view.handNumber}`}
              className="turned"
              initial={{ scale: 0.5, opacity: 0, rotate: -12 }}
              animate={{ scale: 1, opacity: 1, rotate: -4 }}
              transition={{ type: 'spring', stiffness: 380, damping: 24 }}
            >
              <CardFace card={view.turned} />
              <span className="turned-label">Retourne</span>
            </motion.div>
          )}
          <AnimatePresence custom={collectTo}>
            {view.trick.map((t) => {
              const r = rel(t.seat);
              const slot = [
                { x: 0, y: ch * 0.36 },
                { x: cw * 0.72, y: 0 },
                { x: 0, y: -ch * 0.36 },
                { x: -cw * 0.72, y: 0 },
              ][r]!;
              const from = [
                { x: 0, y: h * 0.4 },
                { x: w * 0.4, y: 0 },
                { x: 0, y: -h * 0.35 },
                { x: -w * 0.4, y: 0 },
              ][r]!;
              const rot = ((hash(t.card) % 9) - 4) * 2;
              const winning = view.trickWinner === t.seat;
              return (
                <motion.div
                  key={`${view.handNumber}-${t.card}`}
                  layoutId={r === 0 ? `${view.handNumber}-${t.card}` : undefined}
                  className={`trick-card${winning ? ' winning' : ''}${isSuit(view.trump) && suitOf(t.card) === view.trump ? ' trump' : ''}`}
                  style={{ left: slot.x - cw / 2, top: slot.y - ch / 2, zIndex: 10 + view.trick.indexOf(t) }}
                  custom={collectTo}
                  initial={r === 0 ? false : { x: from.x, y: from.y, opacity: 0, rotate: rot * 4, scale: 0.8 }}
                  animate={{ x: 0, y: 0, opacity: 1, rotate: rot, scale: 1 }}
                  exit="collect"
                  variants={{
                    collect: (d: { x: number; y: number }) => ({
                      x: d.x - slot.x,
                      y: d.y - slot.y,
                      opacity: 0,
                      scale: 0.55,
                      transition: { duration: 0.6, ease: [0.4, 0, 0.9, 0.6] },
                    }),
                  }}
                  transition={{ type: 'spring', stiffness: 300, damping: 30, mass: 0.9 }}
                >
                  <CardFace card={t.card} />
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        {bidding && view.bidOptions && !dealing && <BidPanel view={view} onBid={(take, suit) => source.act(take ? { type: 'bid', take: true, suit } : { type: 'bid', take: false })} />}
        {view.auctionOptions && !dealing && <AuctionPanel key={`${view.handNumber}-${view.auction.length}`} view={view} act={(a) => source.act(a)} />}

        <AnimatePresence>
          {view.phase === 'handEnd' && view.lastResult && (
            <HandSummary key={`sum-${view.handNumber}`} result={view.lastResult} myTeam={myTeam} meta={meta} onSkip={source.skip ? () => source.skip!() : undefined} />
          )}
        </AnimatePresence>
      </div>

      <footer className="me-zone">
        <div className="me-row">
          <SeatBadge pos="bottom" player={meP} view={view} meta={meta} seat={me} offset={snap.clockOffset} call={call?.seat === me ? call.word : null} count={0} dealing={dealing} />
          {meP.preview && !over && (
            <span className="stake" title="Variation de cote en cas de victoire / défaite">
              <b className="up">+{meP.preview.win}</b> / <b className="down">{meP.preview.loss}</b>
            </span>
          )}
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={dealing ? 'deal' : myTurn ? `turn-${view.phase}` : premove ? 'pre' : ticker.key}
              className={`hint${myTurn ? ' mine' : ''}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              aria-live="polite"
            >
              {dealing
                ? `${shortName(meta.players[view.dealer]?.name ?? '')} distribue…`
                : myTurn && playing
                  ? 'À toi de jouer'
                  : myTurn && bidding
                    ? 'À toi de parler'
                    : premove
                      ? 'Carte pré-sélectionnée'
                      : ticker.text}
            </motion.span>
          </AnimatePresence>
        </div>
        {myTurn && meta.turnDeadline && <TurnBar deadline={meta.turnDeadline} total={meta.turnSeconds * 1000} offset={snap.clockOffset} />}
        <Hand view={view} premove={premove} onCard={onCard} cw={cw} w={w} visible={deal.myVisible} myTurn={myTurn} />
      </footer>

      {afk && (
        <div className="afk">
          <span>L'IA joue à ta place.</span>
          <button className="btn small gold" onClick={() => source.back?.()}>
            Je suis là
          </button>
        </div>
      )}

      {showLast && lastTrick && (
        <Dialog onClose={() => setShowLast(false)} title={`Dernier pli · ${meta.players[lastTrick.winner]?.name} (${lastTrick.points} pts)`}>
          <div className="last-trick">
            {lastTrick.cards.map((c) => (
              <div key={c.card} className="lt">
                <CardFace card={c.card} />
                <span>{shortName(meta.players[c.seat]?.name ?? '')}</span>
              </div>
            ))}
          </div>
        </Dialog>
      )}

      {confirmQuit && (
        <Dialog onClose={() => setConfirmQuit(false)} title="Quitter la partie ?">
          <p>
            {meta.kind === 'ranked'
              ? "En partie classée, quitter compte comme une défaite (ton partenaire, lui, ne perdra pas de points). L'IA te remplace."
              : meta.kind === 'practice'
                ? 'La partie en cours sera perdue.'
                : "L'IA prendra ta place à la table."}
          </p>
          <div className="row end">
            <button className="btn ghost" onClick={() => setConfirmQuit(false)}>
              Rester
            </button>
            <button className="btn danger" onClick={onExit}>
              Quitter
            </button>
          </div>
        </Dialog>
      )}

      <AnnounceOverlay view={view} meta={meta} />
      <AnimatePresence>{over && <GameOverPanel snap={snap} onExit={onExit} onReplay={onReplay} />}</AnimatePresence>
    </div>
  );
}

const kindLabel = (m: RoomMeta) => ({ ranked: 'Classée', casual: 'Partie rapide', private: 'Table privée', practice: 'Entraînement' })[m.kind];
const shortName = (n: string) => n.replace(' (IA)', '');

// ---------------------------------------------------------------------------

function ScoreBoard({ view, myTeam, them }: { view: PlayerView; myTeam: Team; them: Team }) {
  const pct = (n: number) => `${Math.min(100, (n / view.target) * 100)}%`;
  return (
    <div className="scores" aria-label="Score">
      <div className="sc us">
        <span>Nous</span>
        <b>{view.scores[myTeam]}</b>
        <i style={{ width: pct(view.scores[myTeam]) }} />
      </div>
      <div className="sc them">
        <span>Eux</span>
        <b>{view.scores[them]}</b>
        <i style={{ width: pct(view.scores[them]) }} />
      </div>
      <div className="sc-meta">
        <span>en {view.target}</span>
        {view.phase !== 'bidding1' && view.phase !== 'bidding2' && (
          <span>
            Plis {view.tricksWon[myTeam]}–{view.tricksWon[them]}
          </span>
        )}
        {view.litigePot > 0 && <span className="pot">Litige {view.litigePot}</span>}
      </div>
    </div>
  );
}

function SeatBadge({
  pos, player, view, meta, seat, offset, call, count, dealing,
}: {
  pos: (typeof POS)[number];
  player: SeatPlayer;
  view: PlayerView;
  meta: RoomMeta;
  seat: number;
  offset: number;
  call: string | null;
  count: number;
  dealing: boolean;
}) {
  const active = view.turn === seat && !dealing;
  const lastBid = [...view.bids].reverse().find((b) => b.seat === seat);
  const lastAuction = [...view.auction].reverse().find((b) => b.seat === seat);
  const bidding = view.phase === 'bidding1' || view.phase === 'bidding2';
  const auction = view.phase === 'auction';
  const bubble = call ?? (bidding && lastBid ? (lastBid.take ? `Prend ${SUIT_SYMBOL[lastBid.suit!]}` : 'Passe') : auction && lastAuction ? auctionWord(lastAuction) : null);
  const bubbleTake = bidding ? !!lastBid?.take : auction && !!lastAuction && lastAuction.kind !== 'pass';
  const isTaker = view.taker === seat;
  const tier = player.rating !== null ? tierFor(player.rating) : null;
  return (
    <div className={`seat ${pos}${active ? ' active' : ''}${!player.connected ? ' away' : ''}`}>
      <div className="avatar-wrap">
        {active && meta.turnDeadline && !dealing && <TurnRing deadline={meta.turnDeadline} total={meta.turnSeconds * 1000} offset={offset} />}
        <div className="avatar" style={{ background: avatarColor(player.name) }}>
          {player.isBot ? (
            <svg viewBox="0 0 24 24" width="55%" height="55%" aria-hidden="true">
              <rect x="5" y="8" width="14" height="11" rx="3" fill="currentColor" />
              <circle cx="9.5" cy="13" r="1.6" fill="#0c3b2e" />
              <circle cx="14.5" cy="13" r="1.6" fill="#0c3b2e" />
              <path d="M12 4v4" stroke="currentColor" strokeWidth="2" />
            </svg>
          ) : (
            player.name.slice(0, 1).toUpperCase()
          )}
        </div>
        {view.dealer === seat && <span className="dealer" title="Donneur">D</span>}
      </div>
      <div className="who">
        <span className="name">{shortName(player.name)}</span>
        <span className="sub">
          {player.rating !== null && (
            <>
              <span className="tier-dot" style={{ background: tier!.color }} />
              {player.rating}
              {player.rd !== null && player.rd > 110 ? '?' : ''}
            </>
          )}
          {player.isBot && player.rating === null && 'IA'}
          {!player.connected && <span className="off"> · absent</span>}
        </span>
      </div>
      {isTaker && view.trump && (
        <span className={`taker-chip ${isSuit(view.trump) && isRed(view.trump) ? 'red' : ''}${isSuit(view.trump) ? '' : ' txt'}`} title="Preneur">
          {isSuit(view.trump) ? SUIT_SYMBOL[view.trump] : view.trump}
        </span>
      )}
      {pos !== 'bottom' && count > 0 && (
        <div className="backs" aria-label={`${count} cartes`}>
          {Array.from({ length: count }, (_, i) => (
            <span key={i} style={{ ['--i' as string]: i - (count - 1) / 2 }}>
              <CardBack small />
            </span>
          ))}
        </div>
      )}
      <AnimatePresence>
        {bubble && (
          <motion.span
            key={bubble}
            className={`bubble${call ? ' call' : ''}${bubbleTake ? ' take' : ''}${lastAuction && auction && lastAuction.kind !== 'bid' && lastAuction.kind !== 'pass' ? ' coinche' : ''}`}
            initial={{ scale: 0.4, opacity: 0, y: 6 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 26 }}
          >
            {bubble}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}

const TRUMP_GLYPH: Record<Trump, string> = { S: '♠', H: '♥', D: '♦', C: '♣', TA: 'TA', SA: 'SA' };

function auctionWord(b: AuctionBid): string {
  if (b.kind === 'pass') return 'Passe';
  if (b.kind === 'coinche') return 'Coinche !';
  if (b.kind === 'surcoinche') return 'Surcoinche !';
  return `${contractLabel(b.value!)} ${TRUMP_GLYPH[b.trump!]}`;
}

function avatarColor(name: string) {
  const palette = ['#e07a5f', '#3d85c6', '#9c6ade', '#e0a400', '#2a9d8f', '#d1495b', '#6c8ead', '#c06c84'];
  return palette[hash(name) % palette.length];
}

function remaining(deadline: number, offset: number) {
  return Math.max(0, deadline - (Date.now() + offset));
}

function TurnRing({ deadline, total, offset }: { deadline: number; total: number; offset: number }) {
  const left = remaining(deadline, offset);
  const C = 2 * Math.PI * 26;
  return (
    <svg className="ring" viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="30" r="26" className="ring-bg" />
      <circle
        key={deadline}
        cx="30"
        cy="30"
        r="26"
        className="ring-fg"
        style={{
          strokeDasharray: C,
          ['--c' as string]: C,
          animationDuration: `${total}ms`,
          animationDelay: `${-(total - left)}ms`,
        }}
      />
    </svg>
  );
}

function TurnBar({ deadline, total, offset }: { deadline: number; total: number; offset: number }) {
  const left = remaining(deadline, offset);
  return (
    <div className="turnbar" aria-hidden="true">
      <i key={deadline} style={{ animationDuration: `${total}ms`, animationDelay: `${-(total - left)}ms` }} />
    </div>
  );
}

// ---------------------------------------------------------------------------

function Hand({
  view, premove, onCard, cw, w, visible, myTurn: turn,
}: { view: PlayerView; premove: Card | null; onCard: (c: Card) => void; cw: number; w: number; visible: Set<Card> | null; myTurn: boolean }) {
  const n = view.hand.length;
  const myTurn = turn && view.phase === 'playing';
  const trump = isSuit(view.trump) ? view.trump : null;
  const step = Math.min(cw * 0.8, (Math.min(w, 900) - 28 - cw) / Math.max(1, n - 1));
  const dealtKey = useRef(view.handNumber);
  const dealing = dealtKey.current !== view.handNumber;
  useEffect(() => {
    dealtKey.current = view.handNumber;
  });
  return (
    <div className="hand" style={{ width: n ? cw + step * (n - 1) : 0 }}>
      {view.hand.map((c, i) => {
        if (visible && !visible.has(c)) return null;
        const legal = !myTurn || view.legal.includes(c);
        const mid = (n - 1) / 2;
        const off = i - mid;
        const lifted = premove === c;
        return (
          <motion.button
            key={`${view.handNumber}-${c}`}
            layoutId={`${view.handNumber}-${c}`}
            className={`hand-card${myTurn && legal ? ' playable' : ''}${myTurn && !legal ? ' illegal' : ''}${lifted ? ' pre' : ''}${trump && suitOf(c) === trump ? ' trump' : ''}`}
            style={{ left: i * step, zIndex: i + 1 }}
            initial={{ y: -260, opacity: 0, rotate: 0, scale: 0.6 }}
            animate={{ y: lifted ? -cw * 0.32 : Math.abs(off) ** 2 * 1.6, rotate: off * 2.4, opacity: 1, scale: 1 }}
            whileHover={myTurn && legal ? { y: -cw * 0.22 } : undefined}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 380, damping: 32, delay: dealing && !visible ? i * 0.045 : 0 }}
            onClick={() => onCard(c)}
            aria-label={`Jouer ${c}`}
            aria-disabled={myTurn && !legal}
          >
            <CardFace card={c} />
            {trump && suitOf(c) === trump && <span className="trump-tag">atout</span>}
          </motion.button>
        );
      })}
    </div>
  );
}

function BidPanel({ view, onBid }: { view: PlayerView; onBid: (take: boolean, suit?: Suit) => void }) {
  const o = view.bidOptions!;
  return (
    <motion.div className="bidpanel" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }}>
      {o.round === 1 ? (
        <button className="btn gold big" onClick={() => onBid(true)}>
          Prendre <SuitIcon suit={o.suits[0]!} />
        </button>
      ) : (
        <div className="suit-choices">
          {o.suits.map((s) => (
            <button key={s} className={`btn suitbtn ${isRed(s) ? 'red' : ''}`} onClick={() => onBid(true, s)} aria-label={`Prendre à ${SUIT_NAME[s]}`}>
              {SUIT_SYMBOL[s]}
            </button>
          ))}
        </div>
      )}
      <button className="btn ghost big" onClick={() => onBid(false)}>
        Passer
      </button>
    </motion.div>
  );
}

const TRUMP_CHOICES: Trump[] = ['S', 'H', 'D', 'C', 'TA', 'SA'];

function AuctionPanel({ view, act }: { view: PlayerView; act: (a: import('@belote/engine').Action) => void }) {
  const o = view.auctionOptions!;
  const [idx, setIdx] = useState(0);
  const value = o.values[Math.min(idx, o.values.length - 1)];
  const c = view.contract;
  return (
    <motion.div
      className="bidpanel auction"
      initial={{ y: 30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
    >
      {o.canSurcoinche ? (
        <p className="auction-note">
          Ton contrat <b>{contractLabel(c!.value)}</b> <TrumpIcon trump={c!.trump} /> est coinché !
        </p>
      ) : (
        value !== undefined && (
          <>
            <div className="stepper" role="group" aria-label="Valeur de l'enchère">
              <button className="btn ghost" onClick={() => setIdx((i) => Math.max(0, i - 1))} disabled={idx === 0} aria-label="Moins">
                −
              </button>
              <b className="stepper-val" aria-live="polite">
                {contractLabel(value)}
              </b>
              <button className="btn ghost" onClick={() => setIdx((i) => Math.min(o.values.length - 1, i + 1))} disabled={idx >= o.values.length - 1} aria-label="Plus">
                +
              </button>
            </div>
            <div className="suit-choices six">
              {TRUMP_CHOICES.map((t) => (
                <button
                  key={t}
                  className={`btn suitbtn ${isSuit(t) && isRed(t) ? 'red' : ''}${isSuit(t) ? '' : ' txt'}`}
                  onClick={() => act({ type: 'contract', value, trump: t })}
                  aria-label={`Annoncer ${contractLabel(value)} ${TRUMP_NAME[t]}`}
                  title={`${contractLabel(value)} ${TRUMP_NAME[t]}`}
                >
                  {TRUMP_GLYPH[t]}
                </button>
              ))}
            </div>
          </>
        )
      )}
      <div className="row center auction-actions">
        {o.canCoinche && (
          <button className="btn danger big" onClick={() => act({ type: 'coinche' })}>
            Coinche !
          </button>
        )}
        {o.canSurcoinche && (
          <button className="btn danger big" onClick={() => act({ type: 'surcoinche' })}>
            Surcoinche !
          </button>
        )}
        <button className="btn ghost big" onClick={() => act({ type: 'pass' })}>
          {o.canSurcoinche ? 'Jouer' : 'Passer'}
        </button>
      </div>
    </motion.div>
  );
}

export function contractText(c: Contract) {
  return `${contractLabel(c.value)} ${TRUMP_NAME[c.trump]}${c.coinche === 2 ? ' coinché' : c.coinche === 4 ? ' surcoinché' : ''}`;
}

function HandSummary({ result, myTeam, meta, onSkip }: { result: HandResult; myTeam: Team; meta: RoomMeta; onSkip?: () => void }) {
  const them = (1 - myTeam) as Team;
  let title = '';
  let tone = '';
  if (result.allPassed) title = 'Tout le monde passe';
  else {
    const takerTeam = teamOf(result.taker!);
    const ours = takerTeam === myTeam;
    if (result.capot !== null) {
      title = result.capot === myTeam ? 'Capot !' : 'Capot pour eux';
      tone = result.capot === myTeam ? 'good' : 'bad';
    } else if (result.outcome === 'made') {
      title = ours ? 'Contrat réussi' : 'Ils ont fait leur contrat';
      tone = ours ? 'good' : 'bad';
    } else if (result.outcome === 'dedans') {
      title = ours ? 'Dedans…' : 'Ils sont dedans !';
      tone = ours ? 'bad' : 'good';
    } else {
      title = 'Litige';
    }
  }
  const row = (t: Team, label: string) => (
    <div className="sum-row">
      <span>{label}</span>
      <span className="detail">
        {result.cardPoints[t]} pts{result.beloteTeam === t ? ' + belote 20' : ''}
        {result.annonces?.[t] ? ` + annonces ${result.annonces[t]}` : ''}
        {result.litigeAwarded > 0 && result.scored[t] > 0 && result.outcome !== 'litige' && (t === teamOf(result.taker!) ? result.outcome === 'made' : result.outcome === 'dedans') ? ` + litige ${result.litigeAwarded}` : ''}
      </span>
      <b>+{result.scored[t]}</b>
    </div>
  );
  return (
    <motion.div
      className={`summary ${tone}`}
      initial={{ scale: 0.85, opacity: 0, y: 20 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      exit={{ scale: 0.9, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 360, damping: 28 }}
      onClick={onSkip}
    >
      <h3>{title}</h3>
      {result.allPassed ? (
        <p>On redistribue.</p>
      ) : (
        <>
          <p className="sum-sub">
            {result.contract ? (
              <>
                {result.taker === meta.mySeat ? 'Ton contrat' : `Contrat de ${meta.players[result.taker!]?.name.replace(' (IA)', '')}`} : {contractLabel(result.contract.value)}{' '}
                <TrumpIcon trump={result.trump!} />
                {result.contract.coinche > 1 && <em className="coinche-tag">{result.contract.coinche === 2 ? 'coinché' : 'surcoinché'}</em>}
              </>
            ) : (
              <>
                {result.taker === meta.mySeat ? 'Tu as pris' : `${meta.players[result.taker!]?.name.replace(' (IA)', '')} a pris`} à <TrumpIcon trump={result.trump!} />
              </>
            )}
          </p>
          {row(myTeam, 'Nous')}
          {row(them, 'Eux')}
          {result.declarations?.length > 0 && (
            <p className="sum-sub">
              Annonces ({result.declTeam === myTeam ? 'nous' : 'eux'}) : {result.declarations.map(declarationName).join(', ')}
            </p>
          )}
          {result.litigeAdded > 0 && <p className="sum-sub">{result.litigeAdded} points en suspens pour la prochaine donne</p>}
        </>
      )}
      {onSkip && <span className="tap">Toucher pour continuer</span>}
    </motion.div>
  );
}

function GameOverPanel({ snap, onExit, onReplay }: { snap: GameSnapshot; onExit: () => void; onReplay: () => void }) {
  const { over, view, meta } = snap;
  const me = view.seat ?? 0;
  const won = teamOf(me) === over!.winner;
  const mine = over!.ratingChanges.find((c) => c.seat === me);
  const [shown, setShown] = useState(mine?.before ?? 0);
  useEffect(() => {
    if (!mine) return;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / 1200);
      const e = 1 - (1 - k) ** 3;
      setShown(mine.before + (mine.after - mine.before) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mine?.after]); // eslint-disable-line react-hooks/exhaustive-deps
  const tierBefore = mine ? tierFor(mine.before) : null;
  const tierAfter = mine ? tierFor(mine.after) : null;
  const provisional = !!mine && mine.rdAfter > PROVISIONAL_RD;
  const promoted = !provisional && tierBefore && tierAfter && tierAfter.min > tierBefore.min;
  const demoted = !provisional && tierBefore && tierAfter && tierAfter.min < tierBefore.min;
  const myTeam = teamOf(me) as Team;
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div
        className={`gameover ${won ? 'won' : 'lost'}`}
        initial={{ scale: 0.8, y: 40 }}
        animate={{ scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 24, delay: 0.1 }}
      >
        <h2>{won ? 'Victoire' : 'Défaite'}</h2>
        <p className="final">
          <b>{over!.scores[myTeam]}</b> – <b>{over!.scores[(1 - myTeam) as Team]}</b>
        </p>
        {mine ? (
          <div className="rating-result">
            <TierBadge rating={shown} />
            <div className="big-rating">{Math.round(shown)}</div>
            <RatingDelta delta={mine.delta} />
            {promoted && <p className="promo">Promotion : {tierAfter!.name} !</p>}
            {demoted && <p className="demo">Rétrogradation en {tierAfter!.name}</p>}
            {provisional && <p className="note">Cote provisoire : elle se stabilise au fil des parties</p>}
            {meta.kind === 'practice' && <p className="note">Cote d'entraînement contre l'IA</p>}
          </div>
        ) : (
          <p className="note">{meta.kind === 'ranked' ? '' : 'Partie non classée'}</p>
        )}
        <div className="row center">
          <button className="btn gold" onClick={onReplay}>
            Rejouer
          </button>
          <button className="btn ghost" onClick={onExit}>
            Accueil
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
