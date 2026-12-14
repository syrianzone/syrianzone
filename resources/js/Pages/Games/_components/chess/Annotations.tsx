import React from 'react';
import type { Square } from 'chess.js';

export interface Mark {
  from: Square;
  to: Square;
}

export function toggleMark(marks: Mark[], mark: Mark): Mark[] {
  const others = marks.filter(({ from, to }) => from !== mark.from || to !== mark.to);
  return others.length === marks.length ? [...marks, mark] : others;
}

/** Draw in square units. For a knight's L, take the longer leg first. */
function Arrow({ x, y, dx, dy }: { x: number; y: number; dx: number; dy: number }) {
  const knight = Math.abs(dx * dy) === 2;
  const bendX = knight && Math.abs(dx) === 2 ? dx : 0;
  const bendY = knight && Math.abs(dy) === 2 ? dy : 0;
  const angle = Math.atan2(dy - bendY, dx - bendX) * 180 / Math.PI;
  const length = Math.hypot(dx - bendX, dy - bendY);
  return (
    <g transform={`translate(${x} ${y})`} opacity=".86">
      {knight && <path d={`M0 0 L${bendX} ${bendY}`} stroke="currentColor" strokeWidth=".17" strokeLinecap="round" />}
      <g transform={`translate(${bendX} ${bendY}) rotate(${angle})`}>
        <path d={`M0 0H${length - .34}`} stroke="currentColor" strokeWidth=".17" strokeLinecap="round" />
        <path d={`M${length} 0l-.43 -.27v.54Z`} fill="currentColor" />
      </g>
    </g>
  );
}

export default function Annotations({ marks, squares }: { marks: Mark[]; squares: Square[] }) {
  if (!marks.length) return null;
  return (
    <svg viewBox="0 0 8 8" aria-hidden className="chess-marks pointer-events-none absolute inset-0 z-10 size-full">
      {marks.map(({ from, to }) => {
        const a = squares.indexOf(from);
        const b = squares.indexOf(to);
        const col = a % 8;
        const row = Math.floor(a / 8);
        return a === b ? (
          <rect key={from} x={col} y={row} width="1" height="1" fill="var(--sz-chess-alert)" opacity=".48" />
        ) : (
          <Arrow key={from + to} x={col + .5} y={row + .5} dx={b % 8 - col} dy={Math.floor(b / 8) - row} />
        );
      })}
    </svg>
  );
}
