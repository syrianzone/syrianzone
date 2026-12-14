import React from 'react';

import type { RaceMove } from '@/Domain/cards/types';
import { KITCHEN, PIECES, armOf, gridOf, isSafe, squareOf, type BarsisState, type Square } from '../../_lib/barsis';
import { RACE_COLORS, RACE_COLOR_NAMES } from './colors';

interface Props {
  state: BarsisState;
  /** Pieces the viewer may move with the chosen value. */
  moves: RaceMove[];
  onMove: (move: RaceMove) => void;
  disabled?: boolean;
}

const SQUARES: Square[] = [0, 1, 2, 3].flatMap((arm) => [0, 1, 2].flatMap((c) => Array.from({ length: 8 }, (_, r) => [arm, c, r] as Square)));

/** Where each arm keeps its pieces off the board: the corner on its anticlockwise side. */
const YARDS: [number, number][] = [
  [13.5, 13.5],
  [1.5, 13.5],
  [1.5, 1.5],
  [13.5, 1.5],
];

/**
 * The cross of «برسيس»: four arms of 3x8 around the kitchen, the eight شيرة
 * squares marked ✕, each arm's middle column tinted in its owner's colour.
 * Pieces off the board wait in the corner beside their arm. SVG coordinates, so text direction does not flip it.
 */
export default function BarsisBoard({ state, moves, onMove, disabled }: Props) {
  const owners = new Map<number, number>();
  state.pieces.forEach((_, seat) => owners.set(armOf(state.players, seat), seat));
  const movable = new Map(moves.map((m) => [m.piece, m]));

  const placed: { seat: number; k: number; arm: number; at: [number, number] }[] = [];
  const crowd = new Map<string, number>();
  state.pieces.forEach((row, seat) => {
    const arm = armOf(state.players, seat);
    row.forEach((position, k) => {
      let at: [number, number];
      if (position < 0) at = [YARDS[arm][0] + (k >> 1) * 1.3, YARDS[arm][1] + (k & 1) * 1.3];
      else if (position === KITCHEN) at = [8.4 + (arm & 1) * 1.2 + (k >> 1) * 0.5, 8.1 + (arm >> 1) * 1.4 + (k & 1) * 0.5];
      else at = gridOf(squareOf(arm, position) as Square);
      placed.push({ seat, k, arm, at });
    });
  });
  const offsets = placed.map((p) => {
    const key = p.at.join(',');
    const n = crowd.get(key) ?? 0;
    crowd.set(key, n + 1);
    return n;
  });

  return (
    <svg viewBox="0 0 19 19" className="sz-race-board h-auto w-full max-w-[min(100%,34rem)] touch-manipulation" role="group" aria-label="لوح البرسيس">
      <rect x="7.9" y="7.9" width="3.2" height="3.2" rx="0.3" className="fill-muted stroke-border" strokeWidth="0.06" />
      <text x="9.5" y="8.55" textAnchor="middle" fontSize="0.5" className="fill-muted-foreground" aria-hidden="true">
        المطبخ
      </text>
      {SQUARES.map((square) => {
        const [r, c] = gridOf(square);
        const owner = square[1] === 1 ? owners.get(square[0]) : undefined;
        return (
          <g key={square.join(',')}>
            <rect
              x={c + 0.04}
              y={r + 0.04}
              width="0.92"
              height="0.92"
              rx="0.1"
              fill={owner === undefined ? undefined : RACE_COLORS[square[0]]}
              fillOpacity={owner === undefined ? undefined : 0.22}
              className={owner === undefined ? 'fill-background stroke-border' : 'stroke-border'}
              strokeWidth="0.04"
            />
            {isSafe(square) && (
              <path d={`M${c + 0.22} ${r + 0.22}L${c + 0.78} ${r + 0.78}M${c + 0.78} ${r + 0.22}L${c + 0.22} ${r + 0.78}`} className="stroke-muted-foreground" strokeWidth="0.07" aria-hidden="true" />
            )}
          </g>
        );
      })}
      {[...owners.keys()].map((arm) => (
        <rect key={arm} x={YARDS[arm][1] - 0.35} y={YARDS[arm][0] - 0.35} width="2.7" height="2.7" rx="0.4" fill={RACE_COLORS[arm]} fillOpacity="0.12" />
      ))}

      {placed.map(({ seat, k, arm, at }, i) => {
        const id = seat * PIECES + k;
        const move = movable.get(id);
        const n = offsets[i];
        const cx = at[1] + 0.5 + (n === 0 ? 0 : 0.17 * (n % 2 === 0 ? 1 : -1) * Math.ceil(n / 2));
        const cy = at[0] + 0.5 - (n > 0 ? 0.08 : 0);
        const position = state.pieces[seat][k];
        const where = position < 0 ? 'خارج اللوح' : position === KITCHEN ? 'في المطبخ' : `على الخطوة ${position + 1} من ${KITCHEN}`;
        const label = `حجر ${RACE_COLOR_NAMES[arm]} ${k + 1}، ${where}`;
        const active = !!move && !disabled;
        const r = position === KITCHEN ? 0.22 : 0.36;
        return (
          <g
            key={id}
            role={active ? 'button' : undefined}
            tabIndex={active ? 0 : undefined}
            aria-label={active ? `${label}: حرّكه ${move.to === KITCHEN ? 'إلى المطبخ' : `إلى الخطوة ${move.to + 1}`}` : label}
            className={active ? 'cursor-pointer focus:outline-none' : undefined}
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
            {active && <circle cx={cx} cy={cy} r="0.58" fill="none" className="sz-race-pulse stroke-foreground" strokeWidth="0.1" />}
            {seat % 2 === 0 || state.players === 2 ? (
              <circle cx={cx} cy={cy} r={r} fill={RACE_COLORS[arm]} stroke="white" strokeWidth="0.08" />
            ) : (
              <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx="0.08" fill={RACE_COLORS[arm]} stroke="white" strokeWidth="0.08" />
            )}
          </g>
        );
      })}
    </svg>
  );
}
