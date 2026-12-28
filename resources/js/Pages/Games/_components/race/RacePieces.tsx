import React, { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import type { RaceGameSlug, RaceMove } from '@/Domain/cards/types';
import { cn } from '@/Lib/utils';
import { prefersStill } from '../../_lib/cardFlight';
import { playSound } from '../../_lib/gameSounds';
import { PIECES } from '../../_lib/ludo';
import { raceKey, walksBetween, type Walk } from '../../_lib/raceMotion';
import type { Spot } from '../../_lib/racePlan';
import { isBarsis, type RaceState } from '../../_lib/raceText';
import { crowdOffset, goalOf, type RaceView } from '../../_lib/raceView';
import RacePiece, { pieceName } from './RacePiece';

/** Steps closer together than this are heard as one. */
const STEP_GAP_MS = 70;
/** A tap this close to a piece that can move, or to where it goes, in pixels, is meant for it. */
const NEAR = 44;

const seatOf = (piece: number): number => Math.floor(piece / PIECES);
const sameSpot = (a: Spot, b: Spot): boolean => Math.hypot(a.x - b.x, a.y - b.y) < 0.001;

interface Placed {
  id: number;
  look: number;
  position: number;
  at: Spot;
  /** Off the middle of a shared square, in piece widths. */
  off: Spot;
  crowded: boolean;
}

function placePieces(state: RaceState, view: RaceView): Placed[] {
  const all = state.pieces.flatMap((row, seat) =>
    row.map((position, k) => ({ id: seat * PIECES + k, look: view.look(seat), position, at: view.spot(seat, k, position) })),
  );
  return all.map((piece) => {
    const sharing = all.filter(({ at }) => sameSpot(at, piece.at));
    return { ...piece, off: crowdOffset(sharing.indexOf(piece), sharing.length), crowded: sharing.length > 1 };
  });
}

const where = (state: RaceState, position: number): string => {
  const goal = goalOf(state);
  if (isBarsis(state)) return position < 0 ? 'خارج اللوح' : position === goal ? 'في المطبخ' : `على الخطوة ${position + 1} من ${goal}`;
  return position < 0 ? 'في البيت' : position === goal ? 'وصلت' : `على الخانة ${position + 1}`;
};

const whereTo = (state: RaceState, to: number): string => {
  if (to === goalOf(state)) return isBarsis(state) ? 'إلى المطبخ' : 'إلى النهاية';
  return isBarsis(state) ? `إلى الخطوة ${to + 1}` : `إلى الخانة ${to + 1}`;
};

/** The sounds of a walk, a step at a time, and what it ends in. */
function soundsOf(walk: Walk, points: Spot[], ending: 'capture' | 'home' | null, home: number): number[] {
  const steps = walk.path.length - 1;
  const every = Math.max(1, Math.ceil(STEP_GAP_MS / (walk.ms / steps)));
  const timers: number[] = [];
  const pan = (step: number): number => points[step].x - 0.5;
  for (let step = every; step < steps || (step === steps && !ending); step += every) {
    timers.push(window.setTimeout(() => playSound('step', { value: step, pan: pan(step) }), walk.delay + (step / steps) * walk.ms));
  }
  if (ending) timers.push(window.setTimeout(() => playSound(ending, { value: home, pan: pan(steps) }), walk.delay + walk.ms));
  return timers;
}

/** Lead a piece along its path; the hop is on what is drawn inside it, so its place stays exact. */
function lead(piece: HTMLElement, walk: Walk, points: Spot[], final: string): Animation[] {
  const steps = points.length - 1;
  const frames = points.map(({ x, y }, i) => ({ translate: i === steps ? final : `${x}px ${y}px`, zIndex: 9000 }));
  const flying = walk.delay > 0;
  const timing = { duration: walk.ms, delay: walk.delay, fill: 'backwards' as const };
  const drawing = piece.firstElementChild;
  const hop = flying
    ? drawing?.animate([{ transform: 'none' }, { transform: 'translateY(-60%) scale(1.5) rotate(200deg)' }, { transform: 'rotate(360deg)' }], { ...timing, easing: 'ease-in-out' })
    : drawing?.animate([{ transform: 'none' }, { transform: 'translateY(-34%) scale(1.06)', easing: 'ease-in' }, { transform: 'none' }], {
        duration: walk.ms / steps,
        iterations: steps,
        easing: 'ease-out',
      });
  return [piece.animate(frames, { ...timing, easing: flying ? 'ease-in-out' : 'linear' }), ...(hop ? [hop] : [])];
}

interface RacePiecesProps {
  game: RaceGameSlug;
  /** What the board showed before, for the pieces on their way. */
  from: RaceState;
  state: RaceState;
  settled: boolean;
  view: RaceView;
  /** What the reader may play now. */
  moves: RaceMove[];
  onMove: (move: RaceMove) => void;
}

/** Every piece of a race board: standing, walking to where the rules put it, or waiting to be tapped. */
export default function RacePieces({ game, from, state, settled, view, moves, onMove }: RacePiecesProps): React.ReactElement {
  const board = useRef<HTMLDivElement>(null);
  /** The piece under the pointer or the keyboard. */
  const [aimed, setAimed] = useState<number | null>(null);
  const key = raceKey(state);
  useEffect(() => setAimed(null), [key]);

  const placed = placePieces(state, view);
  const movable = new Map(moves.map((move) => [move.piece, move]));
  const spotOf = (piece: number, position: number): Spot => view.spot(seatOf(piece), piece % PIECES, position);

  useLayoutEffect(() => {
    const node = board.current;
    if (settled || !node) return;
    const { clientWidth: w, clientHeight: h } = node;
    const captured = (state.last?.captured?.length ?? 0) > 0;
    const walks = walksBetween(from, state);
    const timers = walks
      .filter(({ delay }) => delay === 0)
      .flatMap((walk) => {
        const home = state.pieces[seatOf(walk.piece)].filter((position) => position === goalOf(state)).length;
        const points = walk.path.map((position) => spotOf(walk.piece, position));
        return soundsOf(walk, points, captured ? 'capture' : walk.path.at(-1) === goalOf(state) ? 'home' : null, home);
      });
    const running = prefersStill()
      ? []
      : walks.flatMap((walk) => {
          const element = node.querySelector<HTMLElement>(`[data-piece="${walk.piece}"]`);
          if (!element) return [];
          const points = walk.path.map((position) => spotOf(walk.piece, position)).map(({ x, y }) => ({ x: x * w, y: y * h }));
          return lead(element, walk, points, getComputedStyle(element).translate);
        });
    return () => {
      running.forEach((animation) => animation.cancel());
      timers.forEach((timer) => window.clearTimeout(timer));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for both states; the page fetches them as new objects
  }, [key, settled]);

  const distinct = [...new Map(moves.map((move) => [`${seatOf(move.piece)}:${move.from}`, move])).values()];
  /** Where a tap stands for a move: on its piece, and on the ring it goes to unless another piece goes there too. */
  const placesOf = (move: RaceMove): Spot[] => {
    const shared = distinct.filter(({ piece, to }) => to === move.to && seatOf(piece) === seatOf(move.piece)).length > 1;
    return (shared ? [move.from] : [move.from, move.to]).map((position) => spotOf(move.piece, position));
  };

  /** A finger is wider than a square: a tap beside a piece that can move is a tap on it. */
  const tapNear = (event: React.MouseEvent<HTMLDivElement>): void => {
    if (event.target instanceof Element && event.target.closest('button')) return;
    const box = event.currentTarget.getBoundingClientRect();
    const near = moves
      .map((move) => {
        const far = placesOf(move).map(({ x, y }) => Math.hypot(box.left + x * box.width - event.clientX, box.top + y * box.height - event.clientY));
        return { move, far: Math.min(...far) };
      })
      .toSorted((a, b) => a.far - b.far)[0];
    if (near && near.far <= NEAR) onMove(near.move);
  };

  const shown = aimed === null ? (distinct.length === 1 ? distinct[0] : undefined) : movable.get(aimed);
  const trail = shown ? Array.from({ length: shown.to - Math.max(shown.from, 0) - 1 }, (_, i) => spotOf(shown.piece, Math.max(shown.from, 0) + i + 1)) : [];
  const percent = ({ x, y }: Spot): CSSProperties => ({ left: `${x * 100}%`, top: `${y * 100}%` });
  const hit = !settled && state.last?.captured?.length && state.last.piece != null && state.last.to != null ? spotOf(state.last.piece, state.last.to) : null;

  return (
    <div
      ref={board}
      className="sz-board__pieces"
      role="group"
      aria-label={game === 'barsis' ? 'لوح البرسيس' : 'لوح اللودو'}
      tabIndex={-1}
      data-focus-group="pieces"
      data-focus-rest
      onClick={tapNear}
    >
      {trail.map((spot, i) => (
        <span key={i} className="sz-trail" style={percent(spot)} aria-hidden="true" />
      ))}
      {distinct.map((move) => (
        <span
          key={`${move.piece}:${move.to}`}
          className={cn('sz-landing', shown && shown.to === move.to && 'sz-landing--shown')}
          style={percent(spotOf(move.piece, move.to))}
          aria-hidden="true"
        />
      ))}
      {hit && <span key={key} className="sz-hit" style={{ ...percent(hit), animationDelay: `${walksBetween(from, state)[0]?.ms ?? 0}ms` }} aria-hidden="true" />}
      {placed.map(({ id, look, position, at, off, crowded }) => {
        const move = movable.get(id);
        /** A piece that stands where just one other can go covers its ring: a click on it is that move. */
        const coming = move ? [] : distinct.filter(({ piece, to }) => sameSpot(spotOf(piece, to), at));
        const landing = coming.length === 1 ? coming[0] : undefined;
        const plays = move ?? landing;
        const label = `${game === 'barsis' ? 'حجر' : 'قطعة'} ${pieceName(game, look)} ${(id % PIECES) + 1}، ${where(state, position)}`;
        return (
          <button
            key={id}
            type="button"
            data-piece={id}
            disabled={!plays}
            aria-disabled={landing && true}
            tabIndex={landing && -1}
            aria-label={move ? `${label}: حرّك ${whereTo(state, move.to)}` : label}
            className={cn('sz-piece', move && 'sz-piece--ready', landing && 'sz-piece--landing', crowded && 'sz-piece--crowded', position === goalOf(state) && 'sz-piece--home')}
            style={{
              translate: `calc(${(at.x * 100).toFixed(3)}cqw + ${off.x} * var(--piece)) calc(${(at.y * 100).toFixed(3)}cqh + ${off.y} * var(--piece))`,
              zIndex: Math.round((at.y + off.y * 0.02) * 1000) + (move ? 2000 : 0),
              '--i': id,
            } as CSSProperties}
            onClick={() => plays && onMove(plays)}
            onPointerEnter={(event) => event.pointerType === 'mouse' && plays && setAimed(plays.piece)}
            onPointerLeave={() => setAimed(null)}
            onFocus={(event) => event.currentTarget.matches(':focus-visible') && move && setAimed(id)}
            onBlur={() => setAimed(null)}
          >
            <span className="sz-piece__drawing">
              <RacePiece game={game} look={look} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
