import { memo, type CSSProperties } from 'react';
import { cn } from '@/Lib/utils';
import { seatColor, toneOf } from './dimensions';
import { usePortrait, type PortraitSize } from './portraits';
import { memberKey, type HouseMember } from './roster';
import { FIGURE, PHOTO, points, SEAT, WINDOW } from './shapes';
import { HALF_WIDTH as W, RADIUS as R } from './tiles';

/** The shapes every seat is made of, once per page. */
export function SeatShapes() {
    return (
        <svg aria-hidden="true" focusable="false" width="0" height="0" className="absolute">
            <defs>
                <polygon id="seat" points={points(SEAT)} fill="var(--seat)" />
                <path id="seat-figure" d={FIGURE} fill="var(--seat-ink)" />
                <polygon id="seat-ring" points={points(SEAT)} fill="none" stroke="var(--seat-ring, transparent)" strokeWidth="2.4" strokeLinejoin="round" />
                <clipPath id="seat-window"><polygon points={points(WINDOW)} /></clipPath>
            </defs>
        </svg>
    );
}

/** A group's colour and figure, beside its name. */
export function SeatSwatch({ group }: { group: string }) {
    return (
        <svg viewBox={`${-W} ${-R} ${2 * W} ${2 * R}`} aria-hidden="true" className="h-5 w-auto flex-none min-[350px]:h-6" style={seatColor(toneOf(group))}>
            <use href="#seat" />
            <use href="#seat-figure" />
        </svg>
    );
}

/** A member as a hexagon, drawn around 0,0: a photo, or a figure until there is one. */
function SeatDrawing({ member, photo }: { member: Face; photo: PortraitSize | null }) {
    const url = usePortrait(member, photo);
    return (
        <>
            <use href="#seat" />
            {url
                ? <image href={url} x={PHOTO.x} y={PHOTO.y} width={PHOTO.size} height={PHOTO.size} clipPath="url(#seat-window)" />
                : <use href="#seat-figure" />}
            <use href="#seat-ring" />
        </>
    );
}

interface Props {
    member: HouseMember;
    /** The group the colour stands for. */
    group: string;
    /** The largest photo to show; null for the figure. */
    photo: PortraitSize | null;
    raised?: boolean;
    faded?: boolean;
}

/** One member's seat. `useSeatFlights` moves it from picture to picture. */
export const Seat = memo(function Seat({ member, group, photo, raised = false, faded = false }: Props) {
    return (
        <g data-seat={memberKey(member)} className={cn('sz-seat', raised && 'sz-seat-raised', faded && 'sz-seat-faded')} style={seatColor(toneOf(group))}>
            <SeatDrawing member={member} photo={photo} />
        </g>
    );
});

/** What a seat with its ring covers. */
export const SEAT_BOX = `${-W - 1.2} ${-R - 1.4} ${2 * W + 2.4} ${2 * R + 2.8}`;

/** What it takes to draw someone's face. */
type Face = Pick<HouseMember, 'member_number' | 'name_ar' | 'selection_method'>;

/** A member's face beside their name; `SeatShapes` has to be on the page, and outside the stage `sz-seat-colors` around it. */
export function MemberFace({ member, photo, className }: { member: Face; photo: PortraitSize | null; className?: string }) {
    return (
        <svg viewBox={SEAT_BOX} aria-hidden="true" className={cn('flex-none', className)} style={seatColor(toneOf(member.selection_method))}>
            <SeatDrawing member={member} photo={photo} />
        </svg>
    );
}

/** The reader's own seat among the members: the only white one. */
export function ReaderSeat() {
    return (
        <g data-seat="you" className="sz-seat" style={{ '--seat': 'hsl(var(--foreground))' } as CSSProperties}>
            <use href="#seat" />
            <text y="5" textAnchor="middle" fontSize="15" fontWeight="700" fill="hsl(var(--background))">أنت</text>
        </g>
    );
}
