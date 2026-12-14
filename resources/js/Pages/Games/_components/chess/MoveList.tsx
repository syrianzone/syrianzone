import React, { useEffect, useRef } from 'react';
import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, ListOrdered, MousePointerClick } from 'lucide-react';
import type { Move } from 'chess.js';
import { movePairs } from '../../_lib/chess';

interface Props {
  history: readonly Move[];
  ply: number;
  goTo: (ply: number) => void;
}

/** Keep the selected row visible without moving the page or stealing focus. */
function MoveList({ history, ply, goTo }: Props) {
  const listRef = useRef<HTMLOListElement>(null);
  const pairs = movePairs(history);
  const total = history.length;
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (ply === 0) list.scrollTop = 0;
    const row = list.children[Math.ceil(ply / 2) - 1] as HTMLElement | undefined;
    if (!row) return;
    if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
    else if (row.offsetTop + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = row.offsetTop + row.offsetHeight - list.clientHeight;
    }
  }, [ply]);

  return (
    <section aria-labelledby="chess-moves-title" className="chess-history flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 px-4 py-2 text-sm">
        <ListOrdered className="size-4 text-muted-foreground" aria-hidden />
        <h2 id="chess-moves-title" className="font-bold">النقلات</h2>
        {ply < total && (
          <button type="button" className="rounded-md bg-primary/10 px-2 py-1 text-xs font-bold text-primary" onClick={() => goTo(total)}>
            العودة لآخر نقلة
          </button>
        )}
        <span dir="ltr" className="ms-auto text-xs tabular-nums text-muted-foreground">{ply} / {total}</span>
      </div>
      {total === 0 ? (
        <p className="flex flex-1 flex-col items-center justify-center gap-3 px-3 py-2 text-center text-sm text-muted-foreground">
          <MousePointerClick className="hidden size-9 opacity-50 min-[880px]:block" aria-hidden />
          ستظهر النقلات هنا
        </p>
      ) : (
        <ol ref={listRef} dir="ltr" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain font-mono text-sm">
          {pairs.map(({ number, white, black }, i) => (
            <li key={number} className="grid grid-cols-[3rem_1fr_1fr] items-center px-3 py-0.5 odd:bg-background/40">
              <span className="text-center text-muted-foreground">{number}.</span>
              {[white, black].map((san, j) => {
                const index = i * 2 + j + 1;
                return san && (
                  <button key={index} type="button" onClick={() => goTo(index)} aria-current={ply === index ? 'step' : undefined}
                    className="min-h-8 rounded px-2 text-start font-bold hover:bg-accent aria-[current=step]:bg-primary/20 aria-[current=step]:text-primary">
                    {san}
                  </button>
                );
              })}
            </li>
          ))}
        </ol>
      )}
      <div dir="ltr" className="grid grid-cols-4 border-t border-border p-1">
        {([
          [ChevronFirst, 'بداية المباراة', 0],
          [ChevronLeft, 'النقلة السابقة', ply - 1],
          [ChevronRight, 'النقلة التالية', ply + 1],
          [ChevronLast, 'آخر نقلة', total],
        ] as const).map(([Icon, name, target]) => (
          <button key={name} type="button" aria-label={name} title={name} onClick={() => goTo(target)}
            disabled={target < 0 || target > total || target === ply}
            className="grid h-10 place-items-center rounded-md hover:bg-accent disabled:pointer-events-none disabled:opacity-40">
            <Icon className="size-5" aria-hidden />
          </button>
        ))}
      </div>
    </section>
  );
}

// Clock ticks do not change the notation.
export default React.memo(MoveList);
