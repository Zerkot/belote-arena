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

const C = {
  red: '#c8102e',
  redDark: '#8f0b21',
  blue: '#21468f',
  blueDark: '#142c5e',
  gold: '#f2b705',
  goldDark: '#b07f00',
  black: '#1d1d1d',
  green: '#2f7d32',
  skin: '#f7d7b8',
  skinShade: '#e8b48f',
  lip: '#b5313c',
  line: '#2a2320',
  cream: '#fffaf0',
  white: '#ffffff',
  steel: '#d5dde4',
};

interface Scheme {
  robe: string;
  robeDark: string;
  panel: string;
  trim: string;
  hair: string;
}

function scheme(r: Rank, s: Suit): Scheme {
  const base: Record<Suit, Scheme> = {
    H: { robe: C.red, robeDark: C.redDark, panel: C.gold, trim: C.blue, hair: '#6b3e1e' },
    D: { robe: C.blue, robeDark: C.blueDark, panel: C.red, trim: C.gold, hair: '#c58b2c' },
    S: { robe: C.blue, robeDark: C.blueDark, panel: C.gold, trim: C.red, hair: '#2a1a10' },
    C: { robe: C.red, robeDark: C.redDark, panel: C.blue, trim: C.gold, hair: '#7a4a22' },
  };
  const sc = { ...base[s] };
  if (r === 'K') sc.hair = s === 'S' || s === 'C' ? '#8d8d8d' : '#dcdcdc';
  if (r === 'Q' && (s === 'S' || s === 'D')) sc.hair = '#3b2412';
  if (r === 'J') [sc.robe, sc.panel] = [sc.panel === C.gold ? sc.robe : sc.panel, sc.panel === C.gold ? C.gold : sc.robe];
  return sc;
}

const L = C.line;

/** Visage de face, centré en (100, 70). */
function face(r: Rank, sc: Scheme) {
  const p: string[] = [];
  // Ovale du visage (menton plus fin)
  p.push(
    `<path d="M84.5 66 Q84.5 50 100 50 Q115.5 50 115.5 66 Q115.5 82 108 89 Q104 92.5 100 92.5 Q96 92.5 92 89 Q84.5 82 84.5 66Z" fill="${C.skin}" stroke="${L}" stroke-width="1"/>`,
    // ombre douce côté gauche
    `<path d="M86 66 Q86 80 92 88 Q95 91 99 92 Q92 84 91 70 Q91 58 97 52 Q86 55 86 66Z" fill="${C.skinShade}" opacity=".45"/>`,
  );
  // Sourcils
  const brow = r === 'K' ? '#7a7a7a' : sc.hair;
  p.push(
    `<path d="M89 62.5 Q93.5 59.5 98 62" fill="none" stroke="${brow}" stroke-width="1.7" stroke-linecap="round"/>`,
    `<path d="M102 62 Q106.5 59.5 111 62.5" fill="none" stroke="${brow}" stroke-width="1.7" stroke-linecap="round"/>`,
  );
  // Yeux en amande
  for (const x of [94, 106]) {
    p.push(
      `<path d="M${x - 4.6} 67 Q${x} 63.4 ${x + 4.6} 67 Q${x} 69.6 ${x - 4.6} 67Z" fill="${C.white}" stroke="${L}" stroke-width=".8"/>`,
      `<circle cx="${x}" cy="66.8" r="1.9" fill="#3b5a7a"/><circle cx="${x}" cy="66.8" r=".9" fill="${L}"/>`,
      `<circle cx="${x + 0.6}" cy="66.2" r=".45" fill="#fff"/>`,
      `<path d="M${x - 4.6} 67 Q${x} 63.4 ${x + 4.6} 67" fill="none" stroke="${L}" stroke-width="1.2"/>`,
    );
  }
  // Nez
  p.push(
    `<path d="M100.5 67 Q99.6 73 98 76.6 Q99.6 78 101 77.6 Q102.4 77.8 103 76.8" fill="none" stroke="${L}" stroke-width=".9" stroke-linecap="round"/>`,
    `<path d="M101.5 68 Q102.4 73 102.8 76" fill="none" stroke="${C.skinShade}" stroke-width="1.4" opacity=".7"/>`,
  );
  // Joues
  p.push(`<ellipse cx="90.5" cy="76" rx="3.6" ry="2.4" fill="#ee9c94" opacity=".45"/><ellipse cx="109.5" cy="76" rx="3.6" ry="2.4" fill="#ee9c94" opacity=".45"/>`);
  // Bouche
  p.push(
    `<path d="M95.2 82.4 Q97.6 81 100 82 Q102.4 81 104.8 82.4 Q100 84.2 95.2 82.4Z" fill="${C.lip}"/>`,
    `<path d="M96 82.6 Q100 86.6 104 82.6 Q100 84.4 96 82.6Z" fill="#d24c55"/>`,
  );
  return p.join('');
}

