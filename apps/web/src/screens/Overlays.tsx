import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { MODES, modeLabel } from '@belote/engine';
import { net } from '../net';
import { useApp } from '../state';
import { Avatar } from './Friends';
import { Dialog } from '../ui/Dialog';

/** Recherche d'adversaires en cours. */
export function QueueOverlay() {
  const q = useApp((s) => s.queue);
  const session = useApp((s) => s.session);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!q) return;
    const t = setInterval(() => tick((x) => x + 1), 500);
    return () => clearInterval(t);
  }, [q]);
  const myRating = q ? session?.ratings.find((r) => r.variant === MODES[q.mode].variant)?.rating ?? 1500 : 1500;
  const secs = q ? Math.floor((Date.now() - q.since) / 1000) : 0;
  return (
    <AnimatePresence>
      {q && (
        <motion.div className="queue" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}>
          <div className="spinner" aria-hidden="true">
            {['♠', '♥', '♣', '♦'].map((s, i) => (
              <span key={s} style={{ animationDelay: `${i * 0.15}s` }} className={i % 2 ? 'red' : ''}>
                {s}
              </span>
            ))}
          </div>
          <div className="q-text">
            <b>
              {q.ranked ? 'Classée' : 'Partie rapide'} · {modeLabel(q.mode)}
            </b>
            <span>
              {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')} ·{' '}
              {q.ranked
                ? `adversaires entre ${Math.round(myRating - q.window)} et ${Math.round(myRating + q.window)}`
                : secs < 6
                  ? 'recherche de joueurs…'
                  : "l'IA complète la table"}{' '}
              · {q.inQueue} en file
            </span>
          </div>
          <button className="btn ghost small" onClick={() => net.leaveQueue()}>
            Annuler
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Salon d'une table privée. */
export function PrivateLobbyDialog() {
  const lobby = useApp((s) => s.lobby);
  const me = useApp((s) => s.session?.user.id);
  const [copied, setCopied] = useState(false);
  if (!lobby) return null;
  const host = lobby.hostUserId === me;
  const ranked = lobby.ranked;
  const filled = lobby.seats.filter(Boolean).length;
  const blocker = !lobby.seats.every(Boolean)
    ? `Il faut 4 joueurs à la table (${filled}/4)`
    : lobby.seats.some((s) => s!.isBot)
      ? 'Retire l’IA : une partie classée se joue à 4 joueurs'
      : lobby.seats.some((s) => s!.isGuest)
        ? 'Tous les joueurs doivent avoir un compte'
        : null;
  const seatBox = (seat: number) => {
    const s = lobby.seats[seat];
    return (
      <div key={seat} className={`lobby-seat${s ? ' taken' : ''}`}>
        {s ? (
          <>
            <b>{s.name}</b>
            {s.userId === lobby.hostUserId && <small>hôte</small>}
            {ranked && s.isGuest && <small className="warn">invité</small>}
            {host && s.userId !== me && (
              <button className="link" onClick={() => net.privateKick(seat)}>
                Retirer
              </button>
            )}
          </>
        ) : (
          <>
            <button className="btn ghost small" onClick={() => net.privateSeat(seat)}>
              S'asseoir ici
            </button>
            {host && !ranked && (
              <button className="link" onClick={() => net.privateBot(seat)}>
                + IA
              </button>
            )}
          </>
        )}
      </div>
    );
  };
  return (
    <Dialog title="Table privée" onClose={() => net.leavePrivate()}>
      <p className="muted">Partage ce code à tes amis :</p>
      <div className="code-row">
        <span className="code">{lobby.code}</span>
        <button
          className="btn ghost small"
          onClick={() => {
            navigator.clipboard?.writeText(lobby.code).then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
        >
          {copied ? 'Copié' : 'Copier'}
        </button>
      </div>
      <div className="ranked-switch" role="radiogroup" aria-label="Type de partie">
        <button role="radio" aria-checked={!ranked} className={!ranked ? 'on' : ''} disabled={!host} onClick={() => net.privateRanked(false)}>
          <b>Amicale</b>
          <small>L'ELO ne bouge pas</small>
        </button>
        <button role="radio" aria-checked={ranked} className={ranked ? 'on ranked' : ''} disabled={!host} onClick={() => net.privateRanked(true)}>
          <b>Classée</b>
          <small>L'ELO de chacun compte</small>
        </button>
      </div>
      {!host && <p className="muted small">C'est l'hôte qui choisit.</p>}
      <div className="lobby-teams">
        <div>
          <h4>Équipe A</h4>
          {seatBox(0)}
          {seatBox(2)}
        </div>
        <div>
          <h4>Équipe B</h4>
          {seatBox(1)}
          {seatBox(3)}
        </div>
      </div>
      <p className="muted small">
        {MODES[lobby.mode].description} ·{' '}
        {ranked ? 'partie classée : 4 joueurs inscrits, sans IA. Quitter en cours de partie compte comme une défaite.' : "les places vides seront prises par l'IA."}
      </p>
      {ranked && blocker && <p className="lobby-block">{blocker}</p>}
      <LobbyInvites />
      <div className="row end">
        <button className="btn ghost" onClick={() => net.leavePrivate()}>
          Quitter
        </button>
        {host && (
          <button className="btn gold" disabled={ranked && !!blocker} onClick={() => net.privateStart()}>
            {ranked ? 'Lancer la partie classée' : 'Lancer la partie'}
          </button>
        )}
      </div>
    </Dialog>
  );
}

/** Dans la table privée : inviter ses amis connectés en un clic. */
function LobbyInvites() {
  const friends = useApp((s) => s.friends);
  const lobby = useApp((s) => s.lobby);
  const [sent, setSent] = useState<Set<number>>(new Set());
  if (!friends || !lobby || friends.friends.length === 0) return null;
  const seated = new Set(lobby.seats.map((s) => s?.userId).filter((x): x is number => typeof x === 'number'));
  const list = friends.friends.filter((f) => !seated.has(f.id));
  if (!list.length) return null;
  return (
    <div className="lobby-invites">
      <h4>Inviter un ami</h4>
      <ul className="friend-list compact">
        {list.map((f) => (
          <li key={f.id}>
            <Avatar name={f.username} status={f.status} />
            <span className="name">{f.username}</span>
            <span className="grow" />
            <button
              className="btn small gold"
              disabled={f.status !== 'online' || sent.has(f.id)}
              onClick={() => {
                net.inviteFriend(f.id, lobby.mode);
                setSent((x) => new Set(x).add(f.id));
              }}
            >
              {sent.has(f.id) ? 'Invité' : f.status === 'online' ? 'Inviter' : f.status === 'playing' ? 'En partie' : 'Hors ligne'}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
