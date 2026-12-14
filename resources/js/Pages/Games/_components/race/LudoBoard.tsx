import React from 'react';

import type { RaceMove } from '@/Domain/cards/types';
import { HOME, PIECES, SAFE_SQUARES, TRACK_CELLS, baseCells, cellOf, colorOf, homeColumn, type LudoState } from '../../_lib/ludo';
import { RACE_COLORS, RACE_COLOR_NAMES } from './colors';

interface Props {
  state: LudoState;
  /** Pieces the viewer may move now. */
  moves: RaceMove[];
  onMove: (move: RaceMove) => void;
  disabled?: boolean;
}

const CORNERS: [number, number][] = [
  [0, 0],
  [0, 9],
  [9, 9],
  [9, 0],
];

/** The 15x15 cross: four bases, the 52-square track, the home columns, and the pieces. SVG coordinates, so text direction does not flip it. */
export default function LudoBoard({ state, moves, onMove, disabled }: Props) {
  const startOf = (color: number) => TRACK_CELLS[color * 13];
  const colorAt = new Map<string, number>();
  [0, 1, 2, 3].forEach((color) => {
    const [r, c] = startOf(color);
    colorAt.set(`${r},${c}`, color);
    homeColumn(color).forEach(([hr, hc]) => colorAt.set(`${hr},${hc}`, color));
  });
  const safe = new Set(SAFE_SQUARES.map((i) => TRACK_CELLS[i].join(',')));
  const movable = new Map(moves.map((m) => [m.piece, m]));

  // Pieces sharing a cell fan out a little so each stays visible and tappable.
  const placed: { seat: number; k: number; color: number; at: [number, number] }[] = [];
  state.pieces.forEach((row, seat) => {
    const color = colorOf(state.players, seat);
    row.forEach((position, k) => placed.push({ seat, k, color, at: cellOf(color, k, position) }));
  });
  const crowd = new Map<string, number>();
  const offsets = placed.map((p) => {
    const key = p.at.join(',');
    const n = crowd.get(key) ?? 0;
    crowd.set(key, n + 1);
    return n;
  });

  return (
    <svg viewBox="0 0 15 15" className="sz-race-board h-auto w-full max-w-[min(100%,34rem)] touch-manipulation" role="group" aria-label="لوح اللودو">
      <rect x="0" y="0" width="15" height="15" rx="0.4" className="fill-card stroke-border" strokeWidth="0.06" />
      {CORNERS.map(([r, c], color) => (
        <g key={color}>
          <rect x={c} y={r} width="6" height="6" rx="0.4" fill={RACE_COLORS[color]} />
          <rect x={c + 0.8} y={r + 0.8} width="4.4" height="4.4" rx="0.4" className="fill-background" />
          {baseCells(color).map(([br, bc], i) => (
            <circle key={i} cx={bc + 0.5} cy={br + 0.5} r="0.55" fill={RACE_COLORS[color]} opacity="0.25" />
          ))}
        </g>
      ))}
      {TRACK_CELLS.map(([r, c], i) => {
        const color = colorAt.get(`${r},${c}`);
        return (
          <g key={i}>
            <rect x={c + 0.03} y={r + 0.03} width="0.94" height="0.94" rx="0.12" fill={color === undefined ? undefined : RACE_COLORS[color]} className={color === undefined ? 'fill-background stroke-border' : 'stroke-border'} strokeWidth="0.04" />
            {safe.has(`${r},${c}`) && color === undefined && (
              <text x={c + 0.5} y={r + 0.68} textAnchor="middle" fontSize="0.55" className="fill-muted-foreground" aria-hidden="true">
                ★
              </text>
            )}
          </g>
        );
      })}
      {[0, 1, 2, 3].map((color) =>
        homeColumn(color).map(([r, c], i) => (
          <rect key={`${color}-${i}`} x={c + 0.03} y={r + 0.03} width="0.94" height="0.94" rx="0.12" fill={RACE_COLORS[color]} opacity="0.85" />
        )),
      )}
      {/* The home triangles in the middle. */}
      <polygon points="6,6 7.5,7.5 6,9" fill={RACE_COLORS[0]} />
      <polygon points="6,6 7.5,7.5 9,6" fill={RACE_COLORS[1]} />
      <polygon points="9,6 7.5,7.5 9,9" fill={RACE_COLORS[2]} />
      <polygon points="6,9 7.5,7.5 9,9" fill={RACE_COLORS[3]} />

      {placed.map(({ seat, k, color, at }, i) => {
        const id = seat * PIECES + k;
        const move = movable.get(id);
        const n = offsets[i];
        const shift = n === 0 ? 0 : 0.18 * (n % 2 === 0 ? 1 : -1) * Math.ceil(n / 2);
        const cx = at[1] + 0.5 + shift;
        const cy = at[0] + 0.5 - (n > 0 ? 0.08 : 0);
        const position = state.pieces[seat][k];
        const where = position < 0 ? 'في البيت' : position === HOME ? 'وصلت' : `على الخانة ${position + 1}`;
        const label = `قطعة ${RACE_COLOR_NAMES[color]} ${k + 1}، ${where}`;
        const active = !!move && !disabled;
        return (
          <g
            key={id}
            role={active ? 'button' : undefined}
            tabIndex={active ? 0 : undefined}
            aria-label={active ? `${label}: حرّكها` : label}
            className={active ? 'cursor-pointer focus:outline-none [&:focus-visible>circle:first-child]:stroke-primary' : undefined}
            onClick={active ? () => onMove(move) : undefined}
            onKeyDown={
              active
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onMove(move);
                    }
                  }
                : undefined
            }
          >
            {active && <circle cx={cx} cy={cy} r="0.62" fill="none" className="sz-race-pulse stroke-foreground" strokeWidth="0.1" />}
            <circle cx={cx} cy={cy} r={position === HOME ? 0.3 : 0.38} fill={RACE_COLORS[color]} stroke="white" strokeWidth="0.09" />
            <circle cx={cx} cy={cy} r="0.14" fill="white" opacity="0.55" />
          </g>
        );
      })}
    </svg>
  );
}
