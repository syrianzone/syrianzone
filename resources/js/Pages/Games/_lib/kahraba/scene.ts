// A night at home as it is seen and heard. The rules are in `House`; here is what the family says, what shakes, what is
// heard and what is still being taught. It has one clock of its own, so a paused house is paused in everything.
import { bagOf, oneOf } from '../microbus/chance';
import { House, LIVES, type Breaker, type HouseEvent, type Loss, type Stage } from './house';
import type { HouseMoment, HouseSoundName } from './houseSounds';
import { dishesOf, type Kept, type Lesson } from './kept';
import type { News } from './levels';
import { NEIGHBOUR, NEIGHBOURS, type Neighbour, type NeighbourId, type VisitMoment } from './neighbours';
import { DONE_TALK, PEOPLE, TALK, type Line, type Occasion, type PersonId } from './talk';
import { LIMIT, THINGS, THING_IDS, wordFor, type ThingId } from './things';

/** Something on the screen that can be touched or pointed at. */
export type Place = ThingId | 'lever' | 'cable' | 'card';
export type FamilyMood = 'calm' | 'happy' | 'sad' | 'angry' | 'sleep';

/** Something that happens once, for ears and for things that move. */
export type Effect =
  | { type: 'sound'; name: HouseSoundName; moment?: HouseMoment }
  | { type: 'press'; place: Place }
  /** A spark flies from a thing that is done to its part of the bar. */
  | { type: 'spark'; from: ThingId }
  | { type: 'shake' }
  | { type: 'buzz'; pattern: number | number[] };

type ShoutKind = 'came' | 'went' | 'gold' | 'red';
export type Lamp = 'off' | 'on' | 'trembles' | 'strong';

interface ThingView {
  needed: boolean;
  on: boolean;
  runs: boolean;
  done: boolean;
  gone: boolean;
}
interface PersonView {
  mood: FamilyMood;
  says: string | null;
}

/** Everything the screen needs, and nothing that changes on every frame. */
export interface View {
  stage: Stage;
  night: number;
  title: string;
  news: News | null;
  lives: number;
  jobs: number;
  needs: readonly ThingId[];
  things: Readonly<Record<ThingId, ThingView>>;
  /** The street has power, and so have our sockets. */
  street: boolean;
  lamp: Lamp;
  /** The light that the battery feeds. */
  strip: boolean;
  /** There is a battery in the house. */
  battery: boolean;
  amps: number;
  breaker: Breaker;
  water: boolean;
  stuck: number | null;
  /** The neighbour at the door: he waits, or his cable is in. */
  cable: 'asks' | 'on' | null;
  /** Which of the neighbours is at the door, or was last. */
  guest: NeighbourId;
  people: Readonly<Record<PersonId, PersonView>>;
  shout: { id: number; text: string; kind: ShoutKind; on: boolean; dish?: NeighbourId };
  /** Whether the word of the street lies over the rooms. */
  covered: boolean;
  /** What happened in the last moment that somebody has to know, for who does not see it. */
  said: string;
  finger: Place | null;
}

/** What is left of a game. */
export interface Result {
  level: number;
  jobs: number;
  nights: number;
  visits: number;
  trips: number;
  why: Loss;
}

interface Saying {
  text: string;
  left: number;
}
interface Feeling {
  mood: FamilyMood;
  left: number;
}
interface SceneOptions {
  kept: Kept;
  keep: (kept: Kept) => void;
}

/** After this many times, a thing is known. */
const KNOWN = 2;
/** So many talk at once, not more. */
const TALKING = 2;
const FAMILY: readonly PersonId[] = ['grandma', 'sister', 'mother', 'father', 'brother'];

const everybody = <T>(value: T): Record<PersonId, T> => Object.fromEntries(PEOPLE.map((who) => [who, value])) as Record<PersonId, T>;

