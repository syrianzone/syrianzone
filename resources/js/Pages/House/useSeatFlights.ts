import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { HALF_WIDTH } from './tiles';

interface Place {
    x: number;
    y: number;
    width: number;
}

const FLIGHT_MS = 1300;
/** How small a seat gets on its way: small enough that crossing paths do not collide. */
const SPARK = 0.3;
const ARRIVE_MS = 450;
/** The part of the flight after which every seat is at its place, opening. */
const LANDED = 0.72;
/** Room for the ring around a seat at the edge of its picture. */
const EDGE = 6;
/** A small step inside one picture: seats slide, without the points of light. */
const STEP_MS = 280;
const FLIGHT = 'seat-flight';

const wantsStill = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where each seat's hexagon is on the screen now, also in the middle of a flight. */
function placesIn(stage: HTMLElement): Map<string, Place> {
    return new Map([...stage.querySelectorAll<SVGGElement>('[data-seat]')].map((seat) => {
        const { left, top, width } = (seat.firstElementChild as SVGUseElement).getBoundingClientRect();
        return [seat.dataset.seat as string, { x: left + width / 2, y: top + width / Math.sqrt(3), width }];
    }));
}

/** From one place to the other: shrink to a point of light, travel, open again; one that starts `hidden` appears on its way. */
function flight(from: Place, to: Place, hidden: boolean): Keyframe[] {
    const start = hidden ? { opacity: 0 } : {};
    const unit = to.width / (2 * HALF_WIDTH);
    const at = (way: number, size: number): string => {
        const scale = (from.width / to.width) * (1 - way) + way;
        return `translate(${((from.x - to.x) / unit) * (1 - way)}px, ${((from.y - to.y) / unit) * (1 - way)}px) scale(${scale * size})`;
    };
    return [
        { ...start, transform: at(0, 1), easing: 'cubic-bezier(.4,0,.6,1)' },
        { ...start, transform: at(0.01, SPARK), offset: 0.22, easing: 'cubic-bezier(.45,0,.25,1)' },
        { transform: at(0.99, SPARK), offset: LANDED, easing: 'cubic-bezier(.3,0,.2,1.2)' },
        { transform: at(1, 1) },
    ];
}

/** Straight to the next seat, or open there when it is in another line; null when it is the same one. */
function step(from: Place, to: Place): Keyframe[] | null {
    const unit = to.width / (2 * HALF_WIDTH);
    const [x, y] = [from.x - to.x, from.y - to.y];
    if (Math.hypot(x, y) < 0.5 && Math.abs(from.width - to.width) < 0.5) return null;
    // On its way there it would pass over the others.
    if (Math.abs(x) > 1.5 * to.width) return [{ transform: 'scale(0)' }, { transform: 'none' }];
    return [{ transform: `translate(${x / unit}px, ${y / unit}px) scale(${from.width / to.width})` }, { transform: 'none' }];
}

/**
 * Pictures are not equally tall, so a seat can start below or above the new
 * one, where there are words and buttons now: it is only drawn inside. Returns
 * which seats start outside; a governorate's list has no such edge.
 */
function keepInside(stage: HTMLElement): (seat: Place) => boolean {
    const picture = stage.querySelector('svg[data-picture]');
    if (!picture) return () => false;
    const edge = { clipPath: `inset(-${EDGE}px)` };
    picture.animate([edge, edge], FLIGHT_MS * LANDED);
    const { left, right, top, bottom } = picture.getBoundingClientRect();
    return ({ x, y, width }) => {
        const reach = width / Math.sqrt(3) - EDGE;
        return x - reach < left || x + reach > right || y - reach < top || y + reach > bottom;
    };
}

/**
 * The same members in another picture: when `scene` changes, every seat flies
 * from where it was to where it is. Call the returned function right before the
 * change, while the old picture is still on screen; `small` when it is only a
 * step inside the same picture.
 */
export function useSeatFlights(stage: RefObject<HTMLElement | null>, scene: string): (small?: boolean) => void {
    const before = useRef<{ seats: Map<string, Place>; small: boolean } | null>(null);

    useLayoutEffect(() => {
        const from = before.current;
        before.current = null;
        if (!from || !stage.current) return;
        const seats = [...stage.current.querySelectorAll<SVGGElement>('[data-seat]')];
        // A seat still on its way goes on from where it is, to the new place only.
        seats.flatMap((seat) => seat.getAnimations()).filter(({ id }) => id === FLIGHT).forEach((old) => old.cancel());
        const now = placesIn(stage.current);
        const startsOutside = from.small ? null : keepInside(stage.current);
        seats.forEach((seat) => {
            const key = seat.dataset.seat as string;
            const start = from.seats.get(key);
            const end = now.get(key);
            if (!start || !end) {
                seat.animate([{ opacity: 0 }, { opacity: 1 }], { id: FLIGHT, duration: ARRIVE_MS, delay: from.small ? 0 : FLIGHT_MS * 0.6, fill: 'backwards' });
                return;
            }
            const frames = startsOutside ? flight(start, end, startsOutside(start)) : step(start, end);
            if (frames) seat.animate(frames, { id: FLIGHT, duration: from.small ? STEP_MS : FLIGHT_MS, easing: from.small ? 'ease-out' : 'linear' });
        });
    }, [stage, scene]);

    return useCallback((small = false) => {
        // Several small steps can come before the picture follows: they start where the first one did.
        // Anything else still waiting is left from a change that moved no seat, such as another colour.
        if (small && before.current?.small) return;
        before.current = stage.current && !wantsStill()
            ? { seats: placesIn(stage.current), small }
            : null;
    }, [stage]);
}