/** Demi-figure (moitié haute du cadre). Le cadre va de y=28 à y=142. */
function halfFigure(r: Rank, s: Suit, ink: string) {
  const sc = scheme(r, s);
  const p: string[] = [];

  // ---- Arrière-plan : attributs
  if (r === 'K') {
    p.push(
      `<path d="M55 140 L55 40 L58 30 L61 40 L61 140Z" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
      `<line x1="58" y1="40" x2="58" y2="138" stroke="#9aa6b0" stroke-width="1"/>`,
    );
  }
  if (r === 'J') {
    p.push(
      `<rect x="141" y="34" width="4.4" height="108" fill="#8a5a2b" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M143.2 22 L148.5 34 L143.2 38 L137.9 34Z" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
      `<path d="M145.4 40 Q162 42 160 60 Q153 53 145.4 55Z" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
      `<path d="M141 41 Q131 45 133 55 Q136 51 141 52Z" fill="${C.steel}" stroke="${L}" stroke-width="1"/>`,
    );
  }
  if (r === 'Q') {
    // voile
    p.push(`<path d="M84 52 Q72 76 68 104 L132 104 Q128 76 116 52 Q100 42 84 52Z" fill="${sc.trim}" stroke="${L}" stroke-width="1"/>`);
    p.push(`<path d="M86 56 Q78 78 75 102 M114 56 Q122 78 125 102" fill="none" stroke="${C.white}" stroke-width="1" opacity=".55"/>`);
  }
  if (r === 'J' || r === 'Q') {
    // cheveux longs derrière les épaules
    p.push(`<path d="M84 60 Q78 80 82 98 L92 96 Q86 80 90 64Z M116 60 Q122 80 118 98 L108 96 Q114 80 110 64Z" fill="${sc.hair}" stroke="${L}" stroke-width=".8"/>`);
  }

  // ---- Corps
  p.push(
    `<path d="M40 142 L40 124 Q43 103 70 96 L130 96 Q157 103 160 124 L160 142Z" fill="${sc.robe}" stroke="${L}" stroke-width="1.2"/>`,
    // plis
    `<path d="M52 142 Q54 120 66 104 M148 142 Q146 120 134 104" fill="none" stroke="${sc.robeDark}" stroke-width="2.2" opacity=".7"/>`,
    // galons des manches
    `<path d="M44 128 Q48 110 66 101" fill="none" stroke="${sc.trim}" stroke-width="5"/>`,
    `<path d="M156 128 Q152 110 134 101" fill="none" stroke="${sc.trim}" stroke-width="5"/>`,
    `<path d="M44 128 Q48 110 66 101 M156 128 Q152 110 134 101" fill="none" stroke="${L}" stroke-width=".6" stroke-dasharray="1.5 2.5"/>`,
    // plastron
    `<path d="M84 99 L116 99 L113 142 L87 142Z" fill="${sc.panel}" stroke="${L}" stroke-width="1"/>`,
  );
  for (let y = 108; y < 142; y += 11) {
    // motif en quatre-feuilles (pas de losange : on ne doit pas le confondre avec un carreau)
    p.push(
      `<g fill="${sc.robe}" stroke="${L}" stroke-width=".4"><circle cx="100" cy="${y - 2.6}" r="2.3"/><circle cx="100" cy="${y + 2.6}" r="2.3"/><circle cx="97.4" cy="${y}" r="2.3"/><circle cx="102.6" cy="${y}" r="2.3"/></g>`,
      `<circle cx="100" cy="${y}" r="1.2" fill="${sc.trim}"/>`,
    );
    p.push(`<circle cx="90" cy="${y + 4}" r="1.4" fill="${sc.robe}"/><circle cx="110" cy="${y + 4}" r="1.4" fill="${sc.robe}"/>`);
  }
  // Cou
  p.push(`<path d="M94 86 L94 98 L106 98 L106 86Z" fill="${C.skin}" stroke="${L}" stroke-width=".8"/>`);
  p.push(`<path d="M94 90 Q100 93 106 90 L106 86 L94 86Z" fill="${C.skinShade}" opacity=".5"/>`);
  // Col : hermine (roi), perles (dame), fraise (valet)
  if (r === 'K') {
    p.push(`<path d="M68 99 Q100 112 132 99 L130 92 Q100 104 70 92Z" fill="${C.white}" stroke="${L}" stroke-width=".9"/>`);
    for (let k = 0; k < 7; k++) {
      const x = 76 + k * 8;
      const y = 99 + Math.sin((k / 6) * Math.PI) * 5;
      p.push(`<path d="M${x} ${y - 2} L${x + 1.2} ${y + 1.5} L${x - 1.2} ${y + 1.5}Z" fill="${L}"/>`);
    }
  } else if (r === 'Q') {
    p.push(`<path d="M78 98 Q100 108 122 98" fill="none" stroke="${sc.trim}" stroke-width="4"/>`);
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const x = 86 + t * 28;
      const y = 97 + Math.sin(t * Math.PI) * 6;
      p.push(`<circle cx="${x}" cy="${y}" r="1.9" fill="${C.white}" stroke="${L}" stroke-width=".5"/>`);
    }
    p.push(`<ellipse cx="100" cy="107" rx="2.6" ry="3.4" fill="${C.red}" stroke="${L}" stroke-width=".6"/>`);
  } else {
    for (let x = 78; x <= 122; x += 5.5) p.push(`<circle cx="${x}" cy="97" r="4" fill="${C.white}" stroke="${L}" stroke-width=".7"/>`);
  }

  // ---- Tête
  p.push(face(r, sc));
  if (r === 'K') {
    // cheveux, barbe et moustache
    p.push(
      `<path d="M84.5 60 Q82 70 84 78 Q80 70 81 60 Q82 52 88 50Z M115.5 60 Q118 70 116 78 Q120 70 119 60 Q118 52 112 50Z" fill="${sc.hair}" stroke="${L}" stroke-width=".7"/>`,
      `<path d="M85 74 Q85 92 92 98 Q96 103 100 103 Q104 103 108 98 Q115 92 115 74 Q112 84 106 86 Q103 84.5 100 85 Q97 84.5 94 86 Q88 84 85 74Z" fill="${sc.hair}" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M90 90 Q93 95 96 92 M99 95 Q100 99 101 95 M104 92 Q107 95 110 90" fill="none" stroke="${L}" stroke-width=".6" opacity=".7"/>`,
      `<path d="M90.5 81.4 Q95 78.4 100 80.6 Q105 78.4 109.5 81.4 Q106 82.6 100 81.8 Q94 82.6 90.5 81.4Z" fill="${sc.hair}" stroke="${L}" stroke-width=".6"/>`,
      `<path d="M96 83.2 Q100 84.6 104 83.2" fill="none" stroke="${C.lip}" stroke-width="1.4" stroke-linecap="round"/>`,
    );
  } else if (r === 'Q') {
    p.push(
      `<path d="M84.5 66 Q84 49 100 48 Q116 49 115.5 66 Q113 57 106 54 Q102 56 100 53 Q98 56 94 54 Q87 57 84.5 66Z" fill="${sc.hair}" stroke="${L}" stroke-width=".8"/>`,
      `<circle cx="84.6" cy="76" r="1.8" fill="${C.gold}" stroke="${L}" stroke-width=".5"/><circle cx="115.4" cy="76" r="1.8" fill="${C.gold}" stroke="${L}" stroke-width=".5"/>`,
    );
  } else {
    p.push(
      `<path d="M84.5 64 Q83 52 92 50 Q100 47 108 50 Q117 52 115.5 64 Q112 58 106 57 Q100 59 94 57 Q88 58 84.5 64Z" fill="${sc.hair}" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M93 80.6 Q96.5 79 100 80.4 Q103.5 79 107 80.6" fill="none" stroke="${sc.hair}" stroke-width="1.6" stroke-linecap="round"/>`,
    );
  }

  // ---- Coiffes
  if (r === 'K') {
    p.push(
      `<path d="M82 52 L80 33 L88 42 L94 27 L100 39 L106 27 L112 42 L120 33 L118 52Z" fill="${C.gold}" stroke="${L}" stroke-width="1"/>`,
      `<path d="M83 49 L117 49" stroke="${C.goldDark}" stroke-width="1"/>`,
      `<rect x="81" y="49" width="38" height="7" rx="1.5" fill="${C.gold}" stroke="${L}" stroke-width=".9"/>`,
      `<circle cx="90" cy="52.5" r="1.9" fill="${C.red}"/><circle cx="100" cy="52.5" r="2.1" fill="${sc.trim === C.gold ? C.blue : sc.trim}"/><circle cx="110" cy="52.5" r="1.9" fill="${C.red}"/>`,
      `<circle cx="80" cy="33" r="1.8" fill="${C.gold}" stroke="${L}" stroke-width=".6"/><circle cx="94" cy="27" r="1.8" fill="${C.gold}" stroke="${L}" stroke-width=".6"/><circle cx="106" cy="27" r="1.8" fill="${C.gold}" stroke="${L}" stroke-width=".6"/><circle cx="120" cy="33" r="1.8" fill="${C.gold}" stroke="${L}" stroke-width=".6"/>`,
      `<path d="M88 45 L100 41 L112 45" fill="none" stroke="${C.red}" stroke-width="1.4"/>`,
    );
  } else if (r === 'Q') {
    p.push(
      `<path d="M86 52 L85 41 Q89.5 46 93 39 Q96.5 45 100 35 Q103.5 45 107 39 Q110.5 46 115 41 L114 52Z" fill="${C.gold}" stroke="${L}" stroke-width="1"/>`,
      `<rect x="85" y="49.5" width="30" height="4.5" rx="1.5" fill="${C.gold}" stroke="${L}" stroke-width=".8"/>`,
      `<circle cx="100" cy="35" r="2.2" fill="${C.white}" stroke="${L}" stroke-width=".5"/><circle cx="93" cy="39" r="1.6" fill="${C.white}" stroke="${L}" stroke-width=".5"/><circle cx="107" cy="39" r="1.6" fill="${C.white}" stroke="${L}" stroke-width=".5"/>`,
      `<circle cx="100" cy="51.7" r="1.6" fill="${C.red}"/>`,
    );
  } else {
    p.push(
      `<path d="M112 46 Q128 26 140 30 Q130 33 124 40 Q132 36 138 38 Q126 42 116 50Z" fill="${C.white}" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M78 56 Q78 38 100 36 Q122 38 122 56 Q100 50 78 56Z" fill="${sc.robe}" stroke="${L}" stroke-width="1"/>`,
      `<path d="M76 57 Q100 49 124 57 Q124 61 120 61 Q100 55 80 61 Q76 61 76 57Z" fill="${sc.trim}" stroke="${L}" stroke-width=".9"/>`,
      `<circle cx="113" cy="49" r="2.2" fill="${C.gold}" stroke="${L}" stroke-width=".5"/>`,
    );
  }

  // ---- Mains et objets tenus
  if (r === 'K') {
    p.push(
      `<path d="M47 103 L69 103 L69 108 L47 108Z" fill="${C.gold}" stroke="${L}" stroke-width=".8"/>`,
      `<rect x="55" y="108" width="6" height="12" fill="#7a4a22" stroke="${L}" stroke-width=".8"/>`,
      `<ellipse cx="58" cy="123" rx="6" ry="5" fill="${C.skin}" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M53 121 L63 121 M53 124 L63 124" stroke="${L}" stroke-width=".5" opacity=".6"/>`,
    );
  }
  if (r === 'Q') {
    p.push(
      `<path d="M137 140 Q135 104 138 72" fill="none" stroke="${C.green}" stroke-width="2.4"/>`,
      `<path d="M138 98 Q148 92 150 82 Q141 86 138 93Z M137 112 Q128 108 126 100 Q134 102 137 108Z" fill="${C.green}" stroke="${L}" stroke-width=".5"/>`,
      `<circle cx="138" cy="66" r="7.5" fill="${C.red}" stroke="${L}" stroke-width=".8"/>`,
      `<path d="M138 60 Q133 63 134 67 Q138 64 142 67 Q143 63 138 60Z M134 68 Q138 73 142 68" fill="none" stroke="${C.redDark}" stroke-width=".9"/>`,
      `<ellipse cx="137" cy="116" rx="6" ry="5" fill="${C.skin}" stroke="${L}" stroke-width=".8"/>`,
    );
  }
  if (r === 'J') p.push(`<ellipse cx="143" cy="118" rx="6" ry="5" fill="${C.skin}" stroke="${L}" stroke-width=".8"/>`);

  // Enseigne dans le cadre, sur un médaillon blanc pour qu'elle se détache du dessin
  const bx = r === 'K' ? 146 : 54;
  p.push(
    `<circle cx="${bx}" cy="43" r="12.5" fill="${C.white}" stroke="${ink}" stroke-width="1.8"/>`,
    `<circle cx="${bx}" cy="43" r="10" fill="none" stroke="${ink}" stroke-width=".6" opacity=".5"/>`,
    pip(s, bx, 43, 14, ink),
  );
  return p.join('');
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
