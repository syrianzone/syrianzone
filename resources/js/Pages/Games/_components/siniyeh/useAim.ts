import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject } from 'react';
import { playSound } from '../../_lib/gameSounds';
import { SHAPES, SIDE, covered, dropBits, fits, spotsFor, trayBits, type Tray } from '../../_lib/siniyeh/tray';
import type { SiniyehTable } from '../../_lib/siniyeh/useSiniyeh';
import { boxesText } from '../../_lib/siniyeh/words';

// How a piece gets from the shelf to the tray: dragged there, or picked with a tap
// and put down with another, or moved with the arrows and Enter.

/** The way a finger goes before a tap becomes a drag. */
const DRAG_PX = 7;
/** A finger hides what is under it: the piece hangs this far above it. */
const LIFT_PX = 44;
/** The way from the finger to the tray, and back to the shelf. */
const LAND = { duration: 70, easing: 'ease-in', fill: 'forwards' } as const;
const BACK = { duration: 210, easing: 'cubic-bezier(.3,1.3,.5,1)', fill: 'forwards' } as const;
/** How far a piece is pulled to the nearest place it fits, in cells. */
const PULL = 1.05;

export interface Held {
  slot: number;
  dragged: boolean;
  /** Where it would land, by the cell under its corner; null where it does not fit. */
  at: number | null;
}

interface Grid {
  left: number;
  top: number;
  pitch: number;
}

/** Where the cells of the tray in here are on the screen. */
export function gridOf(tray: HTMLElement): Grid {
  const cells = tray.querySelectorAll<HTMLElement>('[data-cell]');
  const first = cells[0].getBoundingClientRect();
  const last = cells[cells.length - 1].getBoundingClientRect();
  return { left: first.left, top: first.top, pitch: (last.left - first.left) / (SIDE - 1) };
}

/** The nearest place this shape fits, for a corner at `row`, `col` (parts of a cell count). */
function nearest(tray: Tray, shape: number, row: number, col: number, within: number): number | null {
  const reach = Math.ceil(within);
  const across = 2 * reach + 1;
  const [good] = Array.from({ length: across ** 2 }, (_, i) => {
    const r = Math.round(row) - reach + Math.floor(i / across);
    const c = Math.round(col) - reach + (i % across);
    return { r, c, far: Math.hypot(r - row, c - col) };
  })
    .filter(({ r, c, far }) => far <= within && r >= 0 && c >= 0 && r < SIDE && c < SIDE && fits(tray, shape, r * SIDE + c))
    .sort((a, b) => a.far - b.far);
  return good ? good.r * SIDE + good.c : null;
}

/** The next place in a direction, the nearest first: every one can be reached, also around what is in the way. */
function towards(places: readonly number[], from: number, [down, right]: readonly [number, number]): number | null {
  const ahead = places.flatMap((at) => {
    const [rows, cols] = [Math.floor(at / SIDE) - Math.floor(from / SIDE), (at % SIDE) - (from % SIDE)];
    const along = rows * down + cols * right;
    return along > 0 ? [{ at, far: along + 3 * Math.abs(rows * right + cols * down) }] : [];
  });
  return ahead.length > 0 ? ahead.sort((a, b) => a.far - b.far)[0].at : null;
}

/** Where a piece would stand, and the lines it would fill, in words. */
function placeText(tray: Tray, shape: number, at: number): string {
  const lines = dropBits(trayBits(tray), spotsFor(trayBits(tray), shape).find((spot) => spot.at === at)!).lines;
  return `صف ${Math.floor(at / SIDE) + 1}، عمود ${(at % SIDE) + 1}${lines > 0 ? `، بيكمّل ${boxesText(lines)}` : ''}`;
}

