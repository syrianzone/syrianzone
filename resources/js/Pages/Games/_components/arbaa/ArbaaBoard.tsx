import React, { useEffect, useRef, useState, type CSSProperties } from 'react';
import { cn } from '@/Lib/utils';
import { COLS, ROWS, landingRow, type ArbaaState, type Player } from '../../_lib/arbaa';
import { playSound } from '../../_lib/gameSounds';
import { useSoundOn } from '../../_lib/useSoundOn';
import { Disc } from './Disc';
import TinFront from './TinFront';
import TinLid from './TinLid';
import './arbaa.css';

/** The cell the last disc landed in, or -1 before the first move. */
export function lastDropIndex(state: ArbaaState): number {
  const col = state.moves[state.moves.length - 1];
  if (col === undefined) return -1;
  for (let row = 0; row < ROWS; row++) {
    if (state.board[row * COLS + col]) return row * COLS + col;
  }
  return -1;
}

/** A click comes this soon after the press it belongs to. */
const CLICK_MS = 400;

/** Where a cell is, for the stylesheet: columns count from the right. */
const at = (index: number): CSSProperties => ({ '--c': index % COLS, '--r': Math.floor(index / COLS) }) as CSSProperties;

interface Props {
  state: ArbaaState;
  /** Whether a click or key may drop a disc now (the board still draws either way). */
  playable: boolean;
  onDrop: (col: number) => void;
  /** Cells to light; defaults to the replayed winning line. */
  winning?: readonly number[];
  /** The disc in the reader's hand; defaults to the side to move. */
  previewPlayer?: Player;
  label?: string;
}

/**
 * The 7 × 6 tin, shared by the local and the online game. The discs fall behind
 * its front. A finger or a mouse holds the next one over a column and letting go
 * drops it; the keyboard has one button per column with roving focus (arrows,
 * Home/End, digits 1–7).
 */
