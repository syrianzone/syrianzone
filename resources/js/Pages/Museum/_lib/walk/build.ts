import { FIN, inside, lampOf, outside, SKY, type Lamp } from './light';
import { add, cross, len, paint, sub, unit, type V } from './maths';
import { SURFACE, VEIL, type Chunk, type Material, type Mesh, type Veil } from './mesh';
import { DOOR, front, halls, HIGH, standOf, WALL, WIDE, type Hall, type Thing } from './plan';

type Quad = [V, V, V, V];
type Tint = [V, V];
type Light = (p: V, n: V) => Tint;
interface Way {
    step?: number;
    shine?: number;
    uv?: (p: V, s: number, t: number) => [number, number];
}

const both = (day: string, night = day): Tint => [paint(day), paint(night)];
const even = (day: number, night: V): Light => () => [[day, day, day], night];
const SHINES: Light = () => [[1, 1, 1], [1, 1, 1]];

const BRONZE = both('#4d4339', '#54422f');
const BLACK = both('#2b2927', '#26221f');
const BRASS = both('#d9a951', '#f0c06a');
const PALE = both('#f7f5f0', '#cfc4b6');

/** The colour of each era's walls, by day and by night. */
const WALLS: Record<string, Tint> = {
    beginnings: both('#e2c7b4', '#74503e'),
    mari: both('#e8d8ba', '#735c40'),
    ugarit: both('#bcd2d0', '#2b5a5f'),
    aram: both('#cdcdca', '#4a4d54'),
    palmyra: both('#e9d2b8', '#7a5a3b'),
    rome: both('#dcc0b9', '#663a42'),
    umayyad: both('#cfd7bb', '#495a3e'),
    abbasid: both('#cfc5d8', '#4d4063'),
    ayyubid: both('#b7d3cc', '#265a57'),
    mamluk: both('#e8d1a8', '#6f4d2a'),
    ottoman: both('#b8c8dc', '#2e4a70'),
};
const wallOf = (hall: Hall) => WALLS[hall.era.id] ?? PALE;

class Heap {
    corners: number[] = [];
    order: number[] = [];

    quad(first: number, across: number, up: number) {
        for (let j = 0; j < up; j++) {
            for (let i = 0; i < across; i++) {
                const a = first + j * (across + 1) + i, b = a + across + 1;
                this.order.push(a, a + 1, b + 1, a, b + 1, b);
            }
        }
    }

    done = (): Mesh => ({ corners: new Float32Array(this.corners), order: new Uint32Array(this.order) });
}

/** Lays a surface into a heap, cut fine enough to carry its light. */
function patch(heap: Heap, c: Quad, n: V, light: Light, tint: Tint, { step = 0.35, shine = 0, uv = () => [0, 0] }: Way = {}) {
    const across = Math.max(1, Math.ceil(Math.max(len(sub(c[1], c[0])), len(sub(c[2], c[3]))) / step));
    const up = Math.max(1, Math.ceil(Math.max(len(sub(c[3], c[0])), len(sub(c[2], c[1]))) / step));
    const first = heap.corners.length / SURFACE;
    for (let j = 0; j <= up; j++) {
        for (let i = 0; i <= across; i++) {
            const s = i / across, t = j / up;
            const p = [0, 1, 2].map((k) => (c[0][k] * (1 - s) + c[1][k] * s) * (1 - t) + (c[3][k] * (1 - s) + c[2][k] * s) * t) as V;
            const [day, night] = light(p, n), [u, v] = uv(p, s, t);
            heap.corners.push(...p, u, v, day[0] * tint[0][0], day[1] * tint[0][1], day[2] * tint[0][2], night[0] * tint[1][0], night[1] * tint[1][1], night[2] * tint[1][2], shine);
        }
    }
    heap.quad(first, across, up);
}