interface Aim {
  held: Held | null;
  /** For the piece under the finger: it follows without React. */
  ghost: (node: HTMLElement | null) => void;
  /** The width of a cell of the tray, for the piece under the finger. */
  pitch: number;
  /** For whoever plays by ear: where the picked piece is. */
  said: string;
  press: (slot: number) => {
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
    onPointerCancel: (event: PointerEvent<HTMLButtonElement>) => void;
    onClick: (event: MouseEvent<HTMLButtonElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  };
  onTray: (event: MouseEvent<HTMLElement>) => void;
}

const STEPS: Record<string, readonly [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };

export function useAim(table: SiniyehTable, trayRef: RefObject<HTMLElement | null>): Aim {
  const { run, put } = table;
  const [held, setHeld] = useState<Held | null>(null);
  const [pitch, setPitch] = useState(0);
  const [said, setSaid] = useState('');
  const flying = useRef<HTMLElement | null>(null);
  const drag = useRef<{ id: number; slot: number; x: number; y: number; lift: number; grid: Grid | null; tilt: number; lastX: number } | null>(null);
  /** Where the piece under the finger is, for the moment it is first drawn. */
  const place = useRef('');
  const dragged = useRef(false);

  const letGo = useCallback(() => {
    drag.current = null;
    setHeld(null);
    setSaid('');
  }, []);
  // Another tray, or a step back: nothing is in the hand any more.
  useEffect(letGo, [table.match, run?.tray, letGo]);

  const follow = (event: PointerEvent<HTMLButtonElement>): void => {
    const now = drag.current;
    const piece = now && run?.hand[now.slot];
    if (!now || !piece || !now.grid) return;
    const { rows, cols } = SHAPES[piece.shape];
    const { left, top, pitch: cell } = now.grid;
    const x = event.clientX - (cols * cell) / 2;
    const y = now.lift > 0 ? event.clientY - now.lift - rows * cell : event.clientY - (rows * cell) / 2;
    // It hangs from the finger, and swings against the way it is pulled.
    now.tilt = Math.max(-16, Math.min(16, now.tilt * 0.82 - (event.clientX - now.lastX) * 0.5));
    now.lastX = event.clientX;
    place.current = `translate3d(${x}px, ${y}px, 0) rotate(${now.tilt.toFixed(2)}deg)`;
    if (flying.current) flying.current.style.transform = place.current;
    const at = nearest(run.tray, piece.shape, (y - top) / cell, (x - left) / cell, PULL);
    setHeld((last) => (last?.dragged && last.slot === now.slot && last.at === at ? last : { slot: now.slot, dragged: true, at }));
  };

  /** Picked with a tap or a key: the first look is at the middle of the tray. */
  const pick = (slot: number): void => {
    const piece = run?.hand[slot];
    if (!run || !piece) return;
    const { rows, cols } = SHAPES[piece.shape];
    const at = nearest(run.tray, piece.shape, (SIDE - rows) / 2, (SIDE - cols) / 2, SIDE);
    playSound('lift');
    setHeld({ slot, dragged: false, at });
    if (at !== null) setSaid(placeText(run.tray, piece.shape, at));
  };

  const press: Aim['press'] = (slot) => ({
    onPointerDown: (event) => {
      if (!event.isPrimary || event.button !== 0 || !run?.hand[slot] || table.phase !== 'playing') return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragged.current = false;
      drag.current = { id: event.pointerId, slot, x: event.clientX, y: event.clientY, lift: event.pointerType === 'mouse' ? 0 : LIFT_PX, grid: null, tilt: 0, lastX: event.clientX };
    },
    onPointerMove: (event) => {
      const now = drag.current;
      if (now?.id !== event.pointerId || !trayRef.current) return;
      if (!now.grid) {
        if (Math.hypot(event.clientX - now.x, event.clientY - now.y) < DRAG_PX) return;
        now.grid = gridOf(trayRef.current);
        dragged.current = true;
        setPitch(now.grid.pitch);
        playSound('lift');
      }
      follow(event);
    },
    onPointerUp: (event) => {
      if (drag.current?.id !== event.pointerId) return;
      const at = held?.dragged ? held.at : null;
      const { grid } = drag.current;
      drag.current = null;
      if (!grid) return;
      const home = event.currentTarget.getBoundingClientRect();
      const to = at !== null ? `translate3d(${grid.left + (at % SIDE) * grid.pitch}px, ${grid.top + Math.floor(at / SIDE) * grid.pitch}px, 0)` : `translate3d(${home.left}px, ${home.top}px, 0) scale(0.5)`;
      if (at === null) playSound('pass');
      const land = (): void => {
        setHeld(null);
        if (at !== null) put(slot, at);
      };
      const flight = flying.current?.animate([{ transform: place.current }, { transform: to }], at !== null ? LAND : BACK);
      if (flight) flight.onfinish = land;
      else land();
    },
    onPointerCancel: (event) => {
      if (drag.current?.id === event.pointerId) letGo();
    },
    onClick: (event) => {
      // The click at the end of a drag is not a tap.
      if (dragged.current) {
        dragged.current = false;
        return;
      }
      if (held?.slot !== slot) return pick(slot);
      // A second Enter puts it down; a second tap lets go of it.
      if (event.detail === 0 && held.at !== null) put(slot, held.at);
      else letGo();
    },
    onKeyDown: (event) => {
      if (event.key === 'Escape' && held) return letGo();
      const step = STEPS[event.key];
      const piece = run?.hand[slot];
      if (!step || !run || !piece || held?.slot !== slot) return;
      event.preventDefault();
      const next = towards(spotsFor(trayBits(run.tray), piece.shape).map((spot) => spot.at), held.at ?? 0, step);
      if (next !== null) {
        setHeld({ slot, dragged: false, at: next });
        setSaid(placeText(run.tray, piece.shape, next));
        return;
      }
      playSound('pass');
    },
  });

  const onTray = (event: MouseEvent<HTMLElement>): void => {
    const piece = held && run?.hand[held.slot];
    if (!held || !run || !piece || !trayRef.current) return;
    const { left, top, pitch: cell } = gridOf(trayRef.current);
    const { rows, cols } = SHAPES[piece.shape];
    const [row, col] = [Math.floor((event.clientY - top) / cell), Math.floor((event.clientX - left) / cell)];
    // The tapped cell is one of the piece's own, the middle one if it can be.
    const at = nearest(run.tray, piece.shape, row - (rows - 1) / 2, col - (cols - 1) / 2, 2.5);
    if (at !== null && covered(piece.shape, at)?.includes(row * SIDE + col)) put(held.slot, at);
    else playSound('pass');
  };

  const ghost = useCallback((node: HTMLElement | null) => {
    flying.current = node;
    if (node) node.style.transform = place.current;
  }, []);

  return { held, ghost, pitch, said, press, onTray };
}
