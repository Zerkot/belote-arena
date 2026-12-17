// Animation de distribution : les paquets (3-2-3, 3-3-2…) partent du donneur vers chaque joueur.
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Card, DEAL_TIMING, PlayerView } from '@belote/engine';
import { CardBack } from './Card';
import { playCardSound } from '../sound';

export interface DealAnim {
  /** Animation en cours. */
  active: boolean;
  /** Nombre de cartes déjà arrivées par joueur (absolu). */
  counts: number[];
  /** Cartes de ma main déjà arrivées (null = toutes). */
  myVisible: Set<Card> | null;
  /** Paquets en vol (plusieurs à la fois : chaque paquet part avant que le précédent soit arrivé). */
  flying: Flight[];
  /** Cartes encore sur le tas du donneur. */
  left: number;
  /** Index du paquet en cours (pour l'étiquette 3 · 2 · 3). */
  packetIndex: number;
  /** Tour de distribution en cours (0, 1, 2). */
  round: number;
}

export interface Flight {
  key: string;
  from: number;
  to: number;
  n: number;
}

/** Durée de vol d'un paquet : plus longue que l'intervalle entre deux paquets, les vols se chevauchent. */
export const FLIGHT_MS = Math.round(DEAL_TIMING.packet * 1.9);
/** Moment (fraction du vol) où le paquet se pose et où les cartes apparaissent chez le joueur. */
const LAND = 0.84;

/** Une donne est « fraîche » tant que personne n'a encore parlé / joué. */
function isFresh(v: PlayerView) {
  if (v.deal.kind === 'initial') return v.bids.length === 0 && v.auction.length === 0 && (v.phase === 'bidding1' || v.phase === 'auction');
  return v.phase === 'playing' && v.tricks.length === 0 && v.trick.length === 0;
}

export function useDealAnimation(view: PlayerView): DealAnim {
  const me = view.seat ?? 0;
  const idle: DealAnim = { active: false, counts: view.handCounts, myVisible: null, flying: [], left: 0, packetIndex: -1, round: -1 };
  const [anim, setAnim] = useState<DealAnim>(idle);
  const seenSeq = useRef<number | null>(null);
  const prevHand = useRef<Card[]>(view.hand);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const seq = view.deal.seq;
    if (seenSeq.current === seq) {
      prevHand.current = view.hand;
      return;
    }
    const first = seenSeq.current === null;
    seenSeq.current = seq;
    const before = prevHand.current;
    prevHand.current = view.hand;
    // À l'ouverture d'une table déjà commencée, pas d'animation
    if ((first && !isFresh(view)) || !view.deal.packets.length || !isFresh(view)) return;

    const complement = view.deal.kind === 'complement';
    const packets = view.deal.packets.map((p) => ({
      ...p,
      // Le preneur reçoit aussi la retourne avec son complément
      n: p.n + (complement && p.seat === view.taker ? 1 : 0),
    }));
    const counts = complement ? view.handCounts.map((c, s) => c - packets.find((p) => p.seat === s)!.n) : [0, 0, 0, 0];
    const old = complement ? new Set(view.hand.filter((c) => before.includes(c))) : new Set<Card>();
    const fresh = view.hand.filter((c) => !old.has(c));
    let mine = 0;
    const visible = () => new Set<Card>([...old, ...fresh.slice(0, mine)]);
    const perRound = 4;
    timers.current.forEach(clearTimeout);
    timers.current = [];
    let left = packets.reduce((t, p) => t + p.n, 0);
    setAnim({ active: true, counts: counts.slice(), myVisible: visible(), flying: [], left, packetIndex: -1, round: 0 });
    packets.forEach((p, i) => {
      const t = DEAL_TIMING.start + i * DEAL_TIMING.packet;
      const key = `${seq}-${i}`;
      timers.current.push(
        setTimeout(() => {
          left -= p.n;
          const f: Flight = { key, from: view.dealer, to: p.seat, n: p.n };
          setAnim((a) => ({ ...a, flying: [...a.flying, f], left, packetIndex: i, round: Math.floor(i / perRound) }));
        }, t),
        // Le paquet « se pose » : les cartes apparaissent chez le joueur pendant que le paquet s'efface
        setTimeout(() => {
          counts[p.seat]! += p.n;
          if (p.seat === me) mine += p.n;
          playCardSound();
          setAnim((a) => ({ ...a, counts: counts.slice(), myVisible: visible() }));
        }, t + FLIGHT_MS * LAND),
        setTimeout(() => setAnim((a) => ({ ...a, flying: a.flying.filter((x) => x.key !== key) })), t + FLIGHT_MS),
      );
    });
    timers.current.push(
      setTimeout(
        () => setAnim({ ...idle, counts: view.handCounts }),
        DEAL_TIMING.start + (packets.length - 1) * DEAL_TIMING.packet + FLIGHT_MS + Math.max(0, DEAL_TIMING.end - (FLIGHT_MS - DEAL_TIMING.packet)) * 0.6,
      ),
    );
  }, [view.deal.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  if (!anim.active) return { ...idle, counts: view.handCounts };
  return anim;
}

