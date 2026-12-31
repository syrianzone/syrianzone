import React from 'react';
import { CELLS, COLS, ROWS, type ArbaaState } from '../../_lib/arbaa';

/** The first column is on the right, as the board draws it. */
const centre = (index: number): { cx: number; cy: number } => ({ cx: (COLS - (index % COLS)) * 10 - 5, cy: Math.floor(index / COLS) * 10 + 5 });

/** The tin as the game left it, small: the four that won stand out. */
export default function MiniTin({ state }: { state: ArbaaState }): React.ReactElement {
  return (
    <svg className="sz-minitin" viewBox={`-3 -3 ${COLS * 10 + 6} ${ROWS * 10 + 6}`} aria-hidden="true">
      <rect x="-3" y="-3" width={COLS * 10 + 6} height={ROWS * 10 + 6} rx="5" fill="#8f1838" />
      {Array.from({ length: CELLS }, (_, i) => {
        const cell = state.board[i];
        const won = state.line.includes(i);
        const fill = cell === 1 ? '#dd9632' : cell === 2 ? '#fff7e4' : '#4a0a1f';
        return (
          <g key={i} opacity={state.line.length > 0 && cell !== 0 && !won ? 0.5 : 1}>
            <circle {...centre(i)} r="4" fill={fill} stroke={won ? '#ffd978' : 'none'} strokeWidth="1.6" />
            {cell === 2 && <circle {...centre(i)} r="1.5" fill="#5f8a2c" />}
          </g>
        );
      })}
    </svg>
  );
}

/** Four in a row, in one colour: the game's drawing on the picture of a result. */
export function FourMark(): React.ReactElement {
  return (
    <svg viewBox="0 0 40 40" fill="currentColor" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <circle key={i} cx={5 + i * 10} cy={35 - i * 10} r="4.6" />
      ))}
    </svg>
  );
}
