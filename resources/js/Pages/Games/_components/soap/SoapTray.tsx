import React, { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { prefersStill } from '../../_lib/cardFlight';
import { TRAYS, type Direction } from '../../_lib/engine2048';
import type { SoapTable } from '../../_lib/use2048';
import { Leaf } from './Laurel';
import SoapFace from './SoapFace';

/** Which way a push leans, right and down. */
export const LEAN: Record<Direction, readonly [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

const place = (col: number, row: number): CSSProperties => ({ '--x': col, '--y': row }) as CSSProperties;

const FLYING = [0, 1, 2, 3, 4, 5, 6, 7];

/** The stone that nothing pushes, at the hard level: cut like the walls of the khan. */
export const SoapStone = (): React.ReactElement => (
  <svg viewBox="0 0 40 40" className="sz-soap__stone" aria-hidden="true">
    <rect width="40" height="40" rx="5.6" fill="#6f7356" />
    <path d="M5 2.5h30L31 7H9.500zM2.500 5 7 9.500v21L2.500 35z" fill="#a9ad8a" opacity="0.75" />
    <path d="M5 37.500h30L30.500 33H9.500zM37.500 5 33 9.500v21l4.500 4.500z" fill="#34371f" opacity="0.6" />
    <path d="M12 13.500l3.500 3M22 11.500l3 3.500M28.500 17l-1 4M12.500 23l4 1.500M20.500 21.500l2.500 4M27 27l-4 .8M13.500 29.500l3.500-1" stroke="#41452c" strokeWidth="1.500" strokeLinecap="round" />
  </svg>
);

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
  const { run, ghosts, sealed, push, begins } = table;
  const tiles = run?.tiles ?? [];
  const { size, stone } = TRAYS[run?.level ?? begins.level];
  const side = Array.from({ length: size }, (_, i) => i);
  const said = (row: number, col: number): number | string =>
    row * size + col === stone ? 'حجرة' : (tiles.find((tile) => tile.row === row && tile.col === col)?.value ?? 'فاضي');

  return (
    <div ref={useLean(push)} role="region" aria-label="صينية 2048" tabIndex={-1} data-focus-rest className="sz-soap__tray" style={{ '--n': size } as CSSProperties}>
      {side.flatMap((row) =>
        side.map((col) => (
          <span key={`${row}-${col}`} aria-hidden="true" className="sz-soap__cell" style={place(col, row)}>
            {row * size + col === stone ? <SoapStone /> : <span className="sz-soap__bed" />}
          </span>
        )),
      )}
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
          {side.map((row) => (
            <tr key={row}>
              {side.map((col) => (
                <td key={col}>{said(row, col)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
