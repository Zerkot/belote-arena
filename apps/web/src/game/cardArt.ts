// Dessins originaux des cartes (SVG) : enseignes traditionnelles et figures en portrait double.
// Aucun visuel tiers : tout est généré ici.
import { Card, Rank, Suit, rankOf, suitOf } from '@belote/engine';

export type DeckStyle = 'classique' | 'quatre' | 'epure';
export type BackColor = 'bordeaux' | 'bleu' | 'vert';

export const DECK_STYLES: { id: DeckStyle; name: string; blurb: string }[] = [
  { id: 'classique', name: 'Classique', blurb: 'Figures dessinées, enseignes traditionnelles' },
  { id: 'quatre', name: '4 couleurs', blurb: 'Carreau bleu, trèfle vert : lisible au premier coup d’œil' },
  { id: 'epure', name: 'Épuré', blurb: 'Minimaliste, gros index' },
];
export const BACK_COLORS: { id: BackColor; name: string; a: string; b: string }[] = [
  { id: 'bordeaux', name: 'Bordeaux', a: '#a31f33', b: '#c22f44' },
  { id: 'bleu', name: 'Bleu', a: '#1f3f8f', b: '#2e56b3' },
  { id: 'vert', name: 'Vert', a: '#155c43', b: '#1f7a59' },
];

const W = 200;
const H = 284;
const CX = W / 2;
const CY = H / 2;

const INK = { S: '#151515', H: '#c8102e', D: '#c8102e', C: '#151515' } as const;
const INK4 = { S: '#151515', H: '#d0021b', D: '#1a5fd0', C: '#14883a' } as const;

// Enseignes dessinées dans une boîte 100×100 centrée en (50, 50)
const SUIT_PATH: Record<Suit, string> = {
  H: 'M50 90C22 68 5 52 5 31 5 15 17 5 30 5c9 0 16 5 20 13 4-8 11-13 20-13 13 0 25 10 25 26 0 21-17 37-45 59Z',
  D: 'M50 3Q69 27 90 50 69 73 50 97 31 73 10 50 31 27 50 3Z',
  S: 'M50 4c12 19 44 36 44 58 0 14-10 22-22 22-9 0-15-5-18-11 1 9 4 17 10 23H36c6-6 9-14 10-23-3 6-9 11-18 11C16 84 6 76 6 62 6 40 38 23 50 4Z',
  C: 'M50 8a19 19 0 0 1 17 28 19 19 0 1 1-12 31c1 11 5 20 11 27H34c6-7 10-16 11-27a19 19 0 1 1-12-31A19 19 0 0 1 50 8Z',
};

function pip(s: Suit, x: number, y: number, size: number, color: string, flip = false) {
  const k = size / 100;
  const rot = flip ? ` rotate(180 50 50)` : '';
  return `<path d="${SUIT_PATH[s]}" fill="${color}" transform="translate(${x - size / 2} ${y - size / 2}) scale(${k})${rot}"/>`;
}

// Disposition des enseignes (7 à 10), en coordonnées de carte
const COLS = [60, CX, 140];
const LAYOUT: Partial<Record<Rank, [number, number][]>> = {
  '7': [[0, 48], [2, 48], [1, 95], [0, 142], [2, 142], [0, 236], [2, 236]],
  '8': [[0, 48], [2, 48], [1, 95], [0, 142], [2, 142], [1, 189], [0, 236], [2, 236]],
  '9': [[0, 48], [2, 48], [0, 111], [2, 111], [1, 142], [0, 173], [2, 173], [0, 236], [2, 236]],
  T: [[0, 48], [2, 48], [1, 80], [0, 111], [2, 111], [0, 173], [2, 173], [1, 204], [0, 236], [2, 236]],
};

const LABEL: Record<Rank, string> = { '7': '7', '8': '8', '9': '9', T: '10', J: 'V', Q: 'D', K: 'R', A: 'A' };

function corners(r: Rank, s: Suit, color: string, big: boolean) {
  const fs = big ? 46 : 40;
  const ten = r === 'T';
  const base = big ? 46 : 42;
  const text = `<text x="21" y="${base}" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-weight="700" font-size="${ten ? fs - 8 : fs}" letter-spacing="${ten ? -3 : 0}" fill="${color}">${LABEL[r]}</text>`;
  const p = pip(s, 21, base + 20, big ? 24 : 21, color);
  const one = `<g>${text}${p}</g>`;
  return `${one}<g transform="rotate(180 ${CX} ${CY})">${text}${p}</g>`;
}

// ----------------------------------------------------------------------------- figures

const C = { red: '#c8102e', blue: '#23479a', gold: '#f2b705', black: '#1d1d1d', green: '#2f7d32', skin: '#f6d3b1', line: '#2a2320', cream: '#fff8e8', white: '#ffffff', steel: '#cdd6de' };

interface Scheme {
  robe: string;
  panel: string;
  trim: string;
  hair: string;
}

