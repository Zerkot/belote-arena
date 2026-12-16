import { PROVISIONAL_RD, tierFor, tierProgress, TIERS } from '@belote/engine';

export function TierBadge({ rating, size = 'md' }: { rating: number; size?: 'sm' | 'md' }) {
  const t = tierFor(rating);
  return (
    <span className={`tier ${size}`} style={{ ['--tc' as string]: t.color }}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6z" fill="var(--tc)" />
        <path d="M12 7l1.6 3.3 3.6.5-2.6 2.5.6 3.6L12 15.2 8.8 16.9l.6-3.6-2.6-2.5 3.6-.5z" fill="rgba(0,0,0,.35)" />
      </svg>
      {t.name}
    </span>
  );
}

export function TierProgress({ rating }: { rating: number }) {
  const t = tierFor(rating);
  const i = TIERS.indexOf(t);
  const next = TIERS[i + 1];
  return (
    <div className="tier-progress" aria-label="Progression vers le rang suivant">
      <i style={{ width: `${tierProgress(rating) * 100}%`, background: t.color }} />
      {next && (
        <span>
          {Math.max(0, Math.ceil(next.min - rating))} pts avant {next.name}
        </span>
      )}
    </div>
  );
}

export function RatingDelta({ delta }: { delta: number }) {
  const d = Math.round(delta);
  return <span className={`delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`}>{d > 0 ? `+${d}` : d === 0 ? '±0' : d}</span>;
}

export function RatingValue({ rating, rd }: { rating: number; rd: number }) {
  return (
    <span className="rating-value" title={rd > PROVISIONAL_RD ? 'Cote provisoire : encore peu de parties' : `Fiabilité ±${Math.round(rd * 2)}`}>
      {Math.round(rating)}
      {rd > PROVISIONAL_RD && <sup>?</sup>}
    </span>
  );
}
