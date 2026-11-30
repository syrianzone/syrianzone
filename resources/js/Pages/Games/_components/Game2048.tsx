import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Trophy, Undo2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
  SIZE,
  TARGET,
  canMove,
  emptyBoard,
  highestTile,
  move,
  newBoard,
  restore,
  snapshot,
  spawn,
  type AbsorbedTile,
  type BoardSnapshot,
  type Direction,
  type Tile,
} from '../_lib/engine2048';
import { tileStyle } from '../_lib/palette2048';
import { clearSave, readRecord, readSave, recordResult, writeSave } from '../_lib/scores';
import HeaderButton from './HeaderButton';
import HeaderPortal from './HeaderPortal';

type Phase = 'playing' | 'won' | 'lost';

/** One position the player can step back to. */
interface Turn {
  board: Tile[];
  score: number;
}

/** What survives a reload: the board, the score, and whether 2048 is behind us. */
interface SavedRun {
  v: 1;
  tiles: BoardSnapshot;
  score: number;
  keepPlaying: boolean;
}

const KEY_DIRECTIONS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  W: 'up',
  S: 'down',
  A: 'left',
  D: 'right',
};

/**
 * Pointer travel that commits a swipe: a share of the board, so a phone and a
 * desktop need the same proportional flick, with a floor against jitter.
 */
const SWIPE_SHARE = 0.06;
const SWIPE_MIN_PX = 14;

/**
 * How long an eaten tile stays: its slide (--sz-2048-slide) plus the impact
 * squash it shares with the survivor, until the doubled face covers it.
 */
const GHOST_MS = 200;

/**
 * The shortest gap between two moves: the slide length (--sz-2048-slide), so
 * a move always lands before the next one starts. Presses that come sooner
 * are not dropped: the latest one waits and plays when the slide ends.
 */
const MOVE_GAP_MS = 105;

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Ids only need to be unique per page; a module counter keeps them so. */
let lastId = 0;
const nextId = () => ++lastId;

function readSavedRun(): { board: Tile[]; score: number; keepPlaying: boolean } | null {
  const data = readSave('2048') as Partial<SavedRun> | null;
  if (!data || data.v !== 1 || typeof data.score !== 'number' || data.score < 0) return null;
  const board = restore(data.tiles, nextId);
  if (!board || !canMove(board)) return null;
  return { board, score: Math.floor(data.score), keepPlaying: data.keepPlaying === true };
}

