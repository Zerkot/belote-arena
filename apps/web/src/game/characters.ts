// Personnages de l'entraînement : chacun a une cote Elo (comme les robots des sites d'échecs).
// L'Elo règle la force de l'IA (voir skillFor dans le moteur) ; jouer contre eux ne change pas ta cote.
import { BOT_ELO_MAX, BOT_ELO_MIN } from '@belote/engine';

export type Hair = 'cap' | 'bun' | 'messy' | 'long' | 'bald' | 'ponytail' | 'curly' | 'bob' | 'side' | 'white';

export interface Character {
  id: string;
  name: string;
  elo: number;
  blurb: string;
  /** Apparence (avatar dessiné en SVG). */
  look: {
    bg: string;
    skin: string;
    hair: Hair;
    hairColor: string;
    shirt: string;
    glasses?: 'round' | 'square';
    moustache?: boolean;
    beard?: boolean;
    beret?: boolean;
    headphones?: boolean;
    earrings?: boolean;
    pearls?: boolean;
    bowtie?: boolean;
    freckles?: boolean;
    lipstick?: boolean;
  };
}

export const CHARACTERS: Character[] = [
  {
    id: 'leo',
    name: 'Léo',
    elo: 250,
    blurb: 'Vient d’apprendre. Joue un peu n’importe quelle carte.',
    look: { bg: '#5ec8f2', skin: '#f2c7a0', hair: 'cap', hairColor: '#e2453c', shirt: '#ffd23f', freckles: true },
  },
  {
    id: 'jeannette',
    name: 'Mamie Jeannette',
    elo: 400,
    blurb: 'Joue pour papoter. Oublie les atouts tombés.',
    look: { bg: '#f7a8c4', skin: '#f4d3b5', hair: 'bun', hairColor: '#d9d9de', shirt: '#7a5cc7', glasses: 'round', pearls: true },
  },
  {
    id: 'kevin',
    name: 'Kevin',
    elo: 600,
    blurb: 'Joue vite… souvent trop vite.',
    look: { bg: '#9be15d', skin: '#e8b48c', hair: 'messy', hairColor: '#5a3a22', shirt: '#2f3653', headphones: true },
  },
  {
    id: 'nadia',
    name: 'Nadia',
    elo: 800,
    blurb: 'Connaît les règles, pas encore les ruses.',
    look: { bg: '#ffb35c', skin: '#c98b62', hair: 'long', hairColor: '#2a1a12', shirt: '#1aa39a', earrings: true },
  },
  {
    id: 'bernard',
    name: 'Bernard',
    elo: 1000,
    blurb: 'Habitué du bar-tabac. Annonce fort, compte à moitié.',
    look: { bg: '#e2453c', skin: '#efbf98', hair: 'bald', hairColor: '#6b4a2e', shirt: '#2b4d8c', moustache: true, beret: true },
  },
  {
    id: 'sofia',
    name: 'Sofia',
    elo: 1200,
    blurb: 'Étudiante en maths : elle compte les atouts.',
    look: { bg: '#8f7cf0', skin: '#f0c9a6', hair: 'ponytail', hairColor: '#b5562a', shirt: '#ff8a65', glasses: 'round' },
  },
  {
    id: 'momo',
    name: 'Momo',
    elo: 1400,
    blurb: 'Le roi du café du coin. Coupe toujours au bon moment.',
    look: { bg: '#36c2a0', skin: '#b97a52', hair: 'curly', hairColor: '#1f140d', shirt: '#ffd23f', beard: true },
  },
  {
    id: 'colette',
    name: 'Colette',
    elo: 1600,
    blurb: 'Championne du club du jeudi. Ne laisse rien passer.',
    look: { bg: '#2f6fd6', skin: '#f3cfb0', hair: 'bob', hairColor: '#141414', shirt: '#e2453c', lipstick: true, earrings: true },
  },
  {
    id: 'colonel',
    name: 'Le Colonel',
    elo: 1800,
    blurb: 'Rigueur absolue. Ses enchères tombent juste.',
    look: { bg: '#3d4568', skin: '#eab995', hair: 'side', hairColor: '#9aa0a8', shirt: '#1d2a44', moustache: true, bowtie: true },
  },
  {
    id: 'prof',
    name: 'Le Professeur',
    elo: 2000,
    blurb: 'Se souvient de chaque carte. De chaque carte.',
    look: { bg: '#ffd23f', skin: '#f1c8a4', hair: 'white', hairColor: '#f2f2f2', shirt: '#4a2a6b', glasses: 'square', beard: true },
  },
];

export const charById = (id: string | null | undefined) => CHARACTERS.find((c) => c.id === id) ?? null;

export const clampElo = (e: number) => Math.max(BOT_ELO_MIN, Math.min(BOT_ELO_MAX, Math.round(e / 50) * 50));

/** Le personnage le plus proche de cet Elo, en évitant ceux déjà pris à la table. */
export function characterFor(elo: number, taken: string[] = []): Character {
  const pool = CHARACTERS.filter((c) => !taken.includes(c.id));
  return (pool.length ? pool : CHARACTERS).slice().sort((a, b) => Math.abs(a.elo - elo) - Math.abs(b.elo - elo) || a.elo - b.elo)[0]!;
}

/** Petit libellé de niveau, pour aider à choisir. */
export function eloLabel(elo: number): string {
  if (elo < 500) return 'Débutant';
  if (elo < 900) return 'Novice';
  if (elo < 1300) return 'Intermédiaire';
  if (elo < 1700) return 'Confirmé';
  return 'Expert';
}
