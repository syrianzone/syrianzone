import type { Move } from 'chess.js';

const STORAGE_KEY = 'sz-chess-muted';
let context: AudioContext | undefined;
let muted = false;

export function loadMute(): boolean {
  try {
    muted = window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    // The preference still works for this tab without storage.
  }
  return muted;
}

export function setMute(value: boolean) {
  muted = value;
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Storage can be disabled.
  }
  if (!muted) unlockChessAudio();
}

/** Browsers require a gesture. Reuse this context across Inertia navigation so
 * a game found asynchronously can still chime after the player taps Play. */
export function unlockChessAudio() {
  if (muted || typeof window === 'undefined' || !window.AudioContext) return;
  try {
    context ??= new AudioContext();
    if (context.state !== 'running') void context.resume().catch(() => undefined);
  } catch {
    // Audio support is optional. Visual and screen reader feedback stay on.
  }
}

const melodies = {
  start: [392, 523],
  joined: [523, 659, 784],
  message: [740, 988],
  check: [622, 830],
  promotion: [523, 659, 784, 1047],
  warning: [880, 660],
  undo: [494, 392],
  win: [523, 659, 784, 1047, 1319],
  loss: [440, 392, 330, 294],
  draw: [523, 392, 523],
} as const;
type Sound = keyof typeof melodies | 'move' | 'capture' | 'castle';

export function moveSound(move: Pick<Move, 'san' | 'promotion' | 'captured'>): Sound {
  if (move.san.endsWith('+')) return 'check';
  if (move.promotion) return 'promotion';
  if (move.san.startsWith('O-O')) return 'castle';
  return move.captured ? 'capture' : 'move';
}

// Original short sounds. The board uses layered, rapidly damped resonances
// while match events use a softer, slower bell envelope.
export function playChessSound(sound: Sound) {
  const audio = context;
  if (!audio || muted || audio.state !== 'running') return;
  const tone = (hz: number, offset: number, duration: number, volume: number) => {
    const time = audio.currentTime + offset;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.frequency.value = hz;
    gain.gain.setValueAtTime(0, time);
    gain.gain.linearRampToValueAtTime(volume, time + .003);
    gain.gain.exponentialRampToValueAtTime(.0001, time + duration);
    oscillator.connect(gain).connect(audio.destination);
    oscillator.start(time);
    oscillator.stop(time + duration);
  };
  const tap = (hz: number, offset: number) => {
    tone(hz, offset, .11, .26);
    tone(hz * 2.71, offset, .065, .14);
    tone(hz * 5.34, offset, .031, .08);
    tone(hz * 8.19, offset, .026, .06);
  };
  if (sound === 'move' || sound === 'capture' || sound === 'castle') {
    tap(sound === 'capture' ? 485 : 360, 0);
    if (sound === 'capture') tap(205, .045);
    if (sound === 'castle') tap(290, .115);
    return;
  }
  const result = sound === 'win' || sound === 'loss' || sound === 'draw';
  if (sound === 'check' || sound === 'promotion') tap(330, 0);
  melodies[sound].forEach((hz, index) => {
    const offset = result ? .12 + index * .14 : index * .075;
    tone(hz, offset, result ? .78 : .29, sound === 'message' ? .05 : .095);
    tone(hz * 2, offset, .14, .016);
  });
}
