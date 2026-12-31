import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/Components/ui/dialog';
import { cn } from '@/Lib/utils';
import {
  COLOUR_NAME,
  FILES,
  INITIAL_FEN,
  PIECE_NAME,
  PROMOTION_PIECES,
  isPromotion,
  kingSquare,
  movesFrom,
  other,
  type Colour,
  type PromotionPiece,
} from '../../_lib/chess';
import { useChessAppearance } from '../../_lib/chessAppearance';
import { capturedStands, slidesOf } from '../../_lib/chessSlides';
import { useGameWorld } from '../gameWorld';
import Annotations, { toggleMark, type Mark } from './Annotations';
import ChessPiece from './ChessPiece';

interface Props {
  /** The position to draw. */
  fen: string;
  /** The side drawn at the bottom. */
  orientation: Colour;
  /** The side the viewer may move now, or null to only show the board. */
  movable: Colour | null;
  /** Called with a legal move in UCI (`e2e4`, `e7e8q`). */
  onMove: (uci: string) => void;
  /** The move that led here: its squares are highlighted. */
  lastMove?: Move | null;
  /** The last move slides in from its start square, unless the reader dragged it there. */
  animateLastMove?: boolean;
  label: string;
  className?: string;
}

interface Drag {
  from: Square;
  pointerId: number;
  startX: number;
  startY: number;
  /** Pointer position inside the board, once it moved far enough to count as a drag. */
  x: number | null;
  y: number | null;
  /** The square was already selected when this press began (a tap then deselects it). */
  wasSelected: boolean;
}

const DRAG_THRESHOLD_PX = 5;

/** How long the pieces of a new game take to stand up. */
const SETTING_MS = 1_100;

/** The squares in drawing order: top-left to bottom-right, for the side at the bottom. */
function squaresFor(orientation: Colour): Square[] {
  const ranks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === 'w' ? [...FILES] : [...FILES].reverse();
  return ranks.flatMap((rank) => files.map((file) => `${file}${rank}` as Square));
}

function isDark(square: Square): boolean {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  return (file + rank) % 2 === 0;
}

/**
 * The chess board, shared by the local and the online game. It is a
 * left-to-right island inside the RTL page: files run a–h from the left for
 * white, and the whole board turns for black.
 *
 * A move is two taps (the piece, then its square) or one drag; legal squares
 * are marked once a piece is picked up. Keyboard: the arrows move between
 * squares and Enter or Space picks up and drops. A promotion asks for its
 * piece in a dialog.
 */
