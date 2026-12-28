// The rules of a night at home: the power that comes and goes, what is plugged in, and the breaker that holds it all.
// Nothing here is seen or heard; `Scene` makes a show of it.
import { oneOf, type Chance } from '../microbus/chance';
import { paceOf, type Pace } from './levels';
import { FIRST, nightOf, storiesOf, type Night, type Story } from './nights';
import { CABLE, LIMIT, THINGS, THING_IDS, type ThingId } from './things';

export const LIVES = 3;

/** What puts a candle out. */
export type Loss = 'night' | 'surge' | 'shirt' | 'lift';

export type HouseEvent =
  | { type: 'night' | 'came' | 'went' | 'trembles' | 'teased' | 'flat' | 'dry' }
  | { type: 'plug' | 'unplug' | 'done' | 'smokes' | 'burnt'; id: ThingId }
  | { type: 'trip'; id: Plug | null }
  | { type: 'stillHot' | 'cooled' | 'lifted' | 'dropped' }
  | { type: 'surge' | 'passed' }
  | { type: 'water'; on: boolean }
  | { type: 'rides' | 'stuck' | 'pull' | 'freed' | 'gaveUp' }
  | { type: 'knock' | 'cable' | 'offended' | 'leaves' }
  | { type: 'gift'; candle: boolean }
  | { type: 'strike'; why: Loss }
  | { type: 'won' | 'ended' | 'lost' | 'over' };

/** What can be pulled out of the wall: a thing, or the neighbour's cable. */
type Plug = ThingId | 'cable';

/** One thing in the house tonight. */
export interface Plugged {
  /** The family waits for it. */
  needed: boolean;
  on: boolean;
  /** How much of it is done, up to 1. */
  work: number;
  done: boolean;
  /** Burnt, or given up: nobody waits for it any more. With the iron it is the shirt. */
  gone: boolean;
  /** Seconds left before the shirt burns, once the iron is done. */
  left: number;
}

export interface Waiting {
  left: number;
  full: number;
}

export type Breaker = 'up' | 'hot' | 'down';
export type Stage = 'card' | 'night' | 'dawn' | 'over';

interface HouseOptions {
  random?: Chance;
  level?: number;
  /** Which night to begin with, from 0. */
  from?: number;
}

/** Seconds between a night and the next card. */
const DAWN = 3;
/** Seconds of strong current that is coming, and how long a hand has. */
const SURGE = 3;
/** Seconds without water until the pump complains. */
const DRY = 1.2;
const DARK = { strip: 0.03, small: 0.05 };

const unplugged = (needed: boolean): Plugged => ({ needed, on: false, work: 0, done: false, gone: false, left: 0 });

export class House {
  readonly level: number;
  number: number;
  stage: Stage = 'card';
  pace: Pace;
  night: Night;
  things: Record<ThingId, Plugged>;
  lives = LIVES;
  /** Everything finished so far. */
  jobs = 0;
  /** Visits of the power, and times the breaker fell. */
  visits = 0;
  trips = 0;

  power = false;
  /** Seconds until the power comes or goes. */
  next = 0;
  trembling = false;
  breaker: Breaker = 'up';
  /** How hot the breaker is, up to 1. */
  heat = 0;
  surge: Waiting | null = null;
  water = false;
  charge = 0;
  /** Somebody hangs between two floors. */
  stuck: (Waiting & { pulls: number }) | null = null;
  cable: (Waiting & { on: boolean }) | null = null;
  /** How far the moon has gone, up to 1. */
  moon = 0;

  private readonly random: Chance;
  /** The stories told since they last ran out. */
  private told: readonly Story[] = [];
  private events: HouseEvent[] = [];
  /** What was plugged in, the last one at the end. */
  private plugs: readonly Plug[] = [];
  private cooling = 0;
  private dawn = 0;
  private tide = 0;
  private dryFor = 0;
  private surgeIn: number | null = null;
  private knockIn: number | null = null;

  constructor({ random = Math.random, level = 0, from = 0 }: HouseOptions = {}) {
    this.random = random;
    this.level = level;
    this.number = from;
    this.pace = paceOf(from, level);
    this.night = this.planned();
    this.things = this.set();
  }

  // ---- What can be read ------------------------------------------------------------------------

  /** There is power in the sockets. */
  get live(): boolean {
    return this.power && this.breaker === 'up';
  }

  /** What everything switched on draws, or would draw. */
  get amps(): number {
    return THING_IDS.reduce((sum, id) => sum + (this.things[id].on ? THINGS[id].amps : 0), 0) + (this.cable?.on ? CABLE.amps : 0);
  }

