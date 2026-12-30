import React, { useEffect, useRef, useState } from 'react';

const ROLL_MS = 520;

/** A number that runs up to its new value instead of jumping there. */
export function Rolling({ value }: { value: number }): React.ReactElement {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (value <= start || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const step = (now: number): void => {
      const share = Math.min(1, (now - began) / ROLL_MS);
      from.current = Math.round(start + (value - start) * (1 - (1 - share) ** 3));
      setShown(from.current);
      if (share < 1) frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [value]);
  return <>{shown}</>;
}