export class Scene {
  readonly house: House;
  result: Result | null = null;
  private kept: Kept;
  private readonly keep: (kept: Kept) => void;
  private readonly lines = Object.fromEntries(Object.entries(TALK).map(([occasion, lines]) => [occasion, bagOf<Line>(lines)])) as Record<Occasion, () => Line>;
  private readonly done = Object.fromEntries(THING_IDS.map((id) => [id, bagOf<Line>(DONE_TALK[id])])) as Record<ThingId, () => Line>;
  private readonly visits = bagOf<Neighbour>(NEIGHBOURS);
  private guest: NeighbourId = 'damascus';
  private effects: Effect[] = [];
  private queue: { left: number; run: () => void }[] = [];
  private count = 0;
  private shout: View['shout'] = { id: 0, text: '', kind: 'gold', on: false };
  private quiet = 0;
  private said = '';
  private notes: string[] = [];
  private sayings: Record<PersonId, Saying | null> = everybody(null);
  private feelings: Record<PersonId, Feeling | null> = everybody(null);
  /** Seconds since the light last changed, and until somebody chats. */
  private since = 0;
  private chat = 3;
  private why: Loss = 'night';

  constructor({ kept, keep }: SceneOptions) {
    this.kept = kept;
    this.keep = keep;
    this.house = new House({ level: kept.level });
  }

  /** What happened since the last look. */
  take(): Effect[] {
    const { effects } = this;
    this.effects = [];
    return effects;
  }

  tick(dt: number): void {
    this.wait(dt);
    this.house.tick(dt);
    this.hear();
    this.since += dt;
    if (!this.covered) this.sayings = this.fade(this.sayings, dt);
    this.feelings = this.fade(this.feelings, dt);
    if (this.quiet > 0) {
      this.quiet -= dt;
      if (this.quiet <= 0) this.shout = { ...this.shout, on: false };
    }
    if (this.house.stage === 'night') this.small(dt);
  }

  private fade<T extends { left: number }>(all: Record<PersonId, T | null>, dt: number): Record<PersonId, T | null> {
    return Object.fromEntries(PEOPLE.map((who) => [who, all[who] && all[who].left > dt ? { ...all[who], left: all[who].left - dt } : null])) as Record<PersonId, T | null>;
  }

  /** The word of the street lies over the rooms: what is said under it is read after it. */
  private get covered(): boolean {
    return this.shout.on && (this.shout.kind === 'came' || this.shout.kind === 'went');
  }

  /** A house is never silent for long. */
  private small(dt: number): void {
    this.chat -= dt;
    if (this.chat > 0) return;
    this.chat = 5 + Math.random() * 4;
    const { house } = this;
    if (house.stuck || house.surge || house.trembling) return;
    if (!house.live) this.talk('dark');
    else this.talk(THING_IDS.some((id) => house.runs(id)) ? 'busy' : 'idle');
  }

  private later(left: number, run: () => void): void {
    this.queue.push({ left, run });
  }

  private wait(dt: number): void {
    const queue = this.queue.map(({ left, run }) => ({ left: left - dt, run }));
    this.queue = queue.filter(({ left }) => left > 0);
    for (const { left, run } of queue) if (left <= 0) run();
  }

  // ---- Hands -------------------------------------------------------------------------------------

  press(place: Place): void {
    const { house } = this;
    if (place === 'card') house.begin();
    else if (place === 'lever') house.lever();
    else if (place === 'cable') house.greet();
    else house.tap(place);
    this.effects.push({ type: 'press', place });
    this.hear();
  }

  // ---- What people say ---------------------------------------------------------------------------

  private play(name: HouseSoundName, moment?: HouseMoment): void {
    this.effects.push({ type: 'sound', name, moment });
  }

  /** Whoever has a line in the air. */
  private get speaking(): PersonId[] {
    return PEOPLE.filter((who) => this.sayings[who]);
  }

  private says([who, text]: Line, seconds = 2.6): void {
    this.sayings[who] = { text, left: seconds * Math.max(this.house.pace.ease, 1.2) };
    const others = this.speaking.filter((one) => one !== who);
    // The one who began first lets the others speak.
    others.sort((a, b) => this.sayings[a]!.left - this.sayings[b]!.left).slice(0, Math.max(others.length - TALKING + 1, 0)).forEach((one) => (this.sayings[one] = null));
    this.play('voice', { who });
  }