  /** What the family still waits for. */
  get open(): ThingId[] {
    return this.night.needs.filter((id) => !this.things[id].done && !this.things[id].gone);
  }

  /** Whether a thing works right now. */
  runs(id: ThingId): boolean {
    const { on, done } = this.things[id];
    if (!on || done) return false;
    if (id === 'lift') return this.power;
    if (THINGS[id].wet && !this.water) return false;
    return this.live || (THINGS[id].small === true && this.charge > 0);
  }

  /** What happened since the last look. */
  take(): HouseEvent[] {
    const { events } = this;
    this.events = [];
    return events;
  }

  // ---- Hands -----------------------------------------------------------------------------------

  /** The card is read: the night begins, in the dark. */
  begin(): void {
    if (this.stage !== 'card') return;
    this.stage = 'night';
    this.next = this.pace.still ? 2.4 : 3.2 + this.random() * 1.2;
    this.tide = 3 + this.random() * 4;
    this.say({ type: 'night' });
  }

  tap(id: ThingId): void {
    const thing = this.things[id];
    if (this.stage !== 'night') return;
    if (id === 'lift') this.ride(thing);
    else if (thing.on) this.unplug(id);
    else if (this.wanted(id)) this.plug(id);
  }

  /** The breaker: down by hand, and up again once it is cool. */
  lever(): void {
    if (this.stage !== 'night') return;
    if (this.breaker === 'hot') this.say({ type: 'stillHot' });
    else {
      this.breaker = this.breaker === 'up' ? 'down' : 'up';
      this.say({ type: this.breaker === 'up' ? 'lifted' : 'dropped' });
    }
  }

  /** The neighbour at the door gets a cable, or has it pulled out. */
  greet(): void {
    const { cable } = this;
    if (!cable) return;
    if (cable.on) this.cable = null;
    else {
      this.cable = { on: true, left: CABLE.seconds, full: CABLE.seconds };
      this.lastIn('cable');
    }
    this.say({ type: cable.on ? 'offended' : 'cable' });
  }

  private wanted(id: ThingId): boolean {
    const { needed, done, gone } = this.things[id];
    return id === 'battery' ? this.night.battery && this.charge < 0.98 : needed && !done && !gone;
  }

  private plug(id: ThingId): void {
    this.things[id].on = true;
    this.lastIn(id);
    this.say({ type: 'plug', id });
  }

  private lastIn(plug: Plug): void {
    this.plugs = [...this.plugs.filter((one) => one !== plug), plug];
  }

  private unplug(id: ThingId): void {
    this.things[id].on = false;
    this.say({ type: 'unplug', id });
  }

  /** The lift goes up while the building has power. Between two floors it is pulled by hand. */
  private ride(lift: Plugged): void {
    if (this.stuck) {
      this.stuck.pulls--;
      this.say({ type: 'pull' });
      if (this.stuck.pulls <= 0) {
        this.say({ type: 'freed' });
        this.finish('lift');
      }
    } else if (this.wanted('lift') && this.power && !lift.on) {
      lift.on = true;
      this.say({ type: 'rides' });
    } else if (lift.on && this.trembling) {
      // Out at the next door: nobody is stuck, and the ride begins again.
      lift.on = false;
      lift.work = 0;
      this.say({ type: 'unplug', id: 'lift' });
    }
  }

  // ---- Time ------------------------------------------------------------------------------------

  tick(dt: number): void {
    if (this.stage === 'dawn') {
      this.dawn -= dt;
      if (this.dawn <= 0) this.nextNight();
    }
    if (this.stage !== 'night') return;
    this.current(dt);
    this.town(dt);
    this.fuse(dt);
    for (const id of THING_IDS) this.work(id, dt);
    this.battery(dt);
    this.people(dt);
    this.sky(dt);
  }

  /** The power comes and goes when it likes. */
  private current(dt: number): void {
    const { pace } = this;
    this.next -= dt;
    if (this.power && !this.trembling && this.next <= pace.trembles && this.next > 0) {
      this.trembling = true;
      this.say({ type: 'trembles' });
    }
    if (this.next > 0) return;
    if (this.power && this.random() < pace.teases) {
      this.trembling = false;
      this.next = pace.trembles + 3 + this.random() * 5;
      this.say({ type: 'teased' });
    } else if (this.power) this.goes();
    else this.comes();
  }

  private between([from, to]: readonly [number, number]): number {
    return from + this.random() * (to - from);
  }

