import { RATE } from './samples';
import { TAKES, takeOf, type Material } from './soundBank';
import type { Room } from './soundWorlds';

// The one audio context every game plays through, its room and its mute. There
// are no sound files: every recording is worked out here, once (`soundBank`).

/** From when only chess had sound; the choice people made then still holds, now for every game. */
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

export function setMute(value: boolean): void {
  muted = value;
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Storage can be disabled.
  }
  if (!muted) unlockAudio();
}

/** Browsers require a gesture. Reuse this context across Inertia navigation so
 * a game found asynchronously can still chime after the player taps Play. */
function unlockAudio(): void {
  if (muted || typeof window === 'undefined' || !window.AudioContext || navigator.userActivation?.isActive === false) return;
  try {
    context ??= new AudioContext();
    void context.resume().then(playWaiting, () => undefined);
  } catch {
    // Audio support is optional. Visual and screen reader feedback stay on.
  }
}

/** A finger counts as a gesture when it lifts, not when it lands, and a screen reader may only click.
 * What it lifts from may have left the page meanwhile, and its touchend with it: then there is only the pointerup. */
const GESTURES = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;

/** Wake the sound with the next gesture, and with any after the phone has put it to sleep. Returns what ends it,
 * once the player leaves the page: nothing that page still asked for is heard on the next one. */
export function wakeOnGesture(): () => void {
  for (const type of GESTURES) document.addEventListener(type, unlockAudio, { capture: true });
  return () => {
    for (const type of GESTURES) document.removeEventListener(type, unlockAudio, { capture: true });
    waiting = [];
  };
}

/** Where a sound goes now, or null while muted or before the first gesture. */
export function liveAudio(): AudioContext | null {
  return context && !muted && context.state === 'running' ? context : null;
}

type Sound = (audio: AudioContext) => void;

/** How long a sound may wait. Later, nobody would know what it was for. */
const WAIT_MS = 1_000;
let waiting: readonly { sound: Sound; asked: number }[] = [];

const fresh = ({ asked }: { asked: number }): boolean => performance.now() - asked < WAIT_MS;

/** Play it now, or in a moment: a phone needs one to wake, and a swipe asks before the finger lifts. */
export function whenAwake(sound: Sound): void {
  const audio = liveAudio();
  if (audio) sound(audio);
  else if (!muted) waiting = [...waiting.filter(fresh), { sound, asked: performance.now() }];
}

function playWaiting(): void {
  const audio = liveAudio();
  const due = waiting.filter(fresh);
  waiting = [];
  if (audio) due.forEach(({ sound }) => sound(audio));
}

/** One touch of one material. */
export interface Note {
  material: Material;
  /** How loud, 0 to 1. */
  gain: number;
  /** Seconds after the sound begins. */
  at: number;
  hz?: number;
  /** Where on the table, −1 left to 1 right. */
  pan?: number;
  /** For a voice: which vowel. Anything else is another take every time. */
  kind?: number;
}

/** How loud the whole table is. The gains in `gameSounds` are set against it, and the desk holds the few loudest. */
const LOUD = 0.95;

/** Everything leaves through here: straight, and by way of the room. */
interface Desk {
  dry: AudioNode;
  echo: ConvolverNode;
  level: GainNode;
  room: Room | null;
}
const desks = new WeakMap<BaseAudioContext, Desk>();

function deskOf(audio: BaseAudioContext, room: Room): Desk {
  const desk = desks.get(audio) ?? makeDesk(audio);
  if (desk.room !== room) {
    desk.echo.buffer = echoOf(audio, room);
    desk.level.gain.value = room.level;
    desk.room = room;
  }
  return desk;
}

/** A shelf of the desk: how much of what is below or above a pitch, in decibels. */
function shelf(audio: BaseAudioContext, type: 'lowshelf' | 'highshelf', hz: number, db: number): BiquadFilterNode {
  const filter = audio.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = hz;
  filter.gain.value = db;
  return filter;
}

/** Loud moments lean on the edge of what a speaker can do and round off, instead of crackling. */
const ROUND = Float32Array.from({ length: 1_025 }, (_, i) => Math.tanh((i / 512 - 1) * 1.25) / Math.tanh(1.25));

function makeDesk(audio: BaseAudioContext): Desk {
  // Many sounds at once are held together, slowly enough to let a knock through.
  const glue = audio.createDynamicsCompressor();
  glue.threshold.value = -14;
  glue.knee.value = 12;
  glue.ratio.value = 4;
  glue.attack.value = 0.006;
  glue.release.value = 0.16;
  const round = audio.createWaveShaper();
  round.curve = ROUND;
  round.oversample = '2x';
  const warm = shelf(audio, 'lowshelf', 170, 2.5);
  warm.connect(shelf(audio, 'highshelf', 6_500, 2)).connect(glue).connect(round).connect(audio.destination);
  const dry = audio.createGain();
  dry.gain.value = LOUD;
  dry.connect(warm);
  const echo = audio.createConvolver();
  const level = audio.createGain();
  dry.connect(echo).connect(level).connect(warm);
  const desk: Desk = { dry, echo, level, room: null };
  desks.set(audio, desk);
  return desk;
}

/** How many walls answer before the room fills, and by when the last of them has. */
const WALLS = 7;
const WALLS_S = 0.045;

/** A room as it answers one clap: a few walls one after the other, then noise that dies away, the high pitches first, and differently in each ear. */
function echoOf(audio: BaseAudioContext, { seconds, hz }: Room): AudioBuffer {
  const length = Math.ceil(audio.sampleRate * seconds);
  const buffer = audio.createBuffer(2, length, audio.sampleRate);
  for (let ear = 0; ear < 2; ear++) {
    const out = buffer.getChannelData(ear);
    let soft = 0;
    for (let i = Math.round(audio.sampleRate * (0.012 + ear * 0.003)); i < length; i++) {
      const share = i / length;
      const open = 1 - Math.exp((-2 * Math.PI * hz * (1 - 0.7 * share)) / audio.sampleRate);
      soft += open * (Math.random() * 2 - 1 - soft);
      out[i] = soft * Math.min(1, i / audio.sampleRate / WALLS_S) * Math.exp(-6.9 * share);
    }
    for (let wall = 1; wall <= WALLS; wall++) {
      const at = Math.round(audio.sampleRate * (0.005 + (WALLS_S * (wall + 0.6 * Math.random())) / WALLS));
      if (at < length) out[at] += ((wall + ear) % 2 ? 0.9 : -0.9) * 0.78 ** wall;
    }
  }
  return buffer;
}

const recordings = new Map<string, AudioBuffer>();

/** Play the notes of one sound, all `gain` times as loud. */
export function playNotes(audio: BaseAudioContext, notes: readonly Note[], room: Room, at: number, gain = 1): void {
  const desk = deskOf(audio, room);
  for (const note of notes) {
    const { key, rate, record } = takeOf(note.material, note.hz, note.kind ?? Math.floor(Math.random() * TAKES));
    let buffer = recordings.get(key);
    if (!buffer) {
      const ears = record();
      buffer = audio.createBuffer(2, ears[0].length, RATE);
      ears.forEach((samples, ear) => buffer!.copyToChannel(samples, ear));
      recordings.set(key, buffer);
    }
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const loud = audio.createGain();
    loud.gain.value = note.gain * gain;
    source.connect(loud);
    if (note.pan && audio.createStereoPanner) {
      const pan = audio.createStereoPanner();
      pan.pan.value = note.pan;
      loud.connect(pan).connect(desk.dry);
    } else {
      loud.connect(desk.dry);
    }
    source.start(at + note.at);
  }
}
