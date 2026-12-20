// Sons et musique synthétisés (aucun fichier audio) + vibrations courtes sur mobile.
// La musique d'ambiance est une composition originale, générée en direct : un swing « lounge de casino »
// (basse qui marche, cymbale ride, accords de piano, vibraphone).
import { safeStorage } from './state';
import { getPrefs } from './prefs';

let ctx: AudioContext | null = null;
let muted = safeStorage.get('ba.muted') === '1';

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  safeStorage.set('ba.muted', m ? '1' : '0');
  syncMusic();
}

function ac(): AudioContext | null {
  if (muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

// Les navigateurs n'autorisent le son qu'après un geste : on relance au premier toucher.
if (typeof window !== 'undefined') {
  const unlock = () => {
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);
}

let sfxBus: GainNode | null = null;
function sfx(a: AudioContext): AudioNode {
  if (!sfxBus) {
    sfxBus = a.createGain();
    sfxBus.gain.value = 0.9;
    sfxBus.connect(a.destination);
  }
  return sfxBus;
}

let noiseBuf: AudioBuffer | null = null;
function noise(a: AudioContext): AudioBuffer {
  if (!noiseBuf) {
    noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** Bruit filtré bref (cartes, cymbales, caisse claire). */
function hit(a: AudioContext, out: AudioNode, t: number, o: { type: BiquadFilterType; freq: number; q?: number; dur: number; vol: number }) {
  const src = a.createBufferSource();
  src.buffer = noise(a);
  const f = a.createBiquadFilter();
  f.type = o.type;
  f.frequency.value = o.freq;
  f.Q.value = o.q ?? 0.8;
  const g = a.createGain();
  g.gain.setValueAtTime(o.vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.5, o.dur + 0.05);
}

/** Note synthétisée avec enveloppe percussive. */
function note(
  a: AudioContext, out: AudioNode, t: number, freq: number, dur: number, vol: number,
  type: OscillatorType = 'sine', o: { attack?: number; cutoff?: number; detune?: number } = {},
) {
  const osc = a.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  if (o.detune) osc.detune.value = o.detune;
  const g = a.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + (o.attack ?? 0.006));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node: AudioNode = osc;
  if (o.cutoff) {
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.cutoff;
    node = osc.connect(f);
  }
  node.connect(g).connect(out);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// ---------------------------------------------------------------------------- bruitages

/** Carte posée : claquement sec + petit « toc » sur le tapis. */
export function playCardSound() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  hit(a, sfx(a), t, { type: 'bandpass', freq: 2200, q: 0.9, dur: 0.05, vol: 0.5 });
  note(a, sfx(a), t, 150, 0.09, 0.22, 'sine');
}

/** À toi de jouer : clochette claire. */
export function playTurnSound() {
  const a = ac();
  if (a) {
    const t = a.currentTime;
    note(a, sfx(a), t, hz(88), 0.55, 0.09, 'sine');
    note(a, sfx(a), t, hz(95), 0.4, 0.04, 'sine');
    note(a, sfx(a), t + 0.09, hz(100), 0.45, 0.05, 'sine');
  }
  vibrate(12);
}

/** Jetons qui s'entrechoquent (pli gagné par ton équipe). */
export function playChipsSound(n = 4) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  for (let i = 0; i < n; i++) {
    const at = t + i * 0.045 + Math.random() * 0.02;
    note(a, sfx(a), at, 2600 + Math.random() * 1400, 0.09, 0.06, 'triangle');
    hit(a, sfx(a), at, { type: 'highpass', freq: 5000, dur: 0.03, vol: 0.12 });
  }
}

/** Victoire : arpège de jackpot et pluie de pièces. */
export function playWinSound() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  [72, 76, 79, 84, 88, 91, 96].forEach((m, i) => note(a, sfx(a), t + i * 0.065, hz(m), 0.32, 0.08, 'square', { cutoff: 3200 }));
  note(a, sfx(a), t + 0.46, hz(84), 0.9, 0.07, 'triangle');
  note(a, sfx(a), t + 0.46, hz(88), 0.9, 0.06, 'triangle');
  note(a, sfx(a), t + 0.46, hz(91), 0.9, 0.06, 'triangle');
  for (let i = 0; i < 16; i++) {
    const at = t + 0.35 + Math.random() * 1.1;
    note(a, sfx(a), at, 3000 + Math.random() * 2500, 0.12, 0.04, 'triangle');
  }
}

/** Défaite : trombone triste. */
export function playLoseSound() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  [55, 54, 53].forEach((m, i) => note(a, sfx(a), t + i * 0.32, hz(m), 0.34, 0.09, 'sawtooth', { cutoff: 900, attack: 0.03 }));
  const last = a.createOscillator();
  last.type = 'sawtooth';
  last.frequency.value = hz(52);
  const lfo = a.createOscillator();
  lfo.frequency.value = 6;
  const lg = a.createGain();
  lg.gain.value = 6;
  lfo.connect(lg).connect(last.frequency);
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 800;
  const g = a.createGain();
  const t3 = t + 0.96;
  g.gain.setValueAtTime(0, t3);
  g.gain.linearRampToValueAtTime(0.09, t3 + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t3 + 1.1);
  last.connect(f).connect(g).connect(sfx(a));
  last.start(t3);
  lfo.start(t3);
  last.stop(t3 + 1.15);
  lfo.stop(t3 + 1.15);
}

