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
  /** Paquet en vol. */
  flying: { key: string; from: number; to: number; n: number } | null;
  /** Index du paquet en cours (pour l'étiquette 3 · 2 · 3). */
  packetIndex: number;
  /** Tour de distribution en cours (0, 1, 2). */
  round: number;
}

/** Une donne est « fraîche » tant que personne n'a encore parlé / joué. */
function isFresh(v: PlayerView) {
  if (v.deal.kind === 'initial') return v.bids.length === 0 && v.auction.length === 0 && (v.phase === 'bidding1' || v.phase === 'auction');
  return v.phase === 'playing' && v.tricks.length === 0 && v.trick.length === 0;
}

export function useDealAnimation(view: PlayerView): DealAnim {
  const me = view.seat ?? 0;
  const idle: DealAnim = { active: false, counts: view.handCounts, myVisible: null, flying: null, packetIndex: -1, round: -1 };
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
    setAnim({ active: true, counts: counts.slice(), myVisible: visible(), flying: null, packetIndex: -1, round: 0 });
    packets.forEach((p, i) => {
      const t = DEAL_TIMING.start + i * DEAL_TIMING.packet;
      timers.current.push(
        setTimeout(() => {
          setAnim((a) => ({ ...a, flying: { key: `${seq}-${i}`, from: view.dealer, to: p.seat, n: p.n }, packetIndex: i, round: Math.floor(i / perRound) }));
        }, t),
        setTimeout(() => {
          counts[p.seat]! += p.n;
          if (p.seat === me) mine += p.n;
          playCardSound();
          setAnim((a) => ({ ...a, counts: counts.slice(), myVisible: visible(), flying: null }));
        }, t + DEAL_TIMING.packet * 0.85),
      );
    });
    timers.current.push(
      setTimeout(() => setAnim({ ...idle, counts: view.handCounts }), DEAL_TIMING.start + packets.length * DEAL_TIMING.packet + DEAL_TIMING.end * 0.6),
    );
  }, [view.deal.seq]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  if (!anim.active) return { ...idle, counts: view.handCounts };
  return anim;
}

/** Positions des sièges par rapport au centre de la table (0 = moi, en bas). */
export function seatPoint(rel: number, w: number, h: number) {
  return [
    { x: 0, y: h * 0.4 },
    { x: w * 0.42, y: -h * 0.02 },
    { x: 0, y: -h * 0.36 },
    { x: -w * 0.42, y: -h * 0.02 },
  ][rel]!;
}

export function DealLayer({ anim, view, rel, w, h, cw }: { anim: DealAnim; view: PlayerView; rel: (s: number) => number; w: number; h: number; cw: number }) {
  if (!anim.active) return null;
  const dealer = seatPoint(rel(view.dealer), w, h);
  const pile = { x: dealer.x * 0.55, y: dealer.y * 0.55 };
  const pattern = view.deal.kind === 'complement' ? null : view.deal.pattern;
  const bw = cw * 0.62;
  const bh = bw * 1.42;
  const f = anim.flying;
  const to = f ? seatPoint(rel(f.to), w, h) : null;
  return (
    <>
      <div className="deal-pile" style={{ left: pile.x - bw / 2, top: pile.y - bh / 2, width: bw, height: bh }} aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} style={{ transform: `translate(${-i * 1.5}px, ${-i * 1.5}px)` }}>
            <CardBack small />
          </span>
        ))}
      </div>
      {f && to && (
        <motion.div
          key={f.key}
          className="deal-packet"
          style={{ left: -bw / 2, top: -bh / 2, width: bw, height: bh }}
          initial={{ x: pile.x, y: pile.y, rotate: 0, scale: 0.9 }}
          animate={{ x: to.x * 0.82, y: to.y * 0.82, rotate: (rel(f.to) % 2 ? 90 : 0) + 8, scale: 0.75 }}
          transition={{ duration: (DEAL_TIMING.packet * 0.8) / 1000, ease: [0.3, 0.7, 0.4, 1] }}
          aria-hidden="true"
        >
          {Array.from({ length: f.n }, (_, i) => (
            <span key={i} style={{ transform: `translate(${(i - (f.n - 1) / 2) * 7}px, ${-i * 1.5}px) rotate(${(i - 1) * 6}deg)` }}>
              <CardBack small />
            </span>
          ))}
        </motion.div>
      )}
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
