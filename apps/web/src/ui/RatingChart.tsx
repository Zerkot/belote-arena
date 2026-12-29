import { useEffect, useMemo, useRef, useState } from 'react';
import { TIERS, tierFor } from '@belote/engine';

export interface ChartPoint {
  t: number;
  rating: number;
}

const PERIODS = [
  { id: '7', label: '7 j', days: 7 },
  { id: '30', label: '30 j', days: 30 },
  { id: '90', label: '3 mois', days: 90 },
  { id: 'all', label: 'Tout', days: Infinity },
] as const;
type PeriodId = (typeof PERIODS)[number]['id'];

const DAY = 86_400_000;
const fmtDay = (t: number) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const fmtFull = (t: number) =>
  new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) +
  ' · ' +
  new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/**
 * Suivi de cote façon site d'échecs : périodes, bilan (actuel, variation, record, plus bas),
 * rangs en bandes de couleur et infobulle au survol ou au doigt.
 * `points[0]` est le point de départ (cote initiale) ; chaque point suivant est une partie.
 */
export function RatingChart({ points, unit = 'Elo', empty }: { points: ChartPoint[]; unit?: string; empty?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [period, setPeriod] = useState<PeriodId>('all');
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Points de la période, précédés du dernier point d'avant (pour partir du bon niveau)
  const series = useMemo(() => {
    const days = PERIODS.find((p) => p.id === period)!.days;
    if (!Number.isFinite(days) || points.length < 2) return points.map((p, i) => ({ ...p, n: i }));
    const from = Date.now() - days * DAY;
    const first = points.findIndex((p, i) => i > 0 && p.t >= from);
    if (first < 0) return [];
    return points.slice(first - 1).map((p, i) => ({ ...p, n: first - 1 + i }));
  }, [points, period]);

  const height = width < 520 ? 210 : 250;
  const pad = { l: 42, r: 14, t: 14, b: 26 };
  const games = Math.max(0, series.length - 1);

  const head = (
    <div className="rc-periods" role="tablist" aria-label="Période">
      {PERIODS.map((p) => (
        <button key={p.id} role="tab" aria-selected={period === p.id} className={period === p.id ? 'on' : ''} onClick={() => setPeriod(p.id)}>
          {p.label}
        </button>
      ))}
    </div>
  );

  if (points.length < 2) {
    return (
      <div ref={ref} className="chart empty">
        {empty ?? 'Joue au moins une partie pour voir ta courbe.'}
      </div>
    );
  }
  if (series.length < 2) {
    return (
      <div ref={ref} className="chart">
        {head}
        <div className="chart empty">Aucune partie sur cette période.</div>
      </div>
    );
  }

  const vals = series.map((p) => p.rating);
  const cur = vals[vals.length - 1]!;
  const delta = cur - vals[0]!;
  const peak = Math.max(...vals.slice(1));
  const low = Math.min(...vals.slice(1));
  let min = Math.min(...vals);
  let max = Math.max(...vals);
  if (max - min < 80) {
    const mid = (max + min) / 2;
    min = mid - 40;
    max = mid + 40;
  }
  const lo = Math.floor((min - 15) / 50) * 50;
  const hi = Math.ceil((max + 15) / 50) * 50;
  const W = Math.max(240, width);
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const x = (k: number) => pad.l + (k / (series.length - 1)) * iw;
  const y = (r: number) => pad.t + (1 - (r - lo) / (hi - lo)) * ih;
  const d = series.map((p, k) => `${k ? 'L' : 'M'}${x(k).toFixed(1)},${y(p.rating).toFixed(1)}`).join('');
  const area = `${d}L${x(series.length - 1)},${pad.t + ih}L${x(0)},${pad.t + ih}Z`;
  const step = (hi - lo) / 50 > 6 ? 100 : 50;
  const ticks: number[] = [];
  for (let v = lo; v <= hi; v += step) ticks.push(v);

  // Bandes de rang visibles dans la fenêtre
  const bands = TIERS.map((t, i) => ({ t, from: Math.max(lo, t.min), to: Math.min(hi, TIERS[i + 1]?.min ?? Infinity) })).filter((b) => b.to > b.from);

  // Dates en abscisse : 2 à 5 repères, sans doublon
  const nDates = Math.max(2, Math.min(5, Math.floor(iw / 110)));
  const dateTicks: number[] = [];
  for (let j = 0; j < nDates; j++) {
    const k = Math.round((j / (nDates - 1)) * (series.length - 1));
    if (!dateTicks.includes(k)) dateTicks.push(k);
  }

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const k = Math.round(((e.clientX - box.left - pad.l) / iw) * (series.length - 1));
    setHover(Math.max(0, Math.min(series.length - 1, k)));
  };
  const hk = hover !== null && hover < series.length ? hover : null;
  const hp = hk !== null ? series[hk]! : null;
  const hDelta = hk ? series[hk]!.rating - series[hk - 1]!.rating : null;
  const tipLeft = hk !== null ? Math.max(70, Math.min(W - 70, x(hk))) : 0;
  const color = 'var(--need)';
  const showDots = series.length <= 40;

  return (
    <div ref={ref} className="chart">
      <div className="rc-top">
        <div className="rc-sum">
          <div>
            <small>Actuel</small>
            <b style={{ color: tierFor(cur).color }}>{Math.round(cur)}</b>
          </div>
          <div>
            <small>Variation</small>
            <b className={delta > 0 ? 'up' : delta < 0 ? 'down' : ''}>
              {delta > 0 ? '+' : delta < 0 ? '−' : '±'}
              {Math.abs(Math.round(delta))}
            </b>
          </div>
          <div>
            <small>Record</small>
            <b>{Math.round(peak)}</b>
          </div>
          <div>
            <small>Plus bas</small>
            <b>{Math.round(low)}</b>
          </div>
          <div>
            <small>Parties</small>
            <b>{games}</b>
          </div>
        </div>
        {head}
      </div>
      <div className="rc-plot">
        <svg
          width={W}
          height={height}
          role="img"
          aria-label={`Évolution : ${Math.round(cur)} ${unit}, ${delta >= 0 ? '+' : '−'}${Math.abs(Math.round(delta))} sur la période`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id="rc-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.3" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {bands.map((b) => (
            <g key={b.t.id}>
              <rect x={pad.l} width={iw} y={y(b.to)} height={y(b.from) - y(b.to)} fill={b.t.color} opacity="0.07" />
              {y(b.from) - y(b.to) > 16 && (
                <text x={W - pad.r - 6} y={y(b.to) + 13} textAnchor="end" className="band-lbl" fill={b.t.color}>
                  {b.t.name}
                </text>
              )}
            </g>
          ))}
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="grid" />
              <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="tick">
                {v}
              </text>
            </g>
          ))}
          {dateTicks.map((k, j) => (
            <text key={k} x={x(k)} y={height - 6} textAnchor={j === 0 ? 'start' : j === dateTicks.length - 1 ? 'end' : 'middle'} className="tick">
              {fmtDay(series[k]!.t)}
            </text>
          ))}
          <path d={area} fill="url(#rc-fill)" />
          <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
          {showDots &&
            series.slice(1).map((p, k) => {
              const up = p.rating >= series[k]!.rating;
              return <circle key={p.n} cx={x(k + 1)} cy={y(p.rating)} r="3" fill={up ? 'var(--us)' : 'var(--them)'} />;
            })}
          <circle cx={x(series.length - 1)} cy={y(cur)} r="5" fill={color} stroke="#11141f" strokeWidth="2" />
          {hp && hk !== null && (
            <g pointerEvents="none">
              <line x1={x(hk)} x2={x(hk)} y1={pad.t} y2={pad.t + ih} stroke="rgba(255,255,255,.35)" strokeDasharray="3 3" />
              <circle cx={x(hk)} cy={y(hp.rating)} r="6" fill={color} stroke="#11141f" strokeWidth="2" />
            </g>
          )}
        </svg>
        {hp && hk !== null && (
          <div className="rc-tip" style={{ left: tipLeft, top: Math.max(4, y(hp.rating) - 70) }}>
            <b style={{ color: tierFor(hp.rating).color }}>
              {Math.round(hp.rating)} <small>{unit}</small>
            </b>
            {hDelta !== null ? (
              <span className={hDelta > 0 ? 'up' : hDelta < 0 ? 'down' : ''}>
                {hDelta > 0 ? '▲ +' : hDelta < 0 ? '▼ −' : '± '}
                {Math.abs(Math.round(hDelta))} · partie {hp.n}
              </span>
            ) : (
              <span>{hp.n === 0 ? 'Départ' : `partie ${hp.n}`}</span>
            )}
            <small>{fmtFull(hp.t)}</small>
          </div>
        )}
      </div>
    </div>
  );
}