  private talk(occasion: Occasion): void {
    const line = this.lines[occasion]();
    const [, , from] = line;
    // Whoever stands at the door is not pushed aside by another.
    if (from && from !== this.guest && this.house.cable) return;
    this.guest = from ?? this.guest;
    this.says(line);
  }

  /** The neighbour at the door, in his own words. */
  private visit(moment: VisitMoment): void {
    this.says(['neighbour', oneOf(NEIGHBOUR[this.guest][moment])]);
  }

  private tell(text: string, kind: ShoutKind, seconds = 1.4, dish?: NeighbourId): void {
    this.shout = { id: ++this.count, text, kind, on: true, dish };
    this.note(text);
    this.quiet = seconds;
  }

  private note(text: string): void {
    this.notes = [...this.notes, text];
  }

  private feel(mood: FamilyMood, seconds: number, people: readonly PersonId[] = PEOPLE): void {
    for (const who of people) this.feelings[who] = { mood, left: seconds };
  }

  private learn(lesson: Lesson): void {
    const times = this.kept.learned[lesson];
    if (times > KNOWN) return;
    this.kept = { ...this.kept, learned: { ...this.kept.learned, [lesson]: times + 1 } };
    this.keep(this.kept);
  }

  // ---- What happens in the house -----------------------------------------------------------------

  private hear(): void {
    for (const event of this.house.take()) this.on(event);
    if (this.notes.length === 0) return;
    this.said = this.notes.join('، ');
    this.notes = [];
  }

  private on(event: HouseEvent): void {
    switch (event.type) {
      case 'night':
        this.note(`الليلة ${this.house.number + 1}: ${this.house.night.title}`);
        this.since = 0;
        this.chat = 1.2;
        this.play('night');
        break;
      case 'came':
        this.tell('إجت!!', 'came', 1.2);
        this.light('came', 'happy');
        break;
      case 'went':
        this.tell('قطعت!', 'went', 1.3);
        this.light('went', 'sad');
        break;
      case 'trembles':
        this.play('trembles');
        this.talk('trembles');
        this.note('اللمبة عم ترجف، رح تقطع!');
        break;
      case 'teased':
        this.note('ما قطعت');
        this.talk('teased');
        this.feel('happy', 1.6);
        break;
      case 'plug':
        this.play('plug');
        this.learn('plug');
        break;
      case 'unplug':
        this.unplug(event.id);
        break;
      case 'done':
        this.finish(event.id);
        break;
      case 'flat':
        this.note('فضيت البطارية');
        this.play('flat');
        break;
      case 'won':
        this.tell('خلّصنا الليلة!', 'gold', 2.4);
        this.play('won');
        this.feel('happy', 4);
        this.talk('won');
        this.later(1.2, () => this.talk('won'));
        break;
      case 'ended':
        this.tell('خلصت الليلة', 'gold', 2.4);
        this.talk('ended');
        break;
      case 'lost':
        this.tell('راح الليل!', 'red', 2.4);
        this.feel('sad', 4);
        this.talk('lost');
        break;
      case 'over':
        this.end();
        break;
      default:
        this.breaker(event);
    }
  }

  /** The whole street, and everybody in it. */
  private light(what: 'came' | 'went', mood: FamilyMood): void {
    this.since = 0;
    this.chat = 4;
    this.play(what);
    this.effects.push({ type: 'buzz', pattern: what === 'came' ? [30, 40, 60] : 90 });
    this.sayings = everybody(null);
    this.feel(mood, what === 'came' ? 2.4 : 1.6);
    this.later(1.5, () => this.talk(what));
    this.later(2.7, () => this.house.power === (what === 'came') && this.house.stage === 'night' && this.speaking.length < TALKING && this.talk(what));
  }

  private unplug(id: ThingId): void {
    this.play('unplug');
    if (id === 'lift') this.talk('out');
    if (id === 'iron' && this.house.things.iron.done) this.learn('iron');
    if (this.house.surge) this.learn('surge');
  }