  private comes(): void {
    const { pace } = this;
    this.power = true;
    this.visits++;
    this.next = this.between(pace.stays);
    this.surgeIn = this.random() < pace.surges ? 3 + this.random() * (this.next - pace.trembles - SURGE - 3) : null;
    this.knockIn = !this.cable && this.random() < pace.knocks ? 2 + this.random() * 4 : null;
    this.say({ type: 'came' });
  }

  private goes(): void {
    this.power = false;
    this.trembling = false;
    this.surge = null;
    this.surgeIn = null;
    this.next = this.between(this.pace.away);
    this.say({ type: 'went' });
    if (this.things.lift.on) {
      // Longer than the power is ever away on the first level, and not on the other two.
      const full = 5.5 * this.pace.ease;
      this.stuck = { left: full, full, pulls: this.pace.pulls };
      this.say({ type: 'stuck' });
    }
  }

  /** The town's water keeps its own hours. */
  private town(dt: number): void {
    if (!this.things.pump.needed || this.things.pump.done) return;
    this.tide -= dt;
    if (this.tide <= 0) {
      this.water = !this.water;
      this.tide = this.water ? 14 + this.random() * 6 : 6 + this.random() * 4;
      this.dryFor = 0;
      this.say({ type: 'water', on: this.water });
    }
    if (!this.things.pump.on || this.water || !this.live) return;
    if (this.dryFor < DRY && this.dryFor + dt >= DRY) this.say({ type: 'dry' });
    this.dryFor += dt;
  }

  /** Too much at once heats the breaker until it falls. Strong current burns what is delicate. */
  private fuse(dt: number): void {
    const { pace } = this;
    if (this.breaker === 'hot') {
      this.cooling -= dt;
      if (this.cooling <= 0) {
        this.breaker = 'down';
        this.say({ type: 'cooled' });
      }
    }
    const over = this.live && this.amps > LIMIT;
    this.heat = Math.min(Math.max(this.heat + (over ? dt / pace.holds : -dt / 1.5), 0), 1);
    if (this.heat >= 1) this.trip();
    this.strong(dt);
  }

  private trip(): void {
    const pulled = this.plugs.findLast((plug) => (plug === 'cable' ? this.cable?.on : this.things[plug].on)) ?? null;
    if (pulled && pulled !== 'cable') this.things[pulled].on = false;
    this.breaker = 'hot';
    this.heat = 0;
    this.cooling = this.pace.hot;
    this.trips++;
    this.say({ type: 'trip', id: pulled });
    if (pulled === 'cable') this.greet();
  }

  private strong(dt: number): void {
    const risky = (): ThingId[] => THING_IDS.filter((id) => THINGS[id].delicate && this.things[id].on);
    if (this.surgeIn !== null && this.power) {
      this.surgeIn -= dt;
      // It comes only when there is something to save.
      if (this.surgeIn <= 0 && this.live && !this.trembling && this.next > SURGE + 1 && risky().length > 0) {
        const full = SURGE * this.pace.ease;
        this.surge = { left: full, full };
        this.surgeIn = null;
        this.say({ type: 'surge' });
      }
    }
    if (!this.surge) return;
    this.surge.left -= dt;
    if (this.surge.left > 0) return;
    this.surge = null;
    const hit = this.live ? risky() : [];
    if (hit.length === 0) this.say({ type: 'passed' });
    else {
      for (const id of hit) this.lose(id);
      this.strike('surge');
    }
  }

  private lose(id: ThingId): void {
    Object.assign(this.things[id], { on: false, gone: true });
    this.say({ type: 'burnt', id });
  }

  private work(id: ThingId, dt: number): void {
    const [thing, { seconds, cools, minded }] = [this.things[id], THINGS[id]];
    if (id === 'battery') return;
    if (this.runs(id)) {
      thing.work = Math.min(thing.work + dt / seconds, 1);
      if (thing.work >= 1) this.finish(id);
    } else if (cools && !thing.done && !this.live) thing.work = Math.max(thing.work - cools * dt, 0);
    if (!minded || !thing.done || !thing.on || !this.live) return;
    thing.left -= dt;
    if (thing.left <= 0) {
      Object.assign(thing, { on: false, gone: true });
      this.say({ type: 'burnt', id });
      if (!this.pace.still) this.strike('shirt');
    }
  }

  private finish(id: ThingId): void {
    const thing = this.things[id];
    Object.assign(thing, { work: 1, done: true });
    this.jobs++;
    this.say({ type: 'done', id });
    if (id === 'lift') this.stuck = null;
    if (!THINGS[id].minded) thing.on = false;
    else {
      thing.left = 5 * this.pace.ease;
      this.say({ type: 'smokes', id });
    }
  }

