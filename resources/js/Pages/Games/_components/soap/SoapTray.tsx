import React, { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { prefersStill } from '../../_lib/cardFlight';
import { SIZE, type Direction } from '../../_lib/engine2048';
import type { SoapTable } from '../../_lib/use2048';
import { Leaf } from './Laurel';
import SoapFace from './SoapFace';

/** Which way a push leans, right and down. */
export const LEAN: Record<Direction, readonly [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

const place = (col: number, row: number): CSSProperties => ({ '--x': col, '--y': row }) as CSSProperties;

const CELLS = Array.from({ length: SIZE * SIZE }, (_, i) => i);
const FLYING = [0, 1, 2, 3, 4, 5, 6, 7];

/** The tray leans with the bars, or is only nudged when nothing in it can move. */
function useLean(push: SoapTable['push']): React.RefObject<HTMLDivElement | null> {
  const tray = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!push || !tray.current || prefersStill()) return;
    const [x, y] = LEAN[push.dir];
    const at = push.moved ? `perspective(60rem) rotateX(${-y * 2.4}deg) rotateY(${x * 2.4}deg)` : `translate(${x * 0.35}rem, ${y * 0.35}rem)`;
    tray.current.animate([{ transform: 'none' }, { transform: at, offset: 0.35 }, { transform: 'none' }], { duration: push.moved ? 260 : 170, easing: 'ease-out' });
  }, [push]);
  return tray;
}

/** The wooden tray and the bars in it. Every bar keeps its element from move to move, so a slide is one change of `transform`. */
export default function SoapTray({ table }: { table: SoapTable }): React.ReactElement {
  const { run, ghosts, sealed, push } = table;
  const tiles = run?.tiles ?? [];
  const at = (cell: number): number | undefined => tiles.find((tile) => tile.row * SIZE + tile.col === cell)?.value;

  return (
    <div ref={useLean(push)} role="region" aria-label="صينية 2048" tabIndex={-1} data-focus-rest className="sz-soap__tray">
      {CELLS.map((cell) => (
        <span key={cell} aria-hidden="true" className="sz-soap__cell sz-soap__bed" style={place(cell % SIZE, Math.floor(cell / SIZE))} />
      ))}
      {/* The eaten bars go under the ones that ate them. */}
      {ghosts.map((ghost) => (
        <span
          key={`ghost-${ghost.id}`}
          aria-hidden="true"
          className="sz-soap__cell sz-soap__cell--eaten"
          style={{ ...place(ghost.col, ghost.row), '--to-x': ghost.targetCol, '--to-y': ghost.targetRow } as CSSProperties}
        >
          <SoapFace value={ghost.value} does="met" />
        </span>
      ))}
      {tiles.map(({ id, value, row, col, fresh, merged, merges }) => (
        <span key={id} aria-hidden="true" className={`sz-soap__cell sz-soap__cell--bar ${merged ? 'sz-soap__cell--made' : ''}`} style={place(col, row)}>
          {/* It travels with the number it had, and the new one comes out of the two. */}
          {merged && <SoapFace key={`${merges}-met`} value={value / 2} does="met" />}
          <SoapFace key={merges} value={value} does={fresh ? 'poured' : merged ? 'made' : undefined} />
          {sealed === id && (
            <span key={`${merges}-leaves`} className="sz-soap__leaves">
              {FLYING.map((i) => (
                <span key={i} style={{ '--i': i } as CSSProperties}>
                  <Leaf />
                </span>
              ))}
            </span>
          )}
        </span>
      ))}
      {/* The bars are in the order they were made, so a screen reader gets the tray as a table. */}
      <table dir="ltr" className="sr-only">
        <caption>الصينية، صف صف من فوق</caption>
        <tbody>
          {CELLS.slice(0, SIZE).map((row) => (
            <tr key={row}>
              {CELLS.slice(0, SIZE).map((col) => (
                <td key={col}>{at(row * SIZE + col) ?? 'فاضي'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