/** A box along the axes, or turned by an angle round its middle. */
function box(heap: Heap, mid: V, size: V, light: Light, tint: Tint, turn = 0, step = 0.4) {
    const [a, b, c] = size.map((x) => x / 2), cs = Math.cos(turn), sn = Math.sin(turn);
    const at = (x: number, y: number, z: number): V => [mid[0] + x * cs + z * sn, mid[1] + y, mid[2] - x * sn + z * cs];
    const way = (x: number, z: number): V => [x * cs + z * sn, 0, -x * sn + z * cs];
    const side = (q: Quad, n: V) => patch(heap, q, n, light, tint, { step });
    side([at(-a, -b, c), at(a, -b, c), at(a, b, c), at(-a, b, c)], way(0, 1));
    side([at(a, -b, -c), at(-a, -b, -c), at(-a, b, -c), at(a, b, -c)], way(0, -1));
    side([at(a, -b, c), at(a, -b, -c), at(a, b, -c), at(a, b, c)], way(1, 0));
    side([at(-a, -b, -c), at(-a, -b, c), at(-a, b, c), at(-a, b, -c)], way(-1, 0));
    side([at(-a, b, c), at(a, b, c), at(a, b, -c), at(-a, b, -c)], [0, 1, 0]);
    if (mid[1] - b > 0.02) side([at(-a, -b, -c), at(a, -b, -c), at(a, -b, c), at(-a, -b, c)], [0, -1, 0]);
}

function veil(heap: Heap, c: Quad, uv: [number, number][], strength: number) {
    const first = heap.corners.length / VEIL;
    c.forEach((p, i) => heap.corners.push(...p, ...uv[i], strength));
    heap.quad(first, 1, 1);
    // A quad is laid row by row: its last two corners change places.
    const at = (first + 2) * VEIL, row = heap.corners.splice(at, VEIL);
    heap.corners.push(...row);
}
const ROUND: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const WHOLE: [number, number][] = [[0, 1], [1, 1], [1, 0], [0, 0]];

class Part {
    readonly surfaces: Record<Material, Heap> = { slab: new Heap(), panel: new Heap(), plaster: new Heap(), plain: new Heap() };
    readonly floor = new Heap();
    readonly door = new Heap();
    readonly pictures: Record<string, Heap> = {};
    readonly veils: Record<Veil, Heap> = { shade: new Heap(), beam: new Heap(), glass: new Heap(), halo: new Heap() };

    done(): Chunk {
        const meshes = <K extends string>(heaps: Record<K, Heap>) =>
            Object.fromEntries(Object.entries<Heap>(heaps).filter(([, heap]) => heap.order.length).map(([name, heap]) => [name, heap.done()])) as Record<K, Mesh>;
        return { surfaces: meshes(this.surfaces), floor: this.floor.done(), door: this.door.done(), pictures: meshes(this.pictures), veils: meshes(this.veils) };
    }
}

const slabs = (p: V): [number, number] => [p[0] / 3 + 0.5, p[2] / 3];

/** The way through a wall, its lit edge, and the sliding door in it, coloured by the hall behind it. */
function gate(part: Part, z: number, behind: Tint, edge: number) {
    const { half, high } = DOOR, end = z - WALL, { plain } = part.surfaces, soft = even(0.62, [0.34, 0.27, 0.19]);
    for (const s of [-1, 1]) patch(plain, [[s * half, 0, z], [s * half, 0, end], [s * half, high, end], [s * half, high, z]], [-s, 0, 0], soft, BRONZE);
    patch(plain, [[-half, high, z], [half, high, z], [half, high, end], [-half, high, end]], [0, -1, 0], soft, BRONZE);
    patch(part.floor, [[-half, 0, z], [half, 0, z], [half, 0, end], [-half, 0, end]], [0, 1, 0], soft, PALE, { shine: 0.8, uv: slabs });
    // A thin line of light round the opening.
    const lit: Tint = [[1.15, 1.1, 1], [1.5, 1.16, 0.74]], k = 0.028, e = z + edge * 0.006, n: V = [0, 0, edge];
    for (const s of [-1, 1]) patch(plain, [[s * half, 0, e], [s * (half + k), 0, e], [s * (half + k), high + k, e], [s * half, high + k, e]], n, SHINES, lit);
    patch(plain, [[-half, high, e], [half, high, e], [half, high + k, e], [-half, high + k, e]], n, SHINES, lit);

    const { door } = part, frame = even(0.6, [0.36, 0.29, 0.2]), glass: Light = (p) => {
        const up = 0.55 + 0.45 * Math.sin((Math.PI * p[1]) / high), day = 0.92 * up;
        return [[day, day, day], [1.15 * up, 0.98 * up, 0.74 * up]];
    };
    for (const d of [0.03, -0.03]) patch(door, [[0, 0, d], [half, 0, d], [half, high, d], [0, high, d]], [0, 0, Math.sign(d)], glass, behind);
    for (const x of [0.03, half / 2, half - 0.03]) box(door, [x, high / 2, 0], [x === half / 2 ? 0.02 : 0.06, high, 0.09], frame, BRONZE);
    for (const y of [0.05, high - 0.04]) box(door, [half / 2, y, 0], [half, 0.09, 0.09], frame, BRONZE);
    box(door, [0.12, 1.25, 0.08], [0.035, 1.3, 0.035], even(0.8, [0.7, 0.62, 0.5]), BRASS);
}

