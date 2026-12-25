import { memo } from 'react';
import { cn } from '@/Lib/utils';
import { seatColor, toneOf } from './dimensions';
import { memberKey, type HouseMember } from './roster';
import { EDGE, HALF_WIDTH as W, RADIUS as R, SQUASH } from './tiles';

const points = (list: ReadonlyArray<readonly [number, number]>): string => list.map((pair) => pair.map((n) => n.toFixed(2)).join()).join(' ');
/** The corners of a hexagon from the top one round to the right, `q` as tall as a regular one. */
const hexagon = (q: number): Array<[number, number]> => [[0, -R * q], [W, (-R * q) / 2], [W, (R * q) / 2], [0, R * q], [-W, (R * q) / 2], [-W, (-R * q) / 2]];
/** Head and shoulders. */
const figure = (q: number): string =>
    `M${-R * 0.24} ${-R * 0.24 * q}a${R * 0.24} ${R * 0.245 * q} 0 1 0 ${R * 0.48} 0a${R * 0.24} ${R * 0.245 * q} 0 1 0 ${-R * 0.48} 0Z`
    + `M${-R * 0.45} ${R * 0.6 * q}C${-R * 0.45} ${R * 0.12 * q} ${R * 0.45} ${R * 0.12 * q} ${R * 0.45} ${R * 0.6 * q}L0 ${R * 0.86 * q}Z`;

/** A photo is cut by the tile's sides and foot, never above: the head rises out of it. */
const PHOTO = { tile: 2.31 * R, card: 2.68 * R };
const headroom = (q: number): Array<[number, number]> => {
    const [, right, rightFoot, foot, leftFoot, left] = hexagon(q);
    return [[-W * 1.15, -3 * R], [W * 1.15, -3 * R], [W * 1.15, right[1]], right, rightFoot, foot, leftFoot, left, [-W * 1.15, left[1]]];
};

/** The shapes every seat is made of, once per page: a tile lying on the map, and the same tile held up as a card. */
export function SeatShapes() {
    const tile = hexagon(SQUASH);
    const edge = [tile[5], tile[4], [tile[4][0], tile[4][1] + EDGE], [0, tile[3][1] + EDGE], [tile[2][0], tile[2][1] + EDGE], tile[1]] as Array<[number, number]>;
    return (
        <svg aria-hidden="true" focusable="false" width="0" height="0" className="absolute">
            <defs>
                <linearGradient id="seat-light" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="white" stopOpacity="0.24" />
                    <stop offset="0.5" stopColor="white" stopOpacity="0" />
                    <stop offset="1" stopColor="black" stopOpacity="0.16" />
                </linearGradient>
                <g id="seat-tile">
                    <polygon points={points(edge)} fill="var(--seat)" />
                    <polygon points={points(edge)} fill="hsl(var(--background))" fillOpacity="0.55" />
                    <polygon points={points(tile)} fill="var(--seat)" />
                    <polygon points={points(tile)} fill="url(#seat-light)" />
                </g>
                <g id="seat-card">
                    <polygon points={points(hexagon(1))} fill="var(--seat)" />
                    <polygon points={points(hexagon(1))} fill="url(#seat-light)" />
                </g>
                <path id="seat-tile-figure" d={figure(SQUASH)} fill="var(--seat-ink)" />
                <path id="seat-card-figure" d={figure(1)} fill="var(--seat-ink)" />
                {(['tile', 'card'] as const).map((shape) => {
                    const corners = hexagon(shape === 'tile' ? SQUASH : 1);
                    return (
                        <g key={shape} fill="none" stroke="var(--seat)" strokeWidth="2.2" strokeLinejoin="round">
                            <polygon id={`seat-${shape}-rim`} points={points(corners)} />
                            <polyline id={`seat-${shape}-lap`} points={points(corners.slice(1))} />
                        </g>
                    );
                })}
                <clipPath id="seat-tile-photo"><polygon points={points(headroom(SQUASH))} /></clipPath>
                <clipPath id="seat-card-photo"><polygon points={points(headroom(1))} /></clipPath>
            </defs>
        </svg>
    );
}

/** A group's colour and figure, beside its name. */
export function SeatSwatch({ group }: { group: string }) {
    return (
        <svg viewBox={`${-W} ${-R} ${2 * W} ${2 * R}`} aria-hidden="true" className="h-5 w-auto flex-none min-[350px]:h-6" style={seatColor(toneOf(group))}>
            <use href="#seat-card" />
            <use href="#seat-card-figure" />
        </svg>
    );
}

interface Props {
    member: HouseMember;
    /** The group the colour stands for. */
    group: string;
    shape: 'tile' | 'card';
    raised?: boolean;
    faded?: boolean;
}

/** One member, drawn around 0,0. `useSeatFlights` moves it from picture to picture. */
export const Seat = memo(function Seat({ member, group, shape, raised = false, faded = false }: Props) {
    const size = PHOTO[shape];
    const top = -R * (shape === 'tile' ? SQUASH : 1) - 0.2 * R - 0.07 * size;
    return (
        <g data-seat={memberKey(member)} className={cn('sz-seat', raised && 'sz-seat-raised', faded && 'sz-seat-faded')} style={seatColor(toneOf(group))}>
            <use href={`#seat-${shape}`} />
            {member.portrait_url ? (
                <>
                    <use href={`#seat-${shape}-rim`} />
                    <image href={member.portrait_url} x={-size / 2} y={top} width={size} height={size} clipPath={`url(#seat-${shape}-photo)`} />
                    <use href={`#seat-${shape}-lap`} />
                </>
            ) : <use href={`#seat-${shape}-figure`} />}
        </g>
    );
});