export default function Game2048() {
  // Seeded on mount rather than in useState: SSR renders an empty grid and the
  // client fills it, so hydration stays deterministic (a random or saved board
  // on the server would never match the client's).
  const [board, setBoard] = useState<Tile[]>(emptyBoard);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [phase, setPhase] = useState<Phase>('playing');
  // Latched once the player carries on past 2048, so the tile still sitting on
  // the board cannot re-raise the win card on the next move.
  const [keepPlaying, setKeepPlaying] = useState(false);
  // One step back. Cleared after use so undo cannot be chained into a rewind.
  const [previous, setPrevious] = useState<Turn | null>(null);
  // Tiles eaten by a merge, kept for one slide so the eye can follow each one
  // into the tile that absorbed it instead of seeing it blink out.
  const [ghosts, setGhosts] = useState<AbsorbedTile[]>([]);
  // The last score gain, keyed so the "+N" replays even for equal gains.
  const [gain, setGain] = useState<{ value: number; key: number } | null>(null);
  // The best score before this run, so the end card can say "new record".
  const [bestAtStart, setBestAtStart] = useState(0);
  const ghostTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Input pacing (see `request` below): when the last move started, and the
  // one move waiting for its slide to land.
  const lastMoveAt = useRef(0);
  const queued = useRef<{ dir: Direction; timer: ReturnType<typeof setTimeout> } | null>(null);

  useEffect(
    () => () => {
      if (ghostTimer.current) clearTimeout(ghostTimer.current);
    },
    [],
  );

  // Layout effect so a saved board is on screen before the first paint, not
  // flashed in a frame after the empty grid.
  useIsoLayoutEffect(() => {
    const record = readRecord('2048');
    setBest(record);
    setBestAtStart(record);
    const saved = readSavedRun();
    if (saved) {
      setBoard(saved.board);
      setScore(saved.score);
      setKeepPlaying(saved.keepPlaying);
      // A run saved with the win card up comes back with it up: the player
      // still owes the choice between carrying on and starting over.
      setPhase(!saved.keepPlaying && highestTile(saved.board) >= TARGET ? 'won' : 'playing');
    } else {
      setBoard(newBoard(nextId));
    }
  }, []);

  // Persist after every change, and record a new best as soon as it is beaten,
  // so closing the tab mid-run loses neither.
  useEffect(() => {
    if (board.length === 0) return;
    if (phase === 'lost') {
      clearSave('2048');
      return;
    }
    writeSave('2048', { v: 1, tiles: snapshot(board), score, keepPlaying } satisfies SavedRun);
  }, [board, score, keepPlaying, phase]);

  useEffect(() => {
    if (score > 0) setBest(recordResult('2048', score, 'higher').record);
  }, [score]);

  // A move still waiting for the last slide to land belongs to the old
  // position, so a new game or an undo drops it.
  const dropQueued = () => {
    if (queued.current) clearTimeout(queued.current.timer);
    queued.current = null;
  };

  const start = useCallback(() => {
    dropQueued();
    if (ghostTimer.current) clearTimeout(ghostTimer.current);
    setBoard(newBoard(nextId));
    setScore(0);
    setPhase('playing');
    setKeepPlaying(false);
    setPrevious(null);
    setGhosts([]);
    setGain(null);
    setBestAtStart(readRecord('2048'));
  }, []);

  const undo = useCallback(() => {
    if (!previous) return;
    dropQueued();
    if (ghostTimer.current) clearTimeout(ghostTimer.current);
    // Fresh copies without animation flags: stepping back should not replay
    // the spawn and pop of the move being undone.
    setBoard(previous.board.map((t) => ({ ...t, fresh: false, merged: false, moved: false })));
    setScore(previous.score);
    setPrevious(null);
    setGhosts([]);
    setGain(null);
    setPhase('playing');
  }, [previous]);

  // Every transition is derived from the current board in one pass rather than
  // from setState updaters: updaters must stay pure, and the move result feeds
  // several pieces of state at once.
  const play = useCallback(
    (dir: Direction) => {
      if (board.length === 0 || phase !== 'playing') return;

      const result = move(board, dir);
      if (!result.moved) return;

      const next = spawn(result.tiles, nextId);
      setPrevious({ board, score });
      setBoard(next);

      // Replace rather than accumulate: input is paced to the slide, so the
      // last move's eaten tiles have already arrived, and their survivors may
      // be leaving now; a lingering ghost would be left showing in the gap.
      if (ghostTimer.current) clearTimeout(ghostTimer.current);
      setGhosts(result.absorbed);
      if (result.absorbed.length > 0) {
        ghostTimer.current = setTimeout(() => setGhosts([]), GHOST_MS);
      }

      if (result.gained > 0) {
        setScore(score + result.gained);
        setGain({ value: result.gained, key: next[next.length - 1].id });
      }

      if (!keepPlaying && highestTile(next) >= TARGET) setPhase('won');
      else if (!canMove(next)) setPhase('lost');
    },
    [board, keepPlaying, phase, score],
  );

  // The listeners below read the latest `play` through a ref, so they attach
  // once instead of being torn down and re-added on every move.
  const playRef = useRef(play);
  useIsoLayoutEffect(() => {
    playRef.current = play;
  }, [play]);

  // Pace input to the animation. Without this, mashing a key (or a fast
  // swipe series) plays moves faster than tiles can slide, and the board
  // turns into a blur. One move waits in a single slot; a newer press
  // replaces it, so the board always answers the player's latest intent.
  const request = useCallback((dir: Direction) => {
    const wait = lastMoveAt.current + MOVE_GAP_MS - performance.now();
    if (wait <= 0 && !queued.current) {
      lastMoveAt.current = performance.now();
      playRef.current(dir);
      return;
    }
    if (queued.current) {
      queued.current.dir = dir;
      return;
    }
    const timer = setTimeout(() => {
      const next = queued.current;
      queued.current = null;
      if (!next) return;
      lastMoveAt.current = performance.now();
      playRef.current(next.dir);
    }, Math.max(0, wait));
    queued.current = { dir, timer };
  }, []);
  useEffect(
    () => () => {
      if (queued.current) clearTimeout(queued.current.timer);
    },
    [],
  );

  // Keyboard: arrows plus WASD. preventDefault keeps the page from scrolling
  // mid-game, which is what players expect from a board that owns the arrows.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Leave shortcuts (Alt+Arrow is browser back), keys another handler
      // already took, and anything typed into a field or an open dialog.
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (el?.closest?.('[role="dialog"], [role="alertdialog"]')) return;
      const dir = KEY_DIRECTIONS[e.key];
      if (!dir) return;
      e.preventDefault();
      // Holding a key auto-repeats it ~30 times a second; one press is one
      // move, so the repeats are swallowed (still preventDefault-ed, so the
      // page does not scroll either).
      if (e.repeat) return;
      request(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request]);

  // Swipe, with a finger or a mouse. The move fires as soon as the pointer has
  // travelled far enough — not on release — which is what makes a flick feel
  // instant. One gesture is one move. RTL mirrors text, not coordinates, so
  // this is direction-identical in both layouts.
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    // Let the end card's buttons take their own clicks.
    if ((e.target as HTMLElement).closest('button')) return;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const origin = gesture.current;
    if (!origin || origin.id !== e.pointerId) return;
    const dx = e.clientX - origin.x;
    const dy = e.clientY - origin.y;
    const threshold = Math.max(SWIPE_MIN_PX, e.currentTarget.clientWidth * SWIPE_SHARE);
    if (Math.max(Math.abs(dx), Math.abs(dy)) < threshold) return;
    gesture.current = null;
    request(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  };
  const endGesture = () => {
    gesture.current = null;
  };

  const grid = useMemo(() => {
    const rows: (number | null)[][] = Array.from({ length: SIZE }, () => Array<number | null>(SIZE).fill(null));
    for (const t of board) rows[t.row][t.col] = t.value;
    return rows;
  }, [board]);

  const isRecord = score > 0 && score > bestAtStart;

  return (
    <>
      <HeaderPortal>
        {/* Labels fold away on phones so the header stays one row; the
            accessible name stays, through the visually hidden text. */}
        <HeaderButton icon={Undo2} onClick={undo} disabled={!previous} title="التراجع عن آخر حركة">
          <span className="max-sm:sr-only">تراجع</span>
        </HeaderButton>
        <HeaderButton icon={RotateCcw} onClick={start} title="لعبة جديدة">
          <span className="max-sm:sr-only">لعبة جديدة</span>
        </HeaderButton>
      </HeaderPortal>

      <div className="sz-2048-stage">
        <div className="sz-2048-column">
          <div className="mb-3 flex h-16 items-stretch gap-2">
            <Stat label="النقاط" value={score} tone="primary" gain={gain} />
            <Stat label="أفضل نتيجة" value={best} />
          </div>

          <div
            dir="ltr"
            role="region"
            aria-label="لوحة 2048"
            className="sz-2048-board"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endGesture}
            onPointerCancel={endGesture}
            onLostPointerCapture={endGesture}
          >
            {SLOTS}

            {/* Tiles a merge ate, still sliding into their survivor. Rendered
                before the live tiles so the survivor covers them. */}
            {ghosts.map((g) => (
              <div
                key={`ghost-${g.id}`}
                aria-hidden="true"
                className="sz-2048-cell sz-2048-ghost"
                style={{ '--x': g.col, '--y': g.row, '--tx': g.targetCol, '--ty': g.targetRow } as React.CSSProperties}
              >
                <div className="sz-2048-face" style={tileStyle(g.value)}>
                  {g.value}
                </div>
              </div>
            ))}

            {/* Keyed by tile id: a slide is a transform change on the same DOM
                node, which .sz-2048-tile transitions. The faces are keyed on the
                merge count, so a tile that merges twice in a row remounts them
                and the pop replays. A merged tile travels showing the value it
                had, and the doubled face pops in on top when it lands. */}
            {board.map((t) => (
              <div
                key={t.id}
                aria-hidden="true"
                className={`sz-2048-cell sz-2048-tile ${t.merged ? 'sz-2048-lift' : ''}`}
                style={{ '--x': t.col, '--y': t.row } as React.CSSProperties}
              >
                {t.merged && (
                  <div key={`${t.id}-${t.merges}-was`} className="sz-2048-face sz-2048-was" style={tileStyle(t.value / 2)}>
                    {t.value / 2}
                  </div>
                )}
                <div
                  key={`${t.id}-${t.merges}`}
                  className={`sz-2048-face ${t.fresh ? 'sz-2048-appear' : t.merged ? 'sz-2048-pop' : ''}`}
                  style={tileStyle(t.value)}
                >
                  {t.value}
                </div>
              </div>
            ))}

            {/* Tiles sit in DOM order of creation, not of the grid, so screen
                readers get the board as a 4×4 table instead. */}
            <div className="sr-only">
              <table>
                <caption>اللوحة، صفاً صفاً من الأعلى</caption>
                <tbody>
                  {grid.map((row, r) => (
                    <tr key={r}>
                      {row.map((value, c) => (
                        <td key={c}>{value ?? 'فارغ'}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {phase !== 'playing' && (
              <Overlay
                phase={phase}
                score={score}
                isRecord={isRecord}
                canUndo={previous !== null}
                onUndo={undo}
                onRestart={start}
                onContinue={() => {
                  setKeepPlaying(true);
                  setPhase('playing');
                }}
              />
            )}
          </div>

          <p className="mt-3 text-center text-xs text-muted-foreground">
            <span className="[@media(pointer:coarse)]:hidden">الأسهم أو WASD أو اسحب على اللوحة</span>
            <span className="hidden [@media(pointer:coarse)]:inline">اسحب بإصبعك على اللوحة</span>
          </p>
        </div>
      </div>
    </>
  );
}

/** The sixteen empty slots never change, so they are built once. */
const SLOTS = Array.from({ length: SIZE * SIZE }, (_, i) => (
  <div
    key={`slot-${i}`}
    aria-hidden="true"
    className="sz-2048-cell sz-2048-slot"
    style={{ '--x': i % SIZE, '--y': Math.floor(i / SIZE) } as React.CSSProperties}
  />
));

function Overlay({
  phase,
  score,
  isRecord,
  canUndo,
  onUndo,
  onRestart,
  onContinue,
}: {
  phase: Exclude<Phase, 'playing'>;
  score: number;
  isRecord: boolean;
  canUndo: boolean;
  onUndo: () => void;
  onRestart: () => void;
  onContinue: () => void;
}) {
  // Move focus to the main action so Enter answers the card; the arrows
  // keep driving the board either way.
  const primary = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    primary.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      dir="rtl"
      role="status"
      aria-live="polite"
      className="sz-2048-overlay absolute inset-0 z-10 flex cursor-default flex-col items-center justify-center gap-3 rounded-[inherit] bg-background/85 p-4 text-center backdrop-blur-sm"
    >
      {phase === 'won' ? (
        <>
          <Trophy className="h-10 w-10 text-sz-node" aria-hidden="true" />
          <p className="text-2xl font-black text-foreground">وصلت إلى {TARGET}!</p>
        </>
      ) : (
        <p className="text-2xl font-black text-foreground">لا توجد حركات</p>
      )}
      <p className="text-sm text-muted-foreground">
        نقاطك: <span dir="ltr" className="font-bold tabular-nums text-foreground">{score}</span>
        {isRecord && <span className="ms-2 font-bold text-primary">رقم قياسي جديد</span>}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {phase === 'won' ? (
          <>
            <Button ref={primary} onClick={onContinue}>
              متابعة اللعب
            </Button>
            <Button variant="outline" onClick={onRestart}>
              لعبة جديدة
            </Button>
          </>
        ) : (
          <>
            <Button ref={primary} onClick={onRestart}>
              حاول مجدداً
            </Button>
            {canUndo && (
              <Button variant="outline" onClick={onUndo}>
                تراجع
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  gain,
}: {
  label: string;
  value: number;
  tone?: 'primary';
  gain?: { value: number; key: number } | null;
}) {
  return (
    <div className="relative flex min-w-0 flex-1 flex-col items-center justify-center rounded-2xl border border-border/60 bg-card/60">
      <span className="text-[11px] font-bold text-muted-foreground">{label}</span>
      <span
        dir="ltr"
        className={`text-2xl font-black leading-tight tabular-nums ${tone === 'primary' ? 'text-primary' : 'text-foreground'}`}
      >
        {value}
      </span>
      {gain && (
        <span
          key={gain.key}
          dir="ltr"
          aria-hidden="true"
          className="sz-2048-gain text-center text-base font-black tabular-nums text-primary"
        >
          +{gain.value}
        </span>
      )}
    </div>
  );
}

export function Game2048Rules() {
  return (
    <ul className="list-disc space-y-1 ps-5">
      <li>حرّك المربعات بالأسهم أو بمفاتيح WASD، أو اسحب على اللوحة بإصبعك أو بالفأرة.</li>
      <li>المربّعان المتشابهان يندمجان عند تحريكهما نحو بعضهما، وتُجمع قيمتهما في مربّع واحد.</li>
      <li>الهدف بلوغ المربّع 2048، ويمكنك متابعة اللعب بعده إن أردت.</li>
      <li>تنتهي الجولة عندما تمتلئ الشبكة دون أي اندماج ممكن، ويمكنك التراجع عن آخر حركة.</li>
      <li>تُحفظ الجولة الجارية وأفضل نتيجة على جهازك، فتكمل من حيث توقفت.</li>
    </ul>
  );
}
