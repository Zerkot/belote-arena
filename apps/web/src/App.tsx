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
import { BotsSetup } from './screens/BotsSetup';
import { Stats } from './screens/Stats';
import { hit } from './api';
import { Friends, InviteBanner } from './screens/Friends';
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
  const pendingFriends = useApp((s) => s.friends?.incoming.length ?? 0);
  const token = session?.token;

  // Une visite comptée par jour et par appareil (anonyme)
  useEffect(() => hit(), []);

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
      <nav className="nav" aria-label="Navigation principale">
        <button className="brand" onClick={() => go('home')} aria-label="Accueil">
          <span className="logo" aria-hidden="true">
            <i>♠</i>
            <i className="red">♥</i>
          </span>
          <span className="brand-txt">
            La Capote
          </span>
        </button>
        <div className="nav-links">
          <button className={screen === 'home' ? 'on' : ''} onClick={() => go('home')}>
            <NavIcon k="play" />
            <span>Jouer</span>
          </button>
          {!DEMO && (
            <button className={screen === 'leaderboard' ? 'on' : ''} onClick={() => go('leaderboard')}>
              <NavIcon k="trophy" />
              <span>Classement</span>
            </button>
          )}
          {!DEMO && (
            <button className={screen === 'friends' ? 'on' : ''} onClick={() => go('friends')}>
              <NavIcon k="friends" />
              <span>Amis</span>
              {pendingFriends > 0 && <b className="nav-badge" aria-label={`${pendingFriends} demande(s)`}>{pendingFriends}</b>}
            </button>
          )}
          <button className={screen === 'profile' ? 'on' : ''} onClick={() => go('profile')}>
            <NavIcon k="user" />
            <span>Profil</span>
          </button>
          {session?.user.isAdmin && (
            <button className={screen === 'stats' ? 'on' : ''} onClick={() => go('stats')}>
              <StatsIcon />
              <span>Stats</span>
            </button>
          )}
          <button onClick={() => store.set({ settingsOpen: true })}>
            <GearIcon />
            <span>Réglages</span>
          </button>
        </div>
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
              <>
                <button className="btn small gold" onClick={() => store.set({ authOpen: true })}>
                  S'inscrire
                </button>
                <button className="btn small ghost" onClick={() => store.set({ authOpen: true })}>
                  Se connecter
                </button>
              </>
            )}
          </div>
        )}
      </nav>
      <div className="app-main">
        {screen === 'leaderboard' ? <Leaderboard /> : screen === 'profile' ? <Profile /> : screen === 'friends' ? <Friends /> : screen === 'bots' ? <BotsSetup /> : screen === 'stats' ? <Stats /> : <Home />}
        <footer className="foot band">
          <span>La Capote · belote classique et coinchée · ELO Glicko-2 en multijoueur classé</span>
        </footer>
      </div>
      <QueueOverlay />
      <InviteBanner />
      <PrivateLobbyDialog />
      {authOpen && <AuthDialog />}
      {settings}
      <Toast toast={toast} />
    </div>
  );
}

function StatsIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <path d="M4 20V12M10 20V5M16 20v-6M22 20H2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

function NavIcon({ k }: { k: 'play' | 'trophy' | 'user' | 'friends' }) {
  if (k === 'friends')
    return (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <circle cx="9" cy="8" r="3.6" fill="currentColor" />
        <path d="M2 20a7 7 0 0114 0z" fill="currentColor" />
        <circle cx="17" cy="9" r="2.8" fill="currentColor" opacity=".6" />
        <path d="M15.5 14.2A5.8 5.8 0 0122.5 20H17.6" fill="currentColor" opacity=".6" />
      </svg>
    );
  if (k === 'play')
    return (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <rect x="3.5" y="5" width="10" height="14" rx="2" transform="rotate(-10 8.5 12)" fill="none" stroke="currentColor" strokeWidth="2" />
        <rect x="10.5" y="4" width="10" height="14" rx="2" transform="rotate(8 15.5 11)" fill="currentColor" />
      </svg>
    );
  if (k === 'trophy')
    return (
      <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
        <path d="M7 3h10v5a5 5 0 01-10 0zM12 13v4M8 21h8M9 17h6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7 5H3.5a3.5 3.5 0 003.7 4M17 5h3.5a3.5 3.5 0 01-3.7 4" fill="none" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
      <circle cx="12" cy="8" r="4" fill="currentColor" />
      <path d="M4 21a8 8 0 0116 0z" fill="currentColor" />
    </svg>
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
