import { useEffect, useState } from 'react';
import { api, AdminStats } from '../api';

type Metric = 'players' | 'visitors' | 'games';
const METRICS: { id: Metric; name: string; hint: string }[] = [
  { id: 'players', name: 'Joueurs', hint: 'Comptes (inscrits ou invités) connectés dans la journée' },
  { id: 'visitors', name: 'Visiteurs', hint: "Appareils différents qui ont ouvert le site ou l'appli" },
  { id: 'games', name: 'Parties', hint: "Parties en ligne terminées + parties lancées contre l'IA" },
];
const val = (d: AdminStats['days'][number], m: Metric) => (m === 'games' ? d.online + d.practice : d[m]);
const dayName = (k: string, long = false) =>
  new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short' });

/** Page réservée à l'éditeur : fréquentation du site et de l'appli. */
export function Stats() {
  const [s, setS] = useState<AdminStats | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric>('players');
  useEffect(() => {
    const load = () => api.adminStats().then(setS, (e: Error) => setErr(e.message));
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, []);
  if (err) return <main className="page band"><p className="error">{err}</p></main>;
  if (!s) return <main className="page band"><p className="muted">Chargement…</p></main>;
  const p = s.periods;
  return (
    <main className="page band admin-stats">
      <div className="page-head">
        <h1>Statistiques</h1>
        <p className="muted">Visible par toi seul · mis à jour chaque minute</p>
      </div>
      <div className="st-live">
        <span className="live-dot" /> <b>{s.live.online}</b> connecté{s.live.online > 1 ? 's' : ''} en ce moment · <b>{s.live.playing}</b> en partie
      </div>
      <div className="st-tiles">
        <Tile label="Joueurs aujourd'hui" v={p.today.players} sub={`${p.today.visitors} visiteur${p.today.visitors > 1 ? 's' : ''}`} />
        <Tile label="Joueurs sur 7 jours" v={p.week.players} sub={`${p.week.visitors} visiteurs · ${p.week.loyal} revenus`} />
        <Tile label="Joueurs sur 30 jours" v={p.month.players} sub={`${p.month.visitors} visiteurs · ${p.month.loyal} revenus`} />
        <Tile label="Inscriptions (30 j)" v={p.month.signups} sub={`${s.totals.accounts} comptes au total`} />
        <Tile label="Parties (30 j)" v={p.month.online + p.month.practice} sub={`${p.month.online} en ligne · ${p.month.practice} contre l'IA`} />
      </div>
      <section className="panel st-chart">
        <div className="st-head">
          <h3>30 derniers jours</h3>
          <div className="seg" role="radiogroup" aria-label="Mesure">
            {METRICS.map((m) => (
              <button key={m.id} role="radio" aria-checked={metric === m.id} className={metric === m.id ? 'on' : ''} onClick={() => setMetric(m.id)}>
                {m.name}
              </button>
            ))}
          </div>
        </div>
        <p className="muted small">{METRICS.find((m) => m.id === metric)!.hint}</p>
        <Bars days={s.days} metric={metric} />
        <details className="st-table">
          <summary>Voir le tableau</summary>
          <table className="lb">
            <thead>
              <tr>
                <th>Jour</th>
                <th className="num">Joueurs</th>
                <th className="num">Visiteurs</th>
                <th className="num">Inscriptions</th>
                <th className="num">En ligne</th>
                <th className="num">Contre l'IA</th>
              </tr>
            </thead>
            <tbody>
              {[...s.days].reverse().map((d) => (
                <tr key={d.day}>
                  <td>{dayName(d.day)}</td>
                  <td className="num">{d.players}</td>
                  <td className="num">{d.visitors}</td>
                  <td className="num">{d.signups}</td>
                  <td className="num">{d.online}</td>
                  <td className="num">{d.practice}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
      <p className="muted small">
        Repère : à partir d'environ 200 joueurs par jour, l'App Store (99 $/an) commence à se rembourser avec de la pub et un abonnement.
        Les visiteurs sont comptés avec un identifiant aléatoire, sans pistage ni outil extérieur.
      </p>
    </main>
  );
}

function Tile({ label, v, sub }: { label: string; v: number; sub: string }) {
  return (
    <div className="st-tile">
      <small>{label}</small>
      <b>{v.toLocaleString('fr-FR')}</b>
      <span>{sub}</span>
    </div>
  );
}

function Bars({ days, metric }: { days: AdminStats['days']; metric: Metric }) {
  const [hover, setHover] = useState<number | null>(null);
  // Sur téléphone, un graphique plus « haut » pour rester lisible
  const [narrow] = useState(() => window.matchMedia('(max-width: 600px)').matches);
  const W = narrow ? 360 : 720, H = narrow ? 230 : 220, L = 30, B = 24, T = 10;
  const every = narrow ? 7 : 5;
  const vals = days.map((d) => val(d, metric));
  const max = Math.max(4, ...vals);
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const tick = max / step > 5 ? step * 2 : max / step > 2 ? step : step / 2;
  const top = Math.ceil(max / tick) * tick;
  const ticks = Array.from({ length: Math.round(top / tick) + 1 }, (_, i) => i * tick);
  const bw = (W - L) / days.length;
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const h = hover == null ? null : days[hover]!;
  return (
    <div className="st-bars" onPointerLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${metric} par jour sur 30 jours`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W} y1={y(t)} y2={y(t)} className="st-grid" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" className="st-axis">{t}</text>
          </g>
        ))}
        {days.map((d, i) => {
          const v = vals[i]!;
          const x = L + i * bw + 1;
          const bh = Math.max(0, H - B - y(v));
          return (
            <g key={d.day} onPointerEnter={() => setHover(i)} onClick={() => setHover(i)}>
              <rect x={L + i * bw} y={T} width={bw} height={H - T - B} fill="transparent" />
              {v > 0 && <path d={roundTop(x, H - B - bh, bw - 2, bh)} className={`st-bar${hover === i ? ' on' : ''}`} />}
              {((days.length - 1 - i) % every === 0) && (i === days.length - 1 || days.length - 1 - i >= every) && (
                <text x={x + (bw - 2) / 2} y={H - 6} textAnchor="middle" className="st-axis">{i === days.length - 1 ? "auj." : dayName(d.day)}</text>
              )}
            </g>
          );
        })}
      </svg>
      {h && (
        <div className="st-tip" style={tipPos(((L + (hover! + 0.5) * bw) / W) * 100)}>
          <b>{dayName(h.day, true)}</b>
          <span>{h.players} joueurs · {h.visitors} visiteurs</span>
          <span>{h.online} parties en ligne · {h.practice} contre l'IA</span>
          {h.signups > 0 && <span>{h.signups} inscription{h.signups > 1 ? 's' : ''}</span>}
        </div>
      )}
    </div>
  );
}

/** Bulle au-dessus de la barre, sans jamais déborder du graphique. */
function tipPos(pct: number) {
  if (pct > 60) return { left: `${pct}%`, transform: 'translateX(calc(-100% + 12px))' };
  if (pct < 40) return { left: `${pct}%`, transform: 'translateX(-12px)' };
  return { left: `${pct}%` };
}

/** Barre aux coins supérieurs arrondis (4 px), posée sur la ligne de base. */
function roundTop(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