/** A wall across the way, with the opening of the gate or whole. */
function across(heap: Heap, z: number, way: 1 | -1, wide: number, high: number, light: Light, tint: Tint, uv: Way['uv'], open: boolean, step = 0.35) {
    const wall = (x0: number, x1: number, y0: number, y1: number) => patch(heap, [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [0, 0, way], light, tint, { uv, step });
    if (!open) return wall(-wide, wide, 0, high);
    wall(-wide, -DOOR.half, 0, high);
    wall(DOOR.half, wide, 0, high);
    wall(-DOOR.half, DOOR.half, DOOR.high, high);
}

/** The slim black frame of a picture, and the picture in its light. */
function framed(part: Part, thing: Thing, light: Light) {
    const f = front(thing), r: V = [f[2], 0, -f[0]], at = (x: number, y: number, d: number): V => add(add([thing.mid[0], thing.mid[1] + y, thing.mid[2]], r, x), f, d);
    const w = thing.wide / 2, h = thing.tall / 2, bar = 0.045, deep = 0.075, turn = thing.face;
    for (const s of [-1, 1]) {
        box(part.surfaces.plain, at(s * (w + bar / 2), 0, deep / 2), [bar, thing.tall + bar * 2, deep], light, BLACK, turn);
        box(part.surfaces.plain, at(0, s * (h + bar / 2), deep / 2), [thing.wide, bar, deep], light, BLACK, turn);
    }
    const heap = (part.pictures[thing.piece.id] = new Heap()), white = both('#ffffff', '#fff1da');
    patch(heap, [at(-w, -h, 0.03), at(w, -h, 0.03), at(w, h, 0.03), at(-w, h, 0.03)], f, light, white, { uv: (_, s, t) => [s, 1 - t] });
    // Even enough to be read from edge to edge.
    const [day, night] = light(thing.mid, f), v = heap.corners;
    for (let i = 0; i < v.length; i += SURFACE) {
        for (let k = 0; k < 3; k++) {
            v[i + 5 + k] = 0.38 * (v[i + 5 + k] / day[1]) + 0.57 * (day[k] / day[1]);
            v[i + 8 + k] = 0.32 * (v[i + 8 + k] / Math.max(0.01, night[1])) + 0.52 * white[1][k] * Math.sqrt(night[k] / night[1]);
        }
    }
}

function lampBody(part: Part, { at, aim }: Lamp) {
    const { plain } = part.surfaces, dark = even(0.5, [0.2, 0.18, 0.16]), back = add(at, aim, -0.1);
    box(plain, back, [0.1, 0.1, 0.2], dark, BLACK, Math.atan2(aim[0], aim[2]));
    box(plain, [back[0], (back[1] + HIGH) / 2, back[2]], [0.02, HIGH - back[1], 0.02], dark, BLACK);
}

/** What stands under a piece, the glass over it, and the shadow it leaves. */
function stand(part: Part, thing: Thing, light: Light) {
    const { mid, wide, tall, base, kind, face } = thing, f = front(thing), r: V = [f[2], 0, -f[0]];
    const at = (x: number, y: number, d: number): V => add(add([mid[0], y, mid[2]], r, x), f, d);
    const flat = (w: number, d: number, y: number): Quad => [at(-w, y, d), at(w, y, d), at(w, y, -d), at(-w, y, -d)];
    const upright = (w: number, h: number, y: number, d: number): Quad => [at(-w, y - h, d), at(w, y - h, d), at(w, y + h, d), at(-w, y + h, d)];
    const { shade, glass, halo } = part.veils;
    if (kind === 'frame') return veil(shade, upright(wide / 2 + 0.5, tall / 2 + 0.5, mid[1] - 0.12, 0.012), ROUND, 0.45);
    if (kind === 'relief') return veil(shade, upright(wide / 2 + 0.2, tall / 2 + 0.2, mid[1] - 0.12, -0.078), ROUND, 0.62);
    if (kind === 'lamp') {
        box(part.surfaces.plain, [mid[0], (mid[1] + tall / 2 + HIGH) / 2, mid[2]], [0.012, HIGH - mid[1] - tall / 2, 0.012], even(0.6, [0.5, 0.4, 0.25]), BRASS);
        const g: V = [-Math.sign(mid[0]) * 0.86, 0, 0.5], q: V = [g[2], 0, -g[0]], spread = (x: number, y: number): V => add([mid[0], mid[1] + y, mid[2]], q, x);
        return veil(halo, [spread(-1.5, -1.5), spread(1.5, -1.5), spread(1.5, 1.5), spread(-1.5, 1.5)], ROUND, 1);
    }
    const { side, deep } = standOf(thing);
    box(part.surfaces.plain, [mid[0], base / 2 + 0.03, mid[2]], [side, base - 0.06, deep], light, PALE, face, 0.16);
    box(part.surfaces.plain, [mid[0], 0.03, mid[2]], [side - 0.09, 0.06, deep - 0.09], light, BLACK, face);
    veil(shade, flat(side * 0.86, deep * 0.86, 0.006), ROUND, 0.75);
    veil(shade, flat(wide * 0.62, Math.min(deep * 0.48, wide * 0.42), base + 0.004), ROUND, 0.55);
    if (kind !== 'case') return;
    const s = side / 2, d = deep / 2, y0 = base, y1 = base + tall + 0.2;
    for (const [a, b] of [[[-s, d], [s, d]], [[s, d], [s, -d]], [[s, -d], [-s, -d]], [[-s, -d], [-s, d]]]) veil(glass, [at(a[0], y0, a[1]), at(b[0], y0, b[1]), at(b[0], y1, b[1]), at(a[0], y1, a[1])], WHOLE, 1);
}

function buildHall(hall: Hall): Chunk {
    const part = new Part(), { from, to, things } = hall, { plaster, plain } = part.surfaces, w = WIDE / 2, long = from - to, mid = (from + to) / 2;
    const lamps = things.filter(({ kind }) => kind !== 'lamp').map(lampOf), light: Light = (p, n) => inside(p, n, hall, lamps), wall = wallOf(hall);
    const grain = (p: V): [number, number] => [(p[0] + p[2]) / 3, p[1] / 3], last = hall.index === halls.length - 1;
    const line: Tint = [[0.96, 0.95, 0.92], [1.25, 0.95, 0.58]];

    for (const s of [-1, 1]) {
        const n: V = [-s, 0, 0], q = (x: number, y0: number, y1: number): Quad => [[s * x, y0, from], [s * x, y0, to], [s * x, y1, to], [s * x, y1, from]];
        patch(plaster, q(w, 0.07, 4.3), n, light, wall, { uv: grain, step: 0.19 });
        patch(plaster, q(w, 4.3, HIGH), n, light, wall, { uv: grain, step: 0.28 });
        patch(plain, q(w, 0, 0.07), n, even(0.2, [0.05, 0.04, 0.03]), BLACK, { step: 40 });
        patch(plain, q(w - 0.004, HIGH - 0.05, HIGH - 0.015), n, SHINES, line, { step: 40 });
        // The ceiling, and the white sides of its long window.
        patch(plaster, [[s * w, HIGH, from], [s * SKY, HIGH, from], [s * SKY, HIGH, to], [s * w, HIGH, to]], [0, -1, 0], light, both('#ffffff', '#8f8478'), { uv: slabs, step: 0.5 });
        patch(plain, q(SKY, HIGH, HIGH + 0.55), n, even(1.02, [0.02, 0.026, 0.04]), PALE, { step: 40 });
        // The rail of the lamps.
        box(plain, [s * 2.45, HIGH - 0.02, mid], [0.05, 0.04, long], even(0.4, [0.1, 0.09, 0.08]), BLACK, 0, 40);
    }
    across(plaster, from, -1, w, HIGH, light, wall, grain, true);
    across(plaster, to, 1, w, HIGH, light, wall, grain, !last, 0.24);

    const floor = (x0: number, x1: number) => patch(part.floor, [[x0, 0, from], [x1, 0, from], [x1, 0, to], [x0, 0, to]], [0, 1, 0], light, both('#ece7de', '#a89c8e'), { step: 0.19, shine: 1, uv: slabs });
    floor(-w, 0);
    floor(0, w);
    // The line of years: one thread of brass through every hall.
    patch(plain, [[-0.022, 0.003, from + WALL], [0.022, 0.003, from + WALL], [0.022, 0.003, last ? to + 1.6 : to], [-0.022, 0.003, last ? to + 1.6 : to]], [0, 1, 0], even(0.8, [0.5, 0.42, 0.31]), BRASS, { step: 40 });

    // The sky, and the thin white fins under it.
    for (const [z, n] of [[from, -1], [to, 1]]) patch(plain, [[-SKY, HIGH, z], [SKY, HIGH, z], [SKY, HIGH + 0.55, z], [-SKY, HIGH + 0.55, z]], [0, 0, n], even(0.98, [0.02, 0.026, 0.04]), PALE, { step: 40 });
    patch(plain, [[-SKY, HIGH + 0.55, from], [SKY, HIGH + 0.55, from], [SKY, HIGH + 0.55, to], [-SKY, HIGH + 0.55, to]], [0, -1, 0], SHINES, [[0.72, 0.92, 1.16], [0.012, 0.02, 0.045]], { step: 40 });
    for (let z = from - FIN; z > to + 0.2; z -= FIN) box(plain, [0, HIGH + 0.26, z], [SKY * 2, 0.5, 0.07], even(1, [0.016, 0.02, 0.032]), PALE, 0, 4);

    for (const thing of things) {
        if (thing.kind === 'frame') framed(part, thing, light);
        stand(part, thing, light);
    }
    lamps.forEach((lamp, i) => {
        lampBody(part, lamp);
        const thing = things.filter(({ kind }) => kind !== 'lamp')[i], far = len(sub(thing.mid, lamp.at)), end = add(lamp.at, lamp.aim, far), s = Math.max(thing.wide, thing.tall) * 0.62 + 0.2;
        // Two crossed sheets of light; one is enough before a wall.
        const side = unit(cross(lamp.aim, Math.abs(lamp.aim[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])), flat = thing.kind === 'frame' || thing.kind === 'relief';
        for (const x of flat ? [side] : [side, unit(cross(lamp.aim, side))]) veil(part.veils.beam, [add(lamp.at, x, -0.05), add(lamp.at, x, 0.05), add(end, x, s), add(end, x, -s)], [[-1, 0], [1, 0], [1, 1], [-1, 1]], 1);
    });
    if (!last) gate(part, to, wallOf(halls[hall.index + 1]), 1);
    return part.done();
}

/** The front of the building: pale panels, slim lit windows, a deep bronze hood over the door, and still water. */
function buildFront(): Chunk {
    const part = new Part(), { panel, plain } = part.surfaces, high = 7.4, wide = 13.5, stone = both('#f3ede2', '#c9bba8');
    const big = (p: V): [number, number] => [p[0] / 5 + 0.5, -p[1] / 5];
    across(panel, 0, 1, wide, high, outside, stone, big, true, 0.3);
    box(plain, [0, high + 0.06, -0.2], [wide * 2 + 0.3, 0.12, 0.7], outside, BRONZE, 0, 2);
    for (const s of [-1, 1]) {
        patch(panel, [[s * wide, 0, 0], [s * wide, 0, -30], [s * wide, high, -30], [s * wide, high, 0]], [s, 0, 0], outside, stone, { uv: (p) => [p[2] / 5, -p[1] / 5], step: 2 });
        for (let i = 0; i < 6; i++) {
            const x = s * (4.6 + i * 1.3), glass: Light = (p) => [[0.75 + p[1] * 0.12, 0.85 + p[1] * 0.14, 1 + p[1] * 0.16], [1.5 - p[1] * 0.12, 1.02 - p[1] * 0.09, 0.52 - p[1] * 0.05]];
            patch(plain, [[x - 0.17, 0.5, 0.012], [x + 0.17, 0.5, 0.012], [x + 0.17, 6.5, 0.012], [x - 0.17, 6.5, 0.012]], [0, 0, 1], glass, [[0.2, 0.24, 0.28], [1.25, 1.05, 0.85]], { step: 1 });
            for (const e of [-0.2, 0.2]) box(plain, [x + e, 3.5, 0.09], [0.04, 6.1, 0.18], outside, BRONZE, 0, 1);
        }
        // The hood.
        box(plain, [s * 2.02, 2.15, 0.85], [0.14, 4.3, 1.7], outside, BRONZE, 0, 0.4);
        // Still water in a low rim.
        const water: Quad = [[s * 2.9, 0.012, 9.6], [s * 12.6, 0.012, 9.6], [s * 12.6, 0.012, 1.3], [s * 2.9, 0.012, 1.3]];
        patch(part.floor, water, [0, 1, 0], even(1, [1, 1, 1]), both('#5b7480', '#0d1620'), { step: 3, shine: 1.5 });
        for (const [x, z, a, c] of [[7.75, 9.68, 9.94, 0.16], [7.75, 1.22, 9.94, 0.16], [2.82, 5.45, 0.16, 8.6], [12.68, 5.45, 0.16, 8.6]]) box(plain, [s * x, 0.05, z], [a, 0.1, c], outside, stone, 0, 0.8);
    }
    box(plain, [0, 4.37, 0.85], [4.18, 0.16, 1.7], outside, BRONZE, 0, 0.4);
    patch(plain, [[-1.5, 4.285, 1.4], [1.5, 4.285, 1.4], [1.5, 4.285, 0.3], [-1.5, 4.285, 0.3]], [0, -1, 0], SHINES, [[0.95, 0.92, 0.86], [1.9, 1.4, 0.82]], { step: 9 });
    const ground = (x0: number, x1: number, z0: number, z1: number, step: number, y = 0) => patch(part.floor, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [0, 1, 0], outside, both('#ddd5c7', '#a2978a'), { step, shine: 0.3, uv: slabs });
    ground(-5, 5, 0, 10, 0.4);
    for (const s of [-1, 1]) ground(s < 0 ? -60 : 5, s < 0 ? -5 : 60, 0, 10, 2.5, -0.002);
    ground(-60, 60, 10, 30, 3);
    for (const s of [-1, 1]) ground(s < 0 ? -60 : wide, s < 0 ? -wide : 60, -70, 0, 8, -0.002);
    gate(part, 0, both('#a9b6ba', '#c98f4e'), 1);
    return part.done();
}

/** Every surface of one part of the building, with its light worked out once. -1 is the front. */
export const build = (hall: number): Chunk => (hall < 0 ? buildFront() : buildHall(halls[hall]));

/** The buffers of a part, to hand over instead of copying. */
export const buffersOf = ({ surfaces, floor, door, pictures, veils }: Chunk) =>
    [...Object.values(surfaces), floor, door, ...Object.values(pictures), ...Object.values(veils)].flatMap(({ corners, order }) => [corners.buffer, order.buffer] as ArrayBuffer[]);
