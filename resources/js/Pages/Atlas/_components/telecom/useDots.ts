import { useCallback, useEffect, useState } from 'react';

/** `[x, y, code, …]` per network: x and y in tenths of a drawing unit, `code` as `build-telecom.mjs` packs it. */
export interface TelecomDots {
  mobile: number[];
  fixed: number[];
}

let pending: Promise<TelecomDots> | null = null;

function loadDots(): Promise<TelecomDots> {
  pending ??= import('../../../../../data/atlas-telecom-dots.json')
    .then((module) => module.default as TelecomDots)
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}

/** The dots, a chunk of their own so the page's text and figures do not wait for them. */
export function useDots(needed: boolean): { dots: TelecomDots | null; failed: boolean; retry: () => void } {
  const [dots, setDots] = useState<TelecomDots | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!needed || dots) return;
    let current = true;
    setFailed(false);
    loadDots().then(
      (data) => current && setDots(data),
      () => current && setFailed(true),
    );
    return () => {
      current = false;
    };
  }, [needed, dots, attempt]);

  return { dots, failed, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}
