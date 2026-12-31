import { useLayoutEffect, useRef, type RefObject } from 'react';
import { arrive, isStill, SOFT } from './motion';

interface Stood {
  y: number;
  height: number;
}

const FAR = 260;

/**
 * A story that stays in the list glides to its new place; a new one comes with
 * the story above it, or rises, the first few one after another; the opened one
 * unfolds as the rows under it move down. Rows carry `data-story`.
 */
export function useGlide(list: RefObject<HTMLElement | null>, order: string, open: string | null) {
  const before = useRef<{ rows: Map<string, Stood>; scrolled: number; open: string | null } | null>(null);

  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const rows = [...element.querySelectorAll<HTMLElement>('[data-story]')];
    const now = new Map(rows.map((row) => [row.dataset.story!, { y: row.offsetTop, height: row.offsetHeight }]));
    const was = before.current;
    const scrolled = element.scrollTop;
    before.current = { rows: now, scrolled, open };
    if (!was || was.rows.size === 0 || isStill() || document.hidden) return;

    const frame = element.getBoundingClientRect();
    let risen = 0;
    let carried = 0;
    let lowest = -Infinity;
    for (const row of rows) {
      const rect = row.getBoundingClientRect();
      if (rect.top > Math.min(frame.bottom, window.innerHeight)) break;
      if (rect.bottom < Math.max(frame.top, 0)) continue;
      const key = row.dataset.story!;
      const stood = was.rows.get(key);
      const moved = stood ? stood.y - was.scrolled - (now.get(key)!.y - scrolled) : 0;
      if (stood && stood.y < lowest) {
        // Two stories that changed places never cross: the second comes in after the others have settled.
        arrive(row, { opacity: 0 }, 240, 190);
      } else if (!stood || Math.abs(moved) > FAR) {
        arrive(row, { opacity: 0, transform: `translateY(${carried || 10}px)` }, 300, carried ? 0 : Math.min(risen++, 7) * 24);
      } else {
        lowest = stood.y;
        carried = Math.abs(moved) > 1 ? moved : 0;
        if (carried) arrive(row, { transform: `translateY(${moved}px)` });
      }
      const grown = stood && key === open && was.open !== open ? now.get(key)!.height - stood.height : 0;
      if (grown > 0) row.animate([{ clipPath: `inset(0 0 ${grown}px 0 round 14px)` }, { clipPath: 'inset(0 0 0 0 round 14px)' }], { duration: 300, easing: SOFT });
    }
  }, [list, order, open]);

  // The place a row stood at is told by where the reader had scrolled to.
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const remember = () => { if (before.current) before.current.scrolled = element.scrollTop; };
    element.addEventListener('scroll', remember, { passive: true });
    return () => element.removeEventListener('scroll', remember);
  }, [list]);
}
