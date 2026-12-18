import { useId, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type Ref } from 'react';
import { MoveHorizontal } from 'lucide-react';
import { ATLAS_MAP, GOVERNORATE_SHAPES, type Box } from '../_lib/geometry';
import { type NightsManifest } from '../_lib/nights';
import { createRaster, paintFrame, type NightsRasterIsolation, type NightsRasterMode } from '../_lib/nightsRaster';
import { nightsDetailCamera, nightsDetailZoomLimit, paintNightsDetail, type NightsDetailPlane } from '../_lib/nightsDetail';
import { nightsCellBox } from '../_lib/nightsHistory';
import { fitNightsMap, nightsFocusCrop, nightsLocators, NIGHTS_ANCHORS } from '../_lib/nightsMap';

import { NightsCellMarker, type NightsProbe } from './NightsCellMarker';
import { nightsControl } from './NightsTimeline';

const { width, height, outline, sea, governorateLines } = ATLAS_MAP;

type RasterStatus = (status: 'ready' | 'render-error') => void;

type PaintedFrame = {
  raster: ReturnType<typeof createRaster>;
  codes: Uint8Array;
  mode: NightsRasterMode;
  isolation?: NightsRasterIsolation;
};

interface Reveal {
  codes?: Uint8Array;
  split: number;
  onSplit: (split: number) => void;
  onDragging: (dragging: boolean) => void;
}

