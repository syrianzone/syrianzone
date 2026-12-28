import type { Desk } from './desk';

/** «بياتي» from D, in hertz. */
const SCALE = [293.66, 320.24, 349.23, 392, 440, 466.16, 523.25, 587.33];
/** The game's own dabke tune, by steps of the scale. A dash holds the note before it. */
const TUNE = ['4-434-54', '3-323-43', '2-343212', '0-010---', '4565-4-4', '54343-3-', '43232123', '1012-0-0'].join('');
/** «دم» and «تك», loud and soft. */
const DRUM = 'D.t.t.T.D..tT.tt';
/** Seconds the music is worked out ahead of what is heard. */
const AHEAD = 0.12;

/** The driver's cassette: thin, from a small radio, and wide open in the party. */
export class Cassette {
  private readonly desk: Desk;
  private readonly radio: GainNode;
  private readonly low: BiquadFilterNode;
  private readonly high: BiquadFilterNode;
  private step = 0;
  private next = 0;
  private open = false;

  constructor(desk: Desk) {
    this.desk = desk;
    this.radio = desk.gain(0.16);
    this.low = desk.filter('highpass', 520, 0.7);
    this.high = desk.filter('lowpass', 1_900, 0.9);
    this.radio.connect(this.low).connect(this.high).connect(desk.out);
  }

  /** Called on every frame of a ride. Returns the step the music is on, for who moves with it. */
  play(party: boolean, speed: number): number {
    const { now } = this.desk;
    if (this.next < now - 0.3) {
      this.next = now + 0.05;
      this.step = 0;
    }
    if (party !== this.open) this.turn(party);
    // On a slower street the tune is slower too.
    const long = 0.137 + (1 - speed) * 0.06;
    while (this.next < now + AHEAD) {
      this.note(this.step % 128, this.next - now, long);
      this.step++;
      this.next += long;
    }
    return this.step;
  }

  private turn(open: boolean): void {
    const { now } = this.desk;
    this.open = open;
    this.radio.gain.setTargetAtTime(open ? 0.5 : 0.16, now, 0.12);
    this.low.frequency.setTargetAtTime(open ? 40 : 520, now, 0.12);
    this.high.frequency.setTargetAtTime(open ? 9_000 : 1_900, now, 0.12);
  }

  private note(k: number, at: number, long: number): void {
    this.drum(DRUM[k % DRUM.length], at);
    const degree = TUNE[k >> 1];
    if (k % 2 === 0 && degree !== '-') {
      let held = 1;
      while (TUNE[(k >> 1) + held] === '-' && held < 4) held++;
      this.reed(SCALE[Number(degree)] * (this.open ? 2 : 1), at, held * long * 1.91, this.open ? 0.1 : 0.12);
    }
    // Everybody claps.
    if (this.open && k % 8 === 4) this.desk.noise(at, 0.07, 0.35, 1_700, 0.8, 1_500, { to: this.radio });
  }

  private reed(hz: number, at: number, long: number, loud: number): void {
    const pipe = this.desk.filter('bandpass', 1_050, 0.8);
    pipe.connect(this.desk.gain(1.5)).connect(this.radio);
    for (const apart of [1, 1.009]) {
      this.desk.tone([[0, hz * apart * 1.06], [0.035, hz * apart], [long, hz * apart]], at, long, loud, 'square', { to: pipe, attack: 0.012, hold: 0.8 });
    }
  }

  private drum(hit: string, at: number): void {
    const { desk, radio: to } = this;
    if (hit === 'D') desk.tone([[0, 135], [0.2, 58]], at, 0.24, 0.75, 'sine', { to });
    else if (hit === 't') desk.noise(at, 0.035, 0.18, 3_900, 1.3, 3_600, { to });
    else if (hit === 'T') {
      desk.noise(at, 0.06, 0.4, 3_100, 1.1, 2_600, { to });
      desk.tone([[0, 430], [0.05, 320]], at, 0.06, 0.2, 'triangle', { to });
    }
  }
}