/** Belote, annonces : jetons + petite montée brillante. */
export function playBeloteSound() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  playChipsSound(3);
  [79, 84, 88].forEach((m, i) => note(a, sfx(a), t + 0.05 + i * 0.07, hz(m), 0.35, 0.07, 'triangle'));
}

export function vibrate(ms: number) {
  try {
    if (!muted) navigator.vibrate?.(ms);
  } catch {
    /* non supporté */
  }
}

// ---------------------------------------------------------------------------- musique d'ambiance

const BPM = 126;
const BEAT = 60 / BPM;
/** Swing : la croche « en l'air » tombe aux 62 % du temps. */
const SW = 0.62;

/** Grille de 8 mesures (temps par accord) : notes MIDI de la basse (fondamentale) et voicing du piano. */
const GRID: { root: number; minor: boolean; dom: boolean; voicing: number[]; beats: number }[] = [
  { root: 41, minor: false, dom: false, voicing: [57, 60, 64, 67], beats: 4 }, // Fmaj9
  { root: 38, minor: false, dom: true, voicing: [54, 59, 60, 64], beats: 4 }, // D13
  { root: 43, minor: true, dom: false, voicing: [58, 62, 65, 69], beats: 4 }, // Gm9
  { root: 48, minor: false, dom: true, voicing: [52, 57, 58, 62], beats: 4 }, // C13
  { root: 45, minor: true, dom: false, voicing: [60, 64, 67, 71], beats: 4 }, // Am9
  { root: 38, minor: false, dom: true, voicing: [54, 59, 60, 64], beats: 4 }, // D13
  { root: 43, minor: true, dom: false, voicing: [58, 62, 65, 69], beats: 2 }, // Gm9
  { root: 48, minor: false, dom: true, voicing: [52, 57, 58, 62], beats: 2 }, // C13
  { root: 41, minor: false, dom: false, voicing: [57, 60, 64, 67], beats: 4 }, // Fmaj9
];

/** Mélodie de vibraphone (temps dans la grille de 32 temps, note MIDI, durée en temps). */
const MELODY: [number, number, number][] = [
  [0, 72, 1], [1 + SW, 69, 0.5], [2, 67, 1], [3, 64, 1],
  [4, 66, 1], [5, 69, 0.5], [5 + SW, 72, 0.4], [6, 74, 1.5],
  [8 + SW, 70, 0.4], [9, 74, 1], [10, 77, 0.5], [10 + SW, 74, 0.4], [11, 70, 1],
  [12, 72, 1], [13 + SW, 70, 0.4], [14, 69, 0.5], [14 + SW, 67, 0.4], [15, 64, 1],
  [16, 64, 1], [17, 67, 0.5], [17 + SW, 72, 0.4], [18, 76, 1.5],
  [20 + SW, 74, 0.4], [21, 72, 0.5], [21 + SW, 69, 0.4], [22, 66, 1], [23, 69, 1],
  [24, 70, 0.5], [24 + SW, 74, 0.4], [25, 77, 1], [26, 76, 0.5], [26 + SW, 72, 0.4], [27, 70, 1],
  [28, 69, 1.5], [30, 65, 0.5], [30 + SW, 67, 0.4], [31, 69, 1],
];

const LOOP_BEATS = GRID.reduce((t, c) => t + c.beats, 0); // 36 temps (dernière mesure = retour à F)

let musicWanted = false;
let musicOut: GainNode | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let nextBeatAt = 0;
let beatIdx = 0;
let loopIdx = 0;

function chordAt(beat: number) {
  let b = beat;
  for (let i = 0; i < GRID.length; i++) {
    if (b < GRID[i]!.beats) return { chord: GRID[i]!, idx: i, inChord: b };
    b -= GRID[i]!.beats;
  }
  return { chord: GRID[0]!, idx: 0, inChord: 0 };
}

