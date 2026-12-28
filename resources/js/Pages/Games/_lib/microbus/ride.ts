// A ride on the seat behind the driver, with no screen in it: money, passengers and time.
//
// The ride changes itself: it is ticked on every frame, and one owner (`Scene`) keeps it. What happened since the last
// look is in its events.
import { shuffle } from '@/Domain/games/cards';
import { oneOf, type Chance } from './chance';
import { CITIES, type City } from './cities';
import { LEVELS, paceOf, type Pace } from './levels';
import { FULL_TRAY, payments, sum, swapped, withNote, type Note, type Payment, type Tray } from './money';
import { RIDERS } from './riders';
import { WRITINGS } from './writings';

export const SEATS = 9;
export const LIVES = 3;
/** Right answers in a row that start the party. */
export const PARTY = 5;
const MOST_IN_HAND = 8;

/** `in` has not paid yet, `ask` waits for change, `call` wants to get off, and a `sleep`er misses the stop. */
export type SeatState = 'empty' | 'in' | 'ask' | 'paid' | 'call' | 'sleep';

export interface Seat {
  state: SeatState;
  /** Who sits here, or was the last to, in `RIDERS`. */
  who: number;
  mood: 'calm' | 'happy' | 'angry';
  /** Seconds until somebody takes an empty seat, or until who paid wants to get off. */
  wait: number;
  /** Seconds of patience left, out of `full`. */
  left: number;
  full: number;
  payment: Payment | null;
  /** The sum is shown for them. */
  hint: boolean;
}

/** A painted car behind the bus. */
export interface Passer {
  writing: number;
  left: number;
  full: number;
  answered: boolean;
}

export type RideEvent =
  | { type: 'line'; at: number }
  | { type: 'ask' | 'relay' | 'missed' | 'sleep' | 'woke' | 'board' | 'call' | 'empty' | 'noisy'; at: number }
  | { type: 'pick' | 'swap' | 'swapped' | 'noChange'; note: Note }
  | { type: 'paid'; at: number; payment: Payment; fast: boolean }
  | { type: 'short' | 'extra' | 'tooMuch'; at: number; by: number }
  | { type: 'late'; at: number }
  | { type: 'car' | 'answered'; writing: number }
  | { type: 'henGone'; ate: boolean }
  | { type: 'arrive'; next: City }
  | { type: 'over'; why: 'late' | 'tooMuch' }
  | { type: 'clear' | 'honk' | 'hen' | 'henCaught' | 'bumpSoon' | 'bump' | 'party' | 'calmer' };

const FREE: Seat = { state: 'empty', who: 0, mood: 'calm', wait: 0, left: 0, full: 1, payment: null, hint: false };
const WAITING: readonly SeatState[] = ['ask', 'call', 'sleep'];

/** They want something from the player. */
export const waits = ({ state }: Pick<Seat, 'state'>): boolean => WAITING.includes(state);

export interface RideOptions {
  random?: Chance;
  /** The city of the first line, in `CITIES`. */
  from?: number;
  level?: number;
}

export class Ride {
  readonly level: number;
  /** Every city once, the chosen one first. */
  readonly cities: readonly number[];
  lives = LIVES;
  riders = 0;
  streak = 0;
  bestStreak = 0;
  /** What too much change has cost, in lira. */
  pocket = 0;
  /** Painted cars answered on this ride, in `WRITINGS`. */
  caught: number[] = [];
  over = false;

  line = 0;
  pace: Pace;
  stage: 'ride' | 'stop' = 'ride';
  seats: Seat[] = Array.from({ length: SEATS }, () => FREE);
  tray: Tray = FULL_TRAY;
  palm: Note[] = [];
  swap: { want: Note; left: number } | null = null;
  passer: Passer | null = null;
  hen: { left: number; full: number } | null = null;
  /** Passengers of this line who are done. */
  served = 0;

  nextCar = 9;
  nextHen = 0;
  bump = 0;
  private stop = 0;
  private warned = false;
  private sinceAsk = 0;
  private asked = 0;
  private noise = 0;
  private events: RideEvent[] = [];
  private writings: number[];
  private readonly random: Chance;

  constructor({ random = Math.random, from = 0, level = 0 }: RideOptions = {}) {
    this.random = random;
    this.level = level;
    this.pace = paceOf(0, level);
    this.cities = [from, ...shuffle([...CITIES.keys()].filter((i) => i !== from), random)];
    this.writings = shuffle([...WRITINGS.keys()], random);
    this.startLine(0);
    // Nobody asks while the card with the fare is up.
    this.sinceAsk = -1.6;
  }

