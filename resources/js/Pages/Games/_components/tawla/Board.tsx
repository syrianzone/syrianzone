import React, { useRef, useState } from 'react';
import { cn } from '@/Lib/utils';
import type { Advice } from '../../_lib/tawla/advice';
import { BAR, OFF, across, other, walksFrom, type Board as Points, type Move, type Side, type Walk } from '../../_lib/tawla/board';
import { callOf } from '../../_lib/tawla/dice';
import type { Match } from '../../_lib/tawla/match';
import { heights, type Piece } from '../../_lib/tawla/pieces';
import { Arrows } from './Arrows';
import { BoardArt, Checker } from './art';
import { Dice, Toss } from './Dice';
import { isBelow, leftOf, placeOf, pointFor } from './geometry';
import { useDrag, type Drag } from './useDrag';

const style = (vars: Record<string, number>): React.CSSProperties => Object.fromEntries(Object.entries(vars).map(([name, value]) => [`--${name}`, value])) as React.CSSProperties;

interface PieceProps {
  piece: Piece;
  high: number;
  count: number;
  /** The checker that would leave its point next, when it may. */
  free: boolean;
  held: boolean;
  latest: boolean;
  drag: Drag | null;
}

const Standing = React.memo(function Standing({ piece, high, count, free, held, latest, drag }: PieceProps): React.ReactElement {
  const { x, y } = placeOf(piece.side, piece.point, high, count);
  const top = high === count - 1;
  return (
    <span
      className={cn('sz-tawla__piece', piece.side === 1 && 'sz-tawla__piece--far', piece.point === OFF && 'sz-tawla__piece--off', free && 'sz-tawla__piece--free', held && 'sz-tawla__piece--held', drag && 'sz-tawla__piece--dragged')}
      style={{ ...style({ x, y, z: latest ? 60 : high + 1 }), ...(drag && { '--dx': `${drag.x}px`, '--dy': `${drag.y}px` }) }}
    >
      <Checker side={piece.side} />
      {top && count > 5 && piece.point !== OFF && <b>{count}</b>}
    </span>
  );
});

/** What stands on a point, for whoever does not see it. */
function describe(board: Points, point: number, names: readonly [string, string]): string {
  const mine = board.at[0][point];
  const theirs = board.at[1][across(point)];
  if (mine > 0 && theirs > 0) return board.held[0].includes(point) ? `${names[1]} ${theirs}، وتحتها محبوس ${names[0]}` : `${names[0]} ${mine}، وتحتها محبوس ${names[1]}`;
  if (mine > 0) return `${names[0]} ${mine}`;
  return theirs > 0 ? `${names[1]} ${theirs}` : 'فاضية';
}

/** Who is off the board, and who waits to come in, for whoever does not see it. */
const describeOff = ({ at }: Points, names: readonly [string, string]): string =>
  names.map((name, side) => `${name}: ${at[side][OFF]} لبرّا${at[side][BAR] > 0 ? ` و${at[side][BAR]} مضروب` : ''}.`).join(' ');

interface BoardProps {
  match: Match;
  names: readonly [string, string];
  /** Whose numbers the points carry: the player's always, or with a friend whoever's turn it is. */
  reader: Side;
  settled: boolean;
  /** What may be played now; none while the computer plays. */
  moves: readonly Move[];
  advice: Advice | null;
  onPlay: (moves: readonly Move[]) => void;
}

const POINTS = Array.from({ length: 24 }, (_, i) => i + 1);

