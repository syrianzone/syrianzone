import React, { memo, type CSSProperties } from 'react';
import { SAFE_SQUARES, TRACK_CELLS, baseCells, homeColumn } from '../../_lib/ludo';
import { GLASS, turned, turnsFor } from '../../_lib/racePlan';
import { pieceColour } from './RacePiece';

const COLOURS = [0, 1, 2, 3];
/** Between two panes: the lead. */
const LEAD = 0.05;

/** An eight-pointed star: two squares, one turned. */
function star(cx: number, cy: number, r: number): string {
  const square = (turn: number): string =>
    [0, 1, 2, 3].map((i) => `${cx + r * Math.cos(((i * 90 + turn) * Math.PI) / 180)} ${cy + r * Math.sin(((i * 90 + turn) * Math.PI) / 180)}`).join('L');
  return `M${square(0)}ZM${square(45)}Z`;
}

const pane = (row: number, col: number): { x: number; y: number; width: number; height: number; rx: number } => ({
  x: col + LEAD,
  y: row + LEAD,
  width: 1 - 2 * LEAD,
  height: 1 - 2 * LEAD,
  rx: 0.1,
});

/** The top left of a colour's 6x6 corner: green is top right, yellow bottom right, blue bottom left. */
const CORNERS: [number, number][] = [
  [0, 0],
  [0, 9],
  [9, 9],
  [9, 0],
];
/** The middle's four triangles, by the side they face: left, top, right, bottom. */
const MIDDLE = ['M6 6L7.5 7.5L6 9Z', 'M6 6H9L7.5 7.5Z', 'M9 6V9L7.5 7.5Z', 'M6 9H9L7.5 7.5Z'];

interface LudoGlassProps {
  /** The viewer's colour, which is drawn at the bottom right. */
  mine: number;
  /** The colours somebody plays. */
  played: number[];
  /** The colour whose turn it is: its corner lights up. */
  lit: number | null;
}

/** One colour's corner: a pane cut into a star, and a round pane for each piece that waits there. */
function Corner({ colour, turns, played, lit }: { colour: number; turns: number; played: boolean; lit: boolean }): React.ReactElement {
  const [row, col] = CORNERS[(colour + turns) % 4];
  const [cx, cy] = [col + 3, row + 3];
  const fill = pieceColour('ludo', colour);
  return (
    <g className={`sz-glass__corner${lit ? ' sz-glass__corner--lit' : ''}`} style={{ color: fill, '--late': (colour + turns) % 4 } as CSSProperties} opacity={played ? 1 : 0.42}>
      <rect x={col + 0.12} y={row + 0.12} width="5.76" height="5.76" rx="0.5" fill={fill} />
      {/* An svg of its own cuts the star's points off at the edge of the pane. */}
      <svg x={cx - 2.88} y={cy - 2.88} width="5.76" height="5.76" viewBox="-2.88 -2.88 5.76 5.76">
        <path d={star(0, 0, 3.6)} className="sz-glass__cut" />
        <path d={star(0, 0, 2.55)} className="sz-glass__cut sz-glass__cut--bright" />
      </svg>
      {played &&
        baseCells(colour).map((cell) => {
          const [r, c] = turned(cell, turns);
          return <circle key={cell.join()} cx={c + 0.5} cy={r + 0.5} r="0.72" className="sz-glass__rondel" />;
        })}
    </g>
  );
}

/** The window of «لودو»: coloured glass in lead, lit from behind, with a milky track around it. */
function LudoGlass({ mine, played, lit }: LudoGlassProps): React.ReactElement {
  const turns = turnsFor(mine);
  const at = (cell: readonly [number, number]): [number, number] => turned(cell, turns);
  return (
    <svg className="sz-glass" viewBox={`0 0 ${GLASS} ${GLASS}`} aria-hidden="true">
      <rect width={GLASS} height={GLASS} rx="0.6" className="sz-glass__lead" />
      {COLOURS.map((colour) => (
        <Corner key={colour} colour={colour} turns={turns} played={played.includes(colour)} lit={lit === colour} />
      ))}
      {TRACK_CELLS.map((cell, i) => {
        const [row, col] = at(cell);
        const start = i % 13 === 0;
        return <rect key={i} {...pane(row, col)} className="sz-glass__pane" style={start ? { fill: pieceColour('ludo', i / 13) } : undefined} />;
      })}
      {SAFE_SQUARES.map((square) => {
        const [row, col] = at(TRACK_CELLS[square]);
        return <path key={square} d={star(col + 0.5, row + 0.5, 0.36)} className={square % 13 === 0 ? 'sz-glass__star sz-glass__star--start' : 'sz-glass__star'} />;
      })}
      {COLOURS.map((colour) => (
        <g key={colour} style={{ fill: pieceColour('ludo', colour) }}>
          {homeColumn(colour).map((cell, i) => {
            const [row, col] = at(cell);
            return <rect key={i} {...pane(row, col)} fillOpacity={0.74 + i * 0.065} />;
          })}
          <path d={MIDDLE[(colour + turns) % 4]} className="sz-glass__middle" />
        </g>
      ))}
    </svg>
  );
}

export default memo(LudoGlass, (a, b) => a.mine === b.mine && a.lit === b.lit && a.played.join() === b.played.join());
