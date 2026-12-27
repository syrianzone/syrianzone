// A ride as it is seen and heard. The rules are in `Ride`; here is what people say, what flies, what is heard and what
// is still being taught. It has one clock of its own, so a paused bus is paused in everything.
import { oneOf, bagOf } from './chance';
import type { BusMoment, BusSoundName } from './busSounds';
import { CITIES } from './cities';
import type { Kept, Lesson } from './kept';
import { makeable, NOTES, type Note, type Payment, type Tray } from './money';
import { LIVES, Ride, waits, type RideEvent, type Seat, type SeatState } from './ride';
import { RIDERS, type Rider } from './riders';
import { BOARDING, CALLS, DRIVER, EXTRA, LATE, NOISY, REPLIES, THANKS } from './talk';
import { WRITINGS } from './writings';

/** Something on the screen that can be touched, pointed at or flown to. */
export type Place = `seat-${number}` | `pile-${Note}` | 'palm' | 'horn' | 'hen' | 'dog' | 'mirror' | 'window';
export type RiderMood = 'calm' | 'happy' | 'angry' | 'sleep';

/** Something that happens once, for ears and for things that move. */
export type Effect =
  | { type: 'sound'; name: BusSoundName; moment?: BusMoment }
  | { type: 'fly'; note: Note; from: Place; to: Place; wait: number }
  | { type: 'hop'; note: Note }
  | { type: 'hit'; place: Place }
  | { type: 'jolt' }
  | { type: 'shake' }
  | { type: 'buzz'; pattern: number | number[] };

/** What somebody says, or what they are waiting for. */
export type Bubble =
  | { kind: 'ask'; people: number; paid: Note }
  | { kind: 'call' | 'sleep' | 'good' | 'bad'; text: string };

interface SeatView {
  /** Null for an empty seat. */
  who: number | null;
  mood: RiderMood;
  state: SeatState;
  bubble: Bubble | null;
}
interface Rising {
  id: number;
  at: number;
  text: string;
  good: boolean;
}
type ShoutKind = 'plain' | 'gold' | 'red';

/** Everything the screen needs, and nothing that changes on every frame. */
export interface View {
  city: number;
  riders: number;
  lives: number;
  driver: 'calm' | 'happy' | 'angry';
  tray: Tray;
  palm: readonly Note[];
  held: number;
  /** The note somebody on the bus is asked for. */
  wanted: Note | null;
  /** The sum, written out for who is new. */
  hint: Payment | null;
  /** How much of the line is behind us, up to 1. */
  way: number;
  /** Passengers who pay before the last stop. */
  customers: number;
  party: boolean;
  /** The horn is needed now. */
  toot: boolean;
  shout: { id: number; text: string; kind: ShoutKind; on: boolean };
  /** The last thing somebody has to know, for who does not see it. */
  news: string;
  seats: readonly SeatView[];
  rising: readonly Rising[];
  /** The city on the card between two lines. */
  card: { city: number; leaving: boolean } | null;
  /** Another number for each hen. */
  hen: number | null;
  finger: Place | null;
}

/** What is left of a ride. */
export interface Result {
  city: number;
  level: number;
  riders: number;
  bestStreak: number;
  lines: number;
  pocket: number;
  /** In `WRITINGS`. */
  caught: readonly number[];
}

interface Saying {
  text: string;
  good: boolean;
  left: number;
}
interface SceneOptions {
  kept: Kept;
  keep: (kept: Kept) => void;
}

/** After this many times, a thing is known. */
const KNOWN = 2;
/** Seconds the card leaves in. */
const CARD_OUT = 0.35;
const PAYING = ['', 'راكب دفع', 'راكبين دفعوا', '3 ركّاب دفعوا', '4 ركّاب دفعوا'];
/** What somebody waits for, in words. */
export function wantOf(at: number, bubble: Bubble | null): string {
  const seat = `مقعد ${at + 1}`;
  if (!bubble) return seat;
  return `${seat}، ${bubble.kind === 'ask' ? `${PAYING[bubble.people]} ${bubble.paid}` : bubble.text}`;
}

const chanceOf = (chance: number): boolean => Math.random() < chance;

