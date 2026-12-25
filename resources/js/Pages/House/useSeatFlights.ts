import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { HALF_WIDTH, SQUASH } from './tiles';

interface Place {
    x: number;
    y: number;
    width: number;
}

const FLIGHT_MS = 1300;
/** How small a seat gets on its way: small enough that crossing paths do not collide. */
const SPARK = 0.3;
const ARRIVE_MS = 450;
const COUNTRY_MS = 900;

const wantsStill = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where each seat's hexagon is on the screen now, also in the middle of a flight. */
function placesIn(stage: HTMLElement): Map<string, Place> {
    return new Map([...stage.querySelectorAll<SVGGElement>('[data-seat]')].map((seat) => {
        const shape = seat.firstElementChild as SVGUseElement;
        const { left, top, width } = shape.getBoundingClientRect();
        const squash = shape.getAttribute('href') === '#seat-tile' ? SQUASH : 1;
        return [seat.dataset.seat as string, { x: left + width / 2, y: top + (width / Math.sqrt(3)) * squash, width }];
    }));
}

/** From one place to the other: shrink to a point of light, travel, open again. */
function flight(from: Place, to: Place): Keyframe[] {
    const unit = to.width / (2 * HALF_WIDTH);
    const at = (way: number, size: number): string => {
        const scale = (from.width / to.width) * (1 - way) + way;
        return `translate(${((from.x - to.x) / unit) * (1 - way)}px, ${((from.y - to.y) / unit) * (1 - way)}px) scale(${scale * size})`;
    };
    return [
        { transform: at(0, 1), easing: 'cubic-bezier(.4,0,.6,1)' },
        { transform: at(0.01, SPARK), offset: 0.22, easing: 'cubic-bezier(.45,0,.25,1)' },
        { transform: at(0.99, SPARK), offset: 0.72, easing: 'cubic-bezier(.3,0,.2,1.2)' },
        { transform: at(1, 1) },
    ];
}

/** The whole country, where a picture shows it: the big map becomes the small one beside a governorate. */
const countryIn = (stage: HTMLElement): SVGSVGElement | null => stage.querySelector<SVGSVGElement>('svg[data-country]');

function flyCountry(country: SVGSVGElement, from: DOMRect): void {
    const to = country.getBoundingClientRect();
    if (!to.width || from.width <= to.width) return;
    country.animate(
        [{ transformOrigin: '0 0', transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})` }, { transformOrigin: '0 0', transform: 'none' }],
        { duration: COUNTRY_MS, easing: 'cubic-bezier(.5,0,.2,1)' },
    );
}

/**
 * The same members in another picture: when `scene` changes, every seat flies
 * from where it was to where it is. Call the returned function right before the
 * change, while the old picture is still on screen.
 */
export function useSeatFlights(stage: RefObject<HTMLElement | null>, scene: string): () => void {
    const before = useRef<{ seats: Map<string, Place>; country?: DOMRect } | null>(null);

    useLayoutEffect(() => {
        const from = before.current;
        before.current = null;
        if (!from || !stage.current) return;
        const now = placesIn(stage.current);
        const country = countryIn(stage.current);
        if (country && from.country) flyCountry(country, from.country);
        stage.current.querySelectorAll<SVGGElement>('[data-seat]').forEach((seat) => {
            const key = seat.dataset.seat as string;
            const start = from.seats.get(key);
            const end = now.get(key);
            if (start && end) seat.animate(flight(start, end), { duration: FLIGHT_MS });
            else seat.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ARRIVE_MS, delay: FLIGHT_MS * 0.6, fill: 'backwards' });
        });
    }, [stage, scene]);

    return useCallback(() => {
        before.current = stage.current && !wantsStill()
            ? { seats: placesIn(stage.current), country: countryIn(stage.current)?.getBoundingClientRect() }
            : null;
    }, [stage]);
}
