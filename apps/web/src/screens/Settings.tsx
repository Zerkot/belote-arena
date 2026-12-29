import { syncMusic } from '../sound';
import type { Card } from '@belote/engine';
import { BACK_COLORS, DECK_STYLES, INK4 } from '../game/cardArt';
import { CardBack, CardFace } from '../game/Card';
import { setPrefs, usePrefs } from '../prefs';
import { Dialog } from '../ui/Dialog';
import { useState } from 'react';
import { api } from '../api';
import { disconnect } from '../net';
import { DEMO, SERVER_URL, saveSession, toast, useApp } from '../state';

const SAMPLE: Card[] = ['KH', 'QS', 'JD', 'AC'];

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const prefs = usePrefs();
  return (
    <Dialog title="Réglages" onClose={onClose} wide>
      <div className="deck-list" role="radiogroup" aria-label="Jeu de cartes">
        {DECK_STYLES.map((d) => (
          <button
            key={d.id}
            role="radio"
            aria-checked={prefs.deck === d.id}
            className={`deck-opt${prefs.deck === d.id ? ' on' : ''}`}
            onClick={() => setPrefs({ deck: d.id })}
          >
            <span className="deck-fan">
              {SAMPLE.map((c) => (
                <span key={c} className="deck-card">
                  <CardFace card={c} deck={d.id} />
                </span>
              ))}
            </span>
            <span className="deck-txt">
              <b>{d.name}</b>
              <small>{d.blurb}</small>
            </span>
          </button>
        ))}
      </div>
      <h4 className="set-h">Musique</h4>
      <div className="seg wide" role="radiogroup" aria-label="Musique d'ambiance">
        <button role="radio" aria-checked={prefs.music} className={prefs.music ? 'on' : ''} onClick={() => (setPrefs({ music: true }), syncMusic())}>
          <span className="sw-t">
            Ambiance casino <small>à table</small>
          </span>
        </button>
        <button role="radio" aria-checked={!prefs.music} className={!prefs.music ? 'on' : ''} onClick={() => (setPrefs({ music: false }), syncMusic())}>
          <span className="sw-t">Sans musique</span>
        </button>
      </div>
      <h4 className="set-h">Couleurs</h4>
      <div className="seg wide" role="radiogroup" aria-label="Couleurs des enseignes">
        <button role="radio" aria-checked={prefs.four} className={prefs.four ? 'on' : ''} onClick={() => setPrefs({ four: true })}>
          <span className="s4">
            <i style={{ color: INK4.S }}>♠</i>
            <i style={{ color: INK4.H }}>♥</i>
            <i style={{ color: INK4.D }}>♦</i>
            <i style={{ color: INK4.C }}>♣</i>
          </span>
          <span className="sw-t">
            4 couleurs <small>recommandé</small>
          </span>
        </button>
        <button role="radio" aria-checked={!prefs.four} className={!prefs.four ? 'on' : ''} onClick={() => setPrefs({ four: false })}>
          <span className="s4">
            <i>♠</i>
            <i className="r">♥</i>
            <i className="r">♦</i>
            <i>♣</i>
          </span>
          <span className="sw-t">Rouge et noir</span>
        </button>
      </div>
      <p className="set-note">En 4 couleurs, le carreau est bleu et le trèfle vert : impossible de confondre pique/trèfle ou cœur/carreau.</p>
      <h4 className="set-h">Dos des cartes</h4>
      <div className="back-list" role="radiogroup" aria-label="Dos des cartes">
        {BACK_COLORS.map((b) => (
          <button
            key={b.id}
            role="radio"
            aria-checked={prefs.back === b.id}
            aria-label={b.name}
            title={b.name}
            className={`back-opt${prefs.back === b.id ? ' on' : ''}`}
            style={{ ['--back-a' as string]: b.a, ['--back-b' as string]: b.b }}
            onClick={() => setPrefs({ back: b.id })}
          >
            <CardBack />
          </button>
        ))}
      </div>
      {!DEMO && <AccountSection onDone={onClose} />}
      <p className="muted small set-legal">
        <a href={`${SERVER_URL}/confidentialite.html`} target="_blank" rel="noreferrer">
          Confidentialité
        </a>
      </p>
    </Dialog>
  );
}

/** Compte : suppression définitive (exigée par l'App Store pour toute appli avec création de compte). */
function AccountSection({ onDone }: { onDone: () => void }) {
  const session = useApp((s) => s.session);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!session) return null;
  const guest = session.user.isGuest;
  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.deleteAccount(password);
      disconnect();
      saveSession(null);
      toast('Ton compte a été supprimé');
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="set-account">
      <h4 className="set-h">Compte</h4>
      {!open ? (
        <button className="link danger" onClick={() => setOpen(true)}>
          Supprimer mon compte
        </button>
      ) : (
        <div className="danger-box">
          <p>
            <b>Supprimer « {session.user.username} » ?</b> Ta cote, tes statistiques et tes amis seront effacés définitivement. Cette action est
            irréversible.
          </p>
          {!guest && (
            <input type="password" placeholder="Ton mot de passe" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
          {err && <p className="error">{err}</p>}
          <div className="row end">
            <button className="btn ghost small" onClick={() => setOpen(false)}>
              Annuler
            </button>
            <button className="btn small danger" disabled={busy || (!guest && !password)} onClick={run}>
              Supprimer définitivement
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function GearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M12 15.2a3.2 3.2 0 100-6.4 3.2 3.2 0 000 6.4zm7.4-2.2l1.9 1.5-1.9 3.3-2.3-.8a7.4 7.4 0 01-1.9 1.1l-.4 2.4h-3.6l-.4-2.4a7.4 7.4 0 01-1.9-1.1l-2.3.8-1.9-3.3L4.6 13a7.6 7.6 0 010-2.1L2.7 9.4l1.9-3.3 2.3.8a7.4 7.4 0 011.9-1.1l.4-2.4h3.6l.4 2.4a7.4 7.4 0 011.9 1.1l2.3-.8 1.9 3.3-1.9 1.5a7.6 7.6 0 010 2.1z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
