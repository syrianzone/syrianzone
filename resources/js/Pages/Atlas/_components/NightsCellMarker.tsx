import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { nightsCellBox, nightsPointerCell } from '../_lib/nightsHistory';
import { type fitNightsMap } from '../_lib/nightsMap';
import { type NightsManifest } from '../_lib/nights';

export interface NightsProbe {
  offset: number;
  mask: ReadonlySet<number>;
  onChoose: (offset: number, settled: boolean) => void;
}

const LENS_SIZE = 112;
const LENS_CELLS = 7;

export function NightsCellMarker({ probe, fit, grid, raster, codes }: {
  probe: NightsProbe;
  fit: ReturnType<typeof fitNightsMap>;
  grid: NightsManifest['grid'];
  raster: RefObject<HTMLCanvasElement | null>;
  codes?: Uint8Array;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const lens = useRef<HTMLCanvasElement>(null);
  const frame = useRef<number>(0);
  const drag = useRef<{ pointer: number; offset: number; x: number; y: number } | null>(null);
  const [pointer, setPointer] = useState<{ x: number; y: number }>();
  const cell = nightsCellBox(grid, probe.offset);
  const corner = fit.toViewport(cell.x, cell.y);
  const w = cell.w * fit.scale;
  const h = cell.h * fit.scale;
  const { x, y } = corner;

  useLayoutEffect(() => () => cancelAnimationFrame(frame.current), []);

  useLayoutEffect(() => {
    const canvas = lens.current;
    const source = raster.current;
    const context = canvas?.getContext('2d');
    if (!pointer || !canvas || !context || !source?.width || !source.height) return;
    const step = canvas.width / LENS_CELLS;
    const sx = source.width / grid.cols;
    const sy = source.height / grid.rows;
    const col = probe.offset % grid.cols;
    const row = Math.floor(probe.offset / grid.cols);
    const radius = Math.floor(LENS_CELLS / 2);
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = false;
    context.drawImage(source, (col - radius) * sx, (row - radius) * sy, LENS_CELLS * sx, LENS_CELLS * sy,
      0, 0, canvas.width, canvas.height);
    const style = getComputedStyle(canvas);
    context.strokeStyle = `hsl(${style.getPropertyValue('--nights-land-line')})`;
    context.lineWidth = 1;
    context.beginPath();
    for (let index = 1; index < LENS_CELLS; index += 1) {
      const line = index * step;
      context.moveTo(line, 0);
      context.lineTo(line, canvas.height);
      context.moveTo(0, line);
      context.lineTo(canvas.width, line);
    }
    context.stroke();
    context.strokeStyle = `hsl(${style.getPropertyValue('--nights-bg')})`;
    context.lineWidth = 5;
    context.strokeRect(radius * step, radius * step, step, step);
    context.strokeStyle = `hsl(${style.getPropertyValue('--nights-ink')})`;
    context.lineWidth = 2;
    context.strokeRect(radius * step, radius * step, step, step);
  }, [pointer, raster, probe.offset, grid, codes]);

  function position(clientX: number, clientY: number) {
    const rect = layer.current?.getBoundingClientRect();
    return rect && { x: clientX - rect.x, y: clientY - rect.y, width: rect.width, height: rect.height };
  }

  function update(active: NonNullable<typeof drag.current>, settled: boolean) {
    const point = position(active.x, active.y);
    if (!point) return;
    const offset = nightsPointerCell(grid, fit, point.x, point.y, probe.mask);
    if (offset !== undefined) active.offset = offset;
    setPointer(settled ? undefined : {
      x: Math.max(0, Math.min(point.width - LENS_SIZE, point.x + 22 + LENS_SIZE <= point.width ? point.x + 22 : point.x - LENS_SIZE - 22)),
      y: Math.max(0, Math.min(point.height - LENS_SIZE, point.y - LENS_SIZE - 22)),
    });
    probe.onChoose(active.offset, settled);
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (active?.pointer !== event.pointerId) return;
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    drag.current = null;
    if (event.type === 'pointerup') {
      active.x = event.clientX;
      active.y = event.clientY;
    }
    update(active, true);
  }

  return (
    <div ref={layer} aria-hidden="true" className="absolute inset-0" onClick={(event) => {
      const point = position(event.clientX, event.clientY);
      if (!point) return;
      const offset = nightsPointerCell(grid, fit, point.x, point.y, probe.mask);
      if (offset !== undefined) probe.onChoose(offset, true);
    }}>
      <span className="sz-nights-cell-mark pointer-events-none absolute"
        style={{ insetInlineStart: x, top: y, width: w, height: h }} />
      <div className="absolute size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none active:cursor-grabbing"
        data-nights-cell-handle="" style={{ insetInlineStart: x + w / 2, top: y + h / 2 }}
        onClick={(event) => event.stopPropagation()}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          drag.current = { pointer: event.pointerId, offset: probe.offset, x: event.clientX, y: event.clientY };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const active = drag.current;
          if (active?.pointer !== event.pointerId) return;
          active.x = event.clientX;
          active.y = event.clientY;
          if (frame.current) return;
          frame.current = requestAnimationFrame(() => {
            frame.current = 0;
            update(active, false);
          });
        }}
        onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
      {pointer && (
        <canvas ref={lens} className="pointer-events-none absolute rounded-md border border-nights-ink bg-nights-surface"
          width={LENS_SIZE * 2} height={LENS_SIZE * 2}
          style={{ insetInlineStart: pointer.x, top: pointer.y, width: LENS_SIZE, height: LENS_SIZE }} />
      )}
    </div>
  );
}
