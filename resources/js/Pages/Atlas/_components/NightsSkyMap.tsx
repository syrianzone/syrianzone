import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { parseHslToken } from '@/Lib/theme';
import { ATLAS_MAP, GOVERNORATE_SHAPES, project } from '../_lib/geometry';
import { nightsCopy } from '../_lib/nightsCopy';
import { fitNightsMap, nightsFocusCrop, nightsLocators, NIGHTS_NATIONAL_CROP } from '../_lib/nightsMap';
import { SKY_CLASSES, skyBands, skyCellAt, skyStep, type SkyPlanes } from '../_lib/nightsSky';

const { width, height, outline, sea, governorateLines } = ATLAS_MAP;
const crop = NIGHTS_NATIONAL_CROP;
const PIN_REACH_PX = 14;
const ARROWS: Record<string, readonly [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

export interface SkyPin {
  id: number;
  lat: number;
  lng: number;
}

function paintSky(canvas: HTMLCanvasElement, planes: SkyPlanes) {
  const { bands, cols, rows } = skyBands(planes);
  const style = getComputedStyle(canvas);
  const colors = SKY_CLASSES.map((name) => parseHslToken(style.getPropertyValue(`--nights-${name}`)));
  const layer = document.createElement('canvas');
  layer.width = cols;
  layer.height = rows;
  const pixels = layer.getContext('2d');
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d');
  if (!pixels || !context) throw new Error('Dark-sky renderer unavailable.');
  const image = pixels.createImageData(cols, rows);
  for (let i = 0; i < bands.length; i += 1) {
    const color = colors[bands[i]];
    if (color) image.data.set([color.r, color.g, color.b, 255], i * 4);
  }
  pixels.putImageData(image, 0, 0);
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  context.clip(new Path2D(outline));
  context.imageSmoothingQuality = 'high';
  context.drawImage(layer, 0, 0, width, height);
}

/** The sky classes as contours, with the published places and the chosen spot. */
export function NightsSkyMap({ planes, gov, pins, spot, source, start, onCell, onPin, onError }: {
  planes?: SkyPlanes;
  gov?: string;
  pins: readonly SkyPin[];
  spot?: { offset: number; lat: number; lng: number };
  /** The strongest source of the glow, joined to the spot by a line. */
  source?: { lat: number; lng: number };
  /** The cell the arrow keys start from. */
  start?: number;
  onCell: (offset: number) => void;
  onPin: (id: number) => void;
  onError: () => void;
}) {
  const map = useRef<SVGSVGElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [pane, setPane] = useState<{ width: number; height: number; fontSize: number; measure: (text: string) => number }>();

  useLayoutEffect(() => {
    const element = map.current;
    if (!element) return;
    function measurePane() {
      if (!element) return;
      const { width, height } = element.getBoundingClientRect();
      const fontSize = Math.max(13, parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.8125);
      const context = document.createElement('canvas').getContext('2d');
      if (context) context.font = `500 ${fontSize}px ${getComputedStyle(element).fontFamily}`;
      setPane({ width, height, fontSize, measure: (text) => context?.measureText(text).width ?? text.length * fontSize });
    }
    const observer = new ResizeObserver(measurePane);
    observer.observe(element);
    document.fonts.addEventListener('loadingdone', measurePane);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', measurePane);
    };
  }, []);

  useLayoutEffect(() => {
    if (!planes || !canvas.current) return;
    try {
      paintSky(canvas.current, planes);
    } catch {
      onError();
    }
  }, [planes, onError]);

  const focus = useMemo(() => nightsFocusCrop(crop, gov), [gov]);
  const fit = useMemo(() => pane && pane.width > 0 ? fitNightsMap(focus, pane.width, pane.height) : undefined, [focus, pane]);
  const names = useMemo(() => pane && fit ? nightsLocators(fit, pane.fontSize, pane.measure, { gov }) : [], [pane, fit, gov]);
  const zoom = crop.w / focus.w;
  const marks = fit && {
    pins: pins.map((pin) => {
      const at = project(pin.lng, pin.lat);
      return { id: pin.id, ...fit.toViewport(at.x, at.y) };
    }),
    spot: spot && fit.toViewport(project(spot.lng, spot.lat).x, project(spot.lng, spot.lat).y),
    source: source && fit.toViewport(project(source.lng, source.lat).x, project(source.lng, source.lat).y),
  };

  function pick(event: MouseEvent<HTMLDivElement>) {
    const box = map.current?.getBoundingClientRect();
    if (!planes || !fit || !marks || !box) return;
    const x = event.clientX - box.x;
    const y = event.clientY - box.y;
    let nearest: { id: number; distance: number } | undefined;
    for (const pin of marks.pins) {
      const distance = Math.hypot(pin.x - x, pin.y - y);
      if (distance <= PIN_REACH_PX && (!nearest || distance < nearest.distance)) nearest = { id: pin.id, distance };
    }
    if (nearest) {
      onPin(nearest.id);
      return;
    }
    const point = fit.toDrawing(x, y);
    const offset = skyCellAt(planes, point.x, point.y);
    if (offset !== undefined) onCell(offset);
  }

  function step(event: KeyboardEvent<HTMLDivElement>) {
    const direction = ARROWS[event.key];
    const from = spot?.offset ?? start;
    if (!planes || !direction || from === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    onCell(spot ? skyStep(planes, from, direction[0], direction[1]) : from);
  }

  return (
    <div className="sz-nights-map relative cursor-crosshair overflow-hidden rounded-lg focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-nights-accent"
      role="group" aria-label={nightsCopy.skyMapLabel} tabIndex={planes ? 0 : undefined} dir="ltr" onClick={pick} onKeyDown={step}>
      <svg ref={map} viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`} preserveAspectRatio="xMidYMid meet"
        className="block size-full" aria-hidden="true" focusable="false">
        <g className="sz-nights-focus" style={{ transform: `translate(${crop.x - focus.x * zoom}px, ${crop.y - focus.y * zoom}px) scale(${zoom})` }}>
          <path d={sea} className="sz-nights-sea" />
          <path d={outline} className="sz-nights-land" />
          <foreignObject x={0} y={0} width={width} height={height}>
            <canvas ref={canvas} width={0} height={0} className="block size-full" />
          </foreignObject>
          <g fill="none" strokeLinejoin="round">
            <path d={governorateLines} strokeWidth={0.6} vectorEffect="non-scaling-stroke" className="sz-nights-inner-line" />
            <path d={outline} strokeWidth={1} vectorEffect="non-scaling-stroke" className="sz-nights-outline" />
            {gov && <path d={GOVERNORATE_SHAPES.get(gov)?.d} strokeWidth={2} vectorEffect="non-scaling-stroke" className="stroke-nights-accent" />}
          </g>
        </g>
      </svg>
      {pane && marks && (
        <svg viewBox={`0 0 ${pane.width} ${pane.height}`} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" focusable="false">
          {marks.pins.map(({ id, x, y }) => (
            <circle key={id} cx={x} cy={y} r={3} className="fill-nights-ink stroke-nights-bg" strokeWidth={1.5} />
          ))}
          <g className="sz-nights-place-label">
            {names.map(({ id, label, anchor, leader, nameAr }) => (
              <g key={id}>
                <path d={`M${anchor.x},${anchor.y}L${leader.x},${leader.y}`} fill="none" strokeWidth={1} />
                <text x={label.x} y={label.y} textAnchor="middle" dominantBaseline="central" fontSize={pane.fontSize}>{nameAr}</text>
              </g>
            ))}
          </g>
          {marks.spot && (
            <>
              {marks.source && (
                <path d={`M${marks.spot.x},${marks.spot.y}L${marks.source.x},${marks.source.y}`} strokeWidth={1.5} strokeDasharray="5 4" className="stroke-nights-accent" />
              )}
              <circle cx={marks.spot.x} cy={marks.spot.y} r={9} fill="none" strokeWidth={5} className="stroke-nights-bg" />
              <circle cx={marks.spot.x} cy={marks.spot.y} r={9} fill="none" strokeWidth={2.5} className="stroke-nights-accent" />
            </>
          )}
        </svg>
      )}
    </div>
  );
}
