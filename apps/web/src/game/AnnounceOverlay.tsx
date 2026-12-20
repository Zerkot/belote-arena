// Annonces en plein écran : « Josette annonce : CINQUANTE », puis à la fin du premier pli
// « Pour nous +20 » avec les cartes montrées. Le moins de texte possible.
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ANNOUNCE_TIMING, Card, Declaration, PlayerView, RoomMeta, Team, declarationName, teamOf } from '@belote/engine';
import { CardFace } from './Card';
import { playBeloteSound } from '../sound';

type Shown =
  | { id: string; type: 'declare'; seat: number; decls: Declaration[] }
  | { id: string; type: 'reveal'; team: Team; decls: Declaration[]; losers: Declaration[] };

const name = (meta: RoomMeta, seat: number) => (seat === meta.mySeat ? 'Tu' : (meta.players[seat]?.name ?? '').replace(' (IA)', ''));

/** « Tierce, Tierce » devient « 2 tierces » ; les noms différents restent séparés. */
export function groupNames(decls: Declaration[]): string[] {
  const count = new Map<string, number>();
  for (const d of decls) count.set(declarationName(d), (count.get(declarationName(d)) ?? 0) + 1);
  return [...count].map(([n, k]) => (k > 1 ? `${k} ${n.split(' ')[0]!.toLowerCase()}s${n.includes(' ') ? ' ' + n.split(' ').slice(1).join(' ') : ''}` : n));
}

export function AnnounceOverlay({ view, meta }: { view: PlayerView; meta: RoomMeta }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const seen = useRef<{ hand: number; seats: Set<number>; revealed: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const decls = view.declarations ?? [];
    const first = seen.current === null || seen.current.hand !== view.handNumber;
    if (first) {
      // À l'arrivée sur une table déjà commencée : on ne rejoue pas les annonces passées
      const mounting = seen.current === null;
      seen.current = { hand: view.handNumber, seats: new Set(mounting ? decls.map((d) => d.seat) : []), revealed: mounting && view.declTeam !== null };
    }
    const s = seen.current!;
    let next: Shown | null = null;
    const newSeat = decls.find((d) => !s.seats.has(d.seat))?.seat;
    if (newSeat !== undefined) {
      s.seats.add(newSeat);
      next = { id: `d-${view.handNumber}-${newSeat}`, type: 'declare', seat: newSeat, decls: decls.filter((d) => d.seat === newSeat) };
    } else if (view.declTeam !== null && !s.revealed) {
      s.revealed = true;
      next = {
        id: `r-${view.handNumber}`,
        type: 'reveal',
        team: view.declTeam,
        decls: decls.filter((d) => teamOf(d.seat) === view.declTeam),
        losers: decls.filter((d) => teamOf(d.seat) !== view.declTeam),
      };
    }
    if (next) {
      setShown(next);
      playBeloteSound();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setShown(null), (next.type === 'declare' ? ANNOUNCE_TIMING.declare : ANNOUNCE_TIMING.reveal) - 150);
    }
  });
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const myTeam = teamOf(meta.mySeat ?? 0);
  return (
    <AnimatePresence>
      {shown && (
        <motion.div
          key={shown.id}
          className={`announce ${shown.type}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={() => setShown(null)}
          role="alert"
        >
          <motion.div
            className={`announce-box ${(shown.type === 'declare' ? teamOf(shown.seat) : shown.team) === myTeam ? 'ours' : 'theirs'}`}
            initial={{ scale: 0.6, y: 30 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 22 }}
          >
            {/* Le strict minimum : qui, et quoi. Pas de phrase à lire en plein jeu. */}
            {shown.type === 'declare' ? (
              <>
                <span className="announce-who">
                  {name(meta, shown.seat) === 'Tu' ? 'Toi' : name(meta, shown.seat)}
                  {shown.seat !== meta.mySeat && <em>{teamOf(shown.seat) === myTeam ? 'partenaire' : 'adversaire'}</em>}
                </span>
                {groupNames(shown.decls).map((n, i) => (
                  <motion.b key={i} className="announce-word" initial={{ scale: 1.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.12 + i * 0.15 }}>
                    {n}
                  </motion.b>
                ))}
              </>
            ) : (
              <>
                <span className="announce-who">{shown.team === myTeam ? 'Pour nous' : 'Pour eux'}</span>
                <b className="announce-word">+{shown.decls.reduce((t, d) => t + d.value, 0)}</b>
                <div className="announce-sets">
                  {shown.decls.map((d, i) => (
                    <div key={i} className="announce-set">
                      <div className="announce-cards">
                        {d.cards.map((c: Card, k) => (
                          <motion.div key={c} className="announce-card" initial={{ y: 40, opacity: 0, rotate: -8 }} animate={{ y: 0, opacity: 1, rotate: (k - (d.cards.length - 1) / 2) * 4 }} transition={{ delay: 0.15 + i * 0.2 + k * 0.07 }}>
                            <CardFace card={c} />
                          </motion.div>
                        ))}
                      </div>
                      <span>
                        {name(meta, d.seat) === 'Tu' ? 'Toi' : name(meta, d.seat)} · {declarationName(d)}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
