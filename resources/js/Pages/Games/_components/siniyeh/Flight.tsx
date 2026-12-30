import React, { useLayoutEffect, useRef, type RefObject } from 'react';
import { LINES } from '../../_lib/siniyeh/tray';
import type { Effect } from '../../_lib/siniyeh/useSiniyeh';
import { Box } from './Box';

interface FlightProps {
  effect: Effect | null;
  /** The game's root: the tray and the counter are both in it. */
  root: RefObject<HTMLElement | null>;
}

const centre = ({ left, top, width, height }: DOMRect): [number, number] => [left + width / 2, top + height / 2];

/** A line somebody waited for is packed into a box, and the box goes to them. */
export function Flight({ effect, root }: FlightProps): React.ReactElement | null {
  const boxes = useRef<HTMLSpanElement>(null);
  const given = effect?.dropped.given ?? [];

  useLayoutEffect(() => {
    if (!root.current || !boxes.current || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const [x0, y0] = [root.current.getBoundingClientRect().left, root.current.getBoundingClientRect().top];
    [...boxes.current.children].forEach((box, i) => {
      const { order, line } = given[i];
      const cells = [LINES[line][3], LINES[line][4]].map((cell) => root.current!.querySelector(`[data-cell="${cell}"]`)!.getBoundingClientRect());
      const seat = root.current!.querySelector(`[data-order="${order.id}"] .sz-sin__person`);
      if (!seat) return;
      const from = [0, 1].map((axis) => (centre(cells[0])[axis] + centre(cells[1])[axis]) / 2 - [x0, y0][axis]);
      const to = centre(seat.getBoundingClientRect()).map((at, axis) => at - [x0, y0][axis]);
      const at = ([x, y]: number[], scale: number): string => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})`;
      box.animate(
        [
          { transform: at(from, 0.2), opacity: 0 },
          { transform: at(from, 1.25), opacity: 1, offset: 0.35 },
          { transform: at(from, 1), opacity: 1, offset: 0.5 },
          { transform: at([(from[0] + to[0]) / 2, Math.min(from[1], to[1]) - 24], 0.9), opacity: 1, offset: 0.76 },
          { transform: at(to, 0.55), opacity: 1, offset: 0.99 },
          { transform: at(to, 0.55), opacity: 0 },
        ],
        { duration: 860, delay: 180 + i * 120, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'backwards' },
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for every piece put down
  }, [effect?.key]);

  if (given.length === 0) return null;
  return (
    <span ref={boxes} key={effect?.key} className="sz-sin__flight" aria-hidden="true">
      {given.map(({ order }) => (
        <span key={order.id}>
          <Box />
        </span>
      ))}
    </span>
  );
}
