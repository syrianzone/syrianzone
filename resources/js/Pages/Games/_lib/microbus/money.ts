// Change, in the notes of the new Syrian lira.

export const NOTES = [10, 25, 50, 100, 200, 500] as const;
export type Note = (typeof NOTES)[number];

/** How many of each note there are. */
export type Tray = Readonly<Record<Note, number>>;

/** What a line starts with. */
export const FULL_TRAY: Tray = { 10: 7, 25: 4, 50: 4, 100: 2, 200: 1, 500: 0 };

export const sum = (numbers: readonly number[]): number => numbers.reduce((a, b) => a + b, 0);

/** The tray with `by` more of one note. */
export const withNote = (tray: Tray, note: Note, by = 1): Tray => ({ ...tray, [note]: tray[note] + by });

const trayOf = (count: (note: Note) => number): Tray => Object.fromEntries(NOTES.map((note) => [note, count(note)])) as Record<Note, number>;

/** The fewest notes of a tray that make an amount, or null. */
export function makeable(amount: number, tray: Tray): Note[] | null {
  let best: Note[] | null = null;
  const walk = (left: number, at: number, used: Note[]): void => {
    if (left === 0) {
      if (!best || used.length < best.length) best = used;
      return;
    }
    if (at < 0 || (best && used.length >= best.length)) return;
    const note = NOTES[at];
    for (let n = Math.min(Math.floor(left / note), tray[note]); n >= 0; n--) {
      walk(left - n * note, at - 1, [...used, ...Array<Note>(n).fill(note)]);
    }
  };
  walk(amount, NOTES.length - 1, []);
  return best;
}

/** So many people pay together with one note, and want this much back. */
export interface Payment {
  people: number;
  paid: Note;
  change: number;
}

const ENDLESS = trayOf(() => 20);
const PAID_WITH = [25, 50, 100, 200, 500] as const;
/** More than this is slow to count, and more notes than this do not fit in a hand. */
const MOST_CHANGE = 180;
const MOST_NOTES = 5;

/** Every payment a fare allows. No change of 5 or 15: no notes make them. */
export function payments(fare: number, most: number): Payment[] {
  return Array.from({ length: most }, (_, i) => i + 1).flatMap((people) =>
    PAID_WITH.map((paid) => ({ people, paid, change: paid - people * fare })).filter(({ change }) => {
      if (change < 0 || change > MOST_CHANGE) return false;
      const notes = makeable(change, ENDLESS);
      return notes !== null && notes.length <= MOST_NOTES;
    }),
  );
}

/** What somebody gives for a larger note. A 25 alone cannot be broken: two of them make five 10s. */
function broken(note: Note, want: Note): Note[] {
  if (note === 500) return [200, 200, 100];
  if (note === 200) return [100, 100];
  if (note === 100) return [50, 50];
  return want === 25 ? [25, 25] : [10, 10, 10, 10, 10];
}

/** «مين معو فراطة؟»: a larger note goes and smaller ones come back, or small ones are gathered into one. Null when nobody can. */
export function swapped(tray: Tray, want: Note): Tray | null {
  const larger = NOTES.find((note) => note > want && tray[note] > 0);
  if (!larger) {
    const smaller = makeable(want, trayOf((note) => (note < want ? tray[note] : 0)));
    return smaller && withNote(smaller.reduce((left, note) => withNote(left, note, -1), tray), want);
  }
  if (larger === 25 && tray[25] >= 2) return withNote(withNote(tray, 25, -2), 10, 5);
  const from = larger === 25 ? NOTES.find((note) => note > 25 && tray[note] > 0) : larger;
  if (!from) return null;
  const next = broken(from, want).reduce((left, note) => withNote(left, note), withNote(tray, from, -1));
  return next[want] > 0 ? next : swapped(next, want);
}
