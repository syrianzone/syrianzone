import React, { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { LINES, SIDE } from '../../_lib/siniyeh/tray';
import { leavingOf, type Effect } from '../../_lib/siniyeh/useSiniyeh';
import { createSparks, type Sparks } from './sparks';
import { gridOf } from './useAim';

/** From one cut sweet to the next, in seconds (`--after` in siniyeh.css). */
const CUT_S = 0.034;

const isStill = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * What a piece does to the table: a wave through the cells around it, crumbs and
 * sugar from every line that is cut, and a jolt that grows with the combo.
 */
export function Flash({ effect, root }: { effect: Effect | null; root: RefObject<HTMLElement | null> }): React.ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const sparks = useRef<Sparks | null>(null);
  useEffect(() => {
    sparks.current = canvas.current && createSparks(canvas.current);
    return () => sparks.current?.stop();
  }, []);

  useLayoutEffect(() => {
    const stage = root.current;
    if (!effect || !stage || !canvas.current || isStill()) return;
    const { dropped, streak } = effect;
    const page = canvas.current.getBoundingClientRect();
    const cells = [...stage.querySelectorAll<HTMLElement>('[data-cell]')];
    const tray = gridOf(stage);
    const width = tray.pitch;
    const at = cells.map((_, i) => ({ x: tray.left - page.left + ((i % SIDE) + 0.5) * width, y: tray.top - page.top + (Math.floor(i / SIDE) + 0.5) * width }));
    const middle = dropped.cells.reduce((sum, cell) => ({ x: sum.x + at[cell].x / dropped.cells.length, y: sum.y + at[cell].y / dropped.cells.length }), { x: 0, y: 0 });
    const own = new Set(dropped.cells);
    const force = Math.min(1, (dropped.lines.length - 1) * 0.3 + (streak - 1) * 0.14);

    // The tray gives way under the piece, and the wave runs outwards.
    cells.forEach((cell, i) => {
      const far = Math.hypot(at[i].x - middle.x, at[i].y - middle.y) / width;
      const reach = 2.6 + dropped.cells.length * 0.22 + dropped.lines.length * 2;
      if (own.has(i) || far > reach) return;
      const deep = 0.13 * (1 - far / reach);
      cell.animate([{ transform: 'none' }, { transform: `translateY(${deep * 26}%) scale(${1 - deep})`, offset: 0.35 }, { transform: `translateY(${-deep * 12}%) scale(${1 + deep * 0.4})`, offset: 0.7 }, { transform: 'none' }], {
        duration: 330,
        delay: far * 26,
        easing: 'ease-out',
      });
    });
    for (const cell of dropped.cells) sparks.current?.puff(at[cell].x, at[cell].y, width);

    if (dropped.lines.length === 0) return;
    for (const { cell, kind, after } of leavingOf(dropped)) sparks.current?.crumble(at[cell].x, at[cell].y, width, kind, force, 0.07 + after * CUT_S);
    for (const line of dropped.lines) {
      const [a, b] = [at[LINES[line][3]], at[LINES[line][4]]];
      sparks.current?.ring((a.x + b.x) / 2, (a.y + b.y) / 2, width * (3 + force * 3), 0.12);
    }
    const centre = { x: (at[27].x + at[36].x) / 2, y: (at[27].y + at[36].y) / 2 };
    if (streak > 1) sparks.current?.stars(centre.x, centre.y, 8 + streak * 5, width * 4, 0.16);
    if (dropped.swept) [0.2, 0.4, 0.6].forEach((after) => sparks.current?.stars(centre.x, centre.y, 40, width * 5, after));

    const jolt = 2 + force * 9;
    stage.querySelector('.sz-sin__table')?.animate(
      [0, 1, -0.8, 0.55, -0.3, 0].map((way, i) => ({ transform: `translate(${way * jolt * (i % 2 ? 1 : 0.6)}px, ${way * jolt * 0.7}px) rotate(${way * force * 0.9}deg)` })),
      { duration: 380, delay: 70, easing: 'ease-out' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for every piece put down
  }, [effect?.key]);

  return <canvas ref={canvas} className="sz-sin__sparks" aria-hidden="true" />;
}
