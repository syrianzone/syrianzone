// The tools the whole bus is heard through. Its horns, engine and people are not sounds a table makes, so they do not
// come out of `soundBank`: they are made here, with oscillators and noise.

/** A pitch, or points of time and pitch it slides through. */
export type Slide = number | readonly (readonly [seconds: number, hertz: number])[];

interface Way {
  to?: AudioNode;
  /** Seconds until it is as loud as it gets. */
  attack?: number;
  /** The share of its length it stays loud, as a horn does. Without it, it rings out like a bell. */
  hold?: number;
}

/** Two shapes of the mouth for each vowel. */
const MOUTH = { a: [760, 1_250], o: [480, 880], u: [340, 760], i: [310, 2_250], e: [520, 1_850] } as const;
export type Vowel = keyof typeof MOUTH;

const QUIET = 0.0001;

/** Lead a parameter through points from `t` on. */
function shape(param: AudioParam, t: number, [first, ...rest]: readonly (readonly [number, number])[]): void {
  param.setValueAtTime(Math.max(first[1], QUIET), t + first[0]);
  for (const [at, value] of rest) param.exponentialRampToValueAtTime(Math.max(value, QUIET), t + at);
}

export class Desk {
  readonly audio: BaseAudioContext;
  /** Everything leaves through here. */
  readonly out: GainNode;
  readonly fx: GainNode;
  /** Horns bounce once off the houses. */
  readonly echo: GainNode;
  private hiss: AudioBuffer | null = null;

  constructor(audio: BaseAudioContext) {
    this.audio = audio;
    this.out = this.gain(0);
    const press = audio.createDynamicsCompressor();
    press.threshold.value = -16;
    press.ratio.value = 5;
    this.out.connect(press).connect(audio.destination);
    this.fx = this.gain(1);
    this.fx.connect(this.out);
    this.echo = this.gain(0.32);
    const wait = audio.createDelay(0.5);
    wait.delayTime.value = 0.13;
    const soft = this.filter('lowpass', 1_700);
    const back = this.gain(0.28);
    this.echo.connect(wait).connect(soft).connect(this.fx);
    soft.connect(back).connect(wait);
  }

  get now(): number {
    return this.audio.currentTime;
  }

  gain(value: number): GainNode {
    const node = this.audio.createGain();
    node.gain.value = value;
    return node;
  }

  filter(type: BiquadFilterType, hz: number, q = 1): BiquadFilterNode {
    const node = this.audio.createBiquadFilter();
    node.type = type;
    node.frequency.value = hz;
    node.Q.value = q;
    return node;
  }

  /** Lead a parameter through points that begin `at` seconds from now. */
  lead(param: AudioParam, at: number, points: readonly (readonly [number, number])[]): void {
    shape(param, this.now + at, points);
  }

  tone(hz: Slide, at: number, long: number, loud: number, type: OscillatorType = 'sine', { to = this.fx, attack = 0.008, hold = 0 }: Way = {}): OscillatorNode {
    const source = this.audio.createOscillator();
    const level = this.gain(0);
    const t = this.now + at;
    source.type = type;
    if (typeof hz === 'number') source.frequency.value = hz;
    else shape(source.frequency, t, hz);
    const held: [number, number][] = hold ? [[Math.max(long * hold, attack + 0.005), loud * 0.85]] : [];
    shape(level.gain, t, [[0, QUIET], [attack, loud], ...held, [long, QUIET]]);
    source.connect(level).connect(to);
    source.start(t);
    source.stop(t + long + 0.02);
    return source;
  }

  /** Paper, doors and brakes: noise around a pitch that moves to `end`. */
  noise(at: number, long: number, loud: number, hz: number, q = 1, end = hz, { to = this.fx, attack = 0.002 }: Way = {}): void {
    const source = this.audio.createBufferSource();
    const band = this.filter('bandpass', hz, q);
    const level = this.gain(0);
    const t = this.now + at;
    source.buffer = this.hissing();
    source.loop = true;
    shape(band.frequency, t, [[0, hz], [long, end]]);
    shape(level.gain, t, [[0, QUIET], [attack, loud], [long, QUIET]]);
    source.connect(band).connect(level).connect(to);
    source.start(t, Math.random() * 0.5);
    source.stop(t + long + 0.02);
  }

  /** A cartoon throat: a buzz through the two shapes of a vowel. */
  throat(hz: Slide, at: number, long: number, loud: number, vowel: Vowel = 'a'): void {
    const buzz = this.gain(1);
    MOUTH[vowel].forEach((shaped, i) => buzz.connect(this.filter('bandpass', shaped, 6)).connect(this.gain(i ? 2.6 : 3.8)).connect(this.fx));
    this.tone(hz, at, long, loud, 'sawtooth', { to: buzz, attack: 0.02, hold: 0.7 });
  }

  private hissing(): AudioBuffer {
    if (!this.hiss) {
      const { sampleRate } = this.audio;
      this.hiss = this.audio.createBuffer(1, sampleRate, sampleRate);
      const samples = this.hiss.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    return this.hiss;
  }
}
