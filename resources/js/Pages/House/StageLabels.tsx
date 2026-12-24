import type { CSSProperties } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { cn } from '@/Lib/utils';
import { memberCount } from './data';
import { MemberFace } from './MemberFace';
import { memberKey, placeOf, type HouseMember } from './roster';
import { closeUpColumns, clusterCentre, GOVERNORATE_SHAPES, mapSeats, NAMED_FACES, VIEW, type Seat } from './seats';
import { cq } from './StageParts';

export interface PlacedSeat {
    member: HouseMember;
    seat: Seat;
    /** Members outside a close-up have left the picture. */
    shown: boolean;
}

/** Text over the drawing keeps a rim of the card's colour, so a border never runs through a word. */
const RIM = '[text-shadow:0_0_2px_hsl(var(--card)),0_0_3px_hsl(var(--card)),0_0_5px_hsl(var(--card))]';
/** The names come in when the seats have landed. */
const LATE: CSSProperties = { animationDelay: '650ms', animationFillMode: 'backwards' };

/** The number the chamber holds, in its open middle. */
export function HallCount({ count }: { count: number }) {
    const [number, unit = ''] = memberCount(count).split(' ');
    return (
        <div dir="rtl" aria-hidden="true" className="pointer-events-none absolute inset-x-0 text-center" style={{ bottom: cq(VIEW.height - 384) }}>
            <span className="block font-bold leading-none tabular-nums text-foreground" style={{ fontSize: cq(68) }}>{number}</span>
            <span className="block text-muted-foreground" style={{ fontSize: `max(12px, ${cq(19)})` }}>{unit}</span>
        </div>
    );
}

/** Names that sit beside their seats, where the south leaves no room above them. */
const LABEL_SIDE: Partial<Record<string, 'left' | 'right'>> = { daraa: 'left', sweida: 'right' };

interface GovernorateNamesProps {
    counts: ReadonlyMap<string | null, number>;
    matching: ReadonlyMap<string | null, number>;
    pointed: string | null;
    onPoint: (id: string | null) => void;
    onOpen: (name: string) => void;
}

/** The map's buttons: every governorate by name, with the members the filters leave it. */
export function GovernorateNames({ counts, matching, pointed, onPoint, onOpen }: GovernorateNamesProps) {
    return GOVERNORATE_SHAPES.map(({ id }) => {
        const name = GOVERNORATES_BY_ID[id].nameAr;
        const count = matching.get(id) ?? 0;
        return (
            <button
                key={id}
                type="button"
                dir="rtl"
                data-governorate={name}
                onClick={(event) => { event.stopPropagation(); onOpen(name); }}
                onFocus={() => onPoint(id)}
                onBlur={() => onPoint(null)}
                aria-label={`${name}، ${memberCount(count)}`}
                style={{ ...labelPosition(id, counts.get(id) ?? 0), ...LATE }}
                className={cn(
                    'absolute left-0 top-0 whitespace-nowrap rounded px-1 text-[11px] font-bold leading-5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500 @min-[560px]:text-sm @min-[560px]:leading-6',
                    RIM,
                    pointed === id ? 'text-primary' : 'text-foreground',
                    count === 0 && 'text-muted-foreground',
                )}
            >
                {name} <span className="font-medium tabular-nums">{count}</span>
            </button>
        );
    });
}

function labelPosition(id: string, count: number): CSSProperties {
    const centre = clusterCentre(id);
    if (!centre) return {};
    const seats = mapSeats(id, Math.max(count, 1));
    const halfWidth = Math.max(...seats.map((seat) => seat.x + seat.r - centre.x));
    const halfHeight = Math.max(...seats.map((seat) => seat.y + seat.r - centre.y));
    const middle = `calc(${cq(centre.y)} - 50%)`;
    if (LABEL_SIDE[id] === 'left') return { translate: `calc(${cq(centre.x - halfWidth)} - 100%) ${middle}` };
    if (LABEL_SIDE[id] === 'right') return { translate: `${cq(centre.x + halfWidth)} ${middle}` };
    return { translate: `max(2px, calc(${cq(centre.x)} - 50%)) calc(${cq(centre.y - halfHeight)} - 100%)` };
}

