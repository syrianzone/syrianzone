import React, { useMemo, useRef, useState } from 'react';
import { cn } from '@/Lib/utils';
import { COLS, ROWS, landingRow, type ArbaaState, type Player } from '../../_lib/arbaa';

/** The cell the last disc landed in, or -1 before the first move. */
export function lastDropIndex(state: ArbaaState): number {
  const col = state.moves[state.moves.length - 1];
  if (col === undefined) return -1;
  for (let row = 0; row < ROWS; row++) {
    if (state.board[row * COLS + col]) return row * COLS + col;
  }
  return -1;
}

export function Disc({ player, className, style }: { player: Player; className?: string; style?: React.CSSProperties }) {
  return (
    <span
      aria-hidden
      style={style}
      className={cn(
        'sz-arbaa-disc block h-full w-full rounded-full',
        player === 1 ? 'sz-arbaa-disc--one' : 'sz-arbaa-disc--two',
        className,
      )}
    />
  );
}

interface Props {
  state: ArbaaState;
  /** Whether a click or key may drop a disc now (the board still draws either way). */
  playable: boolean;
  onDrop: (col: number) => void;
  /** Cells to ring; defaults to the replayed winning line. */
  winning?: readonly number[];
  /** The disc the ghost preview shows; defaults to the side to move. */
  previewPlayer?: Player;
  label?: string;
}

/**
 * The 7 × 6 board, shared by the local and the online game: one button per
 * column with roving focus (arrows, Home/End, digits 1–7), a ghost disc above
 * the column under the mouse, and the column numbers below.
 */
export default function ArbaaBoard({
  state,
  playable,
  onDrop,
  winning,
  previewPlayer,
  label = 'لوحة اللعب: سبعة أعمدة مرقّمة من اليمين',
}: Props) {
  const [cursor, setCursor] = useState(3);
  const [hover, setHover] = useState<number | null>(null);
  const columnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const lastIndex = lastDropIndex(state);
  const line = winning ?? state.line;
  const winSet = useMemo(() => new Set(line), [line]);

  const drop = (col: number) => {
    setCursor(col);
    if (playable) onDrop(col);
  };

  // Roving focus across the seven columns. The board reads right to left, so
  // the right arrow moves to the lower-numbered column.
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = Math.max(0, cursor - 1);
    else if (event.key === 'ArrowLeft') next = Math.min(COLS - 1, cursor + 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = COLS - 1;
    else if (/^[1-7]$/.test(event.key)) {
      event.preventDefault();
      const col = Number(event.key) - 1;
      columnRefs.current[col]?.focus();
      drop(col);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    setCursor(next);
    columnRefs.current[next]?.focus();
  };

  const previewCol = playable ? hover : null;

  return (
    <div>
      {/* The disc about to drop, above the column under the pointer. */}
      <div className="grid grid-cols-7 gap-[var(--sz-arbaa-gap)] px-[var(--sz-arbaa-gap)] sz-arbaa-vars" aria-hidden>
        {Array.from({ length: COLS }, (_, col) => (
          <span key={col} className="aspect-square p-[12%]">
            {previewCol === col && landingRow(state.board, col) !== -1 && (
              <Disc player={previewPlayer ?? state.turn} className="opacity-50" />
            )}
          </span>
        ))}
      </div>

      <div
        role="group"
        aria-label={label}
        onKeyDown={onKeyDown}
        onPointerLeave={() => setHover(null)}
        className="sz-arbaa-vars sz-arbaa-board grid grid-cols-7 gap-[var(--sz-arbaa-gap)] rounded-2xl p-[var(--sz-arbaa-gap)]"
      >
        {Array.from({ length: COLS }, (_, col) => {
          const free = landingRow(state.board, col) + 1;
          const open = playable && free > 0;
          return (
            <button
              key={col}
              ref={(node) => {
                columnRefs.current[col] = node;
              }}
              type="button"
              tabIndex={cursor === col ? 0 : -1}
              aria-disabled={!open}
              aria-label={`العمود ${col + 1}${free === 0 ? '، ممتلئ' : `، ${free} خانات فارغة`}`}
              onClick={() => drop(col)}
              onFocus={() => setCursor(col)}
              onPointerEnter={(event) => event.pointerType === 'mouse' && setHover(col)}
              className={cn(
                'flex flex-col gap-[var(--sz-arbaa-gap)] rounded-xl outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                open ? 'cursor-pointer hover:bg-foreground/5' : 'cursor-default',
              )}
            >
              {Array.from({ length: ROWS }, (_, row) => {
                const index = row * COLS + col;
                const cell = state.board[index];
                return (
                  <span key={row} className="sz-arbaa-hole relative aspect-square rounded-full">
                    {cell !== 0 && (
                      <Disc
                        // Re-keyed by move count, so only the newest disc animates its fall.
                        key={index === lastIndex ? `drop-${state.moves.length}` : 'still'}
                        player={cell}
                        className={cn(index === lastIndex && 'sz-arbaa-drop', winSet.has(index) && 'sz-arbaa-win')}
                        style={{ '--sz-arbaa-fall': row + 1 } as React.CSSProperties}
                      />
                    )}
                  </span>
                );
              })}
            </button>
          );
        })}
      </div>

      {/* Column numbers, for talking moves over ("العمود 4") and for the link. */}
      <div className="sz-arbaa-vars grid grid-cols-7 gap-[var(--sz-arbaa-gap)] px-[var(--sz-arbaa-gap)] pt-1.5" aria-hidden>
        {Array.from({ length: COLS }, (_, col) => (
          <span
            key={col}
            className={cn(
              'text-center text-xs font-bold tabular-nums',
              cursor === col ? 'text-foreground' : 'text-muted-foreground',
            )}
          >
            {col + 1}
          </span>
        ))}
      </div>
    </div>
  );
}
