import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { FriendEntry, FriendInvite, MODES, ModeId, modeLabel, modesOf, tierFor } from '@belote/engine';
import { getSocket, net } from '../net';
import { DEMO, go, sameSpeedIn, store, useApp } from '../state';
import { VariantSwitch } from '../ui/VariantSwitch';

const STATUS_TEXT = { online: 'En ligne', playing: 'En partie', offline: 'Hors ligne' } as const;

/** Amis : ajouter un joueur par son pseudo, répondre aux demandes, inviter à une partie entre amis. */
export function Friends() {
  const session = useApp((s) => s.session);
  const friends = useApp((s) => s.friends);
  const lobby = useApp((s) => s.lobby);
  const lastMode = useApp((s) => s.lastMode);
  const variant = useApp((s) => s.variant);
  const [picked, setPicked] = useState<ModeId>(lastMode);
  const mode = sameSpeedIn(picked, variant);
  const [name, setName] = useState('');

  useEffect(() => {
    getSocket()?.emit('friends:list');
  }, []);

  if (DEMO) {
    return (
      <main className="page band">
        <div className="page-head">
          <h1>Amis</h1>
        </div>
        <div className="panel">
          <p className="muted">
            Les amis et les parties entre amis passent par le serveur : ils sont disponibles dans la version en ligne de La Capote. Ici, tu peux jouer contre l'IA.
          </p>
        </div>
      </main>
    );
  }
  if (!session || session.user.isGuest) {
    return (
      <main className="page band">
        <div className="page-head">
          <h1>Amis</h1>
        </div>
        <div className="panel">
          <p className="muted">Crée un compte pour ajouter des amis et jouer avec eux.</p>
          <button className="btn gold" onClick={() => store.set({ authOpen: true })}>
            {session ? 'Créer un compte' : 'Se connecter'}
          </button>
        </div>
      </main>
    );
  }

  const inLobby = (id: number) => !!lobby?.seats.some((s) => s?.userId === id);
  const online = friends?.friends.filter((f) => f.status !== 'offline').length ?? 0;

  return (
    <main className="page band friends-page">
      <div className="page-head">
        <h1>Amis</h1>
        <p className="muted">
          {friends ? `${friends.friends.length} ami${friends.friends.length > 1 ? 's' : ''} · ${online} connecté${online > 1 ? 's' : ''}` : 'Chargement…'}
        </p>
      </div>

      <form
        className="panel add-friend"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) net.addFriend(name.trim());
          setName('');
        }}
      >
        <label htmlFor="friend-name">
          <b>Ajouter un ami</b>
          <small>Entre son pseudo exact</small>
        </label>
        <div className="row">
          <input id="friend-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Pseudo" maxLength={24} autoComplete="off" />
          <button className="btn gold" type="submit" disabled={!name.trim()}>
            Envoyer
          </button>
        </div>
      </form>

      {friends && friends.incoming.length > 0 && (
        <section className="panel">
          <h2>Demandes reçues</h2>
          <ul className="friend-list">
            {friends.incoming.map((f) => (
              <li key={f.id}>
                <Avatar name={f.username} />
                <button className="link name" onClick={() => go('profile', f.username)}>
                  {f.username}
                </button>
                <span className="grow" />
                <button className="btn small gold" onClick={() => net.acceptFriend(f.id)}>
                  Accepter
                </button>
                <button className="btn small ghost" onClick={() => net.removeFriend(f.id)}>
                  Refuser
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <div className="panel-head">
          <h2>Partie entre amis</h2>
        </div>
        <p className="muted">Invite tes amis connectés : ils rejoignent ta table privée. Choisis ensuite amicale (l'IA complète les places vides) ou classée : à 4 amis inscrits, l'ELO de chacun compte.</p>
        <div className="row wrap friend-mode">
          <VariantSwitch />
          <div className="seg" role="tablist" aria-label="Nombre de points">
            {modesOf(variant).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setPicked(m)}>
                {MODES[m].name}
              </button>
            ))}
          </div>
          <span className="muted small">{MODES[mode].description}</span>
        </div>
        {!friends || friends.friends.length === 0 ? (
          <p className="muted">Pas encore d'amis. Ajoute-en avec leur pseudo, ou depuis leur profil.</p>
        ) : (
          <ul className="friend-list">
            {friends.friends.map((f) => (
              <FriendRow key={f.id} f={f} invited={inLobby(f.id)} onInvite={() => net.inviteFriend(f.id, lobby?.mode ?? mode)} />
            ))}
          </ul>
        )}
      </section>

      {friends && friends.outgoing.length > 0 && (
        <section className="panel">
          <h2>Demandes envoyées</h2>
          <ul className="friend-list">
            {friends.outgoing.map((f) => (
              <li key={f.id}>
                <Avatar name={f.username} />
                <span className="name">{f.username}</span>
                <span className="muted small">en attente</span>
                <span className="grow" />
                <button className="btn small ghost" onClick={() => net.removeFriend(f.id)}>
                  Annuler
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function FriendRow({ f, invited, onInvite }: { f: FriendEntry; invited: boolean; onInvite: () => void }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <li className={`fr-${f.status}`}>
      <Avatar name={f.username} status={f.status} />
      <span className="fr-who">
        <button className="link name" onClick={() => go('profile', f.username)}>
          {f.username}
        </button>
        <small>
          {f.rating !== null && (
            <>
              <span className="tier-dot" style={{ background: tierFor(f.rating).color }} /> {f.rating} ·{' '}
            </>
          )}
          {STATUS_TEXT[f.status]}
        </small>
      </span>
      <span className="grow" />
      {invited ? (
        <span className="muted small">À ta table</span>
      ) : (
        <button className="btn small gold" disabled={f.status !== 'online'} onClick={onInvite} title={f.status === 'online' ? 'Inviter à ta table' : STATUS_TEXT[f.status]}>
          Inviter
        </button>
      )}
      {confirm ? (
        <>
          <button className="btn small danger" onClick={() => net.removeFriend(f.id)}>
            Retirer
          </button>
          <button className="btn small ghost" onClick={() => setConfirm(false)}>
            Non
          </button>
        </>
      ) : (
        <button className="icon small-icon" onClick={() => setConfirm(true)} aria-label={`Retirer ${f.username} de tes amis`} title="Retirer">
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>
      )}
    </li>
  );
}

export function Avatar({ name, status }: { name: string; status?: FriendEntry['status'] }) {
  const palette = ['#e07a5f', '#3d85c6', '#9c6ade', '#e0a400', '#2a9d8f', '#d1495b', '#6c8ead', '#c06c84'];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return (
    <span className="f-av" style={{ background: palette[Math.abs(h) % palette.length] }} aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
      {status && <i className={`f-dot ${status}`} />}
    </span>
  );
}

/** Invitations reçues : bandeau en bas de l'écran, partout dans l'appli. */
export function InviteBanner() {
  const invites = useApp((s) => s.invites);
  const inGame = useApp((s) => s.screen === 'game');
  const inv: FriendInvite | undefined = invites[invites.length - 1];
  return (
    <AnimatePresence>
      {inv && !inGame && (
        <motion.div key={inv.at} className="invite" role="alertdialog" aria-label="Invitation" initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }}>
          <Avatar name={inv.from} />
          <span className="inv-txt">
            <b>{inv.from}</b> t'invite à jouer
            <small>{modeLabel(inv.mode)} · table entre amis</small>
          </span>
          <button className="btn small gold" onClick={() => net.acceptInvite(inv)}>
            Rejoindre
          </button>
          <button className="btn small ghost" onClick={() => net.declineInvite(inv)}>
            Refuser
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
