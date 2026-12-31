import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Move } from 'chess.js';
import { movePairs } from '../../_lib/chess';

interface MoveStripProps {
  history: readonly Move[];
  /** The position shown, as the number of moves played. */
  ply: number;
  goTo: (ply: number) => void;
}

/** The game so far: one line under the board on a phone, a list beside it on a wide screen. A move shows its position. */
function MoveStrip({ history, ply, goTo }: MoveStripProps): React.ReactElement | null {
  const list = useRef<HTMLOListElement>(null);
  const total = history.length;

  // Keeps the move in view without scrolling the page.
  useEffect(() => {
    const box = list.current;
    const shown = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box) return;
    if (!shown) {
      box.scrollTo({ left: 0, top: 0 });
      return;
    }
    const [outer, inner] = [box.getBoundingClientRect(), shown.getBoundingClientRect()];
    box.scrollBy({
      left: inner.left + inner.width / 2 - outer.left - outer.width / 2,
      top: inner.top + inner.height / 2 - outer.top - outer.height / 2,
    });
  }, [ply, total]);

  if (total === 0) return null;
  const step = (to: number, name: string, Icon: typeof ChevronLeft): React.ReactElement => (
    <button type="button" aria-label={name} onClick={() => goTo(to)} disabled={to < 0 || to > total} className="sz-moves__step">
      <Icon className="size-6" aria-hidden="true" />
    </button>
  );
  return (
    <section className="sz-moves" dir="ltr" aria-label="النقلات">
      {step(ply - 1, 'النقلة السابقة', ChevronLeft)}
      <ol ref={list} className="sz-moves__list">
        {movePairs(history).map(({ number, white, black }, i) => (
          <li key={number}>
            <span className="sz-moves__number">{number}</span>
            {[white, black].map(
              (san, j) =>
                san && (
                  <button key={j} type="button" onClick={() => goTo(i * 2 + j + 1)} aria-current={ply === i * 2 + j + 1 ? 'step' : undefined}>
                    {san}
                  </button>
                ),
            )}
          </li>
        ))}
      </ol>
      {step(ply + 1, 'النقلة التالية', ChevronRight)}
    </section>
  );
}

// Clock ticks do not change the notation.
export default React.memo(MoveStrip);
