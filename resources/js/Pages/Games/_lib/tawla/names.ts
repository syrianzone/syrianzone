import { BAR, OFF, across, type Kind, type Move, type Side } from './board';
import type { Level } from './players';

export const KINDS: readonly { kind: Kind; name: string }[] = [
  { kind: 'mahbouseh', name: 'محبوسة' },
  { kind: 'franjieh', name: 'فرنجية' },
];

/** In the order of `Level`, with how long everything takes at it. */
export const LEVELS: readonly { level: Level; name: string; pace: number }[] = [
  { level: 0, name: 'عالبركة', pace: 1.35 },
  { level: 1, name: 'لعّيب', pace: 1 },
  { level: 2, name: 'معلّم', pace: 0.85 },
];

export const kindName = (kind: Kind): string => KINDS.find((one) => one.kind === kind)!.name;

/** A move in words, its points counted from the side of whoever listens. */
export function moveName({ from, to }: Move, side: Side, listener: Side): string {
  const shown = (point: number): number => (side === listener ? point : across(point));
  return `${from === BAR ? 'دخول' : `من ${shown(from)}`} ${to === OFF ? 'لبرّا' : `إلى ${shown(to)}`}`;
}

/** A whole turn in words, for whoever is to play it. */
export const turnName = (moves: readonly Move[], side: Side): string => moves.map((move) => moveName(move, side, side)).join('، ');