  private finish(id: ThingId): void {
    this.play('done', { streak: this.house.night.needs.filter((one) => this.house.things[one].done).length });
    if (id === 'kettle') this.play('whistle');
    if (this.house.things[id].needed) this.effects.push({ type: 'spark', from: id });
    // Without power it did not go up by itself: somebody pulled.
    const line = id === 'lift' && !this.house.power ? this.lines.freed() : this.done[id]();
    this.says(line);
    this.feel('happy', 2, [line[0]]);
    this.note(`${THINGS[id].name}: ${wordFor(id, 'done')}`);
  }

  /** The panel, the strong current and the water. */
  private breaker(event: HouseEvent): void {
    switch (event.type) {
      case 'trip':
        this.tell('نزل القاطع!', 'red', 1.5);
        this.play('trip');
        this.effects.push({ type: 'shake' }, { type: 'buzz', pattern: [60, 40, 60] });
        this.feel('angry', 2.4, FAMILY);
        this.later(0.5, () => this.talk('trip'));
        break;
      case 'stillHot':
        this.note('القاطع لسّا حامي');
        this.play('stillHot');
        this.talk('stillHot');
        break;
      case 'cooled':
        this.note('صار فينا نرفع القاطع');
        break;
      case 'lifted':
        this.play('lifted');
        this.learn('lever');
        if (this.house.power) {
          this.feel('happy', 1.6);
          this.talk('lifted');
        }
        break;
      case 'dropped':
        this.play('dropped');
        if (this.house.surge) this.learn('surge');
        break;
      case 'surge':
        this.tell('الكهربا عالية!', 'red', 2);
        this.play('surge');
        this.talk('surge');
        break;
      case 'passed':
        this.note('رجعت الكهربا طبيعية');
        this.talk('passed');
        this.feel('happy', 1.6);
        break;
      case 'burnt':
        this.play('burnt');
        this.note(event.id === 'iron' ? wordFor('iron', 'burnt') : `${THINGS[event.id].name}: ${wordFor(event.id, 'burnt')}`);
        this.later(0.6, () => this.talk(event.id === 'iron' ? 'shirt' : 'burnt'));
        break;
      case 'smokes':
        this.note('شيلوها قبل ما يحترق القميص');
        this.later(1.2, () => this.house.things.iron.on && this.talk('smokes'));
        break;
      case 'water':
        this.play(event.on ? 'water' : 'waterGone');
        this.talk(event.on ? 'water' : 'waterGone');
        this.note(event.on ? 'إجت المي' : 'راحت المي');
        break;
      case 'dry':
        this.note('ما في مي للدينمو');
        this.play('dry');
        this.talk('dry');
        break;
      default:
        this.visitors(event);
    }
  }

  /** The aunt in the lift, the neighbour at the door, and the candles. */
  private visitors(event: HouseEvent): void {
    switch (event.type) {
      case 'rides':
        this.play('rides');
        this.talk('rides');
        break;
      case 'stuck':
        this.later(1.1, () => {
          if (!this.house.stuck) return;
          this.tell('علقانة بالأسانسير!', 'red', 1.8);
          this.play('stuck');
          this.talk('stuck');
          this.feel('angry', 2, ['aunt']);
        });
        break;
      case 'pull':
        this.play('pull');
        if (!this.sayings.aunt) this.talk('pull');
        break;
      case 'freed':
        this.learn('pull');
        this.play('freed');
        break;
      case 'gaveUp':
        this.note('ضلّت علقانة بالأسانسير');
        this.talk('gaveUp');
        break;
      case 'knock':
        this.guest = this.visits().id;
        this.note(`جار من ${NEIGHBOUR[this.guest].city} بدّو وصلة كهربا`);
        this.play('knock');
        this.visit('knock');
        break;
      case 'cable':
        this.learn('greet');
        this.play('plug');
        this.visit('cable');
        this.feel('happy', 2, ['neighbour']);
        break;
      case 'offended':
      case 'leaves':
        this.play('unplug');
        this.visit(event.type);
        break;
      case 'gift':
        // The end of the night is told first.
        this.later(this.house.stage === 'night' ? 0 : 1.4, () => this.gift(event.candle));
        break;
      case 'strike':
        this.why = event.why;
        if (this.house.lives > 0) this.note(`راحت شمعة، باقي ${this.house.lives === 1 ? 'وحدة' : 'تنتين'}`);
        this.play('strike');
        this.effects.push({ type: 'buzz', pattern: [40, 40, 40] });
        if (this.house.lives > 0) this.later(2, () => this.talk('strike'));
        break;
    }
  }

