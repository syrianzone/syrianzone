import type { Kind } from './board';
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