export class Scene {
  readonly ride: Ride;
  /** How fast the bus goes now. */
  speed = 0;
  result: Result | null = null;
  private kept: Kept;
  private readonly keep: (kept: Kept) => void;
  private readonly lines = {
    driver: bagOf(DRIVER), reply: bagOf(REPLIES), board: bagOf(BOARDING), call: bagOf(CALLS),
    thanks: bagOf(THANKS), late: bagOf(LATE), extra: bagOf(EXTRA), noisy: bagOf(NOISY),
  };
  private effects: Effect[] = [];
  private queue: { left: number; run: () => void }[] = [];
  private count = 0;
  private shout: View['shout'] = { id: 0, text: '', kind: 'plain', on: false };
  private news = '';
  private quiet = 0;
  private sayings: (Saying | null)[];
  private calls: string[] = [];
  private rising: Rising[] = [];
  private card: View['card'] = null;
  private hen: View['hen'] = null;
  private brake = 0;
  private cheer = 0;
  private scowl = 0;
  private chat = 10;

  constructor({ kept, keep }: SceneOptions) {
    this.kept = kept;
    this.keep = keep;
    this.ride = new Ride({ from: CITIES.findIndex(({ id }) => id === kept.city), level: kept.level });
    this.sayings = this.ride.seats.map(() => null);
    this.hear();
  }

  /** What happened since the last look. */
  take(): Effect[] {
    const effects = this.effects;
    this.effects = [];
    return effects;
  }

  tick(dt: number): void {
    const { ride } = this;
    this.wait(dt);
    ride.tick(dt);
    this.hear();
    this.cheer -= dt;
    this.scowl -= dt;
    this.brake -= dt;
    this.sayings = this.sayings.map((saying) => (saying && saying.left > dt ? { ...saying, left: saying.left - dt } : null));
    if (!ride.over) this.small(dt);
    const standing = ride.stage === 'stop' || ride.over || this.brake > 0;
    const wanted = standing ? 0 : ride.pace.speed * (ride.party ? 1.3 : 1);
    this.speed += (wanted - this.speed) * Math.min(dt * 2.6, 1);
  }

  /** The bus keeps talking: the last shout ends, and now and then the driver begins. */
  private small(dt: number): void {
    const { ride } = this;
    if (this.quiet > 0) {
      this.quiet -= dt;
      if (this.quiet <= 0) this.shout = { ...this.shout, on: false };
    }
    this.chat -= dt;
    if (this.chat > 0 || this.quiet > 0 || ride.passer || ride.swap || ride.stage !== 'ride') return;
    this.talk();
    this.chat = (15 + Math.random() * 9) * ride.pace.ease;
  }

  private later(left: number, run: () => void): void {
    this.queue.push({ left, run });
  }

  private wait(dt: number): void {
    const queue = this.queue.map(({ left, run }) => ({ left: left - dt, run }));
    this.queue = queue.filter(({ left }) => left > 0);
    for (const { left, run } of queue) if (left <= 0) run();
  }

  // ---- Hands ------------------------------------------------------------------------------------

  press(place: Place): void {
    const { ride } = this;
    const [thing, number] = place.split('-');
    if (thing === 'pile') ride.pick(Number(number) as Note);
    else if (thing === 'seat') this.touch(Number(number));
    else if (thing === 'palm') ride.clear();
    else if (thing === 'hen') ride.catchHen();
    else if (thing === 'dog') this.effects.push({ type: 'hit', place }, { type: 'sound', name: 'toy' });
    else if (thing === 'mirror') {
      this.talk();
      this.chat = 14;
    } else ride.honk();
    this.hear();
  }

  private touch(at: number): void {
    const { ride } = this;
    const { payment } = ride.seats[at];
    const given = payment !== null && (ride.held === payment.change || (ride.held > payment.change && !ride.pace.still));
    if (given) ride.palm.forEach((note, i) => this.effects.push({ type: 'fly', note, from: 'palm', to: `seat-${at}`, wait: i * 0.04 }));
    ride.tap(at);
  }

  // ---- What people say --------------------------------------------------------------------------

  private play(name: BusSoundName, moment?: BusMoment): void {
    this.effects.push({ type: 'sound', name, moment });
  }