  /** What happened since the last look. */
  take(): RideEvent[] {
    const events = this.events;
    this.events = [];
    return events;
  }

  cityAt(line: number): City {
    return CITIES[this.cities[line % this.cities.length]];
  }

  get city(): City {
    return this.cityAt(this.line);
  }

  get held(): number {
    return sum(this.palm);
  }

  get party(): boolean {
    return this.streak >= PARTY;
  }

  /** The first three passengers come one by one, with easy sums. */
  private get gentle(): boolean {
    return this.level < 2 && this.asked < 3;
  }

  /** Something waits for the player already, on a line that brings one thing at a time. */
  private get busy(): boolean {
    return this.pace.alone && (this.hen !== null || (this.passer !== null && !this.passer.answered) || this.seats.some(waits));
  }

  private say(event: RideEvent): void {
    this.events.push(event);
  }

  private between(from: number, to: number): number {
    return from + this.random() * (to - from);
  }

  startLine(line: number): void {
    this.line = line;
    this.pace = paceOf(line, this.level);
    this.stage = 'ride';
    this.tray = FULL_TRAY;
    this.palm = [];
    this.swap = null;
    this.passer = null;
    this.hen = null;
    this.served = 0;
    this.sinceAsk = 0;
    this.warned = false;
    this.bump = this.pace.bumps ? this.between(9, this.pace.bumps) : 0;
    this.nextHen = this.between(8, 16);
    this.nextCar = Math.max(this.nextCar, 4);
    this.seats = this.seats.map(() => ({ ...FREE, wait: this.between(1, 5) }));
    this.seats.forEach((_, at) => {
      if (at % 2 === 0 || this.random() < 0.4) this.seats[at] = this.newcomer();
    });
    this.say({ type: 'line', at: line });
  }

  /** Somebody who is not on the bus yet. */
  private newcomer(): Seat {
    const here = new Set(this.seats.filter(({ state }) => state !== 'empty').map(({ who }) => who));
    const free = [...RIDERS.keys()].filter((who) => !here.has(who));
    return { ...FREE, state: 'in', who: oneOf(free, this.random) };
  }

  tick(dt: number): void {
    if (this.over) return;
    if (this.stage === 'stop') {
      this.stop -= dt;
      if (this.stop <= 0) this.startLine(this.line + 1);
      return;
    }
    this.seats.forEach((seat, at) => this.sit(seat, at, dt));
    // The last life may have gone with one of them.
    if (this.over) return;
    // The last stop comes before anything new on the road, which nobody would see.
    if (this.served >= this.pace.customers && !this.seats.some(({ state }) => state === 'ask')) {
      this.arrive();
      return;
    }
    this.ask(dt);
    this.road(dt);
    this.change(dt);
    this.traffic(dt);
    this.loose(dt);
  }

  /** The last stop: everybody gets off, and the driver calms down. */
  arrive(): void {
    this.back();
    this.stage = 'stop';
    this.stop = 4.2;
    this.swap = null;
    this.passer = null;
    this.hen = null;
    this.seats = this.seats.map(({ who }) => ({ ...FREE, who }));
    if (this.lives < LIVES) {
      this.lives++;
      this.say({ type: 'calmer' });
    }
    this.say({ type: 'arrive', next: this.cityAt(this.line + 1) });
  }

  // ---- Passengers -------------------------------------------------------------------------------

  private sit(seat: Seat, at: number, dt: number): void {
    if (this.over) return;
    if (seat.state === 'empty') {
      seat.wait -= dt;
      if (seat.wait > 0 || this.served >= this.pace.customers) return;
      this.seats[at] = this.newcomer();
      this.say({ type: 'board', at });
    } else if (seat.state === 'paid') {
      seat.wait -= dt;
      if (seat.wait <= 0) this.wantOff(seat, at);
    } else if (waits(seat)) {
      if (seat.state !== 'ask' || !this.pace.still) seat.left -= dt;
      if (seat.left > 0) return;
      if (seat.state === 'ask') this.angered(seat, at);
      else {
        this.streak = 0;
        this.say({ type: 'missed', at });
        this.leave(at);
      }
    }
  }

  /** They have paid and it is their stop. */
  private wantOff(seat: Seat, at: number): void {
    if (!this.pace.calls) {
      this.leave(at);
      return;
    }
    if (this.busy || this.seats.some(({ state }) => state === 'call' || state === 'sleep')) {
      seat.wait = 1.5;
      return;
    }
    const asleep = this.random() < this.pace.sleepers;
    const full = (asleep ? 8 : 7) * this.pace.ease;
    Object.assign(seat, { state: asleep ? 'sleep' : 'call', mood: 'calm', left: full, full });
    this.say({ type: asleep ? 'sleep' : 'call', at });
  }

