// Sons synthétisés (aucun fichier audio) + vibrations courtes sur mobile.
import { safeStorage } from './state';

let ctx: AudioContext | null = null;
let muted = safeStorage.get('ba.muted') === '1';

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  safeStorage.set('ba.muted', m ? '1' : '0');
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

/** Petit "clac" de carte posée. */
export function playCardSound() {
  const a = ac();
  if (!a) return;
  const len = Math.floor(a.sampleRate * 0.06);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1800;
  f.Q.value = 0.8;
  const g = a.createGain();
  g.gain.value = 0.35;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

function tone(freq: number, dur: number, vol = 0.12, when = 0, type: OscillatorType = 'sine') {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + when;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

export function playTurnSound() {
  tone(880, 0.18, 0.08);
  vibrate(12);
}

export function playWinSound() {
  [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 0.1, i * 0.11, 'triangle'));
}

export function playLoseSound() {
  [392, 330, 262].forEach((f, i) => tone(f, 0.4, 0.09, i * 0.14, 'triangle'));
}

export function playBeloteSound() {
  tone(660, 0.12, 0.1, 0, 'triangle');
  tone(990, 0.2, 0.1, 0.1, 'triangle');
}

export function vibrate(ms: number) {
  try {
    if (!muted) navigator.vibrate?.(ms);
  } catch {
    /* non supporté */
  }
}