  private tell(text: string, seconds = 1.5, kind: ShoutKind = 'plain'): void {
    this.shout = { id: ++this.count, text, kind, on: true };
    this.news = text;
    this.quiet = seconds * Math.max(this.ride.pace.ease, 1.4);
  }

  private says(at: number, text: string, good: boolean, seconds = 1.9): void {
    this.sayings[at] = { text, good, left: seconds };
  }

  /** Something only they say, most of the time. */
  private own(at: number, what: keyof Pick<Rider, 'thanks' | 'late' | 'short'>): string | null {
    const words = RIDERS[this.ride.seats[at].who][what];
    return words && chanceOf(0.6) ? oneOf(words) : null;
  }

  private rise(at: number, text: string, good: boolean): void {
    const id = ++this.count;
    this.rising = [...this.rising, { id, at, text, good }];
    this.later(1, () => (this.rising = this.rising.filter((one) => one.id !== id)));
  }

  /** The driver says something, and somebody with nothing to ask answers. */
  private talk(): void {
    if (this.ride.over) return;
    this.tell(this.lines.driver(), 2.3);
    this.play('driver');
    this.later(1.1, () => {
      const free = [...this.ride.seats.keys()].filter((at) => this.ride.seats[at].state === 'in' && !this.sayings[at]);
      if (free.length > 0 && !this.ride.over) this.says(oneOf(free), this.lines.reply(), true, 1.7);
    });
  }

  private laugh(): void {
    this.cheer = 1.6;
    const free = [...this.ride.seats.keys()].filter((at) => ['in', 'paid'].includes(this.ride.seats[at].state));
    free.slice(0, 3).forEach((at, i) => this.later(0.35 + i * 0.16, () => !waits(this.ride.seats[at]) && this.says(at, 'هههههه', true, 1.1)));
  }

  private show(city: number, seconds: number): void {
    this.card = { city, leaving: false };
    this.later(seconds, () => (this.card = { city, leaving: true }));
    this.later(seconds + CARD_OUT, () => (this.card = null));
  }

  private learn(lesson: Lesson): void {
    const times = this.kept.learned[lesson];
    if (times <= KNOWN) this.save({ learned: { ...this.kept.learned, [lesson]: times + 1 } });
  }

  private save(change: Partial<Kept>): void {
    this.kept = { ...this.kept, ...change };
    this.keep(this.kept);
  }

  // ---- What happens in the bus ------------------------------------------------------------------

  private hear(): void {
    for (const event of this.ride.take()) this.on(event);
  }