  /** It fills while there is power. In the dark it feeds the light, and what is small. */
  private battery(dt: number): void {
    const { battery } = this.things;
    if (this.live) {
      if (!battery.on) return;
      this.charge = Math.min(this.charge + dt / THINGS.battery.seconds, 1);
      if (this.charge < 1) return;
      battery.on = false;
      this.say({ type: 'done', id: 'battery' });
    } else if (this.charge > 0) {
      const small = THING_IDS.filter((id) => THINGS[id].small && this.runs(id)).length;
      this.charge = Math.max(this.charge - dt * (DARK.strip + small * DARK.small), 0);
      if (this.charge === 0) this.say({ type: 'flat' });
    }
  }

  /** The one in the lift, and the one at the door. */
  private people(dt: number): void {
    if (this.stage !== 'night') return;
    if (this.stuck && this.power) this.stuck = null;
    if (this.stuck) {
      this.stuck.left -= dt;
      if (this.stuck.left <= 0) {
        this.stuck = null;
        Object.assign(this.things.lift, { on: false, gone: true });
        this.say({ type: 'gaveUp' });
        this.strike('lift');
      }
    }
    if (this.knockIn !== null && this.live) {
      this.knockIn -= dt;
      if (this.knockIn <= 0) this.knock();
    }
    this.lend(dt);
  }

  private knock(): void {
    const full = 7 * this.pace.ease;
    this.knockIn = null;
    this.cable = { on: false, left: full, full };
    this.say({ type: 'knock' });
  }

  private lend(dt: number): void {
    const { cable } = this;
    if (!cable || (cable.on && !this.live)) return;
    cable.left -= dt;
    if (cable.left > 0) return;
    this.cable = null;
    if (cable.on) this.thanks();
    else this.say({ type: 'leaves' });
  }

  private thanks(): void {
    const candle = this.lives < LIVES;
    if (candle) this.lives++;
    this.jobs++;
    this.say({ type: 'gift', candle });
  }

  private sky(dt: number): void {
    if (this.stage !== 'night') return;
    this.moon = Math.min(this.moon + dt / this.night.seconds, this.pace.still ? 0.7 : 1);
    // The iron has to be out before anybody goes to sleep.
    if (this.open.length === 0 && !this.things.iron.on) this.sleep(this.ending);
    else if (this.moon >= 1) {
      const late = this.open.length > 0;
      this.sleep(late ? 'lost' : this.ending);
      if (late) this.strike('night');
    }
  }

  /** Nobody cheers when something burnt. */
  private get ending(): 'won' | 'ended' {
    return this.night.needs.some((id) => this.things[id].gone) ? 'ended' : 'won';
  }

  // ---- Nights ----------------------------------------------------------------------------------

  private planned(): Night {
    return nightOf(this.pace, this.number === 0 && this.level === 0 ? FIRST : this.story(), this.random);
  }

  /** Every story that fits is told once before one comes back. */
  private story(): Story {
    const fits = storiesOf(this.pace);
    const fresh = fits.filter((story) => !this.told.includes(story));
    const story = oneOf(fresh.length > 0 ? fresh : fits.filter((one) => one !== this.told.at(-1)), this.random);
    this.told = fresh.length > 0 ? [...this.told, story] : [story];
    return story;
  }

  private set(): House['things'] {
    return Object.fromEntries(THING_IDS.map((id) => [id, unplugged(this.night.needs.includes(id))])) as House['things'];
  }

  private sleep(how: 'won' | 'ended' | 'lost'): void {
    const lent = this.cable?.on && how !== 'lost';
    this.stage = 'dawn';
    this.dawn = DAWN;
    this.stuck = null;
    this.cable = null;
    this.surge = null;
    for (const id of THING_IDS) this.things[id].on = false;
    this.say({ type: how });
    if (lent) this.thanks();
  }

  private nextNight(): void {
    this.number++;
    this.pace = paceOf(this.number, this.level);
    this.night = this.planned();
    this.things = this.set();
    this.stage = 'card';
    Object.assign(this, { power: false, trembling: false, breaker: 'up', heat: 0, water: false, moon: 0, plugs: [], surgeIn: null, knockIn: null });
  }

  private strike(why: Loss): void {
    // Two things can go wrong in one moment, and the last candle goes out once.
    if (this.stage === 'over') return;
    this.lives--;
    this.say({ type: 'strike', why });
    if (this.lives > 0) return;
    this.stage = 'over';
    this.say({ type: 'over' });
  }

  private say(event: HouseEvent): void {
    this.events.push(event);
  }
}
