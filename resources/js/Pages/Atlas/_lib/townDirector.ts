import { periodAr } from '@/Domain/atlas/datasets';
import { monthAfter, monthsBetween, TOWNS_PAGE, type Town } from '@/Domain/atlas/towns';
import { returnedLights, TOWN_NIGHTS } from './townLights';
import type { TownMap } from './townMap';

/** What the page shows beside the map; it changes a few times a second at most. */
export interface MapStatus {
  playing: boolean;
  /** The night that is shown. */
  step: number;
  /** The date on the map. */
  when: string;
  /** How many places have their light back at this moment of the film. */
  relit: number;
}

const NOW = TOWN_NIGHTS.length - 1;
/** The last night before the returns. */
const DARK = TOWN_NIGHTS.findLastIndex((ym) => ym < TOWNS_PAGE.since);
const FLIGHT = 2800;
const FILM = 9000;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export const restingStatus = (): MapStatus => ({ playing: false, step: NOW, when: periodAr(TOWN_NIGHTS[NOW]), relit: TOWNS_PAGE.relit });

/**
 * Plays the light on the map: the nights one after the other, the months in
 * which the towns' lights came back, and the flight to a town. One thing plays
 * at a time; starting another ends it where it stands. With reduced motion
 * every move is a cut, and each night stays long enough to be seen.
 */
export class TownDirector {
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly returned: ReturnType<typeof returnedLights>;
  private readonly lastMonth: number;
  /** The moment the gold is painted for, in months after the returns began. */
  private painted = NaN;
  private night = NOW;
  private town: Town | null = null;
  private status = restingStatus();
  private run = 0;

  constructor(private readonly scene: TownMap, towns: Town[], private readonly onStatus: (status: MapStatus) => void) {
    this.returned = returnedLights(towns);
    this.lastMonth = Math.max(...this.returned.map(({ month }) => month));
    this.rest();
  }

  stop() {
    this.run += 1;
    this.scene.map.stop();
    this.rest();
    this.tell({ playing: false });
  }

  showCountry() {
    this.run += 1;
    this.town = null;
    this.night = NOW;
    this.rest();
    this.scene.home(!this.still);
    this.tell(restingStatus());
  }

  /** Flies to the town, then plays its nights. */
  async visit(town: Town) {
    const run = this.begin();
    const from = this.night;
    this.town = town;
    this.rest();
    this.scene.flyTo(town, this.still ? 0 : FLIGHT);
    if (this.still) {
      this.showNight(NOW);
      return this.tell(restingStatus());
    }
    await this.tween(run, FLIGHT, (t) => this.showNight(from * (1 - clamp(t * 1.4))));
    await this.wait(run, 900);
    return this.playNights(run, NOW);
  }

  async play() {
    const run = this.begin();
    this.rest();
    this.showNight(0);
    await this.wait(run, 900);
    if (this.town) return this.playNights(run, NOW);
    await this.playNights(run, DARK);
    return this.playReturns(run);
  }

  /** Goes to one night. */
  async goTo(step: number) {
    const run = this.begin(false);
    this.rest();
    const from = this.night;
    await this.tween(run, 600, (t) => this.showNight(from + (step - from) * t));
  }

  /** Year after year, up to one of the nights. */
  private async playNights(run: number, until: number) {
    for (let next = 1; next <= until; next += 1) {
      await this.tween(run, 420, (t) => this.showNight(next - 1 + ease(t)));
      await this.wait(run, this.still ? 700 : 260);
    }
    if (run === this.run && until === NOW) this.tell({ playing: false });
  }

  /** Month by month, as the lights came back. */
  private async playReturns(run: number) {
    const end = this.lastMonth + 3;
    await this.tween(run, FILM, (t) => {
      const clock = end * t;
      // Where a pause leaves it: between the nights around this month.
      this.night = Math.min(NOW, DARK + (clock + monthsBetween(TOWN_NIGHTS[DARK], TOWNS_PAGE.since)) / 12);
      this.paint(clock, true);
      this.scene.light.show({ night: DARK, film: { from: DARK, progress: ease(t) } });
      const ym = monthAfter(TOWNS_PAGE.since, Math.min(this.lastMonth, Math.floor(clock)));
      const step = TOWN_NIGHTS.findIndex((night) => night.slice(0, 4) === ym.slice(0, 4));
      this.tell({ step: Math.max(DARK, step), when: periodAr(ym), relit: this.relitBy(clock) });
    });
    if (run !== this.run) return;
    this.night = NOW;
    this.rest();
    this.tell(restingStatus());
  }

  private rest() {
    this.showNight(this.night);
  }

  private relitBy(month: number) {
    return this.returned.filter((place) => place.month <= month).length;
  }

  /** Paints in gold the lights that were back by a month; in the film each one flares as it comes on. */
  private paint(clock: number, film = false) {
    if (!film && clock === this.painted) return;
    this.painted = film ? NaN : clock;
    this.scene.light.setGlows(this.returned.map(({ month, ...place }) => ({
      ...place,
      shown: clamp((clock - month) * 2.5 + (film ? 0 : 1)),
      flash: film && clock >= month ? Math.max(0, 1 - (clock - month) / 1.8) : 0,
    })));
  }

  private showNight(night: number) {
    this.night = night;
    const before = Math.floor(night);
    const month = (index: number) => monthsBetween(TOWNS_PAGE.since, TOWN_NIGHTS[Math.min(index, NOW)]);
    this.paint(night <= DARK ? -1 : month(before) + (night - before) * (month(before + 1) - month(before)));
    this.scene.light.show({ night, film: null });
    const step = Math.round(night);
    this.tell({ step, when: periodAr(TOWN_NIGHTS[step]), relit: step === NOW ? TOWNS_PAGE.relit : this.relitBy(month(step)) });
  }

  private begin(playing = true): number {
    this.run += 1;
    this.tell({ playing });
    return this.run;
  }

  private tween(run: number, duration: number, move: (t: number) => void): Promise<void> {
    return new Promise((resolve) => {
      if (run !== this.run) return resolve();
      if (this.still) {
        move(1);
        return resolve();
      }
      const start = performance.now();
      const frame = (now: number) => {
        if (run !== this.run) return resolve();
        const t = clamp((now - start) / duration);
        move(t);
        if (t < 1) requestAnimationFrame(frame);
        else resolve();
      };
      requestAnimationFrame(frame);
    });
  }

  private wait(run: number, duration: number): Promise<void> {
    return run !== this.run ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, duration));
  }

  private tell(change: Partial<MapStatus>) {
    const next = { ...this.status, ...change };
    if ((Object.keys(next) as (keyof MapStatus)[]).every((key) => next[key] === this.status[key])) return;
    this.status = next;
    this.onStatus(next);
  }
}
