import { useEffect, useRef, useState } from 'react';

/** Courbe de cote (SVG dessiné à la largeur réelle du conteneur). */
export function RatingChart({ points }: { points: { t: number; rating: number }[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const height = 200;
  const pad = { l: 44, r: 12, t: 14, b: 22 };
  if (points.length < 2) {
    return (
      <div ref={ref} className="chart empty">
        Joue au moins deux parties pour voir ta courbe.
      </div>
    );
  }
  const series = points.map((p, i) => ({ i, r: p.rating }));
  let min = Math.min(...series.map((p) => p.r));
  let max = Math.max(...series.map((p) => p.r));
  if (max - min < 60) {
    const mid = (max + min) / 2;
    min = mid - 30;
    max = mid + 30;
  }
  const lo = Math.floor((min - 10) / 50) * 50;
  const hi = Math.ceil((max + 10) / 50) * 50;
  const W = Math.max(200, width);
  const x = (i: number) => pad.l + (i / (series.length - 1)) * (W - pad.l - pad.r);
  const y = (r: number) => pad.t + (1 - (r - lo) / (hi - lo)) * (height - pad.t - pad.b);
  const d = series.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.r).toFixed(1)}`).join('');
  const area = `${d}L${x(series.length - 1)},${height - pad.b}L${x(0)},${height - pad.b}Z`;
  const ticks: number[] = [];
  const stepT = (hi - lo) / 50 > 6 ? 100 : 50;
  for (let v = lo; v <= hi; v += stepT) ticks.push(v);
  const last = series[series.length - 1]!;
  return (
    <div ref={ref} className="chart">
      <svg width={W} height={height} role="img" aria-label={`Évolution de la cote, actuellement ${Math.round(last.r)}`}>
        <defs>
          <linearGradient id="rc-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--gold)" stopOpacity="0.35" />
            <stop offset="1" stopColor="var(--gold)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="tick">
              {v}
            </text>
          </g>
        ))}
        <path d={area} fill="url(#rc-fill)" />
        <path d={d} fill="none" stroke="var(--gold)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={x(last.i)} cy={y(last.r)} r="4.5" fill="var(--gold)" />
        <text x={pad.l} y={height - 4} className="tick">
          {series.length - 1} partie{series.length > 2 ? 's' : ''}
        </text>
      </svg>
    </div>
  );
}
