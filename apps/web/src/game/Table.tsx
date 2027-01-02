import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AuctionBid, Card, Contract, HandResult, MODES, PROVISIONAL_RD, PlayerView, RoomMeta, SUIT_NAME, SeatPlayer, Suit, TRUMP_NAME, Team, Trump,
  RANK_LABEL, VARIANT_NAME, cardPoints, contractLabel, declarationName, isSuit, rankOf, suitOf, teamOf, tierFor,
} from '@belote/engine';
import type { GameSnapshot, GameSource } from './source';
import { CardBack, CardFace, CardTile, SuitIcon, TrumpIcon, cardName } from './Card';
import { DealLayer, useDealAnimation } from './deal';
import { useTicker } from './ticker';
import { AnnounceOverlay, groupNames } from './AnnounceOverlay';
import { charById } from './characters';
import { CharacterAvatar } from '../ui/CharacterAvatar';
import { store } from '../state';
import { GearIcon } from '../screens/Settings';
import { isMuted, playBeloteSound, playCardSound, playChipsSound, playLoseSound, playTurnSound, playWinSound, setMuted, setTableMusic } from '../sound';
import { TierBadge, RatingDelta } from '../ui/Tier';
import { Dialog } from '../ui/Dialog';

// ---------------------------------------------------------------------------
// Géométrie

