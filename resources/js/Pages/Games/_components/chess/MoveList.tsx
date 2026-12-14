import React, { useEffect, useRef } from 'react';
import { cn } from '@/Lib/utils';
import { movePairs } from '../../_lib/chess';

/**
 * The moves in standard algebraic notation, numbered in pairs. Notation is a
 * left-to-right island (like the board); the list scrolls to the newest move.
 */
export default function MoveList({ sans, className }: { sans: readonly string[]; className?: string }) {
  const endRef = useRef<HTMLLIElement>(null);
  const pairs = movePairs(sans.map((san) => ({ san })));

  useEffect(() => {
    const list = endRef.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  }, [sans.length]);

  return (
    <section aria-labelledby="chess-moves-title" className={cn('rounded-2xl border border-border bg-card', className)}>
      <h2 id="chess-moves-title" className="border-b border-border px-4 py-2 text-sm font-extrabold">
        النقلات
      </h2>
      {pairs.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground">لم تُلعب أي نقلة بعد.</p>
      ) : (
        <ol dir="ltr" className="grid max-h-56 grid-cols-[auto_1fr_1fr] gap-x-3 overflow-y-auto px-4 py-2 font-mono text-sm tabular-nums">
          {pairs.map(({ number, white, black }, i) => (
            <li key={number} ref={i === pairs.length - 1 ? endRef : undefined} className="contents">
              <span className="text-muted-foreground">{number}.</span>
              <span className={cn(!black && i === pairs.length - 1 && 'font-bold')}>{white}</span>
              <span className={cn(black && i === pairs.length - 1 && 'font-bold')}>{black ?? ''}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