  /** The dish of his town, and with it a candle when one is out. */
  private gift(candle: boolean): void {
    const { dish } = NEIGHBOUR[this.guest];
    this.kept = { ...this.kept, dishes: dishesOf([...this.kept.dishes, this.guest]) };
    this.keep(this.kept);
    if (candle) this.note(dish);
    this.tell(candle ? 'رجعت شمعة!' : dish, 'gold', 2.2, this.guest);
    this.play('gift');
    this.visit('gift');
    this.feel('happy', 2.4, ['neighbour']);
  }

  private end(): void {
    this.tell('خلصت الشمعات!', 'red', 3);
    this.play('over');
    this.feel('sad', 9);
    this.later(0.9, () => this.talk('over'));
    this.later(3, () => {
      const { level, jobs, number, visits, trips } = this.house;
      this.result = { level, jobs, nights: number + 1, visits, trips, why: this.why };
    });
  }

  // ---- What is seen ------------------------------------------------------------------------------

  view(): View {
    const { house } = this;
    const { pace, night, things, stage } = house;
    return {
      stage,
      night: house.number,
      title: night.title,
      news: pace.news,
      lives: Math.min(Math.max(house.lives, 0), LIVES),
      jobs: house.jobs,
      needs: night.needs,
      things: Object.fromEntries(
        THING_IDS.map((id) => {
          const { needed, on, done, gone } = things[id];
          return [id, { needed, on, done: id === 'battery' ? house.charge >= 1 : done, gone, runs: house.runs(id) }];
        }),
      ) as View['things'],
      street: house.power,
      lamp: this.lamp(),
      strip: !house.live && house.charge > 0 && stage !== 'card',
      battery: night.battery,
      amps: house.amps,
      breaker: house.breaker,
      water: house.water,
      stuck: house.stuck?.pulls ?? null,
      cable: house.cable && (house.cable.on ? 'on' : 'asks'),
      guest: this.guest,
      people: Object.fromEntries(PEOPLE.map((who) => [who, { mood: this.moodOf(who), says: this.sayings[who]?.text ?? null }])) as View['people'],
      shout: this.shout,
      covered: this.covered,
      said: this.said,
      finger: this.lesson(),
    };
  }

  private lamp(): Lamp {
    const { house } = this;
    if (!house.live) return 'off';
    if (house.surge) return 'strong';
    return house.trembling ? 'trembles' : 'on';
  }

  private moodOf(who: PersonId): FamilyMood {
    const feeling = this.feelings[who];
    if (feeling) return feeling.mood;
    // In the dark the two of them nod off.
    const drowsy = !this.house.live && this.since > 3.5 && (who === 'grandma' || who === 'father');
    return drowsy ? 'sleep' : 'calm';
  }

  /** Where the finger points, until each thing has been done a few times. */
  private lesson(): Place | null {
    const { house, kept: { learned } } = this;
    if (house.stage !== 'night') return null;
    const { things } = house;
    if (learned.lever < KNOWN && house.breaker === 'down') return 'lever';
    if (learned.iron < KNOWN && things.iron.on && things.iron.done) return 'iron';
    if (learned.surge < KNOWN && house.surge) return THING_IDS.find((id) => THINGS[id].delicate && things[id].on) ?? null;
    if (learned.pull < KNOWN && house.stuck) return 'lift';
    if (learned.greet < KNOWN && house.cable && !house.cable.on && house.amps + 2 <= LIMIT) return 'cable';
    if (learned.plug > KNOWN || !house.live) return null;
    return house.open.find((id) => !things[id].on && house.amps + THINGS[id].amps <= LIMIT) ?? null;
  }
}