  private leave(at: number): void {
    this.seats[at] = { ...FREE, who: this.seats[at].who, wait: this.between(1.2, 3) };
  }

  private angered(seat: Seat, at: number): void {
    Object.assign(seat, { state: 'paid', wait: this.between(3, 6), mood: 'angry', payment: null });
    this.say({ type: 'late', at });
    this.strike('late');
  }

  private strike(why: 'late' | 'tooMuch'): void {
    this.streak = 0;
    this.lives--;
    if (this.lives > 0) return;
    this.over = true;
    this.say({ type: 'over', why });
  }

  private ask(dt: number): void {
    this.sinceAsk += dt;
    const asking = this.seats.filter(({ state }) => state === 'ask').length;
    if (this.busy || asking >= (this.gentle ? 1 : this.pace.asking) || this.served + asking >= this.pace.customers) return;
    if (this.sinceAsk < (asking ? this.pace.gap : this.pace.rest)) return;
    const ready = [...this.seats.keys()].filter((at) => this.seats[at].state === 'in');
    if (ready.length === 0) return;
    const at = oneOf(ready, this.random);
    const full = this.pace.patience * (this.gentle ? 1.6 : 1);
    Object.assign(this.seats[at], { state: 'ask', payment: this.choose(), left: full, full, hint: this.asked < LEVELS[this.level].hints });
    this.asked++;
    this.sinceAsk = 0;
    this.say({ type: 'ask', at });
  }

  /** Small notes and few people come more often. */
  private choose(): Payment {
    const all = payments(this.city.fare, this.gentle ? 1 : this.pace.people).filter(({ change, paid }) => !this.gentle || (change > 0 && paid <= 100));
    const exact = this.random() < this.pace.exact;
    const wanted = all.filter(({ change }) => (change === 0) === exact);
    const pool = wanted.length > 0 ? wanted : all.filter(({ change }) => change > 0);
    const weights = pool.map(({ paid, people }) => (paid === 500 ? 0.4 : paid === 200 ? 0.8 : 1.2) / people ** 0.4);
    let left = this.random() * sum(weights);
    return pool.find((_, i) => (left -= weights[i]) <= 0) ?? pool[0];
  }

  // ---- The road ---------------------------------------------------------------------------------

  /** A bump shakes the notes out of the open hand, back into the tray. */
  private road(dt: number): void {
    if (!this.pace.bumps || (this.busy && !this.warned)) return;
    this.bump -= dt;
    if (!this.warned && this.bump <= 1.3) {
      this.warned = true;
      this.say({ type: 'bumpSoon' });
    }
    if (this.bump > 0) return;
    this.say({ type: 'bump' });
    this.back();
    this.warned = false;
    this.bump = this.between(this.pace.bumps * 0.7, this.pace.bumps * 1.3);
  }

  /** Painted cars pass behind, and the horn makes their drivers answer. */
  traffic(dt: number): void {
    this.noise = Math.max(this.noise - dt * 0.5, 0);
    if (this.passer) {
      this.passer.left -= dt;
      if (this.passer.left > 0) return;
      this.passer = null;
      this.nextCar = this.between(8, 14) * this.pace.ease;
      return;
    }
    this.nextCar -= dt;
    if (this.nextCar > 0 || this.busy) return;
    const [writing, ...rest] = this.writings;
    this.writings = [...rest, writing];
    const full = 3.8 * this.pace.ease;
    this.passer = { writing, left: full, full, answered: false };
    this.say({ type: 'car', writing });
  }

  /** Somebody's hen gets away. Caught, it leaves three 10s; free, it eats one. */
  loose(dt: number): void {
    if (this.hen) {
      this.hen.left -= dt;
      if (this.hen.left > 0) return;
      this.hen = null;
      const ate = this.tray[10] > 0;
      if (ate) this.tray = withNote(this.tray, 10, -1);
      this.say({ type: 'henGone', ate });
      return;
    }
    if (!this.pace.hens) return;
    this.nextHen -= dt;
    if (this.nextHen > 0 || this.busy) return;
    const full = 4.6 * this.pace.ease;
    this.hen = { left: full, full };
    this.nextHen = this.between(18, 30);
    this.say({ type: 'hen' });
  }