function scheduleBeat(a: AudioContext, out: AudioNode, t: number, beat: number) {
  const { chord, idx, inChord } = chordAt(beat);
  const next = GRID[(idx + 1) % GRID.length]!;
  // Basse qui marche : fondamentale, tierce/quinte, puis note d'approche chromatique vers l'accord suivant
  const third = chord.minor ? 3 : 4;
  const steps = chord.beats === 2 ? [0, 7] : [0, third, 7, null];
  let bassNote = chord.root + (steps[inChord] ?? 0);
  if (steps[inChord] === null) bassNote = next.root + (next.root > chord.root ? -1 : 1);
  note(a, out, t, hz(bassNote), BEAT * 0.95, 0.32, 'triangle', { cutoff: 700, attack: 0.012 });
  note(a, out, t, hz(bassNote + 12), BEAT * 0.5, 0.05, 'sine');

  // Ride « ding, ding-a » + charleston au pied sur 2 et 4
  hit(a, out, t, { type: 'highpass', freq: 7000, dur: 0.22, vol: 0.05 });
  if (beat % 2 === 1) {
    hit(a, out, t + BEAT * SW, { type: 'highpass', freq: 7500, dur: 0.12, vol: 0.035 });
    hit(a, out, t, { type: 'highpass', freq: 9000, dur: 0.04, vol: 0.06 });
  }
  // Grosse caisse feutrée sur 1 et 3, rimshot sur le « et » du 4 une mesure sur deux
  if (beat % 2 === 0) note(a, out, t, 62, 0.16, 0.18, 'sine');
  if (beat % 8 === 7) hit(a, out, t + BEAT * SW, { type: 'bandpass', freq: 1900, q: 2, dur: 0.07, vol: 0.09 });

  // Piano : rythme Charleston (sur le 1 et le « et » du 2) à chaque accord
  const comp = (at: number, len: number) =>
    chord.voicing.forEach((m, i) => note(a, out, at + i * 0.004, hz(m), len, 0.045, 'triangle', { cutoff: 2400, detune: (i - 1.5) * 3 }));
  if (inChord === 0) comp(t, BEAT * 0.5);
  if (inChord === 1) comp(t + BEAT * SW, BEAT * 0.9);
}

function scheduleMelody(a: AudioContext, out: AudioNode, loopStart: number) {
  for (const [b, m, len] of MELODY) {
    const t = loopStart + b * BEAT;
    // Vibraphone : sinus + harmonique aiguë, longue résonance avec trémolo
    const osc = a.createOscillator();
    osc.frequency.value = hz(m);
    const h = a.createOscillator();
    h.frequency.value = hz(m) * 4;
    const hg = a.createGain();
    hg.gain.value = 0.18;
    const g = a.createGain();
    const trem = a.createOscillator();
    trem.frequency.value = 5.5;
    const tg = a.createGain();
    tg.gain.value = 0.25;
    const amp = a.createGain();
    amp.gain.value = 0.75;
    trem.connect(tg).connect(amp.gain);
    const end = t + Math.max(0.6, len * BEAT * 1.6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(g);
    h.connect(hg).connect(g);
    g.connect(amp).connect(out);
    for (const o of [osc, h, trem]) {
      o.start(t);
      o.stop(end + 0.05);
    }
  }
}

function tick() {
  const a = ctx;
  if (!a || !musicOut || a.state !== 'running') return;
  while (nextBeatAt < a.currentTime + 0.25) {
    if (beatIdx === 0 && loopIdx % 2 === 1) scheduleMelody(a, musicOut, nextBeatAt);
    scheduleBeat(a, musicOut, nextBeatAt, beatIdx);
    nextBeatAt += BEAT;
    beatIdx = (beatIdx + 1) % LOOP_BEATS;
    if (beatIdx === 0) loopIdx++;
  }
}

function startMusicNow() {
  const a = ac();
  if (!a || timer) return;
  musicOut = a.createGain();
  musicOut.gain.setValueAtTime(0, a.currentTime);
  musicOut.gain.linearRampToValueAtTime(0.5, a.currentTime + 1.5);
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 3;
  musicOut.connect(comp).connect(a.destination);
  nextBeatAt = a.currentTime + 0.15;
  beatIdx = 0;
  loopIdx = 0;
  timer = setInterval(tick, 40);
}

function stopMusicNow() {
  if (timer) clearInterval(timer);
  timer = null;
  const out = musicOut;
  musicOut = null;
  if (out && ctx) {
    out.gain.cancelScheduledValues(ctx.currentTime);
    out.gain.setValueAtTime(out.gain.value, ctx.currentTime);
    out.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.4);
    setTimeout(() => out.disconnect(), 600);
  }
}

/** Allume ou coupe la musique selon le réglage, le mode muet et la présence à une table. */
export function syncMusic() {
  const on = musicWanted && !muted && getPrefs().music;
  if (on) startMusicNow();
  else stopMusicNow();
}

/** À appeler en entrant à une table (et `false` en la quittant). */
export function setTableMusic(on: boolean) {
  musicWanted = on;
  syncMusic();
}
