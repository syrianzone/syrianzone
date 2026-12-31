import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

const MIN = 1;
const MAX = 5;
const STEP = 1.4;

/** Where to look on the first step in, as fractions of the drawing. */
type Focus = () => { x: number; y: number };

const spanOf = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

/**
 * Zoom for the drawing inside a scrolling frame: buttons, Ctrl + wheel (also a
 * trackpad pinch) and two fingers. The point under the pointer stays where it
 * is, which needs the new layout at once, so the frame is written directly.
 */
export function useWheelZoom(stageRef: RefObject<HTMLDivElement | null>, focus: Focus) {
  const [zoom, setZoom] = useState(MIN);
  const current = useRef(MIN);
  const focusRef = useRef(focus);
  useEffect(() => { focusRef.current = focus; });

  const zoomTo = useCallback((wanted: number, clientX?: number, clientY?: number) => {
    const stage = stageRef.current;
    const drawing = stage?.querySelector('svg');
    const next = Math.min(MAX, Math.max(MIN, Math.round(wanted * 100) / 100));
    if (!stage || !drawing || next === current.current) return;
    const before = drawing.getBoundingClientRect();
    const frame = stage.getBoundingClientRect();
    const toChosenDay = clientX === undefined && current.current === MIN;
    let x = clientX ?? frame.left + frame.width / 2;
    let y = clientY ?? frame.top + frame.height / 2;
    const target = toChosenDay
      ? focusRef.current()
      : { x: (x - before.left) / before.width, y: (y - before.top) / before.height };

    current.current = next;
    stage.style.setProperty('--yw-zoom', String(next));
    stage.dataset.zoomed = String(next > MIN);

    const after = drawing.getBoundingClientRect();
    if (toChosenDay) {
      const resized = stage.getBoundingClientRect();
      x = resized.left + resized.width / 2;
      y = resized.top + resized.height / 2;
    }
    stage.scrollBy(after.left + target.x * after.width - x, after.top + target.y * after.height - y);
    setZoom(next);
  }, [stageRef]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    let pinch: { span: number; zoom: number } | null = null;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(current.current * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) / 200), e.clientX, e.clientY);
    };
    const onTouchStart = (e: TouchEvent) => {
      pinch = e.touches.length === 2 ? { span: spanOf(e.touches), zoom: current.current } : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      zoomTo((pinch.zoom * spanOf(e.touches)) / pinch.span, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    };
    const onTouchEnd = () => { pinch = null; };
    // React's own wheel and touchmove listeners are passive: they cannot stop the page zooming.
    stage.addEventListener('wheel', onWheel, { passive: false });
    stage.addEventListener('touchstart', onTouchStart, { passive: true });
    stage.addEventListener('touchmove', onTouchMove, { passive: false });
    stage.addEventListener('touchend', onTouchEnd);
    return () => {
      stage.removeEventListener('wheel', onWheel);
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('touchend', onTouchEnd);
    };
  }, [stageRef, zoomTo]);

  return {
    zoom,
    canZoomIn: zoom < MAX,
    canZoomOut: zoom > MIN,
    zoomIn: useCallback(() => zoomTo(current.current * STEP), [zoomTo]),
    zoomOut: useCallback(() => zoomTo(current.current / STEP), [zoomTo]),
    reset: useCallback(() => zoomTo(MIN), [zoomTo]),
  };
}

export type WheelZoom = ReturnType<typeof useWheelZoom>;
