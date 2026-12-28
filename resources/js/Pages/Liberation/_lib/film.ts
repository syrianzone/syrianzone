import { BEATS, CAMERA } from '@/Domain/liberation/story';
import type { Telling } from '@/Domain/liberation/voice';
import type { View } from './camera';

/** The film: seconds of watching, and where the story and the camera are at each. */
const STOPS = CAMERA.map((stop, i) => ({ ...stop, sec: CAMERA.slice(0, i + 1).reduce((sum, { sec }) => sum + sec, 0) }));
export const FILM_SECONDS = STOPS[STOPS.length - 1].sec;

const PARTS = ['x', 'y', 'far', 'pitch', 'turn'] as const;
const read = (stop: View, part: (typeof PARTS)[number]) => (part === 'far' ? Math.log(stop.far) : stop[part]);

function indexAt(sec: number): number {
    let i = 0;
    while (i < STOPS.length - 2 && STOPS[i + 1].sec <= sec) i++;
    return i;
}

/** Where the camera is at a second: it passes through every stop without halting at it. */
export function filmAt(sec: number, still = false): { t: number; view: View } {
    const i = indexAt(sec);
    const [a, b] = [STOPS[i], STOPS[i + 1]];
    const span = b.sec - a.sec;
    const k = Math.min(1, Math.max(0, (sec - a.sec) / span));
    const t = a.t + (b.t - a.t) * k;
    // With reduced motion the picture holds, and changes with a cut.
    if (still) return { t, view: k < 1 ? b : STOPS[Math.min(STOPS.length - 1, i + 2)] };
    const [before, after] = [STOPS[Math.max(0, i - 1)], STOPS[Math.min(STOPS.length - 1, i + 2)]];
    const view = {} as View;
    for (const part of PARTS) {
        const [p0, p1] = [read(a, part), read(b, part)];
        const m0 = ((p1 - read(before, part)) / Math.max(0.001, b.sec - before.sec)) * span * (i > 0 ? 1 : 0);
        const m1 = ((read(after, part) - p0) / Math.max(0.001, after.sec - a.sec)) * span * (i < STOPS.length - 2 ? 1 : 0);
        const value = (2 * k ** 3 - 3 * k ** 2 + 1) * p0 + (k ** 3 - 2 * k ** 2 + k) * m0 + (3 * k ** 2 - 2 * k ** 3) * p1 + (k ** 3 - k ** 2) * m1;
        view[part] = part === 'far' ? Math.exp(value) : value;
    }
    return { t, view };
}

/** The second of the film at which the story reaches `t`. */
export function secondAt(t: number): number {
    const i = Math.max(0, STOPS.findIndex((stop) => stop.t > t) - 1);
    if (t >= STOPS[STOPS.length - 1].t) return FILM_SECONDS;
    const [a, b] = [STOPS[i], STOPS[i + 1]];
    return a.sec + ((t - a.t) / (b.t - a.t)) * (b.sec - a.sec);
}

const SHOWN = BEATS.map(({ t }) => secondAt(t));
/** The second of the film at which a caption appears. */
export const startOf = (beat: number): number => SHOWN[beat];
/** The second of the film at which a caption gives way to the next. */
export const endOf = (beat: number): number => SHOWN[beat + 1] ?? FILM_SECONDS;

/** Where the film is when the narrator is `at` seconds into a chapter, and how many seconds of film pass there in a second of voice. */
export function filmWith(telling: Telling, at: number): { second: number; pace: number } {
    const k = Math.max(0, telling.starts.findLastIndex((start) => start <= at));
    const [from, to] = [telling.starts[k], telling.starts[k + 1] ?? telling.seconds];
    const beat = telling.first + k;
    const pace = (endOf(beat) - startOf(beat)) / (to - from);
    return { second: Math.min(endOf(beat), startOf(beat) + (at - from) * pace), pace };
}
