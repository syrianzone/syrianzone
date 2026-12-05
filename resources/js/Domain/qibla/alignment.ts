export interface Alignment {
  aligned: boolean;
  nearSince: number | null;
}

export const UNALIGNED: Alignment = { aligned: false, nearSince: null };

export function checkAlignment(previous: Alignment, turn: number, reliable: boolean, time: number): Alignment {
  if (!reliable) return UNALIGNED;
  const difference = Math.abs(turn);
  if (previous.aligned) return difference <= 8 ? previous : UNALIGNED;
  if (difference > 5) return UNALIGNED;

  const nearSince = previous.nearSince ?? time;
  return { nearSince, aligned: time - nearSince >= 500 };
}
