import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Card, LeaderboardEntry, MODES, ModeId, VARIANT_NAME, modeLabel, modesOf, tierFor } from '@belote/engine';
import { api } from '../api';
import { net } from '../net';
import { DEMO, go, store, useApp } from '../state';
import { CardFace } from '../game/Card';
import { loadPractice } from '../game/practice';
import { CHARACTERS } from '../game/characters';
import { CharacterAvatar } from '../ui/CharacterAvatar';
import { RatingValue, TierBadge } from '../ui/Tier';
import { hasLocalSave, resumeLocal } from '../launch';
import { VariantSwitch } from '../ui/VariantSwitch';
import { sameSpeedIn } from '../state';
import { ModeIcon } from '../game/Table';

const HERO_CARDS: Card[] = ['9H', 'AH', 'JH', 'KH', 'QH'];
const HERO_TRICK: Card[] = ['TS', 'AS', 'KD', '7C'];

export function Home() {
  const session = useApp((s) => s.session);
  const online = useApp((s) => s.online);
  const connected = useApp((s) => s.connected);
  const lastMode = useApp((s) => s.lastMode);
  const variant = useApp((s) => s.variant);
  const [picked, setMode] = useState<ModeId>(lastMode);
  const mode = sameSpeedIn(picked, variant);
  const [top, setTop] = useState<LeaderboardEntry[] | null>(null);
  const [code, setCode] = useState('');
  const practice = loadPractice();

  useEffect(() => {
    if (DEMO) return;
    api.leaderboard(variant).then((r) => setTop(r.entries.slice(0, 5)), () => setTop([]));
  }, [variant]);

  const needAccount = (fn: () => void) => () => {
    if (!session) return store.set({ authOpen: true });
    fn();
  };
  const myRating = (m: ModeId) => session?.ratings.find((r) => r.variant === MODES[m].variant);

  const playOnline = needAccount(() => (session!.user.isGuest ? store.set({ authOpen: true }) : net.joinQueue(mode, true)));
  return (
    <main className="home">
      <section className="cc-hero band">
        <div className="cc-board" aria-hidden="true">
          <div className="cc-felt">
            <div className="cc-trick">
              {HERO_TRICK.map((c, i) => (
                <div key={c} className={`cc-tc p${i}`}>
                  <motion.div
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 260, damping: 22, delay: 0.25 + i * 0.12 }}
                    style={{ width: '100%', height: '100%' }}
                  >
                    <CardFace card={c} />
                  </motion.div>
                </div>
              ))}
            </div>
            <div className="cc-hand">
              {HERO_CARDS.map((c, i) => (
                <motion.div
                  key={c}
                  className="hero-card"
                  initial={{ y: 80, opacity: 0, rotate: 0 }}
                  animate={{ y: Math.abs(i - 2) * 8, opacity: 1, rotate: (i - 2) * 8 }}
                  transition={{ type: 'spring', stiffness: 160, damping: 18, delay: 0.1 + i * 0.06 }}
                >
                  <CardFace card={c} />
                </motion.div>
              ))}
            </div>
          </div>
        </div>
        <div className="cc-play">
          <h1>Joue à la belote en ligne, en classé</h1>
          <p className="cc-stats">
            {online ? (
              <>
                <span>
                  <b>{online.playing}</b> en partie
                </span>
                <span>
                  <span className={`dot ${connected ? 'on' : ''}`} /> <b>{online.online}</b> en ligne
                </span>
              </>
            ) : (
              <span>Belote classique ou coinchée · 2 contre 2 · ELO Glicko-2</span>
            )}
          </p>
          <VariantSwitch big />
          {!DEMO && (
          <div className="cc-modes" role="tablist" aria-label="Nombre de points">
            {modesOf(variant).map((m) => (
              <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
                <ModeIcon id={m} />
                <b>{MODES[m].name}</b>
                <small>{MODES[m].description}</small>
              </button>
            ))}
          </div>
          )}
          {DEMO ? (
            <>
              <div className="cc-btn disabled" aria-disabled="true">
                <BigIcon k="online" />
                <span>
                  <b>Jouer en ligne · classé</b>
                  <small>L'ELO ne compte qu'en multijoueur : disponible dans l'application en ligne</small>
                </span>
              </div>
              <button className="cc-btn primary" onClick={() => go('bots')}>
                <BigIcon k="bot" />
                <span>
                  <b>Jouer contre l'IA</b>
                  <small>Choisis tes personnages, de 200 à 2000 Elo</small>
                </span>
              </button>
              {hasLocalSave() && (
                <button className="cc-btn" onClick={resumeLocal}>
                  <BigIcon k="resume" />
                  <span>
                    <b>Reprendre la partie</b>
                    <small>Là où tu t'étais arrêté</small>
                  </span>
                </button>
              )}
            </>
          ) : (
            <>
              <button className="cc-btn primary" onClick={playOnline}>
                <BigIcon k="online" />
                <span>
                  <b>Jouer en ligne</b>
                  <small>Partie classée {modeLabel(mode)} contre des joueurs de ton niveau</small>
                </span>
              </button>
              <button className="cc-btn" onClick={needAccount(() => net.joinQueue(mode, false))}>
                <BigIcon k="casual" />
                <span>
                  <b>Partie rapide</b>
                  <small>En ligne, non classée</small>
                </span>
              </button>
              <button className="cc-btn" onClick={() => go('bots')}>
                <BigIcon k="bot" />
                <span>
                  <b>Jouer contre l'IA</b>
                  <small>Choisis tes personnages, de 200 à 2000 Elo · sans changer ta cote</small>
                </span>
              </button>
              {session && !session.user.isGuest && myRating(mode) && (
                <p className="my-line">
                  Ta cote {VARIANT_NAME[variant]} : <RatingValue rating={myRating(mode)!.rating} rd={myRating(mode)!.rd} /> <TierBadge rating={myRating(mode)!.rating} size="sm" />
                </p>
              )}
              {session?.user.isGuest && <p className="my-line">Compte invité : crée un compte pour jouer en classé et garder ta cote.</p>}
            </>
          )}
        </div>
      </section>

      <section className="band grid-2">
        <div className="panel">
          <div className="panel-head">
            <h2>Les personnages · {VARIANT_NAME[variant]}</h2>
            <button className="link" onClick={() => go('bots')}>
              Composer ma table
            </button>
          </div>
          <p className="muted">
            Dix adversaires, de 250 à 2000 Elo. Règle le niveau de chacun, même de ton partenaire. Ta cote ne bouge pas contre l'IA.
            {practice.games > 0 && ` ${practice.games} partie${practice.games > 1 ? 's' : ''} jouée${practice.games > 1 ? 's' : ''}, ${practice.wins} gagnée${practice.wins > 1 ? 's' : ''}.`}
          </p>
          <div className="char-strip">
            {CHARACTERS.map((c) => (
              <button key={c.id} className="char-chip" onClick={() => go('bots')} title={c.blurb}>
                <CharacterAvatar c={c} size={56} />
                <b>{c.name}</b>
                <small>{c.elo}</small>
              </button>
            ))}
          </div>
          {!DEMO && hasLocalSave() && (
            <button className="btn ghost" onClick={resumeLocal}>
              Reprendre la partie d'entraînement
            </button>
          )}
        </div>

        {DEMO ? (
          <div className="panel">
            <h2>Version en ligne</h2>
            <p className="muted">
              Cette page est la démo hors-ligne. L'application complète ajoute le multijoueur en temps réel : file classée par nombre de points, appariement par cote, tables privées avec code,
              classement mondial, profils et historique, reconnexion automatique et IA de secours en cas d'absence.
            </p>
            <ul className="facts">
              <li>Serveur qui fait autorité : personne ne voit tes cartes</li>
              <li>Donnes tirées au hasard cryptographique</li>
              <li>Quitter une classée = défaite, ton partenaire est protégé</li>
            </ul>
          </div>
        ) : (
          <div className="panel">
            <h2>Jouer entre amis</h2>
            <p className="muted">Ajoute tes amis, invite-les à ta table d'un clic ou partage un code. Amicale (l'IA complète les places vides) ou classée à 4 amis : l'ELO de chacun compte.</p>
            <div className="row wrap">
              <button className="btn gold" onClick={() => go('friends')}>
                Mes amis
              </button>
              <button className="btn ghost" onClick={needAccount(() => net.createPrivate(mode))}>
                Créer une table
              </button>
              <form
                className="join"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!session) return store.set({ authOpen: true });
                  if (code.trim()) net.joinPrivate(code.trim());
                }}
              >
                <label htmlFor="join-code" className="sr">
                  Code de la table
                </label>
                <input id="join-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="CODE" maxLength={5} autoComplete="off" />
                <button className="btn ghost" type="submit">
                  Rejoindre
                </button>
              </form>
            </div>
          </div>
        )}
      </section>

      {!DEMO && (
        <section className="band grid-2">
          <div className="panel">
            <div className="panel-head">
              <h2>Top {VARIANT_NAME[variant]}</h2>
              <button className="link" onClick={() => go('leaderboard')}>
                Tout le classement
              </button>
            </div>
            {top === null ? (
              <p className="muted">Chargement…</p>
            ) : top.length === 0 ? (
              <p className="muted">Personne n'est encore classé dans cette variante. La première place est libre.</p>
            ) : (
              <ol className="mini-lb">
                {top.map((e) => (
                  <li key={e.username}>
                    <span className="rank">{e.rank}</span>
                    <button className="link name" onClick={() => go('profile', e.username)}>
                      {e.username}
                    </button>
                    <span className="tier-dot" style={{ background: tierFor(e.rating).color }} />
                    <RatingValue rating={e.rating} rd={e.rd} />
                  </li>
                ))}
              </ol>
            )}
          </div>
          <RatingExplainer />
        </section>
      )}
      {DEMO && (
        <section className="band">
          <RatingExplainer />
        </section>
      )}
    </main>
  );
}

