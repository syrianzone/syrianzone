import { eras, piecesOf, type Era, type Piece } from '@/Domain/museum/collection';
import { add, clamp, len, sub, type V } from './maths';

/** Metres. The halls follow each other away from the front door, along -z. */
export const WIDE = 9;
export const HIGH = 5.4;
export const WALL = 0.9;
export const DOOR = { half: 1.55, high: 3.7 };
/** How far a relief hangs from its wall. */
export const HANGS = 0.09;

/** How a piece is shown: on a plinth, under glass, on the wall, in a frame, or hanging and lit. */
export type Kind = 'plinth' | 'case' | 'relief' | 'frame' | 'lamp';

export interface Thing {
    piece: Piece;
    hall: number;
    kind: Kind;
    /** Its middle. */
    mid: V;
    /** The way it looks: 0 is towards the front door. */
    face: number;
    wide: number;
    tall: number;
    /** Height of what it stands on. */
    base: number;
}

export interface Hall {
    index: number;
    era: Era;
    /** Where it begins and ends along z. */
    from: number;
    to: number;
    things: Thing[];
}

/** One place to stand: outside (hall -1), at the entrance of a hall, or in front of a piece. */
export interface Stop {
    hall: number;
    thing?: Thing;
}

export interface View {
    pos: V;
    yaw: number;
    pitch: number;
    /** Moves the picture aside on the screen, to leave room for words. */
    shift: [number, number];
}

const FIRST = 2.5, STEP = 2.4, GAP = 1, EYE = 1.62;

function kindOf({ form, rest, tall, ratio }: Piece): Kind {
    if (form === 'picture') return 'frame';
    if (rest === 'lamp') return 'lamp';
    if (Math.max(tall, tall * ratio) < 1.1) return 'case';
    return rest === 'hang' ? 'relief' : 'plinth';
}

function put(piece: Piece, hall: number, side: number, z: number): Thing {
    const kind = kindOf(piece), { tall } = piece, wide = tall * piece.ratio;
    const base = kind === 'case' ? clamp(1.42 - tall / 2, 0.98, 1.16) : kind === 'plinth' ? clamp(1.5 - tall * 0.55, 0.16, 0.95) : 0;
    const flat = kind === 'frame' || kind === 'relief';
    const x = kind === 'frame' ? WIDE / 2 : kind === 'relief' ? WIDE / 2 - HANGS : kind === 'lamp' ? 2.6 : 3.1;
    const y = kind === 'frame' ? Math.max(1.95, tall / 2 + 0.75) : kind === 'relief' ? 1.9 : kind === 'lamp' ? 2.25 : base + tall / 2;
    // What stands free turns a little towards the visitor coming in.
    return { piece, hall, kind, mid: [side * x, y, z], face: side * (flat ? -Math.PI / 2 : 0.5 - Math.PI / 2), wide, tall, base };
}

function lay(): Hall[] {
    let from = -WALL;
    return eras.map((era, index) => {
        const free = { right: from - FIRST, left: from - FIRST };
        const shown = piecesOf(era.id);
        // The last piece of all closes the last hall.
        const end = index === eras.length - 1 ? shown.pop() : undefined;
        let last = from, low = from;
        const things = shown.map((piece, i) => {
            const side = i % 2 ? 'left' : 'right', half = Math.max(0.5, (piece.tall * piece.ratio) / 2);
            const z = Math.min(last - STEP, free[side] - half);
            last = z;
            free[side] = z - half - GAP;
            low = Math.min(low, z - half);
            return put(piece, index, i % 2 ? -1 : 1, z);
        });
        const to = low - (end ? 4.2 : 1.7);
        if (end) things.push({ ...put(end, index, 1, 0), mid: [0, Math.max(2, end.tall / 2 + 0.85), to], face: 0 });
        const hall = { index, era, from, to, things };
        from = to - WALL;
        return hall;
    });
}

export const halls = lay();
export const stops: Stop[] = [{ hall: -1 }, ...halls.flatMap(({ index, things }): Stop[] => [{ hall: index }, ...things.map((thing) => ({ hall: index, thing }))])];
/** The stop at the entrance of a hall. */
export const entrance = (hall: number) => stops.findIndex((stop) => stop.hall === hall);
/** The hall a place is in, -1 outside. */
export const hallAt = (z: number) => (z > -WALL / 2 ? -1 : Math.max(0, halls.findIndex(({ to }) => z > to - WALL / 2)));

