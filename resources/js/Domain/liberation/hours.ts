import { HOURS_CELL, LAND_BOX, STORY_END, STORY_START, storyTime } from './clock';

/** When each point of the country changed hands, on the story's clock; built by scripts/liberation/build_land.py. */
export interface Hours {
    cols: number;
    rows: number;
    /** When each point left the regime, when the SDF took it, and when it joined the state. */
    fallen: Float32Array;
    taken: Float32Array;
    joined: Float32Array;
    /** 1 the occupied Golan, 2 the buffer zone, 3 Suwayda, 9 outside the country, 0 the rest. */
    zones: Uint8Array;
    seams: Uint8Array;
    high: Uint8Array;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Reads the packed grids: three of hours, each as high and low bytes of the steps along a row, then three of bytes. */
export function unpackHours(bytes: Uint8Array): Hours {
    const cols = Math.round(LAND_BOX[2] / HOURS_CELL);
    const rows = Math.round(LAND_BOX[3] / HOURS_CELL);
    const size = cols * rows;
    const hours = [0, 1, 2].map((n) => {
        const out = new Float32Array(size);
        const at = n * size * 2;
        for (let y = 0, i = 0; y < rows; y++) {
            let value = 0;
            for (let x = 0; x < cols; x++, i++) {
                value = ((value + (bytes[at + i] << 8) + bytes[at + size + i]) << 16) >> 16;
                out[i] = value / 32;
            }
        }
        return out;
    });
    const grid = (n: number) => bytes.subarray(size * (6 + n), size * (7 + n));
    return { cols, rows, fallen: hours[0], taken: hours[1], joined: hours[2], zones: grid(0), seams: grid(1), high: grid(2) };
}

/** A grid's value at a point of the drawing, between its cells. */
export function readGrid(hours: Hours, grid: ArrayLike<number>, x: number, y: number): number {
    const px = clamp((x - LAND_BOX[0]) / HOURS_CELL - 0.5, 0, hours.cols - 1.001);
    const py = clamp((y - LAND_BOX[1]) / HOURS_CELL - 0.5, 0, hours.rows - 1.001);
    const [ix, iy] = [Math.floor(px), Math.floor(py)];
    const [fx, fy] = [px - ix, py - iy];
    const i = iy * hours.cols + ix;
    return (grid[i] * (1 - fx) + grid[i + 1] * fx) * (1 - fy) + (grid[i + hours.cols] * (1 - fx) + grid[i + hours.cols + 1] * fx) * fy;
}

export const nearCell = (hours: Hours, x: number, y: number): number =>
    clamp(Math.floor((y - LAND_BOX[1]) / HOURS_CELL), 0, hours.rows - 1) * hours.cols + clamp(Math.floor((x - LAND_BOX[0]) / HOURS_CELL), 0, hours.cols - 1);

/** Who held a place, and when it became part of the state. */
export type Fate =
    | { kind: 'before' }
    /** Taken from the regime, or left by the SDF during those days. */
    | { kind: 'battle'; at: number }
    /** East of the Euphrates in 2026; from February on it was by agreement. */
    | { kind: 'joined'; at: number; accord: boolean }
    | { kind: 'occupied' };

const BATTLE_END = storyTime('2024-12-12T00:00');
const ACCORD = storyTime('2026-01-31T00:00');

export function fateOf(hours: Hours, x: number, y: number): Fate {
    const i = nearCell(hours, x, y);
    if (hours.zones[i] === 1) return { kind: 'occupied' };
    const [fallen, taken, joined] = [hours.fallen[i], hours.taken[i], hours.joined[i]];
    const sdf = taken < joined && taken < BATTLE_END;
    if (sdf) return joined > BATTLE_END ? { kind: 'joined', at: joined, accord: joined > ACCORD } : { kind: 'battle', at: joined };
    return fallen <= 0 ? { kind: 'before' } : { kind: 'battle', at: fallen };
}

export interface Shares {
    free: number;
    regime: number;
    sdf: number;
    /** Outside the state: the occupied Golan, then the buffer zone, then Suwayda. */
    apart: number;
}

/** From when a zone lies outside the state; the land is hatched at the same hours (`_lib/shaders.ts`). */
const APART_FROM: Record<number, number> = { 1: STORY_START, 2: storyTime('2024-12-08T12:00'), 3: storyTime('2025-07-16T00:00') };

/** The part of the country each side held at every hour of the story, 0..1. */
export function sharesOverTime(hours: Hours): (t: number) => Shares {
    const from = Math.floor(STORY_START);
    const steps = Math.ceil(STORY_END) - from + 2;
    const regime = new Float64Array(steps);
    const sdf = new Float64Array(steps);
    const apart = new Float64Array(steps);
    const slot = (t: number) => clamp(Math.ceil(t) - from, 0, steps - 1);
    let land = 0;
    const hold = (side: Float64Array, a: number, b: number) => {
        if (b <= a) return;
        side[slot(a)] += 1;
        side[slot(b)] -= 1;
    };
    for (let i = 0; i < hours.fallen.length; i++) {
        if (hours.zones[i] === 9) continue;
        land += 1;
        const leaves = APART_FROM[hours.zones[i]] ?? Infinity;
        if (leaves < Infinity) hold(apart, leaves, STORY_END + 1);
        if (leaves === STORY_START) continue;
        const [fallen, taken, joined] = [hours.fallen[i], hours.taken[i], hours.joined[i]];
        // Before the first hour the lines stand where they stood on its eve.
        const start = taken <= 0 ? from : taken;
        const end = fallen <= 0 ? from : fallen;
        if (joined > start) {
            hold(sdf, start, joined);
            hold(regime, from, Math.min(end, start));
            hold(regime, joined, end);
        } else hold(regime, from, end);
    }
    for (let i = 1; i < steps; i++) {
        regime[i] += regime[i - 1];
        sdf[i] += sdf[i - 1];
        apart[i] += apart[i - 1];
    }
    return (t) => {
        const i = clamp(Math.floor(t) - from, 0, steps - 1);
        const [r, k, a] = [regime[i] / land, sdf[i] / land, apart[i] / land];
        return { regime: r, sdf: k, apart: a, free: 1 - r - k - a };
    };
}

/** How many of the places had left the regime since the battle began; the SDF's own before it are not among them. */
export function freedOverTime(hours: Hours, places: readonly { x: number; y: number }[]): (t: number) => number {
    const left = ({ x, y }: { x: number; y: number }) => {
        const i = nearCell(hours, x, y);
        const [fallen, taken] = [hours.fallen[i], hours.taken[i]];
        return taken < hours.joined[i] ? Math.min(fallen, taken) : fallen;
    };
    const times = places.map(left).filter((t) => t > 0).sort((a, b) => a - b);
    return (t) => {
        let [low, high] = [0, times.length];
        while (low < high) {
            const middle = (low + high) >> 1;
            if (times[middle] <= t) low = middle + 1;
            else high = middle;
        }
        return low;
    };
}