/** The open box: everything on it moves by a tap, by dragging, or from the keyboard. */
export function Board({ match, names, reader, settled, moves, advice, onPlay }: BoardProps): React.ReactElement {
  const { board, pieces, turn, left, dice, toss, phase } = match;
  const [picked, setPicked] = useState<{ point: number; at: number } | null>(null);
  const root = useRef<HTMLDivElement>(null);

  const sources = new Set(moves.map(({ from }) => from));
  const only = sources.size === 1 ? [...sources][0] : null;
  /** The point whose checker is in the hand. Nothing is, once anything has moved. */
  const chosen = picked?.at === match.now && sources.has(picked.point) ? picked.point : only;
  const walksOf = (point: number): Walk[] => (sources.has(point) ? walksFrom(board, turn, left, point) : []);
  const walks = chosen === null ? [] : walksOf(chosen);
  const pick = (point: number): void => setPicked({ point, at: match.now });

  const { drag, handlers, wasDragged } = useDrag({
    root,
    mayLift: (point) => sources.has(point),
    onLift: pick,
    onDrop: (point, to) => {
      const walk = walksOf(point).find((one) => one.to === to);
      if (walk) onPlay(walk.moves);
    },
  });

  const tap = (point: number): void => {
    if (wasDragged()) return;
    const there = walks.find((walk) => walk.to === point);
    if (there) return onPlay(there.moves);
    if (!sources.has(point)) return setPicked(null);
    const mine = walksOf(point);
    // One way to go is gone at once; a second tap on the same checker plays the larger die.
    if (mine.length === 1) return onPlay(mine[0].moves);
    if (picked?.at !== match.now || picked.point !== point) return pick(point);
    const steps = moves.filter(({ from }) => from === point);
    onPlay([steps.reduce((far, step) => (step.die > far.die ? step : far))]);
  };

  /** A point of the drawing, as the reader counts it. */
  const own = (shown: number): number => pointFor(reader, shown);
  const high = heights(pieces);
  const counts = new Map<string, number>();
  const stackOf = ({ side, point }: Piece): string => (point === OFF || point === BAR ? `${side}${point}` : `p${pointFor(side, point)}`);
  for (const piece of pieces) counts.set(stackOf(piece), (counts.get(stackOf(piece)) ?? 0) + 1);

  const spot = (point: number, name: string, className: string, vars: Record<string, number>): React.ReactElement => {
    const source = sources.has(point);
    const target = walks.some((walk) => walk.to === point);
    return (
      <button
        key={`${name}${point}`}
        type="button"
        data-point={point}
        disabled={!source && !target}
        aria-label={target ? `إلى ${name}` : source ? `من ${name}` : name}
        aria-pressed={source && chosen === point ? true : undefined}
        className={cn('sz-tawla__spot', className, target && 'sz-tawla__spot--target')}
        style={style(vars)}
        onClick={() => tap(point)}
        {...handlers}
      />
    );
  };

  return (
    <div
      ref={root}
      className="sz-tawla__board"
      dir="ltr"
      role="group"
      aria-label="لوح الطاولة"
      data-focus-rest=""
      tabIndex={-1}
      onKeyDown={(event) => event.key === 'Escape' && setPicked(null)}
    >
      <BoardArt />
      <p className="sr-only">{describeOff(board, names)}</p>
      <div data-focus-group="points">
        {POINTS.map((shown) =>
          spot(own(shown), `الخانة ${own(shown)}، ${describe(board, shown, names)}`, isBelow(shown) ? 'sz-tawla__spot--below' : 'sz-tawla__spot--above', { x: leftOf(shown) }),
        )}
        {board.at[turn][BAR] > 0 && spot(BAR, 'الحجر المضروب', cn('sz-tawla__spot--bar', turn === 1 && 'sz-tawla__spot--far'), {})}
        {walks.some((walk) => walk.to === OFF) && spot(OFF, 'لبرّا', cn('sz-tawla__spot--off', turn === 1 && 'sz-tawla__spot--far'), {})}
      </div>
      {toss ? <Toss key={match.throws} toss={toss} settled={settled} /> : dice && <Dice key={match.throws} dice={dice} left={left} side={turn} />}
      {dice && settled && phase !== 'over' && (
        <span key={`call${match.throws}`} className={cn('sz-tawla__call', turn === 1 && 'sz-tawla__call--far', advice && 'sz-tawla__call--quiet')} dir="rtl" aria-hidden="true">
          {callOf(dice)}
        </span>
      )}
      <div className="sz-tawla__pieces" aria-hidden="true">
        {pieces.map((piece) => {
          const count = counts.get(stackOf(piece))!;
          const up = high.get(piece.id)!;
          const top = piece.side === turn && up === count - 1;
          return (
            <Standing
              key={piece.id}
              piece={piece}
              high={up}
              count={count}
              free={top && sources.has(piece.point)}
              held={board.held[piece.side].includes(piece.point)}
              latest={piece.since === match.now}
              drag={drag && top && drag.point === piece.point ? drag : null}
            />
          );
        })}
        {walks.map(({ to }) => {
          const foe = other(turn);
          const under = to === OFF ? board.at[turn][OFF] : board.at[turn][to] + (board.kind === 'mahbouseh' ? board.at[foe][across(to)] : 0);
          const { x, y } = placeOf(turn, to, under, under + 1);
          return <span key={to} className={cn('sz-tawla__ghost', to === OFF && 'sz-tawla__ghost--off')} style={style({ x, y })} />;
        })}
      </div>
      {advice && <Arrows advice={advice} side={turn} pieces={pieces} />}
    </div>
  );
}
