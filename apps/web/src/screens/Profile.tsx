import { useEffect, useState } from 'react';
import { DEFAULT_RATING, MODES, ProfileResponse, UserStats, VARIANTS, VARIANT_NAME, Variant, modeLabel } from '@belote/engine';
import { api } from '../api';
import { net } from '../net';
import { DEMO, go, useApp } from '../state';
import { LEVEL_START, loadPractice } from '../game/practice';
import { CHARACTERS, eloLabel } from '../game/characters';
import { CharacterAvatar } from '../ui/CharacterAvatar';
import { RatingChart } from '../ui/RatingChart';
import { RatingDelta, RatingValue, TierBadge, TierProgress } from '../ui/Tier';

export function Profile() {
  const name = useApp((s) => s.profileName);
  const session = useApp((s) => s.session);
  const target = name ?? session?.user.username ?? null;
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [variant, setVariant] = useState<Variant>('belote');

  useEffect(() => {
    if (DEMO || !target) return;
    setData(null);
    setErr(null);
    api.profile(target).then(
      (p) => {
        setData(p);
        const best = p.ratings.slice().sort((a, b) => b.games - a.games)[0];
        if (best) setVariant(best.variant);
      },
      (e: Error) => setErr(e.message),
    );
  }, [target]);

  const own = !name || name === session?.user.username;
  const practice = loadPractice();
  const beaten = CHARACTERS.filter((c) => practice.vs?.[c.id]?.w).length;

  return (
    <main className="page band">
      {!DEMO && target && (
        <>
          {err && <p className="error">{err}</p>}
          {!data && !err && <p className="muted">Chargement…</p>}
          {data && (
            <>
              <div className="page-head">
                <div>
                  <h1>{data.user.username}</h1>
                  <p className="muted">Membre depuis {new Date(data.user.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</p>
                </div>
                {!own && !data.user.isGuest && session && !session.user.isGuest && <FriendButton id={data.user.id} username={data.user.username} />}
              </div>
              <div className="rating-cards">
                {VARIANTS.map((v) => {
                  const r = data.ratings.find((x) => x.variant === v);
                  return (
                    <button key={v} className={`rating-card${variant === v ? ' on' : ''}`} onClick={() => setVariant(v)}>
                      <span className="rc-mode">{VARIANT_NAME[v]}</span>
                      {r ? (
                        <>
                          <span className="rc-val">
                            <RatingValue rating={r.rating} rd={r.rd} />
                          </span>
                          <TierBadge rating={r.rating} size="sm" />
                          <TierProgress rating={r.rating} />
                          <span className="rc-meta">
                            {plural(r.games, 'partie')} · {Math.round((100 * r.wins) / Math.max(1, r.games))}% de victoires · record {Math.round(r.peak)}
                          </span>
                        </>
                      ) : (
                        <span className="rc-meta">Pas encore classé</span>
                      )}
                    </button>
                  );
                })}
              </div>
              <div className="panel">
                <h2>Évolution {own ? 'de ta cote' : 'de la cote'} · {VARIANT_NAME[variant]}</h2>
                <RatingChart points={withStart(data.history.filter((h) => MODES[h.mode]?.variant === variant))} />
              </div>
              <StatsGrid stats={data.stats} games={data.ratings.reduce((s, r) => s + r.games, 0)} wins={data.ratings.reduce((s, r) => s + r.wins, 0)} label="Parties classées" />
              <div className="panel">
                <h2>Dernières parties</h2>
                {data.recent.length === 0 && <p className="muted">Aucune partie pour l'instant.</p>}
                <ul className="recent">
                  {data.recent.map((g) => (
                    <li key={g.id} className={g.won ? 'won' : 'lost'}>
                      <span className="res">{g.won ? 'V' : 'D'}</span>
                      <span className="rg-main">
                        <b>
                          {g.scores[g.myTeam]} – {g.scores[(1 - g.myTeam) as 0 | 1]}
                        </b>
                        <small>
                          avec {g.partner} contre {g.opponents.join(' & ')}
                        </small>
                      </span>
                      <span className="rg-side">
                        <small>
                          {MODES[g.mode] ? modeLabel(g.mode) : g.mode} · {g.ranked ? 'classée' : 'amicale'}
                        </small>
                        {g.delta !== null && <RatingDelta delta={g.delta} />}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}
        </>
      )}

      {(own || DEMO) && (
        <>
          <div className="page-head">
            <h1>{DEMO ? 'Ton profil' : 'Entraînement'}</h1>
          </div>
          <div className="panel">
            <div className="panel-head">
              <h2>Niveau estimé contre l'IA</h2>
              <span className="lvl-now">
                <b>{practice.level ?? LEVEL_START}</b> <small>{eloLabel(practice.level ?? LEVEL_START)}</small>
              </span>
            </div>
            <p className="muted">
              Calculé comme un Elo à partir du niveau des personnages que tu bats ou qui te battent. Ce n'est pas ta cote : elle ne se joue qu'en multijoueur
              classé{DEMO ? ', dans la version en ligne' : ''}.
            </p>
            <RatingChart points={practice.levelHistory ?? []} empty="Joue une partie contre l'IA pour voir ton niveau évoluer." />
          </div>
          <div className="panel">
            <div className="panel-head">
              <h2>Tes adversaires</h2>
              <button className="link" onClick={() => go('bots')}>
                Composer une table
              </button>
            </div>
            <p className="muted">
              {plural(practice.games, 'partie')} · {Math.round((100 * practice.wins) / Math.max(1, practice.games))}% de victoires · {beaten} personnage{beaten > 1 ? 's' : ''} battu
              {beaten > 1 ? 's' : ''} sur {CHARACTERS.length}
            </p>
            <div className="vs-grid">
              {CHARACTERS.map((c) => {
                const r = practice.vs?.[c.id];
                return (
                  <div key={c.id} className={`vs-card${r?.w ? ' won' : ''}${r ? '' : ' new'}`}>
                    <CharacterAvatar c={c} size={48} />
                    <span>
                      <b>{c.name}</b>
                      <small>{c.elo} Elo</small>
                    </span>
                    <span className="vs-rec">{r ? `${r.w} V · ${r.l} D` : 'Jamais affronté'}</span>
                    {r?.w ? <span className="vs-star" title={`Battu, jusqu'à ${r.best} Elo`}>★</span> : null}
                  </div>
                );
              })}
            </div>
          </div>
          <StatsGrid stats={{ ...practice.stats, abandons: 0 }} games={practice.games} wins={practice.wins} label="Parties" />
        </>
      )}
      {!DEMO && !target && (
        <p className="muted">
          <button className="link" onClick={() => go('home')}>
            Connecte-toi
          </button>{' '}
          pour voir ton profil en ligne.
        </p>
      )}
    </main>
  );
}

export const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;

/** La courbe part de la cote initiale. */
function withStart<T extends { t: number; rating: number }>(pts: T[]) {
  return pts.length ? [{ t: pts[0]!.t - 1, rating: DEFAULT_RATING.rating }, ...pts] : pts;
}

function StatsGrid({ stats, games, wins, label }: { stats: UserStats; games: number; wins: number; label: string }) {
  const pct = (a: number, b: number) => (b ? `${Math.round((100 * a) / b)}%` : '–');
  const items = [
    { k: label, v: games, s: stats.abandons ? `${plural(stats.abandons, 'abandon')}` : undefined },
    { k: 'Victoires', v: pct(wins, games), s: `${wins} sur ${games}` },
    { k: 'Donnes jouées', v: stats.hands },
    { k: 'Prises', v: stats.takes, s: pct(stats.takes, stats.hands) + ' des donnes' },
    { k: 'Contrats réussis', v: pct(stats.takesMade, stats.takes), s: `${stats.takesMade} sur ${stats.takes}` },
    { k: 'Capots', v: stats.capots },
    { k: 'Belotes', v: stats.belotes },
    { k: 'Plis par donne', v: stats.hands ? (stats.tricks / stats.hands).toFixed(2).replace('.', ',') : '–' },
  ];
  return (
    <div className="stats">
      {items.map((i) => (
        <div key={i.k} className="stat">
          <span>{i.k}</span>
          <b>{i.v}</b>
          {i.s && <small>{i.s}</small>}
        </div>
      ))}
    </div>
  );
}

function FriendButton({ id, username }: { id: number; username: string }) {
  const friends = useApp((s) => s.friends);
  if (friends?.friends.some((f) => f.id === id)) return <span className="muted">Ami</span>;
  if (friends?.outgoing.some((f) => f.id === id)) return <span className="muted">Demande envoyée</span>;
  if (friends?.incoming.some((f) => f.id === id))
    return (
      <button className="btn gold" onClick={() => net.acceptFriend(id)}>
        Accepter sa demande
      </button>
    );
  return (
    <button className="btn gold" onClick={() => net.addFriend(username)}>
      Ajouter en ami
    </button>
  );
}