  private on(event: RideEvent): void {
    const { ride } = this;
    const who = 'at' in event && event.type !== 'line' ? ride.seats[event.at].who : 0;
    switch (event.type) {
      case 'line':
        this.play('door');
        if (event.at === 0) this.show(ride.cities[0], 2.1);
        break;
      case 'ask':
      case 'call':
        this.sayings[event.at] = null;
        this.calls[event.at] = this.lines.call();
        this.news = wantOf(event.at, this.bubbleOf(ride.seats[event.at], event.at));
        this.play(event.type, { who });
        break;
      case 'sleep':
        this.sayings[event.at] = null;
        this.play('sleep');
        if (this.kept.learned.slept < KNOWN) this.tell('حدا نايم ورا، زمّروا!', 2.2);
        this.learn('slept');
        break;
      case 'board':
        if (chanceOf(0.35)) this.says(event.at, this.lines.board(), true, 1.2);
        this.play('board', { who });
        break;
      case 'pick':
        this.play('pick');
        this.effects.push({ type: 'hit', place: `pile-${event.note}` }, { type: 'hop', note: event.note });
        break;
      case 'clear':
        this.play('clear');
        break;
      case 'paid':
        this.paid(event);
        break;
      case 'empty':
        this.says(event.at, 'والباقي؟', false, 1.2);
        this.play('empty');
        break;
      case 'short':
        this.says(event.at, this.own(event.at, 'short') ?? `ناقص ${event.by}!`, false);
        this.play('short');
        break;
      case 'extra':
        this.says(event.at, `زيادة ${event.by}!`, false);
        this.play('short');
        break;
      case 'late':
        this.says(event.at, this.own(event.at, 'late') ?? this.lines.late(), false);
        this.tell('شو عم يصير ورا؟!', 1.8, 'red');
        this.strike();
        break;
      case 'tooMuch':
        this.says(event.at, this.lines.extra(), true);
        this.rise(event.at, `−${event.by}`, false);
        this.tell(`${event.by} زيادة، من الجيبة!`, 1.8, 'red');
        this.strike();
        break;
      case 'relay':
        this.learn('call');
        this.tell('عاليمين معلّم!', 1.2);
        this.play('relay');
        this.brake = 1.1;
        break;
      case 'missed':
        this.says(event.at, 'فات الموقف!', false);
        this.play('missed');
        break;
      case 'woke':
        this.learn('horn');
        this.says(event.at, 'وصلنا؟!', false);
        this.play('woke', { who });
        break;
      case 'noisy':
        this.says(event.at, this.lines.noisy(), false);
        this.play('noisy', { who });
        break;
      case 'honk':
        this.play('honk');
        this.effects.push({ type: 'hit', place: 'horn' });
        break;
      case 'car':
        this.play('car');
        if (this.kept.writings.length === 0) this.tell('زمّروا إلها!', 1.6);
        break;
      case 'answered':
        this.answered(event.writing);
        break;
      case 'party':
        this.tell('سلطنة!', 1.6, 'gold');
        this.play('party');
        break;
      case 'calmer':
        this.scowl = 0;
        break;
      case 'arrive':
        this.hen = null;
        this.tell('آخر الخط، وصلنا!', 1.6, 'gold');
        this.play('arrive');
        this.later(0.9, () => this.show(CITIES.indexOf(event.next), 2.7));
        break;
      case 'over':
        this.end(event.why);
        break;
      default:
        this.road(event);
    }
  }

  /** The hen, the bumps and the change of the whole bus. */
  private road(event: RideEvent): void {
    switch (event.type) {
      case 'hen':
        this.hen = ++this.count;
        this.play('hen');
        this.tell('الدجاجة فلتت!', 1.4);
        break;
      case 'henCaught':
        for (const i of [0, 1, 2]) this.effects.push({ type: 'fly', note: 10, from: 'hen', to: 'pile-10', wait: i * 0.07 });
        this.hen = null;
        this.play('henCaught');
        this.tell('باضت فراطة!', 1.4, 'gold');
        break;
      case 'henGone':
        this.hen = null;
        this.play('henGone');
        if (event.ate) this.tell('أكلت العشرة!', 1.6, 'red');
        break;
      case 'bumpSoon':
        this.play('bumpSoon');
        this.tell('مطبّ! تمسّكوا!', 1.5, 'red');
        break;
      case 'bump':
        this.play('bump');
        this.effects.push({ type: 'jolt' }, { type: 'buzz', pattern: 70 });
        break;
      case 'swap':
        this.play('swap');
        this.tell('مين معو فراطة؟', 1.4);
        break;
      case 'swapped':
        this.play('swapped');
        break;
      case 'noChange':
        this.tell('ما حدا معو!', 1.4, 'red');
        break;
    }
  }

  private paid({ at, payment, fast }: Extract<RideEvent, { type: 'paid' }>): void {
    const { streak } = this.ride;
    this.learn('paid');
    this.says(at, this.own(at, 'thanks') ?? this.lines.thanks(), true);
    this.rise(at, `+${payment.people}`, true);
    this.play('paid', { streak });
    this.effects.push({ type: 'fly', note: payment.paid, from: `seat-${at}`, to: `pile-${payment.paid}`, wait: 0.06 }, { type: 'buzz', pattern: 12 });
    if (fast && streak === 3) this.tell('إيد خفيفة!', 1.1, 'gold');
  }

  private strike(): void {
    this.scowl = 2.5;
    this.play('strike');
    this.effects.push({ type: 'shake' }, { type: 'buzz', pattern: [40, 40, 40] });
  }

  private answered(writing: number): void {
    const { name, kind } = WRITINGS[writing];
    this.learn('horn');
    if (!this.kept.writings.includes(name)) this.save({ writings: [...this.kept.writings, name] });
    this.play('answered', { kind });
    this.tell(`لقطناها! ${this.kept.writings.length} من ${WRITINGS.length}`, 1.3, 'gold');
    this.laugh();
  }

