/** Where a player sits in the gathering, from the door to the head of the table: wins against the computer move them up, in any game. */
const PLACES = [
  { wins: 0, name: 'على الباب' },
  { wins: 1, name: 'طرف القعدة' },
  { wins: 5, name: 'نص القعدة' },
  { wins: 12, name: 'جنب الصوبيا' },
  { wins: 25, name: 'صدر القعدة' },
  { wins: 50, name: 'راس الطاولة' },
] as const;

/** Places above the door. */
export const STEPS = PLACES.length - 1;

export interface Place {
  name: string;
  /** 0 at the door, `STEPS` at the head of the table. */
  step: number;
  /** How far the way to the next place is done, 0 to 1. */
  progress: number;
}

export function placeOf(wins: number): Place {
  const step = PLACES.findLastIndex((place) => wins >= place.wins);
  const next = PLACES[step + 1];
  const from = PLACES[step].wins;
  return { name: PLACES[step].name, step, progress: next ? (wins - from) / (next.wins - from) : 0 };
}

/** Wins in a row, once there are two. */
export function streakText(wins: number): string | null {
  if (wins < 2) return null;
  if (wins === 2) return 'فوز مرتين ورا بعض';
  return wins <= 10 ? `فوز ${wins} مرات ورا بعض` : `فوز ${wins} مرة ورا بعض`;
}