export default function ChessBoard({
  fen,
  orientation,
  movable,
  onMove,
  lastMove,
  animateLastMove = false,
  label,
  className,
}: Props) {
  const [appearance] = useChessAppearance();
  const world = useGameWorld();

  const chess = useMemo(() => new Chess(fen), [fen]);
  const [selected, setSelected] = useState<Square | null>(null);
  const [focus, setFocus] = useState<Square>(orientation === 'w' ? 'e2' : 'e7');
  const [marks, setMarks] = useState<Mark[]>([]);
  const [drawing, setDrawing] = useState<(Mark & { pointerId: number }) | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [promotion, setPromotion] = useState<{ from: Square; to: Square } | null>(null);
  /** The move the reader has just dragged into place: it is already there. */
  const [dropped, setDropped] = useState<string | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const squareRefs = useRef(new Map<Square, HTMLButtonElement>());

  const [setting, setSetting] = useState(fen === INITIAL_FEN);
  useEffect(() => {
    const timer = window.setTimeout(() => setSetting(false), SETTING_MS);
    return () => window.clearTimeout(timer);
  }, []);

  // Annotations are private to the displayed position, even during review.
  useEffect(() => {
    setMarks([]);
    setDrawing(null);
  }, [fen]);

  // A new position (or losing the turn) drops whatever was picked up.
  useEffect(() => {
    setSelected(null);
    setDrag(null);
    setPromotion(null);
  }, [fen, movable]);

  const squares = useMemo(() => squaresFor(orientation), [orientation]);
  const moving = animateLastMove && lastMove && dropped !== `${lastMove.from}${lastMove.to}` ? lastMove : null;
  const slides = moving ? slidesOf(moving, orientation) : null;
  const targets = useMemo(() => {
    const map = new Map<Square, boolean>();
    if (!selected || !movable) return map;
    for (const move of movesFrom(chess, selected)) map.set(move.to, Boolean(move.captured));
    return map;
  }, [chess, movable, selected]);
  const checked = chess.inCheck() ? kingSquare(chess, chess.turn()) : null;
  const mated = checked !== null && chess.isCheckmate();

  const own = (square: Square) => {
    const piece = chess.get(square);
    return Boolean(movable && piece && piece.color === movable && chess.turn() === movable);
  };

  const play = (from: Square, to: Square, byHand = false) => {
    setSelected(null);
    setDropped(byHand ? `${from}${to}` : null);
    if (isPromotion(chess, from, to)) {
      setPromotion({ from, to });
      return;
    }
    onMove(`${from}${to}`);
  };

  /** A tap, a click or Enter on `square`. */
  const activate = (square: Square) => {
    setMarks([]);
    if (selected && targets.has(square)) {
      play(selected, square);
    } else if (own(square) && selected !== square) {
      setSelected(square);
    } else {
      setSelected(null);
    }
  };

  const squareAt = (clientX: number, clientY: number): Square | null => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const col = Math.floor(((clientX - rect.left) / rect.width) * 8);
    const row = Math.floor(((clientY - rect.top) / rect.height) * 8);
    if (col < 0 || col > 7 || row < 0 || row > 7) return null;
    return squares[row * 8 + col] ?? null;
  };

  const onPointerDown = (event: React.PointerEvent, square: Square) => {
    if (event.button === 2 && event.pointerType === 'mouse') {
      event.preventDefault();
      boardRef.current?.setPointerCapture(event.pointerId);
      setDrawing({ pointerId: event.pointerId, from: square, to: square });
      return;
    }
    if (event.button !== 0) return;
    setMarks([]);
    if (!movable) return;
    setFocus(square);
    if (selected && targets.has(square)) {
      play(selected, square);
      return;
    }
    if (!own(square)) {
      setSelected(null);
      return;
    }
    const wasSelected = selected === square;
    setSelected(square);
    boardRef.current?.setPointerCapture(event.pointerId);
    setDrag({ from: square, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, x: null, y: null, wasSelected });
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (drawing?.pointerId === event.pointerId) {
      const to = squareAt(event.clientX, event.clientY);
      if (to && drawing.to !== to) setDrawing({ ...drawing, to });
      return;
    }
    if (!drag || event.pointerId !== drag.pointerId) return;
    const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
    if (drag.x === null && moved < DRAG_THRESHOLD_PX) return;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDrag({ ...drag, x: event.clientX - rect.left, y: event.clientY - rect.top });
  };

  const onPointerUp = (event: React.PointerEvent) => {
    if (drawing?.pointerId === event.pointerId) {
      const to = squareAt(event.clientX, event.clientY);
      if (to) setMarks((current) => toggleMark(current, { from: drawing.from, to }));
      setDrawing(null);
      return;
    }
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dragged = drag.x !== null;
    setDrag(null);
    if (!dragged) {
      // A tap on the piece that was already picked up puts it down.
      if (drag.wasSelected) setSelected(null);
      return;
    }
    const to = squareAt(event.clientX, event.clientY);
    if (to && to !== drag.from && targets.has(to)) play(drag.from, to, true);
  };

  const onKeyDown = (event: React.KeyboardEvent, square: Square) => {
    if (event.key === 'Escape') {
      setDrawing(null);
      setMarks([]);
      setSelected(null);
      return;
    }
    const index = squares.indexOf(square);
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
    if (!(event.key in step)) return;
    event.preventDefault();
    const col = index % 8;
    if ((event.key === 'ArrowLeft' && col === 0) || (event.key === 'ArrowRight' && col === 7)) return;
    const next = squares[index + step[event.key]];
    if (!next) return;
    setFocus(next);
    squareRefs.current.get(next)?.focus();
  };

  const describe = (square: Square): string => {
    const piece = chess.get(square);
    let text = piece ? `${square}، ${PIECE_NAME[piece.type]} ${piece.color === 'w' ? 'أبيض' : 'أسود'}` : `${square}، فارغة`;
    if (selected === square) text += '، محدّدة';
    if (targets.has(square)) text += targets.get(square) ? '، يمكن الأكل هنا' : '، نقلة ممكنة';
    return text;
  };

  const dragging = drag?.x !== null && drag?.x !== undefined ? drag : null;
  const draggedPiece = dragging ? chess.get(dragging.from) : null;

  return (
    <div className={cn('w-full', className)} dir="ltr">
      <div
        data-chess-board={appearance.board}
        ref={boardRef}
        role="group"
        aria-label={label}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onContextMenu={(event) => event.preventDefault()}
        onLostPointerCapture={() => { setDrag(null); setDrawing(null); }}
        className={cn(
          'sz-chess-board relative grid aspect-square w-full select-none grid-cols-8 overflow-hidden rounded-sm',
          movable && 'touch-none',
          drag && 'sz-dragging',
        )}
      >
        {squares.map((square, index) => {
          const piece = chess.get(square);
          const target = targets.get(square);
          const isFocus = focus === square;
          const slide = slides?.get(square);
          return (
            <button
              key={square}
              ref={(node) => {
                if (node) squareRefs.current.set(square, node);
                else squareRefs.current.delete(square);
              }}
              type="button"
              tabIndex={isFocus ? 0 : -1}
              aria-label={describe(square)}
              aria-pressed={selected === square}
              onPointerDown={(event) => onPointerDown(event, square)}
              onClick={(event) => {
                // Pointer presses are handled on pointerdown; this is the keyboard.
                if (event.detail === 0) activate(square);
              }}
              onKeyDown={(event) => onKeyDown(event, square)}
              onFocus={() => setFocus(square)}
              className={cn(
                'sz-chess-sq relative aspect-square focus-visible:z-10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-ring',
                isDark(square) ? 'sz-chess-sq--dark' : 'sz-chess-sq--light',
                lastMove && (lastMove.from === square || lastMove.to === square) && 'sz-chess-sq--last',
                selected === square && 'sz-chess-sq--selected',
                checked === square && 'sz-chess-sq--check',
                slide && 'z-[5]',
                target !== undefined ? 'cursor-pointer' : own(square) ? 'cursor-grab' : 'cursor-default',
              )}
            >
              {moving?.captured && moving.to === square && capturedStands(moving) && (
                <span key={`gone-${fen}`} className="sz-chess-man sz-chess-gone">
                  <ChessPiece set={appearance.pieces} type={moving.captured} colour={other(moving.color)} />
                </span>
              )}
              {piece && (
                <span
                  // Re-keyed per move, so the slide plays once for each.
                  key={slide ? `slide-${fen}` : 'still'}
                  className={cn(
                    'sz-chess-man',
                    setting && 'sz-chess-setting',
                    slide && 'sz-chess-slide',
                    dragging?.from === square && 'opacity-30',
                  )}
                  style={
                    {
                      ...(setting && { '--i': Math.min(index % 8, 7 - (index % 8)) + (index >> 3 === 0 || index >> 3 === 7 ? 0 : 3) }),
                      ...(slide && { '--sz-chess-slide-x': slide.x, '--sz-chess-slide-y': slide.y }),
                    } as React.CSSProperties
                  }
                >
                  <ChessPiece
                    set={appearance.pieces}
                    type={piece.type}
                    colour={piece.color}
                    className={mated && checked === square ? 'sz-chess-fallen' : undefined}
                  />
                </span>
              )}
              {target !== undefined && (
                <span
                  aria-hidden
                  className={cn('pointer-events-none absolute', target ? 'sz-chess-capture inset-0' : 'sz-chess-dot inset-[36%] rounded-full')}
                />
              )}
            </button>
          );
        })}

        <Annotations squares={squares} marks={drawing ? toggleMark(marks, drawing) : marks} />
        {dragging && draggedPiece && dragging.x !== null && dragging.y !== null && (
          <span
            aria-hidden
            className="pointer-events-none absolute z-20 block h-[12.5%] w-[12.5%] -translate-x-1/2 -translate-y-1/2 scale-110"
            style={{ left: dragging.x, top: dragging.y }}
          >
            <ChessPiece set={appearance.pieces} type={draggedPiece.type} colour={draggedPiece.color} className="drop-shadow-md" />
          </span>
        )}
      </div>

      <Dialog open={promotion !== null} onOpenChange={(open) => !open && setPromotion(null)}>
        <DialogContent dir="rtl" className={cn(world, 'text-foreground sm:max-w-sm')}>
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>ترقية البيدق</DialogTitle>
            <DialogDescription className="sr-only">القطعة التي يصبحها البيدق</DialogDescription>
          </DialogHeader>
          <div data-chess-board={appearance.board} className="grid grid-cols-4 gap-2">
            {PROMOTION_PIECES.map((type: PromotionPiece) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  if (!promotion) return;
                  onMove(`${promotion.from}${promotion.to}${type}`);
                  setPromotion(null);
                }}
                className="flex min-h-11 flex-col items-center gap-1 rounded-xl border border-input bg-background p-1 text-xs sm:p-2 font-bold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="sz-chess-sq--light block aspect-square w-full max-w-12 rounded-lg p-1">
                  <ChessPiece set={appearance.pieces} type={type as PieceSymbol} colour={chess.turn()} />
                </span>
                {PIECE_NAME[type]}
              </button>
            ))}
          </div>
          <p className="sr-only">يلعب {COLOUR_NAME[chess.turn()]}.</p>
        </DialogContent>
      </Dialog>
    </div>
  );
}