/** The stand under a piece: a turning statue stays above it, and a turning tablet inside its glass. */
export const standOf = ({ wide }: Thing) => {
    const side = Math.max(0.64, wide + 0.2);
    return { side, deep: wide > 1 ? Math.min(side, wide * 0.7 + 0.34) : side };
};

/** How far a piece sways by itself: a wide one less. */
export const swayOf = ({ kind, wide }: Thing) => (kind === 'case' ? 0.3 : Math.min(0.2, 0.32 / wide));

/** Grows from 0, and is never less than `x`. */
const atLeast = (x: number) => (x + Math.hypot(x, 0.03)) / 2;

/** Room for a turned piece: how far a relief comes off its wall, and how far a leaning statue is lifted off its stand. */
export function roomFor({ kind, wide, tall, piece }: Thing, turn: number, lean: number): { out: number; up: number } {
    if (kind === 'relief') return { out: atLeast((wide / 2) * Math.abs(Math.sin(turn)) + (tall / 2) * Math.abs(Math.sin(lean)) - HANGS + 0.02), up: 0 };
    if (kind === 'lamp' || !lean) return { out: 0, up: 0 };
    const thick = piece.outline ? wide / 2 : ((piece.deep ?? 0.25) * tall) / 2;
    return { out: 0, up: Math.max(0, thick * Math.abs(Math.sin(lean)) - (tall / 2) * (1 - Math.cos(lean))) };
}

export const front = ({ face }: Thing): V => [Math.sin(face), 0, Math.cos(face)];
const tallScreen = (aspect: number) => aspect < 1;
export const fovOf = (aspect: number) => (tallScreen(aspect) ? 1.08 : 0.8);

const towards = (from: V, to: V) => {
    const l = sub(to, from);
    return { yaw: Math.atan2(l[0], -l[2]), pitch: Math.atan2(l[1], Math.hypot(l[0], l[2])) };
};

/** How far to stand so that a piece fills this much of the screen. */
function away(thing: Thing, aspect: number, [across, up]: [number, number]) {
    const edge = thing.kind === 'case' ? 0.42 : 0.24, tan = Math.tan(fovOf(aspect) / 2);
    return Math.max((thing.tall + edge) / (2 * tan * up), (thing.wide + edge) / (2 * tan * aspect * across));
}

export function viewOf({ hall, thing }: Stop, aspect: number): View {
    const tall = tallScreen(aspect);
    if (hall < 0) return { pos: [0, 1.75, tall ? 13.6 : 14.6], yaw: 0, pitch: tall ? 0.06 : 0.115, shift: [0, tall ? 0.06 : 0] };
    if (!thing) return { pos: [0, 1.72, halls[hall].from - 0.9], yaw: 0, pitch: 0.03, shift: [0, tall ? 0.12 : 0.07] };
    const far = Math.max(1.8, away(thing, aspect, tall ? [0.86, 0.46] : [0.56, 0.7]));
    const { mid, kind, face } = thing;
    // A picture is met a little from the side one comes from.
    const angle = (kind === 'frame' || kind === 'relief') && face ? face - Math.sign(face) * 0.18 : face;
    const pos: V = [clamp(mid[0] + Math.sin(angle) * far, 0.7 - WIDE / 2, WIDE / 2 - 0.7), EYE + (mid[1] - EYE) * 0.55, Math.min(mid[2] + Math.cos(angle) * far, halls[hall].from - 0.4)];
    return { pos, ...towards(pos, mid), shift: tall ? [0, 0.37] : [-0.3, 0.1] };
}

/** Closer to a piece, beside its story. `zoom` brings it nearer still, `slide` looks along it. */
export function closeOf(thing: Thing, aspect: number, zoom = 1, slide: [number, number] = [0, 0]): View {
    const tall = tallScreen(aspect), start = viewOf({ hall: thing.hall, thing }, aspect).pos;
    const far = away(thing, aspect, tall ? [0.9, 0.38] : [0.58, 0.84]) / zoom, f = front(thing);
    const flat = thing.kind === 'frame' || thing.kind === 'relief', back = sub(start, thing.mid), l = len(back) || 1;
    const way: V = flat ? f : [back[0] / l, back[1] / l, back[2] / l];
    const mid = add(add(thing.mid, [f[2], 0, -f[0]], slide[0]), [0, 1, 0], slide[1]), pos = add(mid, way, far);
    return { pos: [clamp(pos[0], 0.4 - WIDE / 2, WIDE / 2 - 0.4), Math.max(0.5, pos[1]), pos[2]], ...towards(pos, mid), shift: tall ? [0, 0.5] : [-0.34, 0.02] };
}
