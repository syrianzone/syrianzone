import { useRef, useState, type PointerEvent, type RefObject } from 'react';

/** A checker carried by the finger or the mouse, in pixels from where it stood. */
export interface Drag {
  point: number;
  x: number;
  y: number;
}

/** A finger that moves less than this only taps. */
const SLIP = 7;
/** How far from a point it may be let go, in widths of a point. */
const NEAR = 1.7;

interface DragOptions {
  root: RefObject<HTMLElement | null>;
  mayLift: (point: number) => boolean;
  onLift: (point: number) => void;
  /** Let go over `to`, one of the points that are open to it. */
  onDrop: (point: number, to: number) => void;
}

interface Dragging {
  drag: Drag | null;
  handlers: Pick<React.DOMAttributes<HTMLButtonElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel'>;
  /** Whether the click that comes now is only the end of a drag. */
  wasDragged: () => boolean;
}

const pointOf = (el: HTMLElement): number => Number(el.dataset.point);

/** The open point nearest to where the finger lets go, or null when none is near. */
function nearest(root: HTMLElement, x: number, y: number): number | null {
  let best: { point: number; far: number } | null = null;
  for (const el of root.querySelectorAll<HTMLElement>('.sz-tawla__spot--target')) {
    const box = el.getBoundingClientRect();
    const across = Math.max(box.left - x, 0, x - box.right);
    const along = Math.max(box.top - y, 0, y - box.bottom);
    const far = Math.hypot(across, along) / Math.min(box.width, box.height);
    if (far < NEAR && (!best || far < best.far)) best = { point: pointOf(el), far };
  }
  return best && best.point;
}

/** Carry a checker from its point to another. A tap is left to the button itself. */
export function useDrag({ root, mayLift, onLift, onDrop }: DragOptions): Dragging {
  const [drag, setDrag] = useState<Drag | null>(null);
  const from = useRef<{ point: number; x: number; y: number; lifted: boolean } | null>(null);
  const ended = useRef(-Infinity);

  const end = (event: PointerEvent<HTMLButtonElement>, dropped: boolean): void => {
    const start = from.current;
    from.current = null;
    if (!start?.lifted) return;
    ended.current = event.timeStamp;
    setDrag(null);
    const to = dropped && root.current ? nearest(root.current, event.clientX, event.clientY) : null;
    if (to !== null) onDrop(start.point, to);
  };

  return {
    drag,
    handlers: {
      onPointerDown: (event) => {
        const point = pointOf(event.currentTarget);
        if (event.button !== 0 || !event.isPrimary || !mayLift(point)) return;
        from.current = { point, x: event.clientX, y: event.clientY, lifted: false };
      },
      onPointerMove: (event) => {
        const start = from.current;
        if (!start) return;
        const x = event.clientX - start.x;
        const y = event.clientY - start.y;
        if (!start.lifted) {
          if (Math.hypot(x, y) < SLIP) return;
          start.lifted = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          onLift(start.point);
        }
        setDrag({ point: start.point, x, y });
      },
      onPointerUp: (event) => end(event, true),
      onPointerCancel: (event) => end(event, false),
    },
    wasDragged: () => {
      const just = performance.now() - ended.current < 80;
      ended.current = -Infinity;
      return just;
    },
  };
}
