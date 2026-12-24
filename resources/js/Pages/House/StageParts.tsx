import { memo } from 'react';
import { officialInitials } from '@/Domain/govtcvs/constants';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { cn } from '@/Lib/utils';
import type { StageMotion } from './useStageMotion';
import { COUNTRY_OUTLINE, FACE_RADIUS, GOVERNORATE_LINES, GOVERNORATE_SHAPES, leaderLine, VIEW, type Zoom } from './seats';

const EASE = 'ease-[cubic-bezier(.45,0,.15,1)] motion-reduce:transition-none';

/** Stage units as a share of the stage's own width: nothing is measured, and the server draws the same picture. */
export const cq = (units: number): string => `${((units / VIEW.width) * 100).toFixed(3)}cqw`;

interface CountryProps {
    visible: boolean;
    /** The governorate up close. */
    selected: string | null;
    /** The governorate under the pointer. */
    pointed: string | null;
    zoom: Zoom | null;
    /** Seats of each governorate, for the lines to those that sit in the sea. */
    counts: ReadonlyMap<string | null, number>;
}

/** The atlas drawing under the seats: a pointer shortcut, hidden from assistive technology. The names over it are the buttons. */
export function Country({ visible, selected, pointed, zoom, counts }: CountryProps) {
    const land = (id: string): string => {
        if (zoom) return selected === id ? 'fill-sz-maps/20' : 'fill-sz-maps/5';
        return pointed === id ? 'cursor-pointer fill-sz-maps/40' : 'cursor-pointer fill-sz-maps/15';
    };
    return (
        <svg
            viewBox={`0 0 ${VIEW.width} ${VIEW.height}`}
            aria-hidden="true"
            className={cn('absolute inset-0 h-full w-full transition-opacity duration-700', EASE, visible ? 'opacity-100' : 'pointer-events-none opacity-0')}
        >
            <g
                className={cn('transition-transform duration-900', EASE)}
                style={{ transform: zoom ? `translate(${zoom.x}px, ${zoom.y}px) scale(${zoom.scale})` : 'translate(0px, 0px) scale(1)' }}
            >
                <g transform={`translate(${-VIEW.x} ${-VIEW.y})`}>
                    {/* The country's edge, so the map lies on the page like a relief. */}
                    <path d={COUNTRY_OUTLINE} transform="translate(0 7)" className={cn('fill-sz-maps/40 transition-opacity', zoom && 'opacity-0')} />
                    <path d={COUNTRY_OUTLINE} className="fill-card" />
                    {GOVERNORATE_SHAPES.map(({ id, d }) => (
                        <path key={id} d={d} data-governorate={GOVERNORATES_BY_ID[id].nameAr} className={cn('transition-colors duration-200', land(id))} />
                    ))}
                    <path d={GOVERNORATE_LINES} fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="pointer-events-none stroke-card" />
                    <path d={COUNTRY_OUTLINE} fill="none" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="pointer-events-none stroke-sz-maps/60" />
                    <g className={cn('pointer-events-none stroke-sz-maps transition-opacity duration-300', zoom && 'opacity-0')}>
                        {GOVERNORATE_SHAPES.map(({ id }) => {
                            const line = leaderLine(id, counts.get(id) ?? 0);
                            return line && (
                                <g key={id}>
                                    <path d={`M${line.from.x} ${line.from.y}L${line.to.x} ${line.to.y}`} strokeWidth={1.25} vectorEffect="non-scaling-stroke" />
                                    <circle cx={line.to.x} cy={line.to.y} r={3} className="fill-sz-maps" stroke="none" />
                                </g>
                            );
                        })}
                    </g>
                </g>
            </g>
        </svg>
    );
}

export type SeatState = 'on' | 'active' | 'faded' | 'away';

interface SeatDotProps {
    name: string;
    portrait?: string | null;
    color: string;
    x: number;
    y: number;
    r: number;
    state: SeatState;
    motion: StageMotion;
    /** Close enough to show who sits here. */
    face: boolean;
}

const SEAT_OPACITY: Record<SeatState, number> = { on: 1, active: 1, faded: 0.15, away: 0 };
/** Seats travel small and grow where they land, so that they pass each other instead of piling up. */
const MOTION_SCALE: Record<StageMotion, number> = { still: 1, zoom: 1, travel: 0.4, fold: 0, unfold: 1 };
/** Milliseconds a move and a change of size take. */
const MOTION_TIMES: Record<StageMotion, readonly [move: number, size: number]> = {
    still: [0, 160],
    zoom: [900, 900],
    travel: [900, 240],
    fold: [0, 180],
    unfold: [0, 280],
};
/** The last seat of a wave starts this long after the first. */
const WAVE_MS = 320;

/** One seat: a dot that flies, and grows into its member's face. */
export const SeatDot = memo(function SeatDot({ name, portrait, color, x, y, r, state, motion, face }: SeatDotProps) {
    const active = state === 'active';
    const size = r / FACE_RADIUS;
    const [move, grow] = MOTION_TIMES[motion];
    const wait = motion === 'unfold' ? Math.round((1 - x / VIEW.width) * WAVE_MS) : 0;
    return (
        <span
            className={cn('absolute left-0 top-0 rounded-full', EASE, active && 'z-10')}
            style={{
                width: cq(FACE_RADIUS * 2),
                height: cq(FACE_RADIUS * 2),
                backgroundColor: color,
                opacity: SEAT_OPACITY[state],
                boxShadow: active ? `0 0 0 ${(2 / size).toFixed(1)}px hsl(var(--card)), 0 0 0 ${(4 / size).toFixed(1)}px hsl(var(--foreground))` : undefined,
                translate: `${cq(x - FACE_RADIUS)} ${cq(y - FACE_RADIUS)}`,
                scale: (size * MOTION_SCALE[motion]).toFixed(4),
                transitionProperty: 'translate, scale, opacity',
                transitionDuration: `${move}ms, ${grow}ms, 300ms`,
                transitionDelay: `0ms, ${wait}ms, 0ms`,
            }}
        >
            <span
                className={cn('absolute inset-[5%] flex items-center justify-center overflow-hidden rounded-full bg-card font-semibold text-foreground transition-opacity duration-500', EASE, face ? 'opacity-100' : 'opacity-0')}
                style={{ fontSize: cq(FACE_RADIUS * 0.6) }}
            >
                {face && (portrait ? <img src={portrait} alt="" className="h-full w-full object-cover" /> : officialInitials(name))}
            </span>
        </span>
    );
});
