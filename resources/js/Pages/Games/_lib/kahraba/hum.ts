import type { Desk } from '../microbus/desk';
import type { ThingId } from './things';

/** One thing that hums: it runs all the time, and is only louder or silent. */
type Voice = ThingId | 'mains' | 'crickets';

/** How loud each of them is when it works. */
const LOUD: Partial<Record<Voice, number>> = { mains: 0.035, crickets: 0.03, washer: 0.3, pump: 0.13, dryer: 0.2, kettle: 0.2, heater: 0.08, iron: 0.05, lift: 0.08, fridge: 0.09 };

export class Hum {
  private readonly desk: Desk;
  private readonly sources: AudioScheduledSourceNode[] = [];
  private readonly levels = new Map<Voice, GainNode>();
  private readonly hiss: AudioBuffer;

  constructor(desk: Desk) {
    this.desk = desk;
    this.hiss = this.rustle();
    this.hums('mains', [50, 100, 150]);
    this.hums('fridge', [58, 116]);
    this.hums('lift', [82, 164], 9);
    this.hums('pump', [92, 184, 277], 23);
    this.blows('dryer', 2_300, 0.7);
    this.blows('kettle', 700, 1.4, 11);
    this.blows('heater', 420, 0.9);
    this.blows('iron', 5_200, 1.2, 1.4);
    // The drum of the washing machine turns, and the water falls.
    this.blows('washer', 480, 0.8, 1.15);
    this.sings();
  }

  /** Called on every frame of a night, with everything that works now. */
  hear(working: ReadonlySet<Voice>): void {
    const { now } = this.desk;
    for (const [voice, level] of this.levels) level.gain.setTargetAtTime(working.has(voice) ? (LOUD[voice] ?? 0) : 0, now, 0.12);
  }

  rest(): void {
    this.hear(new Set());
  }

  stop(): void {
    for (const source of this.sources) source.stop();
  }

  /** The way out of one voice; `shakes` is how often a second it swells. */
  private level(voice: Voice, shakes = 0): AudioNode {
    const level = this.desk.gain(0);
    level.connect(this.desk.out);
    this.levels.set(voice, level);
    if (!shakes) return level;
    const swell = this.desk.gain(0.55);
    const wave = this.oscillator('sine', shakes);
    wave.connect(this.desk.gain(0.45)).connect(swell.gain);
    swell.connect(level);
    return swell;
  }

  private oscillator(type: OscillatorType, hz: number): OscillatorNode {
    const source = this.desk.audio.createOscillator();
    source.type = type;
    source.frequency.value = hz;
    source.start();
    this.sources.push(source);
    return source;
  }

  private hums(voice: Voice, tones: readonly number[], shakes = 0): void {
    const soft = this.desk.filter('lowpass', 620, 0.6);
    soft.connect(this.level(voice, shakes));
    tones.forEach((hz, i) => this.oscillator('sawtooth', hz).connect(this.desk.gain(1 / (i + 1.4))).connect(soft));
  }

  private blows(voice: Voice, hz: number, q: number, shakes = 0): void {
    const source = this.desk.audio.createBufferSource();
    source.buffer = this.hiss;
    source.loop = true;
    source.connect(this.desk.filter('bandpass', hz, q)).connect(this.level(voice, shakes));
    source.start(0, Math.random());
    this.sources.push(source);
  }

  /** Crickets: a high note that beats fast, and rests. */
  private sings(): void {
    const chirp = this.desk.gain(0.5);
    const rests = this.desk.gain(0.4);
    this.oscillator('sine', 4_250).connect(chirp).connect(rests).connect(this.level('crickets'));
    this.oscillator('square', 27).connect(this.desk.gain(0.5)).connect(chirp.gain);
    this.oscillator('square', 1.3).connect(this.desk.gain(0.4)).connect(rests.gain);
  }

  private rustle(): AudioBuffer {
    const { audio } = this.desk;
    const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    return buffer;
  }
}
