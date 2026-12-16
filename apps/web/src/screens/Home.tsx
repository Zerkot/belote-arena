import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { BotLevel, Card, LeaderboardEntry, MODES, ModeId, VARIANT_NAME, modeLabel, modesOf, tierFor } from '@belote/engine';
import { api } from '../api';
import { net } from '../net';
import { DEMO, go, store, useApp } from '../state';
import { CardFace } from '../game/Card';
import { BOT_LEVELS, loadPractice } from '../game/practice';
import { RatingValue, TierBadge } from '../ui/Tier';
import { hasLocalSave, resumeLocal, startPractice } from '../launch';
import { VariantSwitch } from '../ui/VariantSwitch';
import { sameSpeedIn } from '../state';

const HERO_CARDS: Card[] = ['9H', 'AH', 'JH', 'KH', 'QH'];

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
    api.leaderboard(mode).then((r) => setTop(r.entries.slice(0, 5)), () => setTop([]));
  }, [mode]);

  const needAccount = (fn: () => void) => () => {
    if (!session) return store.set({ authOpen: true });
    fn();
  };
  const myRating = (m: ModeId) => session?.ratings.find((r) => r.mode === m);

  return (
    <main className="home">
      <section className="hero band">
        <div className="hero-copy">
          <h1>Belote Arena</h1>
          <p className="lead">
            Belote classique ou coinchée en 2 contre 2, parties classées et cote Glicko-2 par variante et par cadence. Chaque partie compte, du Bois à Légende.
          </p>
          {DEMO ? (
            <div className="hero-actions">
              <VariantSwitch big />
              <button className="btn gold big" onClick={() => startPractice('normal', variant)}>
                Jouer contre l'IA
              </button>
              {hasLocalSave() && (
                <button className="btn ghost big" onClick={resumeLocal}>
                  Reprendre la partie
                </button>
              )}
            </div>
          ) : (
            <div className="hero-actions">
              <VariantSwitch big />
              <div className="mode-tabs" role="tablist" aria-label="Cadence">
                {modesOf(variant).map((m) => (
                  <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
                    <b>{MODES[m].name}</b>
                    <small>{MODES[m].description}</small>
                  </button>
                ))}
              </div>
              <div className="row wrap">
                <button className="btn gold big" onClick={needAccount(() => (session!.user.isGuest ? store.set({ authOpen: true }) : net.joinQueue(mode, true)))}>
                  Partie classée
                </button>
                <button className="btn ghost big" onClick={needAccount(() => net.joinQueue(mode, false))}>
                  Partie rapide
                </button>
              </div>
              {session && !session.user.isGuest && myRating(mode) && (
                <p className="my-line">
                  Ta cote {modeLabel(mode)} : <RatingValue rating={myRating(mode)!.rating} rd={myRating(mode)!.rd} /> <TierBadge rating={myRating(mode)!.rating} size="sm" />
                </p>
              )}
              {session?.user.isGuest && <p className="my-line">Compte invité : crée un compte pour jouer en classé et garder ta cote.</p>}
              {online && (
                <p className="online">
                  <span className={`dot ${connected ? 'on' : ''}`} /> {online.online} en ligne · {online.playing} en partie
                </p>
              )}
            </div>
          )}
        </div>
        <div className="hero-art" aria-hidden="true">
          {HERO_CARDS.map((c, i) => (
            <motion.div
              key={c}
              className="hero-card"
              initial={{ y: 120, opacity: 0, rotate: 0 }}
              animate={{ y: Math.abs(i - 2) * 14, opacity: 1, rotate: (i - 2) * 11 }}
              transition={{ type: 'spring', stiffness: 160, damping: 18, delay: 0.15 + i * 0.07 }}
            >
              <CardFace card={c} />
            </motion.div>
          ))}
        </div>
      </section>

      <section className="band grid-2">
        <div className="panel">
          <h2>Entraînement contre l'IA · {VARIANT_NAME[variant]}</h2>
          <p className="muted">Hors-ligne, sans chrono. Ta cote d'entraînement : <b>{Math.round(practice.rating.rating)}</b> ({practice.games} parties).</p>
          <div className="levels">
            {BOT_LEVELS.map((l) => (
              <button key={l.id} className="level" onClick={() => startPractice(l.id as BotLevel, variant)}>
                <b>{l.name}</b>
                <span>{l.blurb}</span>
                <small>
                  IA ≈ {l.rating} · <TierBadge rating={l.rating} size="sm" />
                </small>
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
              Cette page est la démo hors-ligne. L'application complète ajoute le multijoueur en temps réel : file classée par cadence, appariement par cote, tables privées avec code,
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
            <h2>Table privée entre amis</h2>
            <p className="muted">Crée une table, partage le code, complète avec l'IA si besoin. Non classée.</p>
            <div className="row wrap">
              <button className="btn gold" onClick={needAccount(() => net.createPrivate(mode))}>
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
              <h2>Top {modeLabel(mode)}</h2>
              <button className="link" onClick={() => go('leaderboard')}>
                Tout le classement
              </button>
            </div>
            {top === null ? (
              <p className="muted">Chargement…</p>
            ) : top.length === 0 ? (
              <p className="muted">Personne n'est encore classé dans cette cadence. La première place est libre.</p>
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
          <b>Glicko-2</b>, l'algorithme des grands sites d'échecs : une cote, une fiabilité (RD) et une volatilité.
        </li>
        <li>Tes 10 à 15 premières parties bougent beaucoup (cote provisoire, marquée « ? »), puis tout se stabilise.</li>
        <li>On calcule l'écart entre les deux équipes : battre plus fort rapporte plus, perdre contre plus faible coûte cher.</li>
        <li>Une cote par cadence. Sans jouer, ta fiabilité baisse et ta cote rebouge plus vite au retour.</li>
      </ul>
    </div>
  );
}
