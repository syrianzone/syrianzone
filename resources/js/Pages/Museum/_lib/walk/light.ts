import { clamp, dot, len, smooth, sub, unit, type V } from './maths';
import { DOOR, front, HIGH, WALL, WIDE, type Hall, type Thing } from './plan';

/** Half the width of the long window in the ceiling, and the way between two of its fins. */
export const SKY = 1.45;
export const FIN = 1.25;
const SUN = unit([0.4, 1, 0.24]);

export interface Lamp {
    at: V;
    aim: V;
    inner: number;
    outer: number;
    strong: boolean;
}

/** The lamp in the ceiling that lights a piece. */
export function lampOf(thing: Thing): Lamp {
    const f = front(thing), out = thing.kind === 'frame' || thing.kind === 'relief' ? 2.1 : 1.6, size = Math.max(thing.wide, thing.tall);
    const at: V = [thing.mid[0] + f[0] * out, HIGH - 0.32, thing.mid[2] + f[2] * out];
    return { at, aim: unit(sub(thing.mid, at)), inner: Math.cos(0.08 + size * 0.06), outer: Math.cos(0.5 + size * 0.15), strong: size > 2 };
}

function spot({ at, aim, inner, outer, strong }: Lamp, p: V, n: V, day: V, night: V) {
    const l = sub(at, p), d = len(l), face = dot(n, l) / d;
    if (face <= 0) return;
    const c = -dot(l, aim) / d;
    if (c < outer) return;
    const k = (smooth(outer, inner, c) * face) / (d * d + 0.4), warm = strong ? 25 : 19;
    day[0] += 2.5 * k;
    day[1] += 2.35 * k;
    day[2] += 2.1 * k;
    night[0] += warm * k;
    night[1] += warm * 0.86 * k;
    night[2] += warm * 0.67 * k;
}

/** Darker where two surfaces meet. */
const corner = (d: number, k: number) => 1 - k * Math.exp(-Math.max(0, d) / 0.5);

/** The light that falls on a place inside a hall, by day and by night. */
export function inside(p: V, n: V, hall: Hall, lamps: Lamp[]): [V, V] {
    const { from, to } = hall, side = WIDE / 2 - Math.abs(p[0]), drop = HIGH - p[1];
    let shut = 1;
    if (n[1] < 0.5) shut *= corner(p[1], 0.3);
    if (n[1] > -0.5) shut *= corner(drop, 0.16);
    if (Math.abs(n[0]) < 0.5) shut *= corner(side, 0.28);
    if (Math.abs(n[2]) < 0.5) shut *= corner(from - p[2], 0.25) * corner(p[2] - to, 0.25);
    // A ceiling is lit by the pale floor under it.
    const soft = (n[1] < -0.5 ? 0.82 : 0.56) * shut, dim = (n[1] < -0.5 ? 0.07 : 0.046) * shut;
    const day: V = [soft, soft, soft], night: V = [dim, dim * 0.94, dim * 0.92];
    // The long window.
    const many = Math.max(4, Math.round((from - to) / 2.6));
    for (let i = 0; i < many; i++) {
        const l = sub([0, HIGH + 0.5, from + ((to - from) * (i + 0.5)) / many], p), d = len(l);
        const k = ((from - to) / many) * 1.12 * Math.max(0, dot(n, l) / d) * Math.max(0, l[1] / d) / (d * d + 1);
        day[0] += k;
        day[1] += k;
        day[2] += k * 0.985;
        night[0] += k * 0.006;
        night[1] += k * 0.009;
        night[2] += k * 0.017;
    }
    // The sun between the fins: bright bars on the floor and up one wall.
    const high = Math.max(0, dot(n, SUN));
    if (high > 0) {
        const up = (HIGH + 0.4 - p[1]) / SUN[1], x = p[0] + SUN[0] * up, z = p[2] + SUN[2] * up;
        const bar = Math.abs(((((from - z) % FIN) + FIN) % FIN) - FIN / 2);
        const k = (Math.abs(n[1]) > 0.5 ? 0.62 : 0.4) * high * smooth(SKY, SKY - 0.2, Math.abs(x)) * smooth(FIN * 0.46, FIN * 0.3, bar) * smooth(to - 0.1, to + 0.2, z) * smooth(from + 0.1, from - 0.2, z);
        day[0] += k;
        day[1] += k * 0.92;
        day[2] += k * 0.76;
    }
    // A line of light hidden along the top of each wall, and one along its foot.
    if (n[1] < 0.9) {
        const wash = Math.exp(-drop / 1.25) * (Math.abs(n[0]) > 0.5 ? 1 : 0.35);
        night[0] += 0.3 * wash;
        night[1] += 0.235 * wash;
        night[2] += 0.155 * wash;
    } else if (p[1] < 0.02) {
        const foot = Math.exp(-side / 0.42);
        night[0] += 0.2 * foot;
        night[1] += 0.15 * foot;
        night[2] += 0.095 * foot;
    }
    for (const lamp of lamps) spot(lamp, p, n, day, night);
    return [day, night];
}

const LATE = unit([-0.42, 0.62, 0.66]);

/** The light on the front of the building and the ground before it. */
export function outside(p: V, n: V): [V, V] {
    const sun = Math.max(0, dot(n, LATE)), low = 0.78 + 0.22 * smooth(0, 1.6, p[1] + (n[1] > 0.5 ? 1.6 : 0));
    const day: V = [(0.38 + 0.8 * sun) * low, (0.4 + 0.72 * sun) * low, (0.46 + 0.58 * sun) * low], night: V = [0.03 * low, 0.04 * low, 0.066 * low];
    // The hood over the door throws a slanting shadow.
    if (n[2] > 0.5 && p[2] < 0.1) {
        const dark = smooth(0.95, 0.75, Math.abs(p[0] - 0.72) / 3.4) * smooth(2.0, 2.4, p[1]) * smooth(4.35, 4.1, p[1]) * smooth(DOOR.half, DOOR.half + 0.1, Math.abs(p[0]));
        for (let i = 0; i < 3; i++) day[i] *= 1 - 0.42 * dark;
    }
    // Light grazes the wall from the ground, and falls out of the door.
    if (n[2] > 0.5) {
        const wash = Math.exp(-p[1] / 2.6) * (0.55 + 0.45 * Math.cos((p[0] * Math.PI * 2) / 1.3) ** 2) * smooth(2.4, 4, Math.abs(p[0]));
        night[0] += 0.42 * wash;
        night[1] += 0.31 * wash;
        night[2] += 0.18 * wash;
    }
    const l = sub([clamp(p[0], -DOOR.half, DOOR.half), 2.2, -WALL * 0.4], p), d = len(l), k = Math.max(0, dot(n, l) / d) / (d * d * 0.35 + 0.8);
    night[0] += 1.15 * k;
    night[1] += 0.8 * k;
    night[2] += 0.45 * k;
    return [day, night];
}
