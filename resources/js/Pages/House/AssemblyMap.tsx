import { useMemo, useState, type CSSProperties, type MouseEvent, type PointerEvent } from 'react';
import { getGovernorateNameAr } from '@/Domain/geography/governorates';
import { cn } from '@/Lib/utils';
import { memberCount } from './data';
import { groupOf, type Dim } from './dimensions';
import type { GenerationsLayout } from './generations';
import { mapLabels } from './labels';
import type { LandLayout } from './land';
import type { PortraitSize } from './portraits';
import { governorateIdOf, memberKey, placeOf, standing, type HouseMember } from './roster';
import { MemberFace, ReaderSeat, Seat } from './Seat';
import { RADIUS, type Layout, type MapLayout, type Spot } from './tiles';

/** A name hangs on the edge that faces its tiles, at every size. */
const HANG = { left: 'translate(-100%, -50%)', right: 'translate(0, -50%)', top: 'translate(-50%, -100%)', bottom: 'translate(-50%, 0)' };
/** The light starts in Damascus and takes this long to reach the last tile. */
const DAWN_S = 1.1;

interface Props {
    members: readonly HouseMember[];
    /** Where everyone is: on the map, on their governorate's land, by generation, or in the hall. */
    layout: MapLayout | LandLayout | GenerationsLayout | Layout;
    dim: Dim;
    /** The members a search or the legend picked; null when everyone counts. */
    lit: ReadonlySet<string> | null;
    /** Members who stand out: one pointed at in the results, or everyone born in the reader's year. */
    raised: ReadonlySet<string>;
    photo: PortraitSize | null;
    /** The first picture of a visit: the tiles light up one after another. */
    dawn: boolean;
    onOpen: (governorate: string, member?: string) => void;
}

/** The Assembly as one picture with one tile per member. */
export function AssemblyMap({ members, layout, dim, lit, raised, photo, dawn, onOpen }: Props) {
    const [near, setNear] = useState<{ governorate: string; member: HouseMember | null } | null>(null);
    const { spots, width, height } = layout;
    const country = 'areas' in layout ? layout : null;
    const land = 'borders' in layout ? layout : null;
    const byAge = 'generations' in layout ? layout : null;
    // The names of another picture are new ones, that wait for its seats.
    const picture = land ? 'land' : 'map';
    const labels = useMemo(() => (country ? mapLabels(country, members) : {}), [country, members]);
    const lines = Object.values(labels).flatMap(({ line }) => (line ? [line] : []));
    const at = ({ x, y }: Spot): CSSProperties => ({ left: `${(x / width) * 100}%`, top: `${(y / height) * 100}%` });

    const start = country?.areas.damascus ?? { x: width / 2, y: height / 2 };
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
                data-picture=""
                className="block w-full overflow-visible"
                onPointerMove={point}
                onClick={(event) => {
                    const member = memberAt(event);
                    const governorate = member && governorateIdOf(member.governorate_ar);
                    if (member && governorate) onOpen(governorate, memberKey(member));
                }}
            >
                {land && (
                    <g className="sz-seat-text">
                        <path d={land.borders} fillRule="evenodd" className="sz-assembly-land" />
                        <linearGradient id="sz-assembly-beam">
                            <stop offset="0" stopColor="hsl(var(--muted-foreground))" stopOpacity="0.6" />
                            <stop offset="1" stopColor="hsl(var(--muted-foreground))" stopOpacity="0.08" />
                        </linearGradient>
                        <path d={land.capital.beam} fill="url(#sz-assembly-beam)" />
                        <path d={land.capital.city} className="sz-assembly-city" />
                        <path d={land.capital.enlarged} className="sz-assembly-land sz-assembly-capital" />
                    </g>
                )}
                <g key={picture} className="max-md:hidden" stroke="hsl(var(--muted-foreground))" fill="hsl(var(--muted-foreground))">
                    {lines.map(({ from, to }) => (
                        <g key={`${to.x} ${to.y}`} className="sz-seat-text" style={wait(to)}>
                            <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth="1.2" />
                            <circle cx={from.x} cy={from.y} r="2.4" stroke="none" />
                        </g>
                    ))}
                </g>
                {members
                    .map((member) => ({ member, key: memberKey(member), spot: spots.get(memberKey(member)) }))
                    .map(({ member, key, spot }) => spot && (
                        <g key={key} transform={`translate(${spot.x.toFixed(1)} ${spot.y.toFixed(1)}) scale(${(spot.scale ?? 1).toFixed(3)})`} className="cursor-pointer">
                            <g className={dawn ? 'sz-seat-dawn' : undefined} style={wait(spot)}><Seat
                                member={member}
                                group={groupOf(member, dim)}
                                photo={photo}
                                raised={raised.has(key) || (country ? near !== null && near.governorate === governorateIdOf(member.governorate_ar) : near?.member === member)}
                                faded={lit !== null && !lit.has(key)}
                            /></g>
                        </g>
                    ))}
                {byAge?.you && <g transform={`translate(${byAge.you.x.toFixed(1)} ${byAge.you.y.toFixed(1)}) scale(${(byAge.you.scale ?? 1).toFixed(3)})`}><ReaderSeat /></g>}
            </svg>

            {!country && !byAge && (
                <p dir="rtl" className="sz-seat-text absolute left-1/2 top-[70%] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center leading-none">
                    <b className="font-display text-3xl font-extrabold md:text-6xl">{members.length}</b>
                    <span className="mt-1 text-sm text-muted-foreground md:text-lg">{memberCount(members.length).replace(/^\d+ /, '')}</span>
                </p>
            )}
            {byAge && (
                <ul dir="rtl" aria-label="الأجيال">
                    {byAge.generations.map(({ label, count, y }) => (
                        <li key={label} className="sz-seat-text absolute start-0 -translate-y-1/2 whitespace-nowrap text-xs font-bold md:text-[15px]" style={{ top: `${(y / height) * 100}%` }}>
                            {label} {count > 0 && <span className="font-normal tabular-nums text-muted-foreground">{count}</span>}
                        </li>
                    ))}
                </ul>
            )}
            {country && (
                <ul key={picture} aria-label="المحافظات" className="max-md:hidden">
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
                <div dir="rtl" aria-hidden="true" className="pointer-events-none absolute z-10 flex w-max max-w-72 items-center gap-2.5 rounded-xl bg-foreground pe-4 ps-2 text-background shadow-lg" style={{ ...at({ x: nearSpot.x, y: nearSpot.y - RADIUS * 1.2 * (nearSpot.scale ?? 1) }), transform: 'translate(-50%, -100%)' }}>
                    <MemberFace key={memberKey(near.member)} member={near.member} photo={photo && 'large'} className="my-2.5 w-14" />
                    <span className="min-w-0 py-2.5">
                        <span className="block text-sm font-bold leading-snug">{near.member.name_ar}</span>
                        <span className="block text-xs leading-snug">{[placeOf(near.member), standing(near.member)].filter(Boolean).join(' · ')}</span>
                    </span>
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
