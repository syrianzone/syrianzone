import React from 'react';
import type { Advice } from '../../_lib/tawla/advice';
import { OFF, type Move, type Side } from '../../_lib/tawla/board';
import type { Piece } from '../../_lib/tawla/pieces';
import { HEIGHT, WIDTH, placeOf, type Place } from './geometry';

/** The middle of the checker that would stand `high` on a point. */
function middle(side: Side, point: number, high: number): Place {
  const { x, y } = placeOf(side, point, high, high + 1);
  return point === OFF ? { x: x + 0.2, y: y + 0.25 } : { x: x + 0.5, y: y + 0.5 };
}

interface Way {
  from: Place;
  to: Place;
}

/** Where every move of a turn begins and ends, each after the ones before it. */
function waysOf(moves: readonly Move[], side: Side, pieces: readonly Piece[]): Way[] {
  const count = new Map<number, number>();
  const at = (point: number): number => count.get(point) ?? pieces.filter((piece) => piece.side === side && piece.point === point).length;
  return moves.map(({ from, to }) => {
    const way = { from: middle(side, from, Math.min(at(from) - 1, 4)), to: middle(side, to, to === OFF ? at(to) : Math.min(at(to), 4)) };
    count.set(from, at(from) - 1);
    count.set(to, at(to) + 1);
    return way;
  });
}

/** A bow from one to the other, which leans the way the watcher sits. */
function bow({ from, to }: Way, lean: number): string {
  const x = (from.x + to.x) / 2 + (to.y - from.y) * 0.12 * lean;
  const y = (from.y + to.y) / 2 + (from.y > HEIGHT / 2 ? -1 : 1) * (0.5 + Math.abs(to.x - from.x) * 0.16);
  return `M${[from.x, from.y].map((n) => n * 100).join(' ')}Q${[x, y, to.x, to.y].map((n) => Math.round(n * 100)).join(' ')}`;
}

/** What each of the two watchers would play: one in a whole line, the other in a broken one. */
export function Arrows({ advice, side, pieces }: { advice: Advice; side: Side; pieces: readonly Piece[] }): React.ReactElement {
  const both = advice[0] === advice[1];
  return (
    <svg className="sz-tawla__arrows" viewBox={`0 0 ${WIDTH * 100} ${HEIGHT * 100}`} aria-hidden="true">
      {([0, 1] as const).map((who) => (
        <marker key={who} id={`sz-tawla-tip-${who}`} viewBox="0 0 10 10" refX="6" refY="5" markerWidth="3.4" markerHeight="3.4" orient="auto-start-reverse">
          <path className={`sz-tawla__tip--${who}`} d="M0 0l10 5-10 5z" />
        </marker>
      ))}
      {([1, 0] as const).map(
        (who) =>
          !(both && who === 1) &&
          waysOf(advice[who].moves, side, pieces).map((way, i) => (
            <g key={`${who}${i}`} className={`sz-tawla__way sz-tawla__way--${who}`} style={{ '--i': i } as React.CSSProperties}>
              <path d={bow(way, who === 0 ? 1 : -1)} />
              <path d={bow(way, who === 0 ? 1 : -1)} markerEnd={`url(#sz-tawla-tip-${who})`} />
            </g>
          )),
      )}
    </svg>
  );
}