  private end(why: 'late' | 'tooMuch'): void {
    const { ride } = this;
    this.hen = null;
    this.play('over');
    this.tell(why === 'tooMuch' ? 'غلط بالحساب! نزلة هون.' : 'الكل زعل! نزلة هون.', 2.2, 'red');
    this.later(1.7, () => {
      const { level, riders, bestStreak, pocket, caught } = ride;
      this.result = { city: CITIES.indexOf(ride.city), level, riders, bestStreak, lines: ride.line + 1, pocket, caught };
    });
  }

  // ---- What is seen -----------------------------------------------------------------------------

  view(): View {
    const { ride } = this;
    const hinted = ride.palm.length === 0 ? ride.seats.find(({ state, hint }) => state === 'ask' && hint) : undefined;
    return {
      city: CITIES.indexOf(ride.city),
      riders: ride.riders,
      lives: ride.lives,
      driver: this.scowl > 0 || ride.over ? 'angry' : ride.party ? 'happy' : ride.lives < LIVES - 1 ? 'angry' : 'calm',
      tray: ride.tray,
      palm: ride.palm,
      held: ride.held,
      wanted: ride.swap?.want ?? null,
      hint: hinted?.payment ?? null,
      way: Math.min(ride.served / ride.pace.customers, 1),
      customers: ride.pace.customers,
      party: ride.party && !ride.over,
      toot: ride.passer?.answered === false || ride.seats.some(({ state }) => state === 'sleep'),
      shout: this.shout,
      news: this.news,
      seats: ride.seats.map((seat, at) => ({
        who: seat.state === 'empty' ? null : seat.who,
        mood: this.moodOf(seat),
        state: seat.state,
        bubble: this.bubbleOf(seat, at),
      })),
      rising: this.rising,
      card: this.card,
      hen: this.hen,
      finger: this.lesson(),
    };
  }

  private moodOf({ state, mood, left, full }: Seat): RiderMood {
    if (state === 'sleep') return 'sleep';
    if (state === 'ask') return left / full < 0.3 ? 'angry' : 'calm';
    return this.cheer > 0 ? 'happy' : mood;
  }

  private bubbleOf({ state, payment }: Seat, at: number): Bubble | null {
    const saying = this.sayings[at];
    if (saying) return { kind: saying.good ? 'good' : 'bad', text: saying.text };
    if (state === 'ask' && payment) return { kind: 'ask', people: payment.people, paid: payment.paid };
    if (state === 'call') return { kind: 'call', text: this.calls[at] };
    return state === 'sleep' ? { kind: 'sleep', text: 'خخخخ…' } : null;
  }

  /** Where the finger points, until each thing has been done a few times. */
  private lesson(): Place | null {
    const { ride, kept: { learned } } = this;
    if (ride.stage !== 'ride' || ride.swap || ride.over || this.card) return null;
    const asleep = ride.seats.some(({ state }) => state === 'sleep');
    const leaving = ride.seats.findIndex(({ state }) => state === 'call');
    if (learned.horn < KNOWN && (asleep || ride.passer?.answered === false)) return 'horn';
    if (learned.call < KNOWN && leaving >= 0) return `seat-${leaving}`;
    return learned.paid > KNOWN ? null : this.nextNote();
  }

  /** The next step to the smallest change somebody waits for. */
  private nextNote(): Place | null {
    const { ride } = this;
    const asks = ride.seats.flatMap(({ state, payment }, at) => (state === 'ask' && payment ? [{ at, change: payment.change }] : [])).sort((a, b) => a.change - b.change);
    if (asks.length === 0) return null;
    const exact = asks.find(({ change }) => change === ride.held);
    if (exact) return `seat-${exact.at}`;
    const more = asks.find(({ change }) => change > ride.held);
    if (!more) return 'palm';
    const left = more.change - ride.held;
    const note = makeable(left, ride.tray)?.[0] ?? NOTES.findLast((one) => one <= left && ride.tray[one] === 0);
    return note ? `pile-${note}` : 'palm';
  }
}
