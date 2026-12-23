import worldMapData from '../../../data/world-map.json';
import { cn } from '@/Lib/utils';

export interface WorldMapFeature {
    id: string;
    d: string;
}

const WORLD_MAP = worldMapData as {
    viewBox: string;
    width: number;
    height: number;
    countries: WorldMapFeature[];
};

export type WorldMapFocus = 'world' | 'region';

/**
 * Shared Equal Earth SVG world map primitive backed by `resources/data/world-map.json`.
 * Pure visual layer (`aria-hidden="true"`): callers pair it with an accessible
 * keyboard/screen-reader list or card grid.
 */
export function WorldMapSvg({
    focus = 'world',
    activeIso = null,
    getCountryClass,
    isInteractive,
    onHover,
    onSelect,
    className,
}: {
    focus?: WorldMapFocus;
    activeIso?: string | null;
    getCountryClass: (iso: string) => string;
    isInteractive?: (iso: string) => boolean;
    onHover?: (iso: string | null) => void;
    onSelect?: (iso: string) => void;
    className?: string;
}) {
    return (
        <div
            className={cn(
                'relative overflow-hidden rounded-lg border border-border/70 bg-muted/25',
                className,
            )}
            aria-hidden="true"
            onMouseLeave={() => onHover?.(null)}
        >
            <div
                className="transition-transform duration-300 ease-out"
                style={
                    focus === 'region'
                        ? { transform: 'scale(2.25) translate(-7%, 19%)', transformOrigin: '50% 42%' }
                        : { transform: 'scale(1) translate(0%, 0%)', transformOrigin: '50% 42%' }
                }
            >
                <svg
                    viewBox={WORLD_MAP.viewBox}
                    className="block h-auto w-full select-none"
                    role="presentation"
                >
                    {WORLD_MAP.countries.map((feature) => {
                        const interactive = isInteractive ? isInteractive(feature.id) : false;
                        const isActive = activeIso === feature.id;

                        return (
                            <path
                                key={feature.id}
                                d={feature.d}
                                onMouseEnter={() => onHover?.(interactive ? feature.id : null)}
                                onClick={() => interactive && onSelect?.(feature.id)}
                                vectorEffect="non-scaling-stroke"
                                className={cn(
                                    getCountryClass(feature.id),
                                    'stroke-card transition-colors duration-150',
                                    interactive && 'cursor-pointer hover:brightness-95',
                                    isActive && 'stroke-foreground',
                                )}
                                strokeWidth={isActive ? 1.5 : 0.55}
                            />
                        );
                    })}
                </svg>
            </div>
        </div>
    );
}

/** Shared 2-state region focus toggle (`العالم` / `المنطقة وأوروبا`). */
export function WorldMapFocusToggle({
    focus,
    onChange,
    className,
}: {
    focus: WorldMapFocus;
    onChange: (next: WorldMapFocus) => void;
    className?: string;
}) {
    return (
        <div
            role="group"
            aria-label="نطاق الخريطة"
            className={cn(
                'inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-xs',
                className,
            )}
        >
            <button
                type="button"
                aria-pressed={focus === 'world'}
                onClick={() => onChange('world')}
                className={cn(
                    'rounded-md px-2.5 py-1 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    focus === 'world'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground',
                )}
            >
                العالم
            </button>
            <button
                type="button"
                aria-pressed={focus === 'region'}
                onClick={() => onChange('region')}
                className={cn(
                    'rounded-md px-2.5 py-1 font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    focus === 'region'
                        ? 'bg-card text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground',
                )}
            >
                المنطقة وأوروبا
            </button>
        </div>
    );
}
