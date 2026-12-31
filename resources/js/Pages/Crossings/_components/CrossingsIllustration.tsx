import { useMemo } from 'react';
import { cn } from '@/Lib/utils';
import { CROSSINGS_MAP, projectPoint } from '../_lib/map';
import { statusOf, type Crossing, type CrossingGroup, type Status } from '@/Domain/crossings/crossings';

const { width, height, outline, sea, labels, governorates, scaleBar, safe } = CROSSINGS_MAP;

/** Marker fills: the status hues the list's dots use, one step deeper on the
 *  light schemes so a small mark still reads against the land and the line. */
const MARKER_FILLS: Record<Status, string> = {
    open: 'fill-emerald-600 dark:fill-emerald-500',
    goods: 'fill-sky-600 dark:fill-sky-500',
    closed: 'fill-red-600 dark:fill-red-500',
    opening: 'fill-amber-600 dark:fill-amber-500',
    unknown: 'fill-muted-foreground',
    pending: 'fill-muted-foreground',
};

/**
 * The crossings page's map, drawn rather than rendered.
 *
 * Everything here is deterministic — Syria's outline, the Mediterranean and the
 * neighbouring land come from `_lib/map.ts` as fixed path strings —
 * so there is no map engine, no tiles and no network: one SVG in the first HTML,
 * coloured by the same tokens as the rest of the site. Only the markers
 * change: their colour, their size and the selected one's ring.
 *
 * The drawing is hidden from assistive technology: the list beside it is the
 * keyboard and screen-reader route to every crossing, so the map does not add
 * twenty duplicate tab stops on top of it. Pointer users can still click a
 * marker, and hovering a list row grows its marker.
 */
export function CrossingsIllustration({
    crossings,
    nowMin,
    selectedId,
    hoveredId,
    visibleDirections,
    onSelect,
    onHover,
}: {
    crossings: Crossing[];
    nowMin: number | null;
    selectedId: number | null;
    hoveredId: number | null;
    /** Directions still present after the search filter; empty ones fade their label. */
    visibleDirections: Set<CrossingGroup>;
    onSelect: (n: number) => void;
    /** Previews a crossing; the page ignores it on devices that cannot hover. */
    onHover: (n: number | null) => void;
}) {
    const markers = useMemo(
        () =>
            crossings.flatMap((crossing) =>
                crossing.lat === null || crossing.lon === null
                    ? []
                    : {
                          crossing,
                          ...projectPoint(crossing.lat, crossing.lon),
                          fill: MARKER_FILLS[statusOf(crossing, nowMin)],
                          port: crossing.category === 'port',
                      }
            ),
        [crossings, nowMin]
    );

    return (
        <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
            focusable="false"
            className="h-full w-full select-none"
        >
            {/* The neighbours' land, flat and quiet: the sea and Syria are what
                separate from it, so it carries no texture and no borders. */}
            <rect width={width} height={height} className="fill-muted" />

            {/* The Mediterranean, in the page's own colour. The coastline is
                traced; the rest of its edge runs off the frame, so the drawing
                has no border on the water side. */}
            <path d={sea} className="fill-background" />

            {/* Syria: one outline, filled white and traced in a single line. */}
            <path d={outline} strokeLinejoin="round" className="fill-card" />
            <path
                d={outline}
                fill="none"
                strokeWidth={1.8}
                strokeLinejoin="round"
                className="stroke-foreground/65"
            />

            <g className="fill-muted-foreground">
                {labels.map((label) => {
                    const faded = !visibleDirections.has(label.key);
                    const water = label.key === 'sea';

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
                            className={cn('transition-opacity duration-200', faded && 'opacity-25')}
                            opacity={water ? 0.8 : 1}
                        >
                            {label.text}
                        </text>
                    );
                })}
            </g>

            {/* Governorate names: the drawing's second level, smaller and quieter
                than the neighbours'. Hidden on phone-width panes, where the
                drawing scales them below 5px. */}
            <g className="fill-muted-foreground/80 max-sm:hidden">
                {governorates.labels.map((label) => (
                    <text
                        key={label.id}
                        x={label.x}
                        y={label.y}
                        textAnchor="middle"
                        dominantBaseline="middle"
                        fontSize={governorates.size}
                        fontWeight={500}
                    >
                        {label.text}
                    </text>
                ))}
            </g>

            {markers.map(({ crossing, x, y, fill, port }) => {
                const selected = selectedId === crossing.n;
                const hovered = hoveredId === crossing.n;
                const active = selected || hovered;

                return (
                    <g
                        key={crossing.n}
                        transform={`translate(${x} ${y})`}
                        onClick={() => onSelect(crossing.n)}
                        onMouseEnter={() => onHover(crossing.n)}
                        onMouseLeave={() => onHover(null)}
                    >
                        {/* The pointer target, larger than the mark itself. */}
                        <circle r={12} className="cursor-pointer fill-transparent" />

                        <g
                            className="pointer-events-none transition-transform duration-150 ease-out motion-reduce:transition-none"
                            style={{ transform: active ? 'scale(1.3)' : undefined, transformBox: 'fill-box', transformOrigin: 'center' }}
                        >
                            {port ? (
                                <rect
                                    x={-3.6}
                                    y={-3.6}
                                    width={7.2}
                                    height={7.2}
                                    transform="rotate(45)"
                                    strokeWidth={1.3}
                                    className={cn('stroke-card', fill)}
                                />
                            ) : (
                                <circle r={4} strokeWidth={1.3} className={cn('stroke-card', fill)} />
                            )}
                        </g>

                        {selected && (
                            <circle r={9.5} fill="none" strokeWidth={1.5} className="stroke-foreground/70" />
                        )}
                    </g>
                );
            })}

            {/* An honest scale, taken from the projection the drawing was built
                with, set inside the area every pane aspect shows. */}
            <g
                transform={`translate(${safe.left + 18} ${safe.bottom - 18})`}
                className="fill-muted-foreground/85 stroke-muted-foreground/60"
            >
                <line x1={0} y1={0} x2={scaleBar.px} y2={0} strokeWidth={1.4} />
                <line x1={0} y1={-4} x2={0} y2={4} strokeWidth={1.4} />
                <line x1={scaleBar.px} y1={-4} x2={scaleBar.px} y2={4} strokeWidth={1.4} />
                <text
                    x={scaleBar.px / 2}
                    y={-8}
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={500}
                    letterSpacing={0.3}
                    stroke="none"
                    className="fill-muted-foreground/85"
                >
                    {scaleBar.km} كم
                </text>
            </g>
        </svg>
    );
}
