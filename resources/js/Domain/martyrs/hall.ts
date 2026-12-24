/**
 * How far back a block sits on a phone, from 0 (out of the wall, in the middle) to 1
 * (back in it), by its distance from the middle in blocks. Eased at both ends, so a
 * block leaves and arrives softly.
 */
export function blockStand(away: number) {
    const far = Math.min(Math.abs(away), 1);
    return far * far * (3 - 2 * far);
}

/** How quickly a glide settles; about a second for a step. */
const PULL = 6;

/**
 * One frame of a glide: a critically damped spring, solved exactly, so it neither
 * overshoots nor depends on the frame rate, and a new goal midway keeps the speed.
 */
export function glide({ offset, speed }: { offset: number; speed: number }, goal: number, seconds: number) {
    const away = offset - goal;
    const pull = (speed + PULL * away) * seconds;
    const fade = Math.exp(-PULL * seconds);
    return { offset: goal + (away + pull) * fade, speed: (speed - PULL * pull) * fade };
}