interface CloseUpProps {
    name: string;
    placed: readonly PlacedSeat[];
    matching: ReadonlySet<string>;
    onBack: () => void;
}

/** A governorate up close: its name, the way back, and a name under each face while they fit. */
export function CloseUp({ name, placed, matching, onBack }: CloseUpProps) {
    return (
        <>
            <div dir="rtl" className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-3 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500 @min-[560px]:p-4">
                <p className="rounded-lg bg-card/90 px-2.5 py-1 text-xl font-bold text-foreground @min-[560px]:text-2xl">{name}</p>
                <Button type="button" variant="outline" size="sm" onClick={(event) => { event.stopPropagation(); onBack(); }} className="pointer-events-auto gap-1.5">
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    كل سوريا
                </Button>
            </div>
            {placed.length <= NAMED_FACES && placed.map(({ member, seat }) => (
                <span
                    key={memberKey(member)}
                    dir="rtl"
                    aria-hidden="true"
                    style={{ ...LATE, translate: `calc(${cq(seat.x)} - 50%) ${cq(seat.y + seat.r + 5)}`, width: cq(faceWidth(placed.length)) }}
                    className={cn(
                        'pointer-events-none absolute left-0 top-0 text-center text-[11px] font-semibold leading-tight text-foreground transition-opacity motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300 @min-[560px]:text-xs',
                        RIM,
                        closeUpColumns(placed.length) > 3 && 'hidden @min-[560px]:block',
                        !matching.has(memberKey(member)) && 'opacity-30',
                    )}
                >
                    {member.name_ar}
                </span>
            ))}
        </>
    );
}

const faceWidth = (count: number): number => Math.min(680 / closeUpColumns(count), 210) - 8;

interface MemberCardProps {
    member: HouseMember;
    seat: Seat;
    color: string;
    /** A pressed seat keeps its card, with a link; under the pointer it only tells. */
    pinned: boolean;
}

/** Who sits here: beside the seat on a wide stage, under the stage on a phone. */
export function MemberCard({ member, seat, color, pinned }: MemberCardProps) {
    const facts = [member.selection_method, member.birth_year && `مواليد ${member.birth_year}`].filter(Boolean);
    const below = seat.y < VIEW.height * 0.45;
    const edge = below ? seat.y + seat.r : VIEW.height - seat.y + seat.r;
    const place = { '--x': `${(seat.x / VIEW.width) * 100}%`, '--y': `${(edge / VIEW.height) * 100}%` } as CSSProperties;
    return (
        <div
            style={place}
            className={cn(
                'relative mx-3 mb-3 flex items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-lg sm:absolute sm:left-[clamp(.5rem,calc(var(--x)-9rem),calc(100%-18.5rem))] sm:z-20 sm:m-0 sm:w-72',
                below ? 'sm:top-[calc(var(--y)+.75rem)]' : 'sm:bottom-[calc(var(--y)+.75rem)]',
                !pinned && 'pointer-events-none',
            )}
        >
            <MemberFace member={member} color={color} size={48} />
            <div className="min-w-0 space-y-0.5 text-xs text-muted-foreground">
                {member.member_number ? (
                    <Link href={`/house/members/${member.member_number}`} className="block text-sm font-bold text-primary after:absolute after:inset-0 hover:underline">
                        {member.name_ar}
                    </Link>
                ) : <p className="text-sm font-bold text-foreground">{member.name_ar}</p>}
                {member.management_position && <p className="font-semibold text-foreground">{member.management_position}</p>}
                <p>{placeOf(member)}</p>
                <p className="tabular-nums">{facts.join(' · ')}</p>
            </div>
        </div>
    );
}
