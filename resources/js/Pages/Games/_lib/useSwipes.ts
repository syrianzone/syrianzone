import { useEffect, useRef, type PointerEvent } from 'react';
import type { Direction } from './engine2048';

/** By the place of the key, so WASD work on an Arabic keyboard as well. */
const KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
};

/** How far a finger goes before it is a swipe. */
const SWIPE_PX = 22;

interface Swipes {
  onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
}

/** The four directions, from the arrows, from WASD, and from a swipe anywhere on the element that takes the handlers. */
export function useSwipes(request: (dir: Direction) => void): Swipes {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // Alt and an arrow is the browser's way back.
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable], [role="dialog"], [role="alertdialog"]')) return;
      const dir = KEYS[event.code];
      if (!dir) return;
      event.preventDefault();
      // A key held down is one move.
      if (!event.repeat) request(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request]);

  // The move is made as soon as the finger has gone far enough, not when it lets go.
  const from = useRef<{ id: number; x: number; y: number } | null>(null);
  const stop = (): void => {
    from.current = null;
  };
  return {
    onPointerDown: (event) => {
      if (!event.isPrimary || event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
      from.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: (event) => {
      if (from.current?.id !== event.pointerId) return;
      const x = event.clientX - from.current.x;
      const y = event.clientY - from.current.y;
      if (Math.max(Math.abs(x), Math.abs(y)) < SWIPE_PX) return;
      stop();
      request(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up');
    },
    onPointerUp: stop,
    onPointerCancel: stop,
  };
}
