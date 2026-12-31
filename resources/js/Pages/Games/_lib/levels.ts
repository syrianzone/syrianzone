/** How hard a game is: the three steps of every game that starts with `StartGuide`. */
export type Level = 'easy' | 'medium' | 'hard';

export const LEVELS: readonly { value: Level; label: string }[] = [
  { value: 'easy', label: 'سهل' },
  { value: 'medium', label: 'متوسط' },
  { value: 'hard', label: 'صعب' },
];

/**
 * The level is the other side's. The reader's partner goes along with it but never
 * below the middle, so an easy table is one the pair can win, and a hard one is fair.
 */
export const partnerLevel = (level: Level): Level => (level === 'easy' ? 'medium' : level);

const LEVEL_PREFIX = 'sz-games-level-';
const GUIDE_PREFIX = 'sz-games-guide-';

/** The level last chosen for this game on this device; the middle one until then. */
export function readLevel(slug: string): Level {
  try {
    const kept = window.localStorage.getItem(LEVEL_PREFIX + slug);
    return LEVELS.find(({ value }) => value === kept)?.value ?? 'medium';
  } catch {
    return 'medium';
  }
}

export function writeLevel(slug: string, level: Level): void {
  try {
    window.localStorage.setItem(LEVEL_PREFIX + slug, level);
  } catch {
    // private mode: the choice lasts until the page closes
  }
}

/** Whether this device has been shown how this game is played. */
export function hasSeenGuide(slug: string): boolean {
  try {
    return window.localStorage.getItem(GUIDE_PREFIX + slug) !== null;
  } catch {
    return false;
  }
}

export function markGuideSeen(slug: string): void {
  try {
    window.localStorage.setItem(GUIDE_PREFIX + slug, '1');
  } catch {
    // private mode: it is shown again on the next visit
  }
}

type Slot<Slug extends string> = Slug | `${Slug}-${Exclude<Level, 'medium'>}`;

/** Where a game with a run and a record of its own for each level keeps them. The middle level has the place from before there were levels. */
export const slotAt = <Slug extends string>(slug: Slug, level: Level): Slot<Slug> => (level === 'medium' ? slug : `${slug}-${level}`);
