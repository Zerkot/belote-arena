// Avatars des personnages, dessinés en SVG (aucune image externe).
import { useId } from 'react';
import type { Character } from '../game/characters';

export function CharacterAvatar({ c, size = 64, round = true }: { c: Character; size?: number | string; round?: boolean }) {
  const L = c.look;
  const clip = useId().replace(/:/g, '');
  const ink = '#2a1d14';
  const hairBack = () => {
    switch (L.hair) {
      case 'long':
        return <path d="M26 46 C25 18 75 18 74 46 L77 80 L23 80 Z" fill={L.hairColor} />;
      case 'bob':
        return <path d="M25 46 C25 17 75 17 75 46 L75 63 C66 68 34 68 25 63 Z" fill={L.hairColor} />;
      case 'bun':
        return <circle cx="50" cy="19" r="9" fill={L.hairColor} />;
      case 'ponytail':
        return <path d="M68 34 C86 36 86 62 76 72 C78 58 74 46 66 42 Z" fill={L.hairColor} />;
      case 'curly':
        return (
          <g fill={L.hairColor}>
            {[
              [30, 34], [36, 25], [45, 20], [55, 20], [64, 25], [70, 34], [27, 44], [73, 44],
            ].map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="8" />
            ))}
          </g>
        );
      case 'white':
        return (
          <g fill={L.hairColor}>
            <ellipse cx="28" cy="40" rx="7" ry="10" />
            <ellipse cx="72" cy="40" rx="7" ry="10" />
          </g>
        );
      default:
        return null;
    }
  };
  const hairFront = () => {
    switch (L.hair) {
      case 'cap':
        return (
          <g>
            <path d="M29 40 C28 20 72 20 71 40 Z" fill={L.hairColor} />
            <path d="M58 37 L83 35 C86 35 86 41 83 41 L60 42 Z" fill={L.hairColor} />
            <path d="M29 40 C40 36 60 36 71 40" stroke="rgba(0,0,0,.25)" strokeWidth="2" fill="none" />
            <circle cx="50" cy="22" r="2.4" fill="#fff" />
          </g>
        );
      case 'bun':
        return <path d="M29 43 C29 22 71 22 71 43 C64 33 36 33 29 43 Z" fill={L.hairColor} />;
      case 'messy':
        return <path d="M28 44 C26 30 30 22 36 21 L38 15 L43 21 L48 13 L52 21 L58 14 L60 22 C68 22 74 30 72 44 C66 32 58 30 50 32 C42 30 34 34 28 44 Z" fill={L.hairColor} />;
      case 'long':
        return <path d="M29 42 C30 22 70 22 71 42 C64 30 50 28 42 30 C36 32 32 36 29 42 Z" fill={L.hairColor} />;
      case 'bald':
        return (
          <g fill={L.hairColor}>
            <path d="M29 44 C29 38 31 35 33 34 L33 48 Z" />
            <path d="M71 44 C71 38 69 35 67 34 L67 48 Z" />
          </g>
        );
      case 'ponytail':
        return <path d="M29 43 C29 21 71 21 71 43 C62 31 44 29 29 43 Z" fill={L.hairColor} />;
      case 'curly':
        return (
          <g fill={L.hairColor}>
            {[
              [34, 30], [42, 26], [50, 25], [58, 26], [66, 30],
            ].map(([x, y]) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="6.5" />
            ))}
          </g>
        );
      case 'bob':
        return <path d="M28 40 C28 22 72 22 72 40 L72 34 C60 30 40 30 28 34 Z M28 34 C34 28 66 28 72 34 L72 40 C62 34 38 34 28 40 Z" fill={L.hairColor} />;
      case 'side':
        return (
          <g>
            <path d="M28 45 C25 19 75 17 72 43 C70 33 63 27 53 27 C45 27 38 30 34 35 C31 38 29 41 28 45 Z" fill={L.hairColor} />
            <path d="M40 24 C44 28 46 30 47 33" stroke="rgba(0,0,0,.25)" strokeWidth="1.6" fill="none" />
          </g>
        );
      case 'white':
        return <path d="M33 30 C38 22 62 22 67 30 C60 26 40 26 33 30 Z" fill={L.hairColor} />;
    }
  };
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className="char-av" role="img" aria-label={c.name}>
      <defs>
        <clipPath id={clip}>{round ? <circle cx="50" cy="50" r="50" /> : <rect width="100" height="100" rx="22" />}</clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <rect width="100" height="100" fill={L.bg} />
        <circle cx="50" cy="50" r="40" fill="rgba(255,255,255,.18)" />
        {hairBack()}
        {/* épaules et cou */}
        <path d="M12 102 C12 80 30 71 50 71 C70 71 88 80 88 102 Z" fill={L.shirt} />
        <path d="M43 60 L57 60 L57 72 C54 76 46 76 43 72 Z" fill={L.skin} />
        <path d="M43 64 L57 64 L57 68 C53 70 47 70 43 68 Z" fill="rgba(0,0,0,.12)" />
        {/* tête */}
        <circle cx="30" cy="47" r="4.5" fill={L.skin} />
        <circle cx="70" cy="47" r="4.5" fill={L.skin} />
        <ellipse cx="50" cy="45" rx="20" ry="23" fill={L.skin} />
        {L.beard && <path d="M30 46 C31 66 41 71 50 71 C59 71 69 66 70 46 C66 57 59 60 50 60 C41 60 34 57 30 46 Z" fill={L.hairColor} />}
        {hairFront()}
        {L.beret && (
          <g>
            <ellipse cx="47" cy="25" rx="23" ry="8.5" fill="#1b1b1f" transform="rotate(-8 47 25)" />
            <rect x="45" y="14" width="3" height="5" rx="1.5" fill="#1b1b1f" />
          </g>
        )}
        {/* visage */}
        <path d="M38 39.5 Q42 37.5 46 39.5" stroke={ink} strokeWidth="1.8" fill="none" strokeLinecap="round" opacity=".75" />
        <path d="M54 39.5 Q58 37.5 62 39.5" stroke={ink} strokeWidth="1.8" fill="none" strokeLinecap="round" opacity=".75" />
        <circle cx="42" cy="45" r="2.7" fill={ink} />
        <circle cx="58" cy="45" r="2.7" fill={ink} />
        <circle cx="43" cy="44" r=".9" fill="#fff" />
        <circle cx="59" cy="44" r=".9" fill="#fff" />
        <circle cx="37" cy="52" r="3.4" fill="#ff6b6b" opacity=".22" />
        <circle cx="63" cy="52" r="3.4" fill="#ff6b6b" opacity=".22" />
        <path d="M49 47 Q50 51 48 52" stroke="rgba(0,0,0,.25)" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        {L.lipstick ? (
          <path d="M44 56 Q50 61 56 56 Q50 58.5 44 56 Z" fill="#d81b3c" stroke="#d81b3c" strokeWidth="1.6" strokeLinejoin="round" />
        ) : (
          <path d="M44 56 Q50 61 56 56" stroke={ink} strokeWidth="1.9" fill="none" strokeLinecap="round" />
        )}
        {L.freckles && (
          <g fill="#b5653a" opacity=".55">
            <circle cx="36" cy="50" r=".9" />
            <circle cx="39" cy="52" r=".9" />
            <circle cx="35" cy="53" r=".9" />
            <circle cx="64" cy="50" r=".9" />
            <circle cx="61" cy="52" r=".9" />
            <circle cx="65" cy="53" r=".9" />
          </g>
        )}
        {L.moustache && <path d="M40 54.5 C44 50.5 48 52 50 53.5 C52 52 56 50.5 60 54.5 C56 56.5 52 56 50 55 C48 56 44 56.5 40 54.5 Z" fill={L.hairColor === '#9aa0a8' ? '#7d838c' : L.hairColor} />}
        {L.glasses === 'round' && (
          <g stroke="#1b1b1f" strokeWidth="1.9" fill="rgba(255,255,255,.12)">
            <circle cx="42" cy="45" r="6" />
            <circle cx="58" cy="45" r="6" />
            <path d="M48 45 L52 45" fill="none" />
          </g>
        )}
        {L.glasses === 'square' && (
          <g stroke="#1b1b1f" strokeWidth="2" fill="rgba(255,255,255,.12)">
            <rect x="35" y="40" width="13" height="10" rx="2.5" />
            <rect x="52" y="40" width="13" height="10" rx="2.5" />
            <path d="M48 45 L52 45" fill="none" />
          </g>
        )}
        {L.earrings && (
          <g fill="#ffd23f">
            <circle cx="30" cy="53" r="2.2" />
            <circle cx="70" cy="53" r="2.2" />
          </g>
        )}
        {L.headphones && (
          <g>
            <path d="M27 46 C26 16 74 16 73 46" stroke="#1b1b1f" strokeWidth="5" fill="none" />
            <rect x="21" y="40" width="10" height="15" rx="4" fill="#e2453c" />
            <rect x="69" y="40" width="10" height="15" rx="4" fill="#e2453c" />
          </g>
        )}
        {L.pearls && (
          <g fill="#fffaf0" stroke="rgba(0,0,0,.15)" strokeWidth=".5">
            {[37, 41.5, 46, 50.5, 55, 59.5, 64].map((x, i) => (
              <circle key={x} cx={x} cy={75 + Math.abs(i - 3) * -0.9 + 2} r="2.2" />
            ))}
          </g>
        )}
        {L.bowtie && (
          <g fill="#e2453c">
            <path d="M50 76 L41 71 L41 81 Z" />
            <path d="M50 76 L59 71 L59 81 Z" />
            <circle cx="50" cy="76" r="2.2" />
          </g>
        )}
      </g>
    </svg>
  );
}
