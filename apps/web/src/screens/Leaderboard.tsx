import { useEffect, useState } from 'react';
import { LeaderboardEntry, MODES, ModeId, modeLabel, modesOf } from '@belote/engine';
import { VariantSwitch } from '../ui/VariantSwitch';
import { api } from '../api';
import { go, sameSpeedIn, useApp } from '../state';
import { RatingValue, TierBadge } from '../ui/Tier';

export function Leaderboard() {
  const lastMode = useApp((s) => s.lastMode);
  const me = useApp((s) => s.session?.user.username);
  const variant = useApp((s) => s.variant);
  const [picked, setMode] = useState<ModeId>(lastMode);
  const mode = sameSpeedIn(picked, variant);
  const [rows, setRows] = useState<LeaderboardEntry[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setRows(null);
    setErr(null);
    api.leaderboard(mode).then(
      (r) => setRows(r.entries),
      (e: Error) => setErr(e.message),
    );
  }, [mode]);
  return (
    <main className="page band">
      <div className="page-head">
        <h1>Classement</h1>
        <VariantSwitch />
        <div className="seg" role="tablist" aria-label="Nombre de points">
          {modesOf(variant).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
              {MODES[m].name}
            </button>
          ))}
        </div>
      </div>
      {err && <p className="error">{err}</p>}
      {!rows && !err && <p className="muted">Chargement…</p>}
      {rows && rows.length === 0 && <p className="muted">Aucun joueur classé en {modeLabel(mode)} pour l'instant.</p>}
      {rows && rows.length > 0 && (
        <div className="scroll">
          <table className="lb">
            <thead>
              <tr>
                <th>#</th>
                <th>Joueur</th>
                <th>Rang</th>
                <th className="num">Cote</th>
                <th className="num">Parties</th>
                <th className="num">Victoires</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.username} className={e.username === me ? 'me' : ''}>
                  <td className="rank">{e.rank}</td>
                  <td>
                    <button className="link name" onClick={() => go('profile', e.username)}>
                      {e.username}
                    </button>
                  </td>
                  <td>
                    <TierBadge rating={e.rating} size="sm" />
                  </td>
                  <td className="num">
                    <RatingValue rating={e.rating} rd={e.rd} />
                  </td>
                  <td className="num">{e.games}</td>
                  <td className="num">{e.games ? Math.round((100 * e.wins) / e.games) : 0}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
