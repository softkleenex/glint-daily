import { store } from './api';

// Tiny synthesized sounds; no audio assets. Off when the player mutes.
let ctx: AudioContext | null = null;

export const isMuted = () => store.get('glint:muted') === '1';
export const setMuted = (v: boolean) => store.set('glint:muted', v ? '1' : '0');

const audio = (): AudioContext | null => {
  if (isMuted()) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
};

const tone = (
  a: AudioContext,
  freq: number,
  at: number,
  dur: number,
  gain: number
) => {
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = 'sine';
  o.frequency.value = freq;
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(a.destination);
  o.start(at);
  o.stop(at + dur + 0.02);
};

/** soft click when a mirror is placed or flipped */
export const playTick = () => {
  const a = audio();
  if (a) tone(a, 880, a.currentTime, 0.06, 0.04);
};

/** rising chime, one note per crystal, in beam order */
export const playChime = (notes: number) => {
  const a = audio();
  const scale = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51, 1567.98];
  if (a) {
    for (let i = 0; i < notes; i++)
      tone(a, scale[i % scale.length]!, a.currentTime + i * 0.14, 0.5, 0.06);
  }
  try {
    navigator.vibrate?.([20, 40, 20]);
  } catch {
    /* not supported */
  }
};
