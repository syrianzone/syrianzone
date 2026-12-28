import type { Desk } from '../microbus/desk';

/** «حجاز» from D, in hertz. */
const SCALE = [293.66, 311.13, 369.99, 392, 440, 466.16, 523.25, 587.33];
/** The game's own tune, by steps of the scale. A dash holds the note before it. */
const TUNE = ['4-43234-', '5-54345-', '7-65456-', '5432123-', '4-4-5654', '3-3-4543', '21012321', '0-0-0---'].join('');
/** «دم» and «تك», loud and soft. */
const DRUM = 'D.T...T.D...T.tt';
/** Seconds the music is worked out ahead of what is heard. */
const AHEAD = 0.12;
const STEP = 0.128;
/** Under this it stands still. */
const STILL = 0.16;

/** The radio on the fridge. It turns with the power: it winds up when it comes, and dies down when it goes. */
export class Radio {
  private readonly desk: Desk;
  private readonly box: GainNode;
  private step = 0;
  private next = 0;
  private spin = 0;
  private then = 0;

  constructor(desk: Desk) {
    this.desk = desk;
    this.box = desk.gain(0.3);
    this.box.connect(desk.filter('highpass', 260, 0.7)).connect(desk.filter('lowpass', 3_600, 0.8)).connect(desk.out);
  }

  /** Called on every frame of a night. `wanted` is how fast it should turn: 1 as it should be, more when the current is strong. */
  play(wanted: number): void {
    const { now } = this.desk;
    const dt = Math.min(Math.max(now - this.then, 0), 0.1);
    this.then = now;
    this.spin += (wanted - this.spin) * Math.min(dt * (wanted > this.spin ? 5 : 2.4), 1);
    if (this.spin < STILL) {
      this.step = 0;
      return;
    }
    if (this.next < now - 0.3) this.next = now + 0.04;
    while (this.next < now + AHEAD) {
      this.note(this.step % 128, this.next - now);
      this.step++;
      this.next += STEP / this.spin;
    }
  }

  private note(k: number, at: number): void {
    this.drum(DRUM[k % DRUM.length], at);
    const degree = TUNE[k >> 1];
    if (k % 2 === 1 || degree === '-') return;
    // A qanun: each string is struck, and struck again more softly.
    const hz = SCALE[Number(degree)] * this.spin;
    for (const [late, loud] of [[0, 0.3], [STEP, 0.13]] as const) {
      this.desk.tone(hz, at + late, 0.42, loud, 'triangle', { to: this.box, attack: 0.004 });
      this.desk.tone(hz * 2.004, at + late, 0.2, loud * 0.4, 'sawtooth', { to: this.box, attack: 0.003 });
    }
  }

  private drum(hit: string, at: number): void {
    const { desk, box: to, spin } = this;
    if (hit === 'D') desk.tone([[0, 132 * spin], [0.2, 56 * spin]], at, 0.24, 0.75, 'sine', { to });
    else if (hit === 't') desk.noise(at, 0.035, 0.16, 3_900, 1.3, 3_600, { to });
    else if (hit === 'T') desk.noise(at, 0.06, 0.34, 3_100, 1.1, 2_600, { to });
  }
}