function RatingExplainer() {
  return (
    <div className="panel">
      <h2>Comment marche la cote</h2>
      <ul className="facts">
        <li>
          <b>Glicko-2</b>, un algorithme de classement éprouvé : une cote, une fiabilité (RD) et une volatilité.
        </li>
        <li>Tes 10 à 15 premières parties bougent beaucoup (cote provisoire, marquée « ? »), puis tout se stabilise.</li>
        <li>On calcule l'écart entre les deux équipes : battre plus fort rapporte plus, perdre contre plus faible coûte cher.</li>
        <li>Une cote pour la belote, une pour la coinche, quelle que soit la longueur de la partie. Sans jouer, ta fiabilité baisse et ta cote rebouge plus vite au retour.</li>
      </ul>
    </div>
  );
}

function BigIcon({ k }: { k: 'online' | 'bot' | 'casual' | 'resume' }) {
  if (k === 'online')
    return (
      <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
        <rect x="5" y="7" width="12" height="17" rx="2.5" transform="rotate(-12 11 15.5)" fill="#fff" opacity=".55" />
        <rect x="14" y="6" width="12" height="17" rx="2.5" transform="rotate(10 20 14.5)" fill="#fff" />
        <path d="M20 11.5l1.6 3.3 3.4.4-2.5 2.4.7 3.4-3.2-1.7-3 1.7.6-3.4-2.5-2.4 3.4-.4z" fill="#39c463" />
      </svg>
    );
  if (k === 'bot')
    return (
      <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
        <rect x="6" y="10" width="20" height="16" rx="5" fill="currentColor" />
        <circle cx="12.5" cy="18" r="2.4" fill="#1f2538" />
        <circle cx="19.5" cy="18" r="2.4" fill="#1f2538" />
        <path d="M16 4v6" stroke="currentColor" strokeWidth="2.4" />
        <circle cx="16" cy="4" r="2" fill="currentColor" />
      </svg>
    );
  if (k === 'casual')
    return (
      <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
        <path d="M18 3L7 18h8l-2 11 12-16h-8z" fill="currentColor" />
      </svg>
    );
  return (
    <svg viewBox="0 0 32 32" width="34" height="34" aria-hidden="true">
      <circle cx="16" cy="16" r="11" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M13 11l8 5-8 5z" fill="currentColor" />
    </svg>
  );
}
