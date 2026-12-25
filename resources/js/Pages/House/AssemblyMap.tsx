import { useMemo, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { getGovernorateNameAr } from '@/Domain/geography/governorates';
import { cn } from '@/Lib/utils';
import { memberCount } from './data';
import { groupOf, type Dim } from './dimensions';
import { mapLabels } from './labels';
import { governorateIdOf, memberKey, placeOf, standing, type HouseMember } from './roster';
import { Seat } from './Seat';
import { HALL_SCALE, RADIUS, type Layout, type MapLayout, type Spot } from './tiles';

/** A name hangs on the edge that faces its tiles, at every size. */
const HANG = { left: 'translate(-100%, -50%)', right: 'translate(0, -50%)', top: 'translate(-50%, -100%)', bottom: 'translate(-50%, 0)' };
/** The light starts in Damascus and takes this long to reach the last tile. */
const DAWN_S = 1.1;

interface Props {
    members: readonly HouseMember[];
    map: MapLayout;
    /** Null on the map; the same members' seats when they sit in the hall. */
    hall: Layout | null;
    dim: Dim;
    /** The members a search or the legend picked; null when everyone counts. */
    lit: ReadonlySet<string> | null;
    /** A member pointed at in the results. */
    pointed: string | null;
    /** The first picture of a visit: the tiles light up one after another. */
    dawn: boolean;
    onOpen: (governorate: string, member?: string) => void;
}

/** The Assembly as one picture: Syria, or the hall, with one tile per member. */
export function AssemblyMap({ members, map, hall, dim, lit, pointed, dawn, onOpen }: Props) {
    const [near, setNear] = useState<{ governorate: string; member: HouseMember | null } | null>(null);
    const { spots, width, height } = hall ?? map;
    const labels = useMemo(() => mapLabels(map, members), [map, members]);
    const lines = hall ? [] : Object.values(labels).flatMap(({ line }) => (line ? [line] : []));
    const at = ({ x, y }: Spot): CSSProperties => ({ left: `${(x / width) * 100}%`, top: `${(y / height) * 100}%` });

    const start = map.areas.damascus ?? { x: width / 2, y: height / 2 };
    const wait = ({ x, y }: Spot): CSSProperties | undefined => (dawn ? { animationDelay: `${((Math.hypot(x - start.x, y - start.y) / width) * DAWN_S).toFixed(2)}s` } : undefined);

    const memberAt = (event: PointerEvent | MouseEvent): HouseMember | null => {
        const key = (event.target as Element).closest<SVGGElement>('[data-seat]')?.dataset.seat;
        return members.find((member) => memberKey(member) === key) ?? null;
    };
    const point = (event: PointerEvent) => {
        const member = event.pointerType === 'mouse' ? memberAt(event) : null;
        const governorate = member && governorateIdOf(member.governorate_ar);
        setNear(member && governorate ? { governorate, member } : null);
    };
    const nearSpot = near?.member && spots.get(memberKey(near.member));

    return (
        // A map has its west on the left in every language.
        <div dir="ltr" className="relative" onPointerLeave={() => setNear(null)}>
            <svg
                viewBox={`0 0 ${width.toFixed(1)} ${height.toFixed(1)}`}
                aria-hidden="true"
                data-country={hall ? undefined : ''}
                className="block w-full overflow-visible"
                onPointerMove={point}
                onClick={(event) => {
                    const member = memberAt(event);
                    const governorate = member && governorateIdOf(member.governorate_ar);
                    if (member && governorate) onOpen(governorate, memberKey(member));
                }}
            >
                <g className="max-md:hidden" stroke="hsl(var(--muted-foreground))" fill="hsl(var(--muted-foreground))">
                    {lines.map(({ from, to }) => (
                        <g key={`${to.x} ${to.y}`} className="sz-seat-text" style={wait(to)}>
                            <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth="1.2" />
                            <circle cx={from.x} cy={from.y} r="2.4" stroke="none" />
                        </g>
                    ))}
                </g>
                {[...members]
                    .map((member) => ({ member, key: memberKey(member), spot: spots.get(memberKey(member)) }))
                    // A tile stands in front of the one behind it.
                    .sort((a, b) => (a.spot?.y ?? 0) - (b.spot?.y ?? 0))
                    .map(({ member, key, spot }) => spot && (
                        <g key={key} transform={`translate(${spot.x.toFixed(1)} ${spot.y.toFixed(1)}) scale(${hall ? HALL_SCALE : 1})`} className="cursor-pointer">
                            <g className={dawn ? 'sz-seat-dawn' : undefined} style={wait(spot)}><Seat
                                member={member}
                                group={groupOf(member, dim)}
                                shape="tile"
                                raised={pointed === key || (!hall && near !== null && near.governorate === governorateIdOf(member.governorate_ar)) || (hall !== null && near?.member === member)}
                                faded={lit !== null && !lit.has(key)}
                            /></g>
                        </g>
                    ))}
            </svg>

            {hall ? (
                <p dir="rtl" className="sz-seat-text absolute left-1/2 top-[68%] md:top-[66%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center leading-none">
                    <b className="font-display text-4xl font-extrabold md:text-7xl">{members.length}</b>
                    <span className="mt-1 text-sm text-muted-foreground md:text-lg">{memberCount(members.length).replace(/^\d+ /, '')}</span>
                </p>
            ) : (
                <ul aria-label="المحافظات" className="max-md:hidden">
                    {Object.entries(labels).map(([id, { side, spot }]) => (
                        <li key={id} className="sz-seat-text absolute" style={{ ...at(spot), ...wait(spot), transform: HANG[side] }}>
                            <GovernorateButton
                                id={id}
                                count={members.filter((member) => governorateIdOf(member.governorate_ar) === id).length}
                                onOpen={onOpen}
                                onNear={(entered) => setNear(entered ? { governorate: id, member: null } : null)}
                                className={cn('min-h-6 text-[13px] hover:underline hover:underline-offset-8 xl:text-[15px]', near?.member && near.governorate === id && 'opacity-0')}
                            />
                        </li>
                    ))}
                </ul>
            )}

            {near?.member && nearSpot && (
                <div dir="rtl" aria-hidden="true" className="pointer-events-none absolute z-10 w-max max-w-64 rounded-lg bg-foreground px-3 py-1.5 text-center text-background shadow-lg" style={{ ...at({ x: nearSpot.x, y: nearSpot.y - RADIUS * 1.5 }), transform: 'translate(-50%, -100%)' }}>
                    <span className="block text-sm font-bold leading-snug">{near.member.name_ar}</span>
                    <span className="block text-xs leading-snug">{[placeOf(near.member), standing(near.member)].filter(Boolean).join(' · ')}</span>
                </div>
            )}
        </div>
    );
}

interface GovernorateButtonProps {
    id: string;
    count: number;
    onOpen: (governorate: string) => void;
    onNear?: (entered: boolean) => void;
    className?: string;
}

export function GovernorateButton({ id, count, onOpen, onNear, className }: GovernorateButtonProps) {
    return (
        <button
            type="button"
            dir="rtl"
            data-governorate={id}
            onClick={() => onOpen(id)}
            onPointerEnter={(event) => { if (event.pointerType === 'mouse') onNear?.(true); }}
            onPointerLeave={() => onNear?.(false)}
            onFocus={() => onNear?.(true)}
            onBlur={() => onNear?.(false)}
            className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', className)}
        >
            {getGovernorateNameAr(id)}
            <span className="font-normal tabular-nums text-muted-foreground">{count}</span>
        </button>
    );
}
