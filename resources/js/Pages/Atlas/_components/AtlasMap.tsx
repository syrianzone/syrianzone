import { memo, useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { cn } from '@/Lib/utils';
import { swatchFor, type AtlasIndicator } from '@/Domain/atlas/indicators';
import { drawingId, type AtlasLevel } from '@/Domain/atlas/units';
import {
  ATLAS_MAP,
  GOVERNORATE_SHAPES,
  focusTransform,
  readableLabelScale,
  scaleBarAt,
  sliceFit,
  type AtlasDistrictsGeometry,
} from '../_lib/geometry';

const { width, height, outline, sea, neighbours, governorates, governorateLabel, governorateLines, safe } = ATLAS_MAP;

/** One pattern per page: the atlas is the only drawing that hatches. */
const HATCH_ID = 'atlas-no-data';
const OUTLINE_CLIP_ID = 'atlas-outline-clip';

/**
 * The smallest a governorate name may draw, in CSS pixels. The drawing sizes
 * the labels in map units, so on a narrow pane they would shrink to a few
 * pixels; the font grows in units until this floor holds. Capped so the names
 * of the two smallest governorates do not collide at phone widths.
 */
const MIN_LABEL_PX = 9;
const MAX_LABEL_UNITS = 22;

/** Values keyed by unit id; `null` while the live layer is still loading. */
type Values = Readonly<Record<string, number>> | null;

/** What an overlay needs to draw at a steady size on any pane and zoom. */
export interface OverlayScale {
  /** The size, in map units, at which a name is legible at the national view. */
  labelSize: number;
  /** The focus zoom: 1 for the whole country. */
  zoom: number;
}

/** Coordinates helper passed to function underlays (e.g. zoom-locked swipe clipping). */
export interface UnderlayFrame {
  /** Converts a horizontal percentage (0..100) of the visible pane into SVG map X units. */
  splitX: (pct: number) => number;
}

interface Shape {
  unitId: string;
  governorate: string;
  d: string;
}

/**
 * The atlas, drawn rather than rendered (doc 02 § Rendering): one SVG of fixed
 * paths, coloured by the class tokens of the measure shown. The fills are
 * the governorates or the districts; the lines are drawn once each, never by
 * stroking the fills, so a shared border is one hairline.
 *
 * Selecting a governorate moves the drawing to its focus box with a CSS
 * transform on a wrapper `<div>` (not on a `<g>` inside the drawing: a group
 * transform makes the browser re-lay-out and re-rasterise every path each
 * frame, and the same is true of a transform on the `<svg>` itself). The
 * wrapper is its own compositing layer while the transition runs, so the
 * compositor scales a raster it already has. Nothing inside the drawing
 * animates: an opacity transition on a group makes the browser re-rasterise
 * that group on every frame of the zoom, which cost more than the zoom itself
 * (the dim is one frame instead).
 *
 * No pan, no wheel zoom, nothing to trap a scroll. The drawing is hidden from
 * assistive technology and has no focusable parts: the list beside it is the
 * keyboard and screen-reader route to every unit.
 *
 * Memoized: hovering a unit changes `hoveredId`; every other page state
 * change (a search keystroke, a comparison) must not redraw the drawing.
 */
export const AtlasMap = memo(function AtlasMap({
  level,
  indicator,
  values,
  districts,
  focused,
  selectedId,
  hoveredId,
  names,
  onSelect,
  onSelectPoint,
  onHover,
  onUnfocus,
  underlay,
  hatchUnderlayGaps = false,
  transparentFills = false,
  overlay,
  seaLabel = true,
  labelPlaces,
}: {
  level: AtlasLevel;
  indicator: AtlasIndicator;
  values: Values;
  districts: AtlasDistrictsGeometry | null;
  /** Unit id → Arabic name: the drawing files carry ids only. */
  names: ReadonlyMap<string, string>;
  /** The focused governorate's id (`aleppo`), or null for the whole country. */
  focused: string | null;
  selectedId: string | null;
  hoveredId: string | null;
  onSelect: (unitId: string) => void;
  /** Optional click callback with SVG map coordinates (1000×831) for pixel-level inspection. */
  onSelectPoint?: (point: { unitId: string; x: number; y: number }) => void;
  /** Previews a unit; the page ignores it on devices that cannot hover. */
  onHover: (unitId: string | null) => void;
  onUnfocus: () => void;
  /** Raster or vector layer clipped to Syria's outline, drawn under borders and fills. */
  underlay?: ReactNode | ((frame: UnderlayFrame) => ReactNode);
  /** Mark areas where the raster is transparent with the map's no-data pattern. */
  hatchUnderlayGaps?: boolean;
  /** Keep fill paths transparent so `underlay` remains visible while clicks/hovers still work. */
  transparentFills?: boolean;
  /**
   * More drawing, in the map's own units, over the fills and borders and under
   * the names (/atlas/telecom's dots and cables). Pass a stable
   * function.
   */
  overlay?: (scale: OverlayScale) => ReactNode;
  /** Off when the overlay writes in the sea. */
  seaLabel?: boolean;
  /** Governorate id → where its name goes instead, clear of what the overlay draws. */
  labelPlaces?: Readonly<Record<string, { x: number; y: number }>>;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [pane, setPane] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => setPane({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  // `will-change: transform` gives the compositor one bitmap to scale, which is
  // what makes the zoom cheap. Left on, a browser keeps stretching that bitmap
  // once the zoom is over (Safari never re-rasterises it), so the drawing would
  // stay soft; dropping the hint after the transition makes it redraw at the
  // new scale. The state is adjusted during render so the hint is present in
  // the same commit as the new transform, not one frame into the animation.
  const [zoom, setZoom] = useState({ from: focused, animating: false });
  if (zoom.from !== focused) setZoom({ from: focused, animating: true });
  useEffect(() => {
    if (!zoom.animating) return;
    // A little past the transition's `duration-300`.
    const timer = window.setTimeout(() => setZoom((state) => ({ ...state, animating: false })), 320);
    return () => window.clearTimeout(timer);
  }, [zoom.animating]);

  const focus = focused === null ? null : (GOVERNORATE_SHAPES.get(focused)?.focus ?? null);
  const fit = sliceFit(pane.width, pane.height);
  const t = focusTransform(focus, safe, pane);
  const bar = scaleBarAt(t.k);
  // `fit.s` is CSS px per drawing unit: grow the name in units until it draws
  // at a legible size, and leave the desktop size alone.
  const labelSize = Math.min(MAX_LABEL_UNITS, Math.max(governorateLabel.size, MIN_LABEL_PX / fit.s));
  // District names are generated at `9 / focusZoom` drawing units, so on a
  // phone pane they draw at `9 * fit.s` px (about 3.5 px). Grow each name
  // in units until the floor holds.
  // The scale is per label, since a governorate's names share its stored size.
  // `non-scaling-stroke` undoes the viewBox's scale but not the wrapper's CSS
  // zoom, so a line's width is divided by it to stay the same on screen.
  const line = (px: number) => px / t.k;
  const districtLabelScale = (size: number) => (focus === null ? 1 : readableLabelScale(MIN_LABEL_PX, size, fit, t.k));

  const governorateShapes = useMemo<Shape[]>(
    () => governorates.map((shape) => ({ unitId: `gov:${shape.id}`, governorate: shape.id, d: shape.d })),
    [],
  );
  const districtShapes = useMemo<Shape[] | null>(
    () => districts?.districts.map((shape) => ({ unitId: `dist:${shape.id}`, governorate: shape.governorate, d: shape.d })) ?? null,
    [districts],
  );

  // At the district level the districts are the fills once their chunk is in;
  // until then the governorates stand in, uncoloured, so the map never empties.
  const fills = level === 'district' ? districtShapes : governorateShapes;
  const pending = level === 'district' && districtShapes === null;

  const shapeOf = (unitId: string | null): string | null => {
    if (unitId === null) return null;
    if (unitId.startsWith('gov:')) return GOVERNORATE_SHAPES.get(drawingId(unitId))?.d ?? null;
    return districtShapes?.find((shape) => shape.unitId === unitId)?.d ?? null;
  };
  const selectedPath = shapeOf(selectedId);
  const hoveredPath = hoveredId === selectedId ? null : shapeOf(hoveredId);

  // District borders: every governorate's at the district level, and the
  // focused one's at either level, so a focused governorate shows its parts.
  const lines = districts === null
    ? []
    : Object.entries(districts.districtLines).filter(([id]) => level === 'district' || id === focused);

  // District names belong to focus mode only: seventy names cannot be set nationally.
  const districtLabels = districts !== null && focused !== null
    ? districts.districts.filter((shape) => shape.governorate === focused)
    : [];
  const hasDistrictNames = districtLabels.some((shape) => names.has(`dist:${shape.id}`));

  const isDynamicUnderlay = typeof underlay === 'function';
  const splitX = (pct: number): number => {
    if (pane.width <= 0) return (pct / 100) * width;
    const screenX = (pct / 100) * pane.width;
    return ((screenX - t.x) / t.k - fit.dx) / fit.s;
  };
  const renderedUnderlay = isDynamicUnderlay ? underlay({ splitX }) : underlay;

  const handleFillClick = (unitId: string, event: MouseEvent<SVGGElement>) => {
    onSelect(unitId);
    if (!onSelectPoint || !svgRef.current) return;
    const ctm = svgRef.current.getScreenCTM();
    if (!ctm) return;
    const pt = svgRef.current.createSVGPoint();
    pt.x = event.clientX;
    pt.y = event.clientY;
    const mapped = pt.matrixTransform(ctm.inverse());
    onSelectPoint({ unitId, x: mapped.x, y: mapped.y });
  };

  return (
    <div className="relative h-full w-full">
      {/* The zoom is a composited layer transform on this wrapper, not on the
          drawing: the wrapper's bitmap is what the compositor scales, so the
          hundred paths are rasterised once instead of every frame. Dynamic
          function underlays (e.g. swipe dividers) snap directly so the clip
          never separates from the stationary overlay during a 300ms glide. */}
      <div
        className={cn(
          'h-full w-full motion-reduce:transition-none',
          !isDynamicUnderlay && 'transition-transform duration-300 ease-out',
          !isDynamicUnderlay && zoom.animating && 'will-change-transform',
        )}
        style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.k})`, transformOrigin: '0 0' }}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          focusable="false"
          className="block h-full w-full select-none"
        >
          <defs>
            <pattern id={HATCH_ID} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1={0} y1={0} x2={0} y2={6} strokeWidth={2} className="stroke-muted-foreground/35" />
            </pattern>
            {renderedUnderlay && (
              <clipPath id={OUTLINE_CLIP_ID}>
                <path d={outline} />
              </clipPath>
            )}
          </defs>

          {/* The neighbours' land, flat: a click outside Syria returns to the country. */}
          <rect width={width} height={height} className="fill-muted" onClick={onUnfocus} />

          <g>
            <path d={sea} className="fill-background" onClick={onUnfocus} />
            <path d={outline} className="fill-card" />
            {renderedUnderlay && (
              <g clipPath={`url(#${OUTLINE_CLIP_ID})`} className="pointer-events-none">
                {hatchUnderlayGaps && (
                  <>
                    <rect width={width} height={height} className="fill-muted" />
                    <rect width={width} height={height} fill={`url(#${HATCH_ID})`} />
                  </>
                )}
                {renderedUnderlay}
              </g>
            )}

            {fills !== null && (
              <Fills
                shapes={fills}
                indicator={indicator}
                level={level}
                values={pending ? null : values}
                focused={focused}
                transparentFills={transparentFills}
                onSelect={handleFillClick}
                onHover={onHover}
              />
            )}
            {pending && (
              <g>
                {governorateShapes.map((shape) => (
                  <path key={shape.unitId} d={shape.d} className="fill-card" />
                ))}
              </g>
            )}

            <g fill="none" strokeLinejoin="round" className="pointer-events-none">
              {lines.map(([id, d]) => (
                <path key={id} d={d} strokeWidth={line(0.6)} vectorEffect="non-scaling-stroke" className="stroke-card" />
              ))}
              <path d={governorateLines} strokeWidth={line(1)} vectorEffect="non-scaling-stroke" className="stroke-foreground/35" />
              <path d={outline} strokeWidth={line(1.8)} vectorEffect="non-scaling-stroke" className="stroke-foreground/65" />

              {hoveredPath && (
                <path d={hoveredPath} strokeWidth={line(1.5)} vectorEffect="non-scaling-stroke" className="stroke-foreground/70" />
              )}
              {selectedPath && (
                <>
                  <path d={selectedPath} strokeWidth={line(5)} vectorEffect="non-scaling-stroke" className="stroke-card" />
                  <path d={selectedPath} strokeWidth={line(2.5)} vectorEffect="non-scaling-stroke" className="stroke-foreground" />
                </>
              )}
            </g>

            {overlay && <g className="pointer-events-none">{overlay({ labelSize, zoom: t.k })}</g>}

            <g
              className={cn('pointer-events-none fill-muted-foreground', focus && 'opacity-0')}
            >
              {neighbours.map((label) => {
                const water = label.key === 'sea';
                if (water && !seaLabel) return null;
                return (
                  <text
                    key={label.key}
                    x={label.x}
                    y={label.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={water ? 10 : 12}
                    fontWeight={water ? 500 : 600}
                    letterSpacing={water ? 0.3 : 0.6}
                    opacity={water ? 0.8 : 1}
                  >
                    {label.text}
                  </text>
                );
              })}
            </g>

            {/* Governorate names at the national view, or for the focused
                governorate when no district names are supplied; otherwise the
                focused governorate's districts are named instead. */}
            {(focus === null || !hasDistrictNames) && (
              <g className="pointer-events-none fill-foreground/80 stroke-card" style={{ paintOrder: 'stroke' }}>
                {(focus === null ? governorates : governorates.filter((shape) => shape.id === focused)).map((shape) => (
                  <text
                    key={shape.id}
                    x={(labelPlaces?.[shape.id] ?? shape.label).x}
                    y={(labelPlaces?.[shape.id] ?? shape.label).y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={focus === null ? labelSize : labelSize / t.k}
                    fontWeight={500}
                    strokeWidth={focus === null ? 2.5 : 2.5 / t.k}
                    strokeLinejoin="round"
                  >
                    {names.get(`gov:${shape.id}`) ?? ''}
                  </text>
                ))}
              </g>
            )}

            {hasDistrictNames && (
              <g className="pointer-events-none fill-foreground/80 stroke-card" style={{ paintOrder: 'stroke' }}>
                {districtLabels.map((shape) => {
                  const scale = districtLabelScale(shape.label.size);
                  return (
                    <text
                      key={shape.id}
                      x={shape.label.x}
                      y={shape.label.y}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={shape.label.size * scale}
                      fontWeight={500}
                      strokeWidth={(2.5 / t.k) * scale}
                      strokeLinejoin="round"
                    >
                      {names.get(`dist:${shape.id}`) ?? ''}
                    </text>
                  );
                })}
              </g>
            )}
          </g>

        </svg>
      </div>

      {/* An honest scale at the zoom shown, set inside the area every pane aspect shows:
          at the bottom end of the drawing. It is a sibling of the drawing so the
          zoom transform does not scale the bar too. */}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <g transform={`translate(${safe.right - 18 - bar.px} ${safe.bottom - 18})`} className="fill-muted-foreground/85 stroke-muted-foreground/60">
          <line x1={0} y1={0} x2={bar.px} y2={0} strokeWidth={1.4} />
          <line x1={0} y1={-4} x2={0} y2={4} strokeWidth={1.4} />
          <line x1={bar.px} y1={-4} x2={bar.px} y2={4} strokeWidth={1.4} />
          <text x={bar.px / 2} y={-8} textAnchor="middle" fontSize={9} fontWeight={500} letterSpacing={0.3} stroke="none">
            {bar.km} كم
          </text>
        </g>
      </svg>
    </div>
  );
});

/** The fills, apart from the outlines so a hover redraws one path, not seventy. */
const Fills = memo(function Fills({
  shapes,
  indicator,
  level,
  values,
  focused,
  transparentFills,
  onSelect,
  onHover,
}: {
  shapes: Shape[];
  indicator: AtlasIndicator;
  level: AtlasLevel;
  values: Values;
  focused: string | null;
  transparentFills: boolean;
  onSelect: (unitId: string, event: MouseEvent<SVGGElement>) => void;
  onHover: (unitId: string | null) => void;
}) {
  return (
    <g strokeLinejoin="round">
      {shapes.map((shape) => {
        const value = values?.[shape.unitId];
        const missing = !transparentFills && values !== null && value === undefined;
        const dimmed = focused !== null && shape.governorate !== focused;
        const fill = transparentFills
          ? (dimmed ? 'fill-card/55' : 'fill-transparent')
          : values === null
            ? 'fill-card'
            : swatchFor(indicator, level, value).fill;

        return (
          <g
            key={shape.unitId}
            // Dimmed without a transition on purpose: `opacity` on a group is
            // not composited, so animating it re-rasterises the group every
            // frame of the zoom (doc 02 § Zoom).
            className={cn('cursor-pointer', !transparentFills && dimmed && 'opacity-45')}
            onClick={(event) => onSelect(shape.unitId, event)}
            onMouseEnter={() => onHover(shape.unitId)}
            onMouseLeave={() => onHover(null)}
          >
            <path d={shape.d} className={fill} />
            {missing && <path d={shape.d} fill={`url(#${HATCH_ID})`} />}
          </g>
        );
      })}
    </g>
  );
});