function useTableSize() {
  const get = () => {
    const side = window.innerWidth >= SIDE_MIN ? SIDE_W : 0;
    const w = window.innerWidth - side;
    const h = window.innerHeight;
    const cw = Math.round(Math.max(52, Math.min(w * 0.17, h * 0.115, 108)));
    const ch = Math.round(cw * 1.42);
    // hauteur du tapis : écran moins la barre du haut et la zone de ma main
    const fh = Math.max(240, h - 60 - (ch * 1.12 + 30 + 62));
    return { w, h, cw, ch, fh, side: side > 0 };
  };
  const [s, setS] = useState(get);
  useEffect(() => {
    const on = () => setS(get());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return s;
}

/** Grand écran : panneau latéral façon liste de coups (plis, score, historique). */
const SIDE_MIN = 1100;
const SIDE_W = 340;

/** Position à l'écran : 0 = moi (bas), 1 = droite, 2 = haut, 3 = gauche. Le jeu tourne dans le sens des aiguilles d'une montre. */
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
  // Sens des aiguilles d'une montre : le joueur suivant est à ma gauche (moi en bas → gauche → haut → droite)
  const rel = (s: number) => (me - s + 4) % 4;
  const size = useTableSize();
  const { cw, ch, w, h } = size;
  const [premove, setPremove] = useState<Card | null>(null);
  const [showLast, setShowLast] = useState(false);
  const [confirmQuit, setConfirmQuit] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [call, setCall] = useState<{ seat: number; word: string; seq: number } | null>(null);
  // Annonces : c'est au joueur de décider s'il les déclare, sans choix par défaut.
  const [announce, setAnnounce] = useState<boolean | null>(null);
  const [nudge, setNudge] = useState(0);
  useEffect(() => setAnnounce(null), [view.handNumber]);
  const mustChoose = view.myDeclarations.length > 0 && announce === null;
  const play = (card: Card) => {
    if (mustChoose) {
      setNudge((n) => n + 1);
      return false;
    }
    source.act(view.myDeclarations.length ? { type: 'play', card, announce: announce! } : { type: 'play', card });
    return true;
  };
  const deal = useDealAnimation(view);
  const dealing = deal.active;
  const myTurn = view.turn === me && !dealing;
  const playing = view.phase === 'playing';
  const ticker = useTicker(view, meta);

  // Pré-sélection : la carte part dès que c'est ton tour.
  useEffect(() => {
    if (!premove) return;
    if (!view.hand.includes(premove) || view.phase !== 'playing') {
      if (view.phase !== 'playing' && view.phase !== 'trickEnd') setPremove(null);
      if (!view.hand.includes(premove)) setPremove(null);
      return;
    }
    if (myTurn) {
      if (!view.legal.includes(premove)) setPremove(null);
      else if (!mustChoose && play(premove)) setPremove(null);
    }
  }, [myTurn, view.phase, view.trick.length, premove, mustChoose]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dernière carte : aucun choix possible, elle part toute seule.
  const autoKey = useRef('');
  useEffect(() => {
    if (!myTurn || !playing || premove || mustChoose || view.hand.length !== 1) return;
    const card = view.hand[0]!;
    if (!view.legal.includes(card)) return;
    const key = `${view.handNumber}-${card}`;
    if (autoKey.current === key) return;
    const t = setTimeout(() => {
      autoKey.current = key;
      play(card);
    }, 380);
    return () => clearTimeout(t);
  }, [myTurn, playing, view.hand.length, view.legal.length, premove, mustChoose]); // eslint-disable-line react-hooks/exhaustive-deps

  // Musique d'ambiance tant qu'on est à table
  useEffect(() => {
    setTableMusic(true);
    return () => setTableMusic(false);
  }, []);
  // Jetons quand ton équipe ramasse un pli
  const seenTricks = useRef(view.tricks.length);
  useEffect(() => {
    const n = view.tricks.length;
    if (n > seenTricks.current) {
      const t = view.tricks[n - 1]!;
      if (teamOf(t.winner) === teamOf(me)) playChipsSound(t.points >= 20 ? 6 : 4);
    }
    seenTricks.current = n;
  }, [view.tricks.length]); // eslint-disable-line react-hooks/exhaustive-deps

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
      if (view.legal.includes(c)) play(c);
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
      <div className="t-main">
      <header className="tbar">
        <ScoreBoard view={view} myTeam={myTeam} them={them} />
        <div className="tinfo">
          {view.trump && view.contract ? (
            <span className="trump-chip" title={`Contrat ${contractLabel(view.contract.value)} ${TRUMP_NAME[view.trump]}`}>
              {contractLabel(view.contract.value)} <TrumpIcon trump={view.trump} named />
              {view.contract.coinche > 1 && <em className="coinche-tag">×{view.contract.coinche}</em>}
              <small>{takerName ? `· ${shortName(takerName)}` : ''}</small>
            </span>
          ) : view.trump ? (
            <span className="trump-chip" title={`Atout ${TRUMP_NAME[view.trump]}`}>
              Atout <TrumpIcon trump={view.trump} named /> <small>{takerName ? `· ${shortName(takerName)}` : ''}</small>
            </span>
          ) : view.phase === 'auction' ? (
            <span className="trump-chip muted">
              Enchères
              {view.contract && (
                <>
                  {' '}· {contractLabel(view.contract.value)} <TrumpIcon trump={view.contract.trump} named />
                  {view.contract.coinche > 1 && <em className="coinche-tag">×{view.contract.coinche}</em>}
                  <small> · {view.contract.seat === me ? 'toi' : shortName(meta.players[view.contract.seat]?.name ?? '')}</small>
                </>
              )}
            </span>
          ) : (
            <span className="trump-chip muted">Enchères · tour {view.phase === 'bidding2' ? 2 : 1}</span>
          )}
          <HandPoints view={view} myTeam={myTeam} compact />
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
          const seat = (me - r + 4) % 4;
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

        {/* Dernier pli dans le coin du tapis (libre pendant le jeu) : grand et lisible, sans prendre de place */}
        {lastTrick && (
          <button className="last-corner" onClick={() => setShowLast(true)} title="Voir le dernier pli" aria-label="Dernier pli">
            <span className="lc-head">
              <span className="lc-k">Dernier pli</span>
              <b className={teamOf(lastTrick.winner) === myTeam ? 'us' : 'them'}>
                {lastTrick.winner === me ? 'toi' : shortName(meta.players[lastTrick.winner]?.name ?? '')} +{lastTrick.points}
              </b>
            </span>
            <TrickDiamond trick={lastTrick} rel={rel} cw={Math.round(Math.min(54, Math.max(24, w * 0.075)))} />
          </button>
        )}

        <div className="trick-zone">
          <DealLayer anim={deal} view={view} rel={rel} w={w} h={size.fh} cw={cw} />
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
            {view.trick.map((t, i) => {
              const r = rel(t.seat);
              // Un vrai pli : les cartes se posent en tas au centre, chacune un peu décalée
              // vers celui qui l'a jouée, avec un léger désordre (position et angle) propre à la carte.
              const k = hash(t.card);
              const jx = ((k % 7) - 3) * cw * 0.018;
              const jy = (((k >> 3) % 7) - 3) * ch * 0.014;
              const slot = [
                // Haut et bas légèrement décalés en sens contraire : l'index en coin de chaque carte reste visible
                { x: -cw * 0.13 + jx, y: ch * 0.27 + jy },
                { x: cw * 0.52 + jx, y: jy },
                { x: cw * 0.13 + jx, y: -ch * 0.27 + jy },
                { x: -cw * 0.52 + jx, y: jy },
              ][r]!;
              // Départ : la main du joueur, là où sont ses cartes
              const from = [
                { x: 0, y: h * 0.45 },
                { x: w * 0.4, y: ch * 0.05 },
                { x: 0, y: -h * 0.36 },
                { x: -w * 0.4, y: ch * 0.05 },
              ][r]!;
              const rot = ((k % 11) - 5) * 1.8 + (r % 2 ? 4 * (r === 1 ? 1 : -1) : 0);
              const spin = (r === 1 ? 1 : r === 3 ? -1 : (k % 2 ? 1 : -1)) * 22;
              const winning = view.trickWinner === t.seat;
              return (
                <motion.div
                  key={`${view.handNumber}-${t.card}`}
                  layoutId={r === 0 ? `${view.handNumber}-${t.card}` : undefined}
                  className={`trick-card${winning ? ' winning' : ''}${isSuit(view.trump) && suitOf(t.card) === view.trump ? ' trump' : ''}`}
                  style={{ left: slot.x - cw / 2, top: slot.y - ch / 2, zIndex: 10 + i }}
                  custom={collectTo}
                  initial={r === 0 ? false : { x: from.x - slot.x, y: from.y - slot.y, opacity: 0, rotate: rot + spin, scale: 0.62 }}
                  animate={{ x: 0, y: 0, opacity: 1, rotate: rot, scale: [null, 1.07, 1] }}
                  exit="collect"
                  variants={{
                    // Ramassage : les 4 cartes se resserrent en un paquet, puis le paquet glisse vers le gagnant
                    collect: (d: { x: number; y: number }) => ({
                      x: [0, -slot.x * 0.8, d.x - slot.x * 0.2],
                      y: [0, -slot.y * 0.8, d.y - slot.y * 0.2],
                      rotate: [rot, rot * 0.35, rot * 0.35],
                      scale: [1, 0.98, 0.6],
                      opacity: [1, 1, 0],
                      transition: {
                        duration: 0.62,
                        times: [0, 0.32, 1],
                        ease: [[0.25, 0.8, 0.35, 1], [0.42, 0, 0.6, 1]],
                        opacity: { duration: 0.62, times: [0, 0.8, 1] },
                      },
                    }),
                  }}
                  transition={{
                    x: { type: 'spring', stiffness: 230, damping: 24, mass: 0.8 },
                    y: { type: 'spring', stiffness: 230, damping: 24, mass: 0.8 },
                    rotate: { type: 'spring', stiffness: 160, damping: 16 },
                    scale: { duration: 0.42, times: [0, 0.6, 1], ease: 'easeOut' },
                    opacity: { duration: 0.09 },
                    layout: { type: 'spring', stiffness: 300, damping: 30, mass: 0.85 },
                  }}
                >
                  <CardFace card={t.card} />
                  {winning && <span className="win-tag">Remporte</span>}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>

        {bidding && view.bidOptions && !dealing && <BidPanel view={view} onBid={(take, suit) => source.act(take ? { type: 'bid', take: true, suit } : { type: 'bid', take: false })} />}
        {view.auctionOptions && !dealing && <AuctionPanel key={`${view.handNumber}-${view.auction.length}`} view={view} meta={meta} me={me} act={(a) => source.act(a)} />}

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
              key={dealing ? 'deal' : myTurn ? `turn-${view.phase}-${mustChoose}` : premove ? 'pre' : ticker.key}
              className={`hint${myTurn ? ' mine' : ''}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
              aria-live="polite"
            >
              {dealing
                ? `${shortName(meta.players[view.dealer]?.name ?? '')} distribue…`
                : myTurn && playing && mustChoose
                  ? 'Annonce ou pas ?'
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
        <AnimatePresence>
          {view.myDeclarations.length > 0 && !dealing && (
            <DeclareChoice key={`decl-${view.handNumber}`} decls={view.myDeclarations} on={announce} set={setAnnounce} nudge={nudge} myTurn={myTurn} />
          )}
        </AnimatePresence>
        {myTurn && meta.turnDeadline && <TurnBar deadline={meta.turnDeadline} total={meta.turnSeconds * 1000} offset={snap.clockOffset} />}
        <Hand view={view} premove={premove} onCard={onCard} cw={cw} w={w} h={h} visible={deal.myVisible} myTurn={myTurn} />
      </footer>
      </div>
      {size.side && <SidePanel view={view} meta={meta} me={me} />}

      {afk && (
        <div className="afk">
          <span>L'IA joue à ta place.</span>
          <button className="btn small gold" onClick={() => source.back?.()}>
            Je suis là
          </button>
        </div>
      )}

      {showLast && lastTrick && (
        <Dialog onClose={() => setShowLast(false)} title={`Dernier pli · ${lastTrick.winner === me ? 'toi' : shortName(meta.players[lastTrick.winner]?.name ?? '')} +${lastTrick.points}`}>
          <TrickDiamond trick={lastTrick} rel={rel} cw={Math.min(80, Math.round(size.w * 0.2))} label={(seat) => (seat === me ? 'Toi' : shortName(meta.players[seat]?.name ?? ''))} />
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

/** Panneau de droite façon liste de coups : score, contrat, plis de la donne et historique des donnes. */
function SidePanel({ view, meta, me }: { view: PlayerView; meta: RoomMeta; me: number }) {
  const myTeam = teamOf(me) as Team;
  const them = (1 - myTeam) as Team;
  const listRef = useRef<HTMLOListElement>(null);
  const rows = [...view.tricks.map((t) => ({ cards: t.cards, winner: t.winner as number | null, points: t.points as number | null })), ...(view.trick.length && view.phase !== 'trickEnd' ? [{ cards: view.trick, winner: null, points: null }] : [])];
  if (view.phase === 'trickEnd' && view.trick.length) rows.push({ cards: view.trick, winner: view.trickWinner, points: null });
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [rows.length, view.trick.length]);
  const name = (s: number) => shortName(meta.players[s]?.name ?? '');
  const pct = (n: number) => `${Math.min(100, (n / view.target) * 100)}%`;
  return (
    <aside className="t-side" aria-label="Déroulé de la partie">
      <div className="ts-head">
        <span className="ts-mode">
          <ModeIcon id={meta.mode} /> {VARIANT_NAME[MODES[meta.mode].variant]} · {MODES[meta.mode].name}
        </span>
        <span className={`ts-kind ${meta.kind}`}>{meta.kind === 'ranked' ? 'Classée · ELO' : meta.kind === 'practice' ? 'Sans ELO' : kindLabel(meta)}</span>
      </div>
      <div className="ts-score">
        {([myTeam, them] as Team[]).map((t) => (
          <div key={t} className={`ts-team${t === myTeam ? ' us' : ''}`}>
            <span className="ts-names">
              <b>{t === myTeam ? 'Nous' : 'Eux'}</b>
              <small>
                {name(t)} &amp; {name(t + 2)}
              </small>
            </span>
            <b className="ts-pts">{view.scores[t]}</b>
            <i style={{ width: pct(view.scores[t]) }} />
          </div>
        ))}
        <div className="ts-target">
          Partie en {view.target} · donne {view.handNumber}
          {view.litigePot > 0 && <span className="pot"> · litige {view.litigePot}</span>}
        </div>
      </div>
      <div className="ts-contract">
        {view.contract ? (
          <>
            Contrat <b>{contractLabel(view.contract.value)}</b> <TrumpIcon trump={view.contract.trump} named />
            {view.contract.coinche > 1 && <em className="coinche-tag">×{view.contract.coinche}</em>}
            <small> · {name(view.contract.seat)}</small>
          </>
        ) : view.trump && view.taker !== null ? (
          <>
            Atout <TrumpIcon trump={view.trump} named /> <small>· pris par {name(view.taker)}</small>
          </>
        ) : (
          <span className="muted">Enchères en cours…</span>
        )}
        {view.phase !== 'bidding1' && view.phase !== 'bidding2' && view.phase !== 'auction' && (
          <span className="ts-tricks">
            Plis {view.tricksWon[myTeam]}–{view.tricksWon[them]}
          </span>
        )}
      </div>
      <HandPoints view={view} myTeam={myTeam} />
      <div className="ts-tabs" role="tablist">
        <span className="on">Plis</span>
      </div>
      <ol className="ts-list" ref={listRef}>
        {rows.length === 0 && <li className="ts-empty">Les plis de la donne s'afficheront ici.</li>}
        {rows.map((r, i) => (
          <li key={i} className={`${r.winner === null ? 'live' : ''}${r.winner !== null && teamOf(r.winner) === myTeam ? ' ours' : ''}`}>
            <span className="n">{i + 1}.</span>
            <span className={`cards${r.cards.length ? '' : ' hidden'}`}>
              {/* Règle : les plis d'avant le dernier ne se regardent plus */}
              {!r.cards.length && <span className="ts-hidden" title="On ne peut regarder que le dernier pli">ramassé</span>}
              {r.cards.map((c) => (
                <span key={c.card} className={`cg${r.winner === c.seat ? ' win' : ''}`} title={`${name(c.seat)} : ${cardName(c.card)}`}>
                  <b>{RANK_LABEL[rankOf(c.card)]}</b>
                  <SuitIcon suit={suitOf(c.card)} />
                </span>
              ))}
            </span>
            <span className="w">{r.winner !== null ? name(r.winner) : '…'}</span>
            <b className="p">{r.points !== null ? r.points : ''}</b>
          </li>
        ))}
      </ol>
      {view.history.length > 0 && (
        <div className="ts-hist">
          <h4>Donnes</h4>
          <ul>
            {view.history
              .slice(-6)
              .reverse()
              .map((h) => (
                <li key={h.handNumber}>
                  <span className="n">#{h.handNumber}</span>
                  <span className="c">
                    {h.allPassed ? (
                      'Tous passent'
                    ) : (
                      <>
                        {h.contract ? contractLabel(h.contract.value) : ''} <TrumpIcon trump={h.trump!} /> {name(h.taker!)}
                      </>
                    )}
                  </span>
                  <b className="up">{h.scored[myTeam]}</b>
                  <b className="down">{h.scored[them]}</b>
                </li>
              ))}
          </ul>
        </div>
      )}
    </aside>
  );
}

export function ModeIcon({ id }: { id: import('@belote/engine').ModeId }) {
  // Une, deux ou trois piles de jetons : la longueur de la partie
  const n = MODES[id].length;
  return (
    <svg className={`mode-ic len${n}`} viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      {Array.from({ length: n }, (_, k) => (
        <g key={k} transform={`translate(0 ${-k * 5})`}>
          <ellipse cx="12" cy="18" rx="8" ry="3.2" fill="currentColor" />
          <ellipse cx="12" cy="16.6" rx="8" ry="3.2" fill="currentColor" opacity=".55" />
        </g>
      ))}
    </svg>
  );
}

/** Points de cartes déjà gagnés par chaque équipe dans la donne en cours (dix de der compris). */
export function handPoints(view: PlayerView): [number, number] {
  const pts: [number, number] = [0, 0];
  for (const t of view.tricks) pts[teamOf(t.winner)] += t.points;
  if (view.phase === 'trickEnd' && view.trickWinner !== null && view.trick.length === 4) {
    let p = view.trick.reduce((s, c) => s + cardPoints(c.card, view.trump), 0);
    if (view.tricks.length === 7) p += 10;
    pts[teamOf(view.trickWinner)] += p;
  }
  return pts;
}

/** Objectif du preneur : la valeur du contrat en coinche, plus de la moitié (82) en belote. */
function takerGoal(view: PlayerView): number | null {
  if (view.contract) return view.contract.value >= 250 ? null : view.contract.value;
  return view.taker !== null ? 82 : null;
}

function HandPoints({ view, myTeam, compact }: { view: PlayerView; myTeam: Team; compact?: boolean }) {
  const inPlay = view.phase === 'playing' || view.phase === 'trickEnd';
  if (!inPlay || view.taker === null) return null;
  const pts = handPoints(view);
  const them = (1 - myTeam) as Team;
  const takerTeam = teamOf(view.taker) as Team;
  const goal = takerGoal(view);
  const got = pts[takerTeam];
  const weTake = takerTeam === myTeam;
  // 162 points par donne (152 de cartes + 10 de der) : ce qui n'est pas encore ramassé
  const left = Math.max(0, 162 - pts[0] - pts[1]);
  const missing = goal !== null ? Math.max(0, goal - got) : null;
  return (
    <div className={`hand-pts${compact ? ' compact' : ''}`} aria-label="Points de la donne en cours">
      {!compact && <span className="hp-k">Cette donne</span>}
      <div className="hp-blocks">
        <span className="hp-b us">
          <small>Nous</small>
          <b>{pts[myTeam]}</b>
        </span>
        <span className="hp-b them">
          <small>Eux</small>
          <b>{pts[them]}</b>
        </span>
        {missing !== null &&
          (missing > 0 ? (
            <span className={`hp-b need ${weTake ? 'us' : 'them'}`} title={`Contrat : ${goal}`}>
              <small>{weTake ? 'Il nous manque' : 'Il leur manque'}</small>
              <b>{missing}</b>
            </span>
          ) : (
            <span className={`hp-b done ${weTake ? 'us' : 'them'}`}>
              <small>Contrat</small>
              <b>fait ✓</b>
            </span>
          ))}
        {!compact && (
          <span className="hp-b left">
            <small>Reste en jeu</small>
            <b>{left}</b>
          </span>
        )}
      </div>
      {goal !== null && !compact && (
        <span className="hp-goal">
          <span className={`hp-bar ${weTake ? 'us' : 'them'}`}>
            <i style={{ width: `${Math.min(100, (got / goal) * 100)}%` }} />
          </span>
          {weTake ? 'Nous' : 'Eux'} {got} / {goal}
        </span>
      )}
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
  const bubbleTrump: Trump | null = call ? null : bidding && lastBid?.take ? lastBid.suit! : auction && lastAuction?.kind === 'bid' ? lastAuction.trump! : null;
  const bubble = call ?? (bidding && lastBid ? (lastBid.take ? 'Prend' : 'Passe') : auction && lastAuction ? auctionWord(lastAuction) : null);
  const bubbleTake = bidding ? !!lastBid?.take : auction && !!lastAuction && lastAuction.kind !== 'pass';
  const isTaker = view.taker === seat;
  // Qui jouera la première carte de la donne : visible dès la distribution, jusqu'à la première carte posée
  const leadsFirst =
    !dealing && view.leader === seat && view.tricks.length === 0 && view.trick.length === 0 && (bidding || auction || view.phase === 'playing');
  const tier = player.rating !== null ? tierFor(player.rating) : null;
  return (
    <div className={`seat ${pos}${active ? ' active' : ''}${!player.connected ? ' away' : ''}`}>
      <div className="avatar-wrap">
        <div className={`avatar${player.avatar ? ' char' : ''}`} style={player.avatar ? undefined : { background: avatarColor(player.name) }}>
          {player.avatar && charById(player.avatar) ? (
            <CharacterAvatar c={charById(player.avatar)!} size="100%" round={false} />
          ) : player.isBot ? (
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
        <span className="name">
          {shortName(player.name)}
          {player.rating !== null && (
            <span className="elo" title="Cote ELO (Glicko-2)">
              <span className="tier-dot" style={{ background: tier!.color }} />({player.rating}
              {player.rd !== null && player.rd > 110 ? '?' : ''})
            </span>
          )}
        </span>
        <span className="sub">
          {seat === meta.mySeat ? '' : teamOf(seat) === teamOf(meta.mySeat ?? 0) ? (player.isBot ? 'IA · partenaire' : 'Partenaire') : player.isBot ? 'IA · adversaire' : 'Adversaire'}
          {!player.connected && <span className="off"> · absent</span>}
        </span>
        {leadsFirst && (
          <span className="lead-chip" title="Jouera la première carte de la donne">
            <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
              <path d="M3 1.5l7 4.5-7 4.5z" fill="currentColor" />
            </svg>
            {seat === meta.mySeat ? 'Tu commences' : 'Commence'}
          </span>
        )}
      </div>
      <Clock active={active} deadline={meta.turnDeadline} total={meta.turnSeconds * 1000} offset={offset} practice={meta.kind === 'practice'} />
      {isTaker && view.trump && (
        <span className={`taker-chip${isSuit(view.trump) ? '' : ' txt'}`} title="Preneur">
          <TrumpIcon trump={view.trump} />
        </span>
      )}
      {pos !== 'bottom' && <SeatDeclarations view={view} seat={seat} myTeam={teamOf(meta.mySeat ?? 0) as Team} />}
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
            key={`${bubble}-${bubbleTrump}`}
            className={`bubble${call ? ' call' : ''}${bubbleTake ? ' take' : ''}${lastAuction && auction && lastAuction.kind !== 'bid' && lastAuction.kind !== 'pass' ? ' coinche' : ''}`}
            initial={{ scale: 0.4, opacity: 0, y: 6 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.6, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 520, damping: 26 }}
          >
            {bubble}
            {bubbleTrump && (
              <>
                {' '}
                <TrumpIcon trump={bubbleTrump} named />
              </>
            )}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}


function auctionWord(b: AuctionBid): string {
  if (b.kind === 'pass') return 'Passe';
  if (b.kind === 'coinche') return 'Coinche !';
  if (b.kind === 'surcoinche') return 'Surcoinche !';
  return contractLabel(b.value!);
}

function avatarColor(name: string) {
  const palette = ['#e07a5f', '#3d85c6', '#9c6ade', '#e0a400', '#2a9d8f', '#d1495b', '#6c8ead', '#c06c84'];
  return palette[hash(name) % palette.length];
}

function remaining(deadline: number, offset: number) {
  return Math.max(0, deadline - (Date.now() + offset));
}

/** Pendule : case blanche quand c'est à ce joueur, rouge sous 5 secondes. */
function Clock({ active, deadline, total, offset, practice }: { active: boolean; deadline: number | null; total: number; offset: number; practice: boolean }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active || !deadline) return;
    const t = setInterval(() => tick((x) => x + 1), 200);
    return () => clearInterval(t);
  }, [active, deadline]);
  if (practice || !deadline) {
    return (
      <span className={`clock${active ? ' on' : ''} untimed`} aria-hidden={!active}>
        {active ? (
          <span className="think" aria-label="Réfléchit">
            <i />
            <i />
            <i />
          </span>
        ) : (
          <span className="idle">–</span>
        )}
      </span>
    );
  }
  const ms = active ? remaining(deadline, offset) : total;
  const secs = Math.ceil(ms / 1000);
  const low = active && secs <= 5;
  return (
    <span className={`clock${active ? ' on' : ''}${low ? ' low' : ''}`} role="timer" aria-label={`${secs} secondes`}>
      <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <path d="M8 4.5V8l2.4 1.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
      {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
    </span>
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
  view, premove, onCard, cw, w, h, visible, myTurn: turn,
}: { view: PlayerView; premove: Card | null; onCard: (c: Card) => void; cw: number; w: number; h: number; visible: Set<Card> | null; myTurn: boolean }) {
  // Pendant la distribution, on n'étale que les cartes arrivées : l'éventail grandit depuis le centre.
  const shown = visible ? view.hand.filter((c) => visible.has(c)) : view.hand;
  const n = shown.length;
  const total = view.hand.length;
  const myTurn = turn && view.phase === 'playing';
  const trump = isSuit(view.trump) ? view.trump : null;
  const step = Math.min(cw * 0.8, (Math.min(w, 900) - 28 - cw) / Math.max(1, total - 1));
  const dealtKey = useRef(view.handNumber);
  const dealing = dealtKey.current !== view.handNumber;
  useEffect(() => {
    dealtKey.current = view.handNumber;
  });
  return (
    <div className="hand" style={{ width: n ? cw + step * (n - 1) : 0 }}>
      {shown.map((c, i) => {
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
            initial={{ x: (mid - i) * step * 0.85, y: -h * 0.16, opacity: 0, rotate: -off * 3, scale: 0.72 }}
            animate={{ x: 0, y: lifted ? -cw * 0.32 : Math.abs(off) ** 2 * 1.6, rotate: off * 2.4, opacity: 1, scale: 1 }}
            whileHover={myTurn && legal ? { y: -cw * 0.22 } : undefined}
            whileTap={{ scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 260, damping: 28, mass: 0.9, delay: dealing && !visible ? i * 0.045 : 0, opacity: { duration: 0.22 } }}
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

/**
 * Un pli posé en losange, comme sur la table : chaque carte du côté du joueur qui l'a jouée
 * (moi en bas, partenaire en haut, adversaires à gauche et à droite). La gagnante est encadrée d'or.
 */
function TrickDiamond({
  trick, rel, cw, label,
}: { trick: { cards: { seat: number; card: Card }[]; winner: number } | null; rel: (s: number) => number; cw: number; label?: (seat: number) => string }) {
  const ch = Math.round(cw * 1.42);
  const lh = label ? 16 : 0;
  const ih = ch + lh;
  // En croix, sans chevauchement : chaque index de coin reste lisible.
  const gap = Math.max(2, Math.round(cw * 0.06));
  const W = cw * 3 + gap * 2;
  const H = ih * 2 + gap;
  const pos = [
    { left: (W - cw) / 2, top: H - ih }, // moi
    { left: W - cw, top: (H - ih) / 2 }, // à droite
    { left: (W - cw) / 2, top: 0 }, // en face
    { left: 0, top: (H - ih) / 2 }, // à gauche
  ];
  return (
    <span className={`trick-diamond${label ? ' labelled' : ''}`} style={{ width: W, height: H, ['--cw' as string]: `${cw}px` }} aria-hidden={label ? undefined : true}>
      {trick?.cards.map((c, i) => (
        <span
          key={c.card}
          className={`td-card${c.seat === trick!.winner ? ' win' : ''}`}
          style={{ ...pos[rel(c.seat)], width: cw, zIndex: c.seat === trick!.winner ? 9 : i + 1 }}
        >
          <span className="td-face" style={{ height: ch }}>
            <CardFace card={c.card} />
          </span>
          {label && <span className="td-name">{label(c.seat)}</span>}
        </span>
      ))}
    </span>
  );
}

/**
 * Annonce d'un joueur, collée à son siège pour toute la donne : « Tierce » (en attente de la fin du
 * premier pli), puis « Tierce au roi +20 » avec ses cartes si elle compte, ou barrée si elle est battue.
 */
function SeatDeclarations({ view, seat, myTeam }: { view: PlayerView; seat: number; myTeam: Team }) {
  const decls = (view.declarations ?? []).filter((d) => d.seat === seat);
  if (!decls.length || view.phase === 'handEnd' || view.phase === 'gameOver') return null;
  const decided = view.declTeam !== null;
  const counts = decided && view.declTeam === teamOf(seat);
  const total = decls.reduce((t, d) => t + d.value, 0);
  const team = teamOf(seat) === myTeam ? 'us' : 'them';
  return (
    <motion.div
      className={`decl-chip ${team}${!decided ? ' pending' : counts ? ' counts' : ' lost'}`}
      initial={{ scale: 0.5, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 420, damping: 22 }}
      title={decided ? (counts ? 'Annonce qui compte' : 'Annonce battue : elle ne compte pas') : "Annonce : les cartes se montrent à la fin du premier pli"}
    >
      <span className="dch-name">
        {groupNames(decls).join(' + ')}
        {counts && <b> +{total}</b>}
      </span>
      {counts && decls.some((d) => d.cards.length > 0) && (
        <span className="dch-cards" aria-hidden="true">
          {decls.flatMap((d) => d.cards).map((c) => (
            <CardTile key={c} card={c} />
          ))}
        </span>
      )}
    </motion.div>
  );
}

function DeclareChoice({
  decls, on, set, nudge, myTurn,
}: { decls: import('@belote/engine').Declaration[]; on: boolean | null; set: (v: boolean) => void; nudge: number; myTurn: boolean }) {
  const total = decls.reduce((t, d) => t + d.value, 0);
  return (
    <motion.div
      className={`declare-choice${on === null ? ' pending' : ''}${on === null && myTurn ? ' urgent' : ''}`}
      initial={{ y: 16, opacity: 0 }}
      animate={nudge ? { y: 0, opacity: 1, x: [0, -10, 10, -6, 6, 0] } : { y: 0, opacity: 1 }}
      exit={{ y: 10, opacity: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 32, x: { duration: 0.4 } }}
      key={nudge}
      role="group"
      aria-label={`Tes annonces : ${decls.map(declarationName).join(', ')}, ${total} points`}
    >
      <div className="dc-what">
        {decls.map((d) => (
          <div className="dc-decl" key={`${d.kind}-${d.top}-${d.suit}`}>
            <span className="dc-cards" aria-hidden="true">
              {d.cards.map((c) => (
                <CardTile key={c} card={c} />
              ))}
            </span>
            <span className="dc-name">
              {declarationName(d)} <b>+{d.value}</b>
            </span>
          </div>
        ))}
      </div>
      <div className="dc-btns" role="radiogroup" aria-label="Annoncer ?">
        <button role="radio" aria-checked={on === true} className={`dc-yes${on === true ? ' on' : ''}`} onClick={() => set(true)}>
          Annoncer
        </button>
        <button role="radio" aria-checked={on === false} className={`dc-no${on === false ? ' on' : ''}`} onClick={() => set(false)}>
          Non
        </button>
      </div>
    </motion.div>
  );
}

function BidPanel({ view, onBid }: { view: PlayerView; onBid: (take: boolean, suit?: Suit) => void }) {
  const o = view.bidOptions!;
  return (
    <motion.div className="bidpanel" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 30 }}>
      {o.round === 1 ? (
        <button className="btn gold big" onClick={() => onBid(true)}>
          Prendre à <SuitIcon suit={o.suits[0]!} named />
        </button>
      ) : (
        <div className="suit-choices">
          {o.suits.map((s) => (
            <button key={s} className={`btn suitbtn named s-${s}`} onClick={() => onBid(true, s)} aria-label={`Prendre à ${SUIT_NAME[s]}`}>
              <SuitIcon suit={s} named />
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

function AuctionPanel({ view, meta, me, act }: { view: PlayerView; meta: RoomMeta; me: number; act: (a: import('@belote/engine').Action) => void }) {
  const o = view.auctionOptions!;
  const [idx, setIdx] = useState(0);
  const value = o.values[Math.min(idx, o.values.length - 1)];
  const c = view.contract;
  const name = (s: number) => (s === me ? 'Toi' : shortName(meta.players[s]?.name ?? ''));
  const role = (s: number) => (s === me ? '' : teamOf(s) === teamOf(me) ? 'partenaire' : 'adversaire');
  return (
    <motion.div
      className="bidpanel auction"
      initial={{ y: 30, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
    >
      {/* Une seule ligne : qui a fait la dernière enchère, et laquelle */}
      <div className={`auction-last${c ? (teamOf(c.seat) === teamOf(me) ? ' ours' : ' theirs') : ''}`}>
        {c ? (
          <>
            <span className="al-who">
              {name(c.seat)}
              {role(c.seat) && <em>{role(c.seat)}</em>}
            </span>
            <b>{contractLabel(c.value)}</b>
            <TrumpIcon trump={c.trump} named />
            {c.coinche > 1 && <em className="coinche-tag">{c.coinche === 2 ? 'coinché' : 'surcoinché'}</em>}
          </>
        ) : (
          <span className="al-none">Personne n'a encore parlé</span>
        )}
      </div>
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
                  className={`btn suitbtn named${isSuit(t) ? ` s-${t}` : ' txt'}`}
                  onClick={() => act({ type: 'contract', value, trump: t })}
                  aria-label={`Annoncer ${contractLabel(value)} ${TRUMP_NAME[t]}`}
                  title={`${contractLabel(value)} ${TRUMP_NAME[t]}`}
                >
                  {isSuit(t) ? <SuitIcon suit={t} named /> : <span className="ta">{t}<small>{t === 'TA' ? 'Tout atout' : 'Sans atout'}</small></span>}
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
          </div>
        ) : (
          <p className="note">{meta.kind === 'practice' ? "Entraînement contre l'IA : pas d'ELO en jeu. La cote ne bouge qu'en multijoueur classé." : meta.kind === 'ranked' ? '' : 'Partie non classée : pas d’ELO en jeu'}</p>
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