export default function ArbaaBoard({ state, playable, onDrop, winning, previewPlayer, label = 'لوحة اللعب: سبعة أعمدة مرقّمة من اليمين' }: Props): React.ReactElement {
  const [cursor, setCursor] = useState(3);
  /** The column the next disc is held over. */
  const [aim, setAim] = useState<number | null>(null);
  const columns = useRef<HTMLDivElement>(null);
  const columnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  /** When a finger or a mouse last let go: the click that follows must not drop another disc. */
  const released = useRef(-Infinity);
  /** A press that began on the tin and has not left it: only that one lets a disc go. */
  const pressed = useRef(false);

  // Only a new disc falls: going back a move leaves the ones before it where they are,
  // and a new game empties the tin.
  const { board } = state;
  const count = state.moves.length;
  const [seen, setSeen] = useState<{ count: number; board: ArbaaState['board']; falling: number; leaving: ArbaaState['board'] }>({ count, board, falling: -1, leaving: [] });
  if (seen.count !== count) {
    setSeen({ count, board, falling: count > seen.count ? lastDropIndex(state) : -1, leaving: count === 0 ? seen.board : [] });
  }

  const line = winning ?? state.line;
  const won = line.length > 0;
  useSoundOn(won, 'line');
  useEffect(() => playSound('open'), []);
  const over = playable && landingRow(state.board, aim ?? cursor) !== -1 ? (aim ?? cursor) : null;
  const held = aim === null ? null : over;
  const inHand = previewPlayer ?? state.turn;

  const drop = (col: number): void => {
    setCursor(col);
    if (playable) onDrop(col);
  };

  /** The column under a finger that may have slid past the edge, or null when it has left the tin. */
  const columnAt = ({ clientX, clientY }: React.PointerEvent): number | null => {
    const box = columns.current?.getBoundingClientRect();
    if (!box) return null;
    const pitch = box.width / COLS;
    if (clientY > box.bottom + pitch || clientY < box.top - pitch) return null;
    return Math.min(COLS - 1, Math.max(0, Math.floor((box.right - clientX) / pitch)));
  };

  const onPointerDown = (event: React.PointerEvent): void => {
    // The second press of a double click is not the friend's turn.
    if (event.button !== 0 || event.timeStamp - released.current < CLICK_MS) return;
    pressed.current = true;
    setAim(columnAt(event));
  };
  const onPointerMove = (event: React.PointerEvent): void => {
    if (event.pointerType === 'mouse' || event.buttons > 0) setAim(columnAt(event));
  };
  const onPointerUp = (event: React.PointerEvent): void => {
    const col = columnAt(event);
    released.current = event.timeStamp;
    // A mouse stays over its column: the click moved the focus, and with it went the aim.
    setAim(event.pointerType === 'mouse' ? col : null);
    if (event.button === 0 && col !== null && pressed.current) drop(col);
    pressed.current = false;
  };
  const leave = (): void => {
    pressed.current = false;
    setAim(null);
  };

  // The board reads right to left, so the right arrow moves to the lower-numbered column.
  const onKeyDown = (event: React.KeyboardEvent): void => {
    let next: number | null = null;
    if (event.key === 'ArrowRight') next = Math.max(0, cursor - 1);
    else if (event.key === 'ArrowLeft') next = Math.min(COLS - 1, cursor + 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = COLS - 1;
    else if (/^[1-7]$/.test(event.key)) next = Number(event.key) - 1;
    if (next === null) return;
    event.preventDefault();
    setCursor(next);
    columnRefs.current[next]?.focus();
    if (/^[1-7]$/.test(event.key)) drop(next);
  };

  return (
    <div className={cn('sz-tin', won && 'sz-tin--won')}>
      <div aria-hidden="true">
        {over !== null && (
          <span className={cn('sz-tin__held', held === null && 'sz-tin__held--waiting')} style={{ '--c': over } as CSSProperties}>
            <Disc player={inHand} />
          </span>
        )}
        <div className="sz-tin__inside">
          {held !== null && (
            <span className="sz-tin__disc sz-tin__disc--ghost" style={at(landingRow(state.board, held) * COLS + held)}>
              <Disc player={inHand} />
            </span>
          )}
          {state.board.map((cell, index) =>
            cell === 0 ? null : (
              <span key={index} className={cn('sz-tin__disc', index === seen.falling && 'sz-tin__disc--falling')} style={at(index)}>
                <Disc player={cell} />
              </span>
            ),
          )}
          {seen.leaving.map(
            (cell, index) =>
              cell !== 0 && (
                <span key={index} className="sz-tin__disc sz-tin__disc--leaving" style={at(index)}>
                  <Disc player={cell} />
                </span>
              ),
          )}
        </div>
        <TinFront />
        {won && (
          <div className="sz-tin__four">
            {line.map((index, i) => {
              const cell = state.board[index];
              return (
                cell !== 0 && (
                  <span key={index} className="sz-tin__disc sz-tin__disc--won" style={{ ...at(index), '--i': i } as CSSProperties}>
                    <Disc player={cell} />
                  </span>
                )
              );
            })}
          </div>
        )}
        <TinLid />
      </div>

      <div
        ref={columns}
        role="group"
        aria-label={label}
        className={cn('sz-tin__columns', playable && 'sz-tin__columns--open')}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={leave}
        onPointerLeave={leave}
      >
        {Array.from({ length: COLS }, (_, col) => {
          const free = landingRow(state.board, col) + 1;
          return (
            <button
              key={col}
              ref={(node) => {
                columnRefs.current[col] = node;
              }}
              type="button"
              tabIndex={cursor === col ? 0 : -1}
              aria-disabled={!playable || free === 0}
              aria-label={`العمود ${col + 1}${free === 0 ? '، ممتلئ' : `، ${free} خانات فارغة`}`}
              onClick={(event) => event.timeStamp - released.current > CLICK_MS && drop(col)}
              onFocus={(event) => {
                setCursor(col);
                if (event.currentTarget.matches(':focus-visible')) setAim(col);
              }}
              onBlur={() => setAim(null)}
            >
              <span aria-hidden="true">{col + 1}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
