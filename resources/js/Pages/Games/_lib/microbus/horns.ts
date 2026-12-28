import type { Desk, Slide } from './desk';
import type { CarKind } from './writings';

/** One trumpet of an air horn: three reeds a little apart that slide up into the note. */
function trumpet(desk: Desk, hz: number, at: number, long: number, loud: number, to: AudioNode): void {
  const cup = desk.filter('lowpass', 900, 0.8);
  const ring = desk.filter('peaking', 1_900, 1.2);
  ring.gain.value = 7;
  desk.lead(cup.frequency, at, [[0, 800], [0.05, 3_600], [long, 2_600]]);
  cup.connect(ring).connect(to);
  for (const apart of [1, 1.006, 0.995]) {
    const reed: Slide = [[0, hz * apart * 0.93], [0.045, hz * apart], [long, hz * apart]];
    desk.tone(reed, at, long, loud / 2.2, 'sawtooth', { to: cup, attack: 0.02, hold: 0.86 });
  }
}

/** Notes one after the other, each with its length in steps. */
function tune(desk: Desk, notes: readonly (readonly [hz: number, steps: number])[], step: number, loud: number, to: AudioNode): void {
  let at = 0;
  for (const [hz, steps] of notes) {
    trumpet(desk, hz, at, step * steps * 0.94, loud, to);
    at += step * steps;
  }
}

/** The opening of «الروزانا» and of «La Cucaracha», both old tunes of nobody's. */
const ROZANA = [[659, 1], [659, 1], [659, 1], [698, 1], [587, 1], [659, 1], [698, 1], [784, 2.4]] as const;
const CUCARACHA = [[523, 1], [523, 1], [523, 1], [698, 2.4], [880, 1.8], [523, 1], [523, 1], [523, 1], [698, 2.4], [880, 2.4]] as const;

const HORNS = {
  /** The plain double beep. */
  beep: (desk, to) => {
    for (const at of [0, 0.17]) for (const hz of [415, 520, 622]) desk.tone(hz, at, 0.125, 0.1, 'square', { to, attack: 0.004, hold: 0.85 });
  },
  /** «زمّور هوا»: three trumpets at once. */
  air: (desk, to) => {
    for (const [at, long] of [[0, 0.2], [0.3, 0.85]]) for (const hz of [311, 392, 466]) trumpet(desk, hz, at, long, 0.17, to);
  },
  rozana: (desk, to) => tune(desk, ROZANA, 0.15, 0.2, to),
  cucaracha: (desk, to) => tune(desk, CUCARACHA, 0.088, 0.19, to),
  /** «بلبل»: the whistle that sings like a bird. */
  bulbul: (desk, to) => {
    const whistle = desk.tone([[0, 1_700], [0.18, 2_500], [0.5, 2_300], [0.95, 1_800]], 0, 1, 0.2, 'sine', { to, attack: 0.03, hold: 0.8 });
    const flutter = desk.audio.createOscillator();
    flutter.frequency.value = 17;
    flutter.connect(desk.gain(420)).connect(whistle.frequency);
    flutter.start();
    flutter.stop(desk.now + 1);
  },
  /** A small car with a tired battery. */
  peep: (desk, to) => {
    desk.tone([[0, 760], [0.1, 700]], 0, 0.11, 0.09, 'square', { to, hold: 0.8 });
    desk.tone([[0, 740], [0.3, 640], [0.55, 430]], 0.2, 0.6, 0.1, 'square', { to, hold: 0.75 });
  },
  /** The rubber ball. */
  ball: (desk, to) => {
    for (const at of [0, 0.42]) desk.tone([[0, 210], [0.09, 440], [0.2, 420], [0.34, 170]], at, 0.36, 0.18, 'sawtooth', { to, attack: 0.02, hold: 0.8 });
  },
} satisfies Record<string, (desk: Desk, to: AudioNode) => void>;
type Horn = keyof typeof HORNS;

const THEIRS: Record<CarKind, Horn> = { truck: 'air', saba: 'peep', suzuki: 'cucaracha', tuk: 'ball', van: 'rozana' };
const OURS: readonly Horn[] = ['beep', 'air', 'rozana', 'bulbul', 'cucaracha'];

export class Horns {
  private readonly desk: Desk;
  /** The last one blown near us. A new one cuts it. */
  private blowing: GainNode | null = null;
  private blown = 0;

  constructor(desk: Desk) {
    this.desk = desk;
  }

  /** Our own horn: another one every time. */
  ours(): void {
    this.blow(OURS[this.blown++ % OURS.length], false);
  }

  theirs(kind: CarKind, far = false): void {
    this.blow(THEIRS[kind], far);
  }

  private blow(horn: Horn, far: boolean): void {
    const { desk } = this;
    const level = desk.gain(far ? 0.85 : 1.15);
    if (!far) {
      this.blowing?.gain.setTargetAtTime(0, desk.now, 0.012);
      this.blowing = level;
    }
    const air = desk.filter('lowpass', far ? 2_400 : 9_000, 0.3);
    level.connect(air).connect(desk.fx);
    air.connect(desk.echo);
    HORNS[horn](desk, level);
  }
}