/** All layers share a single SVG viewBox while the raster keeps Atlas coordinates. */
export function NightsCanvas({ manifest, codes, reveal, mode, isolation, showNames, gov, offsets, crop, probe, detail, onDetailError, paneRef, overlay, qualityOffsets, onPlace, onStatus }: {
  manifest: NightsManifest;
  codes?: Uint8Array;
  reveal?: Reveal;
  mode: NightsRasterMode;
  isolation?: NightsRasterIsolation;
  showNames: boolean;
  gov?: string;
  offsets?: readonly number[];
  crop: Box;
  probe?: NightsProbe;
  detail?: NightsDetailPlane;
  onDetailError: () => void;
  paneRef: Ref<HTMLDivElement>;
  overlay?: ReactNode;
  qualityOffsets?: ReadonlySet<number>;
  onPlace: (gov: string) => void;
  onStatus: RasterStatus;
}) {
  const clipId = useId();
  const mapRef = useRef<SVGSVGElement>(null);
  const textScaleRef = useRef<HTMLSpanElement>(null);
  const selectedRef = useRef<HTMLCanvasElement>(null);
  const detailRef = useRef<HTMLCanvasElement>(null);
  const referenceRef = useRef<HTMLCanvasElement>(null);
  const frames = useRef(new Map<HTMLCanvasElement, PaintedFrame>());
  const referenceCodes = reveal?.codes;
  const fittedRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; offset: number } | null>(null);
  const [pane, setPane] = useState<{ width: number; height: number; fontSize: number; measure: (text: string) => number }>();

  useLayoutEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    function measurePane() {
      if (!map) return;
      const { width, height } = map.getBoundingClientRect();
      const fontSize = Math.max(13, parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.8125);
      const context = document.createElement('canvas').getContext('2d');
      if (context) context.font = `500 ${fontSize}px ${getComputedStyle(map).fontFamily}`;
      setPane({ width, height, fontSize, measure: (text) => context?.measureText(text).width ?? text.length * fontSize });
    }
    const observer = new ResizeObserver(measurePane);
    observer.observe(map);
    if (textScaleRef.current) observer.observe(textScaleRef.current);
    document.fonts.addEventListener('loadingdone', measurePane);
    return () => {
      observer.disconnect();
      document.fonts.removeEventListener('loadingdone', measurePane);
    };
  }, []);

  useLayoutEffect(() => {
    const cache = frames.current;
    return () => {
      for (const canvas of cache.keys()) canvas.width = canvas.height = 0;
      cache.clear();
    };
  }, [manifest, offsets]);

  useLayoutEffect(() => {
    const cache = frames.current;
    const visible = [
      { canvas: selectedRef.current, codes, mode, isolation },
      { canvas: referenceRef.current, codes: referenceCodes, mode: 'radiance' as const, isolation: undefined },
    ];
    for (const canvas of cache.keys()) {
      if (visible.some((frame) => frame.canvas === canvas && frame.codes)) continue;
      canvas.width = canvas.height = 0;
      cache.delete(canvas);
    }
    if (!offsets) return;
    const candidates = visible.filter((frame) => frame.canvas && frame.codes);
    if (!candidates.length) return;
    try {
      for (const frame of candidates) {
        const { canvas, codes: next, mode, isolation } = frame;
        if (!canvas || !next) continue;
        const previous = cache.get(canvas);
        if (previous?.codes === next && previous.mode === mode && previous.isolation === isolation) continue;
        const raster = previous?.raster ?? createRaster(canvas, manifest, offsets);
        paintFrame(raster, next, mode, isolation);
        cache.set(canvas, { raster, codes: next, mode, isolation });
      }
      onStatus('ready');
    } catch {
      for (const { canvas } of candidates) {
        if (canvas) canvas.width = canvas.height = 0;
      }
      cache.clear();
      onStatus('render-error');
    }
  }, [codes, referenceCodes, manifest, offsets, mode, isolation, onStatus]);

  const overview = useMemo(() => nightsFocusCrop(crop, gov), [crop, gov]);
  const [camera, setCamera] = useState<{ plane: NightsDetailPlane; gov?: string; zoom: number; x: number; y: number }>();
  const cameraZoom = detail && camera?.plane === detail && camera.gov === gov ? camera : undefined;
  const overviewScale = pane ? fitNightsMap(overview, pane.width, pane.height).scale : 0;
  const zoomLimit = detail && overviewScale > 0 ? nightsDetailZoomLimit(detail.grid, overviewScale) : 1;
  const magnification = Math.min(cameraZoom?.zoom ?? 1, zoomLimit);
  const focus = useMemo(() => cameraZoom
    ? nightsDetailCamera(overview, magnification, cameraZoom.x, cameraZoom.y) : overview, [cameraZoom, magnification, overview]);

  useLayoutEffect(() => {
    if (!detail) setCamera(undefined);
  }, [detail]);

  function zoomDetail(next: number) {
    if (!detail) return;
    if (next <= 1) {
      setCamera(undefined);
      return;
    }
    const anchor = NIGHTS_ANCHORS.find(({ id }) => id === gov) ?? (gov ? GOVERNORATE_SHAPES.get(gov)?.label : undefined);
    const x = magnification > 1 ? focus.x + focus.w / 2 : anchor?.x ?? overview.x + overview.w / 2;
    const y = magnification > 1 ? focus.y + focus.h / 2 : anchor?.y ?? overview.y + overview.h / 2;
    setCamera({ plane: detail, gov, zoom: Math.min(next, zoomLimit), x, y });
  }
  const zoom = crop.w / focus.w;
  const transform = {
    transition: detail ? 'none' : undefined,
    transform: `translate(${crop.x - focus.x * zoom}px, ${crop.y - focus.y * zoom}px) scale(${zoom})`,
  };
  const divider = 1 - (reveal?.split ?? 50) / 100;
  const fit = useMemo(() => pane && fitNightsMap(focus, pane.width, pane.height), [focus, pane]);
  const fitScale = fit?.scale ?? 0;
  useLayoutEffect(() => {
    const canvas = detailRef.current;
    if (!detail || !canvas || fitScale <= 0) return;
    try {
      paintNightsDetail(canvas, detail, focus, fitScale, manifest);
    } catch {
      onDetailError();
    }
    return () => { canvas.width = canvas.height = 0; };
  }, [detail, focus, fitScale, manifest, onDetailError]);

  const qualityPath = useMemo(() => qualityOffsets && (offsets ?? Array.from(qualityOffsets))
    .filter((offset) => qualityOffsets.has(offset))
    .map((offset) => {
      const { x, y, w, h } = nightsCellBox(manifest.grid, offset);
      return `M${x},${y}h${w}v${h}h-${w}z`;
    }).join(''), [manifest.grid, offsets, qualityOffsets]);
  const gripDivider = reveal ? divider : undefined;
  const names = useMemo(() => showNames && pane && fit?.scale
    ? nightsLocators(fit, pane.fontSize, pane.measure, { divider: gripDivider, gov }).map(({ id, nameAr, anchor, label, leader }) => ({
      id, nameAr,
      anchor: fit.toDrawing(anchor.x, anchor.y),
      label: fit.toDrawing(label.x, label.y),
      leader: fit.toDrawing(leader.x, leader.y),
    })) : [], [showNames, pane, fit, gripDivider, gov]);

  function stopDrag(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    drag.current = null;
    reveal?.onDragging(false);
  }

  return (
    <div>
      <div ref={paneRef} className="sz-nights-map relative overflow-hidden rounded-lg">
        <div className="relative size-full focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-nights-accent" dir="ltr"
          tabIndex={detail ? 0 : undefined} role={detail ? 'group' : undefined}
          aria-label={detail ? 'خريطة تفاصيل المصدر. استخدم الأسهم للتحريك بعد التكبير.' : undefined}
          onKeyDown={(event) => {
            if (!detail || magnification <= 1 || event.altKey || event.ctrlKey || event.metaKey) return;
            const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
            if (!direction) return;
            event.preventDefault();
            const [dx, dy] = direction;
            setCamera({ plane: detail, gov, zoom: magnification,
              x: focus.x + focus.w / 2 + dx * focus.w / 5,
              y: focus.y + focus.h / 2 + dy * focus.h / 5 });
          }}>
          <span ref={textScaleRef} aria-hidden="true" className="pointer-events-none invisible absolute size-4" />
          <svg
            ref={mapRef}
            viewBox={`${crop.x} ${crop.y} ${crop.w} ${crop.h}`}
            preserveAspectRatio="xMidYMid meet"
            className="block h-full w-full"
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              <clipPath id={`${clipId}-pane`}>
                <rect x={crop.x} y={crop.y} width={crop.w} height={crop.h} />
              </clipPath>
              {detail && gov && <clipPath id={`${clipId}-scope`}><path d={GOVERNORATE_SHAPES.get(gov)?.d} /></clipPath>}
              {reveal && (
                <clipPath id={clipId}>
                  <rect x={crop.x + crop.w * divider} y={crop.y} width={crop.w * (1 - divider)} height={crop.h} />
                </clipPath>
              )}
            </defs>
            <g clipPath={`url(#${clipId}-pane)`}>
              <g className="sz-nights-focus" style={transform}>
                <path d={sea} className="sz-nights-sea" />
                <path d={outline} className="sz-nights-land" />
                <foreignObject x={0} y={0} width={width} height={height} visibility={detail ? 'hidden' : undefined}>
                  <canvas ref={selectedRef} width={0} height={0} className="sz-nights-cells block size-full" />
                </foreignObject>
                {detail && (
                  <foreignObject x={focus.x} y={focus.y} width={focus.w} height={focus.h}
                    clipPath={gov ? `url(#${clipId}-scope)` : undefined}>
                    <canvas ref={detailRef} data-nights-detail="" width={0} height={0} className="block size-full" />
                  </foreignObject>
                )}
              </g>
              {reveal && (
                <g clipPath={`url(#${clipId})`}>
                  <g className="sz-nights-focus" style={transform}>
                    <foreignObject x={0} y={0} width={width} height={height}>
                      <canvas ref={referenceRef} width={0} height={0} className="sz-nights-cells block size-full" />
                    </foreignObject>
                  </g>
                </g>
              )}
              <g className="sz-nights-focus" style={transform}>
                <g fill="none" strokeLinejoin="round" pointerEvents="none">
                  {qualityPath && <g data-nights-quality="">
                    <path d={qualityPath} strokeWidth={2.5} vectorEffect="non-scaling-stroke" className="stroke-nights-bg" />
                    <path d={qualityPath} strokeWidth={1.4} strokeDasharray="2 1" vectorEffect="non-scaling-stroke" className="stroke-nights-ink" />
                  </g>}
                  <path d={governorateLines} strokeWidth={0.6} vectorEffect="non-scaling-stroke" className="sz-nights-inner-line" />
                  <path d={outline} strokeWidth={1} vectorEffect="non-scaling-stroke" className="sz-nights-outline" />
                  {gov && (
                    <>
                      <path d={GOVERNORATE_SHAPES.get(gov)?.d} strokeWidth={4} vectorEffect="non-scaling-stroke" className="stroke-nights-bg" />
                      <path d={GOVERNORATE_SHAPES.get(gov)?.d} strokeWidth={2} vectorEffect="non-scaling-stroke" className="stroke-nights-accent" />
                    </>
                  )}
                </g>
                {pane && fit?.scale ? <g className="sz-nights-place-label" pointerEvents="none">
                  {names.map(({ id, anchor, label, leader, nameAr }) => (
                    <g key={id}>
                      <path d={`M${anchor.x},${anchor.y}L${leader.x},${leader.y}`} fill="none" vectorEffect="non-scaling-stroke" strokeWidth={1} />
                      <circle cx={anchor.x} cy={anchor.y} r={1.6 / fit.scale} />
                      <text x={label.x} y={label.y} textAnchor="middle" dominantBaseline="central" fontSize={pane.fontSize / fit.scale}>{nameAr}</text>
                    </g>
                  ))}
                </g> : null}
                {!probe && ATLAS_MAP.governorates.map(({ id, d }) => (
                  <path key={id} d={d} data-governorate={id} fill="transparent" className="cursor-pointer" onClick={() => onPlace(id)} />
                ))}
              </g>
            </g>
          </svg>
          {probe && fit && fit.scale > 0 && <NightsCellMarker probe={probe} fit={fit} grid={manifest.grid} raster={selectedRef} codes={codes} />}
          {reveal && fit && fit.scale > 0 && (
            <div ref={fittedRef} aria-hidden="true" className="pointer-events-none absolute"
              style={{ insetInlineStart: fit.viewport.x, top: fit.viewport.y, width: fit.viewport.w, height: fit.viewport.h }}>
              <div className="sz-nights-divider absolute inset-y-0 w-px" style={{ insetInlineStart: `${divider * 100}%` }} />
              <div className="pointer-events-auto absolute top-1/2 flex size-11 -translate-y-1/2 cursor-ew-resize touch-pan-y select-none items-center justify-center"
                style={{ insetInlineStart: `clamp(0px, ${divider * 100}% - 22px, 100% - 44px)` }}
                data-nights-grip=""
                onPointerDown={(event) => {
                  if (event.button !== 0 || !event.isPrimary) return;
                  const rect = fittedRef.current?.getBoundingClientRect();
                  if (!rect?.width) return;
                  drag.current = { pointer: event.pointerId, offset: event.clientX - (rect.x + rect.width * divider) };
                  event.currentTarget.setPointerCapture(event.pointerId);
                  reveal.onDragging(true);
                }}
                onPointerMove={(event) => {
                  if (drag.current?.pointer !== event.pointerId) return;
                  const rect = fittedRef.current?.getBoundingClientRect();
                  if (!rect?.width) return;
                  const split = Math.round((rect.right - event.clientX + drag.current.offset) / rect.width * 100);
                  reveal.onSplit(Math.max(0, Math.min(100, split)));
                }}
                onPointerUp={stopDrag} onPointerCancel={stopDrag} onLostPointerCapture={stopDrag}>
                <span className="sz-nights-grip rounded-full border bg-nights-surface p-1 text-nights-ink">
                  <MoveHorizontal size={18} />
                </span>
              </div>
            </div>
          )}
        </div>
        {overlay}
      </div>
      {detail && <div role="group" aria-label="تكبير خريطة التفاصيل وتحريكها" className="mt-1 flex flex-wrap items-center gap-2">
        <button type="button" className={nightsControl} disabled={magnification >= zoomLimit} onClick={() => zoomDetail(magnification * 2)}>تكبير</button>
        <button type="button" className={nightsControl} disabled={magnification <= 1} onClick={() => zoomDetail(magnification / 2)}>تصغير</button>
        <button type="button" className={nightsControl} disabled={magnification <= 1} onClick={() => zoomDetail(1)}>إعادة ضبط التكبير</button>
      </div>}
    </div>
  );
}