function scheme(r: Rank, s: Suit): Scheme {
  const black = s === 'S' || s === 'C';
  const base: Record<Suit, Scheme> = {
    H: { robe: C.red, panel: C.gold, trim: C.blue, hair: '#6b3e1e' },
    D: { robe: C.blue, panel: C.red, trim: C.gold, hair: '#d9a441' },
    S: { robe: C.black, panel: C.blue, trim: C.gold, hair: '#2a1a10' },
    C: { robe: C.blue, panel: C.gold, trim: C.red, hair: '#8a5a2b' },
  };
  const sc = { ...base[s] };
  if (r === 'K') sc.hair = black ? '#9b9b9b' : '#e6e6e6';
  if (r === 'J' && black) sc.robe = C.red;
  return sc;
}

/** Demi-figure (moitié haute du cadre). Le cadre va de y=28 à y=142. */
function halfFigure(r: Rank, s: Suit, ink: string) {
  const sc = scheme(r, s);
  const L = C.line;
  const parts: string[] = [];
  // Attributs derrière le corps
  if (r === 'K') {
    parts.push(
      `<rect x="57" y="34" width="6" height="104" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
      `<path d="M57 34 L60 26 L63 34Z" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
    );
  }
  if (r === 'J') {
    parts.push(
      `<rect x="140" y="30" width="4" height="110" fill="#7a4a22" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M142 26 L148 36 L142 40Z" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
      `<path d="M144 42 Q160 46 158 62 Q150 56 144 58Z" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
      `<path d="M140 44 Q130 48 132 58 Q136 54 140 55Z" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
    );
  }
  if (r === 'Q') {
    // voile
    parts.push(`<path d="M80 60 Q76 84 70 106 L130 106 Q124 84 120 60 Q100 50 80 60Z" fill="${sc.trim}" stroke="${L}" stroke-width="1"/>`);
  }
  // Corps
  parts.push(
    `<path d="M44 142 L44 124 Q48 104 74 98 L126 98 Q152 104 156 124 L156 142Z" fill="${sc.robe}" stroke="${L}" stroke-width="1.2"/>`,
    `<path d="M50 126 Q54 108 74 103" fill="none" stroke="${sc.trim}" stroke-width="4"/>`,
    `<path d="M150 126 Q146 108 126 103" fill="none" stroke="${sc.trim}" stroke-width="4"/>`,
    `<rect x="85" y="100" width="30" height="42" fill="${sc.panel}" stroke="${L}" stroke-width="1"/>`,
  );
  // Motif du plastron
  for (const [x, y] of [[100, 110], [92, 124], [108, 124], [100, 137]] as const) {
    parts.push(`<path d="M${x} ${y - 5} L${x + 5} ${y} L${x} ${y + 5} L${x - 5} ${y}Z" fill="${sc.robe}"/>`);
  }
  parts.push(`<line x1="100" y1="100" x2="100" y2="142" stroke="${L}" stroke-width=".8"/>`);
  // Cou + fraise
  parts.push(`<rect x="94" y="84" width="12" height="12" fill="${C.skin}" stroke="${L}" stroke-width=".8"/>`);
  for (let x = 76; x <= 124; x += 6) parts.push(`<circle cx="${x}" cy="98" r="4.4" fill="${C.white}" stroke="${L}" stroke-width=".8"/>`);
  // Cheveux arrière (dame : longs)
  if (r === 'Q') parts.push(`<path d="M84 62 Q80 84 86 94 L114 94 Q120 84 116 62Z" fill="${sc.hair}" stroke="${L}" stroke-width=".8"/>`);
  // Tête
  parts.push(`<ellipse cx="100" cy="72" rx="14" ry="16" fill="${C.skin}" stroke="${L}" stroke-width="1"/>`);
  // Visage
  parts.push(
    `<path d="M92 66 Q95 64 98 66 M102 66 Q105 64 108 66" fill="none" stroke="${L}" stroke-width="1"/>`,
    `<circle cx="95" cy="69.5" r="1.5" fill="${L}"/><circle cx="105" cy="69.5" r="1.5" fill="${L}"/>`,
    `<path d="M100 70 L98 78 L101.5 78" fill="none" stroke="${L}" stroke-width=".9"/>`,
    `<circle cx="92" cy="77" r="2.6" fill="#f0a8a0" opacity=".7"/><circle cx="108" cy="77" r="2.6" fill="#f0a8a0" opacity=".7"/>`,
  );
  if (r === 'K') {
    parts.push(
      `<path d="M86 70 Q86 92 100 96 Q114 92 114 70 Q112 82 106 84 Q100 80 94 84 Q88 82 86 70Z" fill="${sc.hair}" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M95 83 Q100 81 105 83" fill="none" stroke="${L}" stroke-width="1"/>`,
      `<path d="M86 60 Q84 70 86 74 M114 60 Q116 70 114 74" fill="none" stroke="${sc.hair}" stroke-width="5"/>`,
    );
  } else {
    parts.push(`<path d="M95 83 Q100 86 105 83" fill="none" stroke="${C.red}" stroke-width="1.6" stroke-linecap="round"/>`);
  }
  if (r === 'J') {
    parts.push(
      `<path d="M86 66 Q86 56 100 55 Q114 56 114 66 Q108 60 100 60 Q92 60 86 66Z" fill="${sc.hair}"/>`,
      `<path d="M95 80 Q100 78 105 80" fill="none" stroke="${sc.hair}" stroke-width="2"/>`,
    );
  }
  // Coiffes
  if (r === 'K') {
    parts.push(
      `<path d="M84 58 L84 42 L91 51 L95.5 37 L100 49 L104.5 37 L109 51 L116 42 L116 58Z" fill="${C.gold}" stroke="${L}" stroke-width="1"/>`,
      `<rect x="83" y="54" width="34" height="6" fill="${C.red}" stroke="${L}" stroke-width=".8"/>`,
      `<circle cx="95.5" cy="37" r="2" fill="${C.red}"/><circle cx="104.5" cy="37" r="2" fill="${C.red}"/><circle cx="100" cy="57" r="1.8" fill="${C.gold}"/>`,
    );
  } else if (r === 'Q') {
    parts.push(
      `<path d="M87 58 L87 49 L93 54 L100 44 L107 54 L113 49 L113 58Z" fill="${C.gold}" stroke="${L}" stroke-width="1"/>`,
      `<circle cx="100" cy="44" r="2.2" fill="${C.red}"/><rect x="86" y="56" width="28" height="4" fill="${sc.panel}" stroke="${L}" stroke-width=".7"/>`,
    );
  } else {
    parts.push(
      `<path d="M80 58 Q82 44 100 42 Q118 44 120 58 Q100 52 80 58Z" fill="${sc.robe}" stroke="${L}" stroke-width="1"/>`,
      `<ellipse cx="100" cy="58" rx="21" ry="4" fill="${sc.trim}" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M112 46 Q126 30 136 34 Q124 38 116 50Z" fill="${C.gold}" stroke="${L}" stroke-width=".8"/>`,
    );
  }
  // Mains / attributs devant
  if (r === 'K') {
    parts.push(
      `<rect x="49" y="102" width="22" height="5" rx="2" fill="${C.gold}" stroke="${L}" stroke-width=".8"/>`,
      `<rect x="57" y="107" width="6" height="12" fill="#7a4a22" stroke="${L}" stroke-width=".8"/>`,
      `<circle cx="60" cy="122" r="5.5" fill="${C.skin}" stroke="${L}" stroke-width=".8"/>`,
    );
  }
  if (r === 'Q') {
    parts.push(
      `<path d="M136 138 Q134 104 137 76" fill="none" stroke="${C.green}" stroke-width="2.4"/>`,
      `<path d="M137 96 Q146 90 148 82 Q140 86 137 92Z" fill="${C.green}"/>`,
      `<path d="M129 72 Q130 60 137 56 Q144 60 145 72 Q141 68 137 74 Q133 68 129 72Z" fill="${C.red}" stroke="${L}" stroke-width=".8"/>`,
      `<circle cx="136" cy="112" r="5.5" fill="${C.skin}" stroke="${L}" stroke-width=".8"/>`,
    );
  }
  if (r === 'J') parts.push(`<circle cx="142" cy="116" r="5.5" fill="${C.skin}" stroke="${L}" stroke-width=".8"/>`);
  // Enseigne dans le cadre
  const px = r === 'K' ? 145 : 55;
  parts.push(pip(s, px, 44, 18, ink));
  return parts.join('');
}

