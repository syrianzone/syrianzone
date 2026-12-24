import type { Town } from '@/Domain/atlas/towns';
import { NEWEST_RETURN } from './nightsReturned';
import { glowsAt, LAST_DARK, returnedLights } from './townLights';
import type { TownMap } from './townMap';

/** How long a month stays while it plays. */
const MONTH = 850;

/**
 * Plays the lights coming back, month by month, on the map of `/atlas/my-town`.
 * With reduced motion every month is a cut.
 */
export class ReturnsDirector {
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly returned: ReturnType<typeof returnedLights>;
  private step = NEWEST_RETURN;
  private frame: number | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly scene: TownMap, towns: Town[], private readonly onStep: (step: number, playing: boolean) => void) {
    this.returned = returnedLights(towns);
  }

  /** Shows one month and stays there. */
  goTo(step: number) {
    this.close();
    this.step = step;
    this.scene.markBack(step);
    this.paint(step, false);
    this.onStep(step, false);
  }

  play(from: number) {
    this.close();
    if (this.still) return this.cut(from);
    const start = performance.now() - from * MONTH;
    this.reach(from);
    const move = (now: number) => {
      const clock = Math.max(from, (now - start) / MONTH);
      if (clock >= NEWEST_RETURN + 1) return this.goTo(NEWEST_RETURN);
      this.paint(clock, true, from);
      if (Math.floor(clock) !== this.step) this.reach(Math.floor(clock));
      this.frame = requestAnimationFrame(move);
    };
    this.frame = requestAnimationFrame(move);
  }

  stop() {
    this.goTo(this.step);
  }

  /** Ends without a word: the map is going away. */
  close() {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    if (this.timer !== null) clearTimeout(this.timer);
    this.frame = this.timer = null;
  }

  private cut(step: number) {
    this.paint(step, false);
    this.reach(step);
    this.timer = setTimeout(() => (step === NEWEST_RETURN ? this.goTo(step) : this.cut(step + 1)), MONTH);
  }

  private reach(step: number) {
    this.step = step;
    this.scene.markBack(step);
    this.onStep(step, true);
  }

  private paint(clock: number, film: boolean, from?: number) {
    this.scene.light.setGlows(glowsAt(this.returned, clock, film, from));
    this.scene.light.show({ night: LAST_DARK, film: { from: LAST_DARK, progress: Math.min(1, clock / NEWEST_RETURN) } });
  }
}