/** Positions des sièges par rapport au centre de la table (0 = moi, en bas). */
export function seatPoint(rel: number, w: number, h: number) {
  return [
    { x: 0, y: h * 0.5 },
    { x: w * 0.42, y: -h * 0.02 },
    { x: 0, y: -h * 0.4 },
    { x: -w * 0.42, y: -h * 0.02 },
  ][rel]!;
}

export function DealLayer({ anim, view, rel, w, h, cw }: { anim: DealAnim; view: PlayerView; rel: (s: number) => number; w: number; h: number; cw: number }) {
  if (!anim.active) return null;
  const dealer = seatPoint(rel(view.dealer), w, h);
  const pile = { x: dealer.x * 0.5, y: dealer.y * 0.5 };
  const pattern = view.deal.kind === 'complement' ? null : view.deal.pattern;
  const bw = cw * 0.62;
  const bh = bw * 1.42;
  const layers = Math.max(1, Math.min(5, Math.ceil(anim.left / 6)));
  return (
    <>
      {anim.left > 0 && (
        <div className="deal-pile" style={{ left: pile.x - bw / 2, top: pile.y - bh / 2, width: bw, height: bh }} aria-hidden="true">
          {Array.from({ length: layers }, (_, i) => (
            <span key={i} style={{ transform: `translate(${-i * 1.2}px, ${-i * 1.2}px)` }}>
              <CardBack small />
            </span>
          ))}
        </div>
      )}
      {anim.flying.map((f) => {
        const r = rel(f.to);
        const to = seatPoint(r, w, h);
        // Mon paquet descend vers ma main ; ceux des autres vont jusqu'à leur place
        const k = r === 0 ? 0.7 : 0.86;
        const end = { x: to.x * k, y: to.y * k };
        const turn = (r % 2 ? 90 : 0) + ((f.n % 2) * 2 - 1) * 6;
        const d = FLIGHT_MS / 1000;
        // Un seul segment par propriété (pas d'étape au milieu, donc pas d'à-coup) ;
        // x et y n'ont pas la même courbe, ce qui donne une trajectoire en arc.
        return (
          <motion.div
            key={f.key}
            className="deal-packet"
            style={{ left: -bw / 2, top: -bh / 2, width: bw, height: bh }}
            initial={{ x: pile.x, y: pile.y, rotate: 0, scale: 1, opacity: 1 }}
            animate={{ x: end.x, y: end.y, rotate: turn, scale: r === 0 ? 1.04 : 0.8, opacity: [1, 1, 0] }}
            transition={{
              x: { duration: d, ease: [0.22, 0.75, 0.3, 1] },
              y: { duration: d, ease: [0.38, 0.4, 0.25, 1] },
              rotate: { duration: d, ease: [0.3, 0.6, 0.3, 1] },
              scale: { duration: d, ease: 'easeInOut' },
              opacity: { duration: d, times: [0, LAND, 1], ease: 'linear' },
            }}
            aria-hidden="true"
          >
            {Array.from({ length: f.n }, (_, i) => (
              <span key={i} style={{ transform: `translate(${(i - (f.n - 1) / 2) * 6}px, ${-i * 1.2}px) rotate(${(i - (f.n - 1) / 2) * 5}deg)` }}>
                <CardBack small />
              </span>
            ))}
          </motion.div>
        );
      })}
      <div className="deal-label" style={{ top: pile.y + bh / 2 + 10 }}>
        <span>Distribution</span>
        {pattern ? (
          <b>
            {pattern.map((n, i) => (
              <i key={i} className={i === anim.round ? 'on' : i < anim.round ? 'done' : ''}>
                {n}
              </i>
            ))}
          </b>
        ) : (
          <b className="txt">complément</b>
        )}
      </div>
    </>
  );
}
