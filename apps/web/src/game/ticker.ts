// Fil des événements de la table : « Marcel annonce 90 ♠ », « Pli pour Josette (+24) »…
import { useEffect, useRef, useState } from 'react';
import { PlayerView, RoomMeta, TRUMP_SHORT, cardPoints, contractLabel, declarationName, teamOf } from '@belote/engine';

const who = (meta: RoomMeta, seat: number) => (seat === meta.mySeat ? 'Tu' : (meta.players[seat]?.name ?? '').replace(' (IA)', ''));

export function useTicker(view: PlayerView, meta: RoomMeta): { key: string; text: string } {
  const [t, setT] = useState({ key: 'start', text: '' });
  const prev = useRef<PlayerView | null>(null);
  useEffect(() => {
    const p = prev.current;
    prev.current = view;
    const me = meta.mySeat ?? 0;
    const verb = (seat: number, mine: string, other: string) => (seat === me ? mine : other);
    let text: string | null = null;
    if (!p || p.handNumber !== view.handNumber) {
      text = `Donne ${view.handNumber} · ${who(meta, view.dealer)} ${verb(view.dealer, 'distribues', 'distribue')}`;
    } else if (view.phase === 'playing' && p.phase !== 'playing' && p.phase !== 'trickEnd') {
      text = `${who(meta, view.leader)} ${verb(view.leader, 'entames', 'entame')}`;
    } else if (view.auction.length > p.auction.length) {
      const b = view.auction[view.auction.length - 1]!;
      const n = who(meta, b.seat);
      if (b.kind === 'pass') text = `${n} ${verb(b.seat, 'passes', 'passe')}`;
      else if (b.kind === 'coinche') text = `${n} ${verb(b.seat, 'coinches', 'coinche')} ! Contrat ×2`;
      else if (b.kind === 'surcoinche') text = `${n} ${verb(b.seat, 'surcoinches', 'surcoinche')} ! Contrat ×4`;
      else text = `${n} ${verb(b.seat, 'annonces', 'annonce')} ${contractLabel(b.value!)} ${TRUMP_SHORT[b.trump!]}`;
    } else if (view.bids.length > p.bids.length) {
      const b = view.bids[view.bids.length - 1]!;
      const n = who(meta, b.seat);
      text = b.take ? `${n} ${verb(b.seat, 'prends', 'prend')} à ${TRUMP_SHORT[b.suit!]}` : `${n} ${verb(b.seat, 'passes', 'passe')}`;
    } else if (view.declTeam !== null && p.declTeam === null) {
      const mine = view.declarations.filter((d) => teamOf(d.seat) === view.declTeam);
      const total = mine.reduce((s, d) => s + d.value, 0);
      text = `Annonces pour ${view.declTeam === teamOf(me) ? 'nous' : 'eux'} : ${mine.map(declarationName).join(', ')} (+${total})`;
    } else if (view.trickWinner !== null && p.trickWinner === null) {
      let pts = view.trick.reduce((s, c) => s + cardPoints(c.card, view.trump), 0);
      if (view.tricks.length === 7) pts += 10;
      text = `Pli pour ${who(meta, view.trickWinner).replace(/^Tu$/, 'toi')} (+${pts})`;
    }
    if (text) setT({ key: `${view.handNumber}-${view.auction.length}-${view.bids.length}-${view.tricks.length}-${view.trick.length}-${view.declTeam}`, text });
  });
  return t;
}