  private change(dt: number): void {
    if (!this.swap) return;
    this.swap.left -= dt;
    if (this.swap.left > 0) return;
    const note = this.swap.want;
    const next = swapped(this.tray, note);
    this.swap = null;
    this.tray = next ?? this.tray;
    this.say({ type: next ? 'swapped' : 'noChange', note });
  }

  // ---- The player's hands -----------------------------------------------------------------------

  private get playing(): boolean {
    return !this.over && this.stage === 'ride';
  }

  /** A note from the tray to the open hand. An empty pile asks the bus for change. */
  pick(note: Note): void {
    if (!this.playing) return;
    if (this.tray[note] > 0) {
      if (this.palm.length >= MOST_IN_HAND) return;
      this.tray = withNote(this.tray, note, -1);
      this.palm = [...this.palm, note];
      this.say({ type: 'pick', note });
    } else if (!this.swap) {
      this.swap = { want: note, left: 1.3 };
      this.say({ type: 'swap', note });
    }
  }

  private back(): void {
    this.tray = this.palm.reduce<Tray>((tray, note) => withNote(tray, note), this.tray);
    this.palm = [];
  }

  /** The open hand back into the tray. */
  clear(): void {
    if (this.palm.length === 0) return;
    this.back();
    this.say({ type: 'clear' });
  }

  /** A passenger is touched: the open hand goes to who waits for change, the driver hears of who wants to get off, and a sleeper gets the horn. */
  tap(at: number): void {
    const seat = this.seats[at];
    if (!this.playing) return;
    if (seat.state === 'call') {
      this.say({ type: 'relay', at });
      this.leave(at);
    } else if (seat.state === 'sleep') this.honk();
    else if (seat.state === 'ask' && seat.payment) this.give(seat, seat.payment, at);
  }

  private give(seat: Seat, payment: Payment, at: number): void {
    const by = this.held - payment.change;
    if (by < 0 && this.palm.length === 0) {
      this.say({ type: 'empty', at });
    } else if (by < 0) {
      this.streak = 0;
      seat.left = Math.max(seat.left - seat.full * 0.2, 0.8);
      this.back();
      this.say({ type: 'short', at, by: -by });
    } else if (by > 0 && this.pace.still) {
      this.back();
      this.say({ type: 'extra', at, by });
    } else this.settle(seat, payment, at, by);
  }

  /** They have their change, and maybe more than that. */
  private settle(seat: Seat, payment: Payment, at: number, by: number): void {
    const fast = seat.left / seat.full > 0.6;
    this.palm = [];
    this.tray = withNote(this.tray, payment.paid);
    this.served++;
    Object.assign(seat, { state: 'paid', wait: this.between(5, 12), mood: 'happy', payment: null });
    if (!this.seats.some(({ state }) => state === 'ask')) this.sinceAsk = 0;
    if (by > 0) {
      this.pocket += by;
      this.say({ type: 'tooMuch', at, by });
      this.strike('tooMuch');
      return;
    }
    this.riders += payment.people;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.say({ type: 'paid', at, payment, fast });
    if (this.streak === PARTY) this.say({ type: 'party' });
    if (this.streak % 10 === 0 && this.lives < LIVES) {
      this.lives++;
      this.say({ type: 'calmer' });
    }
  }

  /** The horn wakes a sleeper, and a painted car answers it: everybody waiting laughs and waits a little longer. */
  honk(): void {
    if (!this.playing) return;
    this.say({ type: 'honk' });
    const asleep = this.seats.findIndex(({ state }) => state === 'sleep');
    const car = this.passer?.answered === false ? this.passer : null;
    if (asleep >= 0) {
      this.say({ type: 'woke', at: asleep });
      this.leave(asleep);
    }
    if (car) this.answer(car);
    if (asleep < 0 && !car) this.annoy();
  }

  private answer(car: Passer): void {
    car.answered = true;
    if (!this.caught.includes(car.writing)) this.caught = [...this.caught, car.writing];
    for (const seat of this.seats) {
      if (seat.state === 'ask') seat.left = Math.min(seat.left + seat.full * 0.3, seat.full);
    }
    this.say({ type: 'answered', writing: car.writing });
  }

  /** A horn for nothing, again and again. */
  private annoy(): void {
    this.noise++;
    if (this.noise <= 3.5) return;
    this.noise = 0;
    const loud = this.seats.findIndex(({ state }) => state === 'in' || state === 'paid');
    if (loud >= 0) this.say({ type: 'noisy', at: loud });
  }

  catchHen(): void {
    if (!this.hen || !this.playing) return;
    this.hen = null;
    this.tray = withNote(this.tray, 10, 3);
    this.say({ type: 'henCaught' });
  }
}