function court(r: Rank, s: Suit, ink: string) {
  const half = halfFigure(r, s, ink);
  return [
    `<rect x="38" y="28" width="124" height="228" rx="3" fill="${C.cream}" stroke="${ink}" stroke-width="1.6"/>`,
    `<svg x="38" y="28" width="124" height="114" viewBox="38 28 124 114" overflow="hidden">${half}</svg>`,
    `<g transform="rotate(180 ${CX} ${CY})"><svg x="38" y="28" width="124" height="114" viewBox="38 28 124 114" overflow="hidden">${half}</svg></g>`,
    `<line x1="38" y1="${CY}" x2="162" y2="${CY}" stroke="${ink}" stroke-width="1.2"/>`,
  ].join('');
}

function ace(s: Suit, ink: string) {
  return [
    `<circle cx="${CX}" cy="${CY}" r="54" fill="none" stroke="${ink}" stroke-width="1" opacity=".25"/>`,
    pip(s, CX, CY, 84, ink),
  ].join('');
}

const cache = new Map<string, string>();

export function cardSvg(card: Card, style: Exclude<DeckStyle, 'epure'>): string {
  const key = `${style}:${card}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const r = rankOf(card);
  const s = suitOf(card);
  const ink = (style === 'quatre' ? INK4 : INK)[s];
  let body: string;
  if (r === 'A') body = ace(s, ink);
  else if (r === 'J' || r === 'Q' || r === 'K') body = court(r, s, ink);
  else body = LAYOUT[r]!.map(([c, y]) => pip(s, COLS[c]!, y, 36, ink, y > CY)).join('');
  const svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" preserveAspectRatio="none"><rect width="${W}" height="${H}" rx="14" fill="#fffdf7"/>${body}${corners(r, s, ink, style === 'quatre')}</svg>`;
  cache.set(key, svg);
  return svg;
}
