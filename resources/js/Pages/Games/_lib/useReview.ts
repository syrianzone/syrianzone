import { useCallback, useState } from 'react';

export interface Review {
  /** The position shown, as the number of moves played. */
  ply: number;
  goTo: (ply: number) => void;
}

/** Looking back over a game while it goes on: a new move always brings the board back to it. */
export function useReview(total: number): Review {
  const [back, setBack] = useState<{ total: number; ply: number } | null>(null);
  return {
    ply: back?.total === total ? Math.min(back.ply, total) : total,
    goTo: useCallback((ply: number) => setBack({ total, ply }), [total]),
  };
}
