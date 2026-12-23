import { useState } from 'react';
import { FilterChip } from '@/Components/ui/filter-chip';
import { regionLabel, type Tally } from '@/Domain/jobs/jobs';
import { cn } from '@/Lib/utils';
import map from '../../../../data/atlas-map.json';

/** The country, with room in the sea for the names beside the western markers. */
const VIEW_BOX = '140 122 712 592';

/** Radius in map units: the area grows with the count, within readable bounds. */
function markerRadius(count: number, most: number): number {
    return 17 + 14 * Math.sqrt(count / most);
}

/**
 * Names that go beside the marker, where the governorates of the south and the
 * coast are too close together for one above it: which side, and how far down.
 */
const LABEL_BESIDE: Partial<Record<string, { dx: -1 | 1; dy: number }>> = {
    damascus: { dx: -1, dy: -6 },
    quneitra: { dx: -1, dy: 8 },
    daraa: { dx: -1, dy: 16 },
    latakia: { dx: -1, dy: 8 },
    tartus: { dx: -1, dy: 8 },
};

/**
 * Where the jobs are: the atlas drawing with one saffron marker per
 * governorate that has openings; the marker, its name and the governorate
 * under it all select. The drawing is a pointer shortcut and hidden
 * from assistive technology; the chips under it are the keyboard route, and
 * the only one for jobs that are remote, abroad or without a stated place.
 */
export function JobsMap({
    regions,
    selected,
    onSelect,
}: {
    regions: readonly Tally[];
    selected: string | null;
    onSelect: (region: string | null) => void;
}) {
    const counts = new Map(regions.map((region) => [region.key, region.count]));
    const [hovered, setHovered] = useState<string | null>(null);
    // Damascus is a dot inside its countryside: drawn last, its marker is on top.
    const marked = map.governorates
        .filter((governorate) => counts.has(governorate.id))
        .sort((a, b) => Number(a.id === 'damascus') - Number(b.id === 'damascus'));
    const most = Math.max(1, ...marked.map((governorate) => counts.get(governorate.id) ?? 0));
    const toggle = (region: string) => onSelect(selected === region ? null : region);

    return (
        <div className="grid gap-3">
            <svg viewBox={VIEW_BOX} aria-hidden="true" className="mx-auto block w-full max-w-sm lg:max-w-none">
                {map.governorates.map((governorate) => {
                    const open = counts.has(governorate.id);
                    return (
                        <path
                            key={governorate.id}
                            d={governorate.d}
                            onClick={open ? () => toggle(governorate.id) : undefined}
                            className={cn(
                                'transition-colors',
                                selected === governorate.id
                                    ? 'fill-sz-maps/45'
                                    : open
                                      ? cn(hovered === governorate.id ? 'fill-sz-maps/35' : 'fill-sz-maps/20', 'hover:fill-sz-maps/35')
                                      : 'fill-muted',
                                open && 'cursor-pointer',
                            )}
                        />
                    );
                })}
                <path d={map.governorateLines} fill="none" strokeWidth={1.5} className="pointer-events-none stroke-background" />
                <path d={map.outline} fill="none" strokeWidth={2} className="pointer-events-none stroke-sz-maps/60" />
                {/* A finger is wider than a marker. These go under every marker, so none covers a neighbour's. */}
                {marked.map(({ id, label }) => (
                    <circle
                        key={id}
                        cx={label.x}
                        cy={label.y}
                        r={markerRadius(counts.get(id) ?? 0, most) + 9}
                        fill="transparent"
                        className="cursor-pointer"
                        onClick={() => toggle(id)}
                        onPointerEnter={() => setHovered(id)}
                        onPointerLeave={() => setHovered(null)}
                    />
                ))}
                {marked.map((governorate) => {
                    const count = counts.get(governorate.id) ?? 0;
                    const radius = markerRadius(count, most);
                    const { x, y } = governorate.label;
                    const beside = LABEL_BESIDE[governorate.id];
                    return (
                        <g
                            key={governorate.id}
                            data-region={governorate.id}
                            className="cursor-pointer"
                            onClick={() => toggle(governorate.id)}
                            onPointerEnter={() => setHovered(governorate.id)}
                            onPointerLeave={() => setHovered(null)}
                        >
                            <circle
                                cx={x}
                                cy={y}
                                r={radius}
                                strokeWidth={selected === governorate.id ? 5 : 3}
                                className={cn(
                                    'fill-sz-node',
                                    selected === governorate.id ? 'stroke-foreground' : 'stroke-background',
                                )}
                            />
                            <text
                                x={x}
                                y={y}
                                dy="0.35em"
                                textAnchor="middle"
                                fontSize={22}
                                className="fill-sz-node-foreground font-bold tabular-nums"
                            >
                                {count}
                            </text>
                            <text
                                x={beside ? x + beside.dx * (radius + 8) : x}
                                y={beside ? y + beside.dy : y - radius - 8}
                                // The page is right to left, so a text's start is its right end.
                                textAnchor={beside ? (beside.dx < 0 ? 'start' : 'end') : 'middle'}
                                fontSize={21}
                                strokeWidth={5}
                                paintOrder="stroke"
                                className="fill-foreground stroke-background font-semibold"
                            >
                                {regionLabel(governorate.id)}
                            </text>
                        </g>
                    );
                })}
            </svg>
            <div role="group" aria-label="تصفية الوظائف حسب المكان" className="flex flex-wrap gap-1.5">
                {regions.map(({ key, count }) => (
                    <FilterChip key={key} active={selected === key} onClick={() => toggle(key)} className="min-h-8 gap-1.5">
                        <span>{regionLabel(key)}</span>
                        <span className="tabular-nums">{count}</span>
                    </FilterChip>
                ))}
            </div>
        </div>
    );
}
