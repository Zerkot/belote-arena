import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { tierFor } from '@belote/engine';
import { refreshMe } from './api';
import { connect, disconnect } from './net';
import { DEMO, go, saveSession, store, useApp } from './state';
import { Table } from './game/Table';
import { exitGame, replay } from './launch';
import { Home } from './screens/Home';
import { Leaderboard } from './screens/Leaderboard';
import { Profile } from './screens/Profile';
import { AuthDialog } from './screens/AuthDialog';
import { PrivateLobbyDialog, QueueOverlay } from './screens/Overlays';
import { GearIcon, SettingsDialog } from './screens/Settings';

export function App() {
  const screen = useApp((s) => s.screen);
  const game = useApp((s) => s.game);
  const session = useApp((s) => s.session);
  const authOpen = useApp((s) => s.authOpen);
  const settingsOpen = useApp((s) => s.settingsOpen);
  const settings = settingsOpen && <SettingsDialog onClose={() => store.set({ settingsOpen: false })} />;
  const toast = useApp((s) => s.toast);
  const token = session?.token;

  useEffect(() => {
    if (DEMO) return;
    if (token) {
      connect();
      void refreshMe();
    } else disconnect();
  }, [token]);

  if (screen === 'game' && game) {
    return (
      <>
        <Table source={game} onExit={exitGame} onReplay={replay} />
        {settings}
        <Toast toast={toast} />
      </>
    );
  }

  const best = session?.ratings.slice().sort((a, b) => b.games - a.games)[0];
  return (
    <div className="app">
      <nav className="nav">
        <button className="brand" onClick={() => go('home')} aria-label="Accueil">
          <span className="logo" aria-hidden="true">
            <i>♠</i>
            <i className="red">♥</i>
          </span>
          <span>Belote Arena</span>
        </button>
        <div className="nav-links">
          <button className={screen === 'home' ? 'on' : ''} onClick={() => go('home')}>
            Jouer
          </button>
          {!DEMO && (
            <button className={screen === 'leaderboard' ? 'on' : ''} onClick={() => go('leaderboard')}>
              Classement
            </button>
          )}
          <button className={screen === 'profile' ? 'on' : ''} onClick={() => go('profile')}>
            Profil
          </button>
        </div>
        <button className="icon nav-gear" onClick={() => store.set({ settingsOpen: true })} aria-label="Style des cartes" title="Style des cartes">
          <GearIcon />
        </button>
        {!DEMO && (
          <div className="nav-user">
            {session ? (
              <>
                <button className="user-chip" onClick={() => go('profile')}>
                  <span className="tier-dot" style={{ background: tierFor(best?.rating ?? 1500).color }} />
                  <b>{session.user.username}</b>
                  {best && <span>{Math.round(best.rating)}</span>}
                </button>
                {session.user.isGuest ? (
                  <button className="btn small gold" onClick={() => store.set({ authOpen: true })}>
                    Créer un compte
                  </button>
                ) : (
                  <button className="link small" onClick={() => saveSession(null)}>
                    Déconnexion
                  </button>
                )}
              </>
            ) : (
              <button className="btn small gold" onClick={() => store.set({ authOpen: true })}>
                Connexion
              </button>
            )}
          </div>
        )}
      </nav>
      {screen === 'leaderboard' ? <Leaderboard /> : screen === 'profile' ? <Profile /> : <Home />}
      <footer className="foot band">
        <span>Belote Arena · règles officielles de la belote classique · cote Glicko-2</span>
      </footer>
      <QueueOverlay />
      <PrivateLobbyDialog />
      {authOpen && <AuthDialog />}
      {settings}
      <Toast toast={toast} />
    </div>
  );
}

function Toast({ toast }: { toast: { id: number; text: string; tone?: string } | null }) {
  return (
    <AnimatePresence>
      {toast && (
        <motion.div key={toast.id} className={`toast ${toast.tone ?? ''}`} role="status" initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -30, opacity: 0 }}>
          {toast.text}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
