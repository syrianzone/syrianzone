import grid from '../../../data/house-tiles.json';
import { governorateIdOf, memberKey, type HouseMember } from './roster';
import { areaOf, assign, COLUMN, RADIUS, type Area, type Box, type MapLayout, type Spot } from './tiles';

type Ring = readonly (readonly number[])[];

export interface LandLayout extends MapLayout {
    /** The governorates' real borders, as SVG path data. */
    borders: string;
    /** What each governorate's land covers, in thin strips, so that names stay off it. */
    ground: Readonly<Record<string, Box[]>>;
    /** Damascus where it lies, again large enough for its members, and the beam that opens from one to the other. */
    capital: { city: string; enlarged: string; beam: string };
    /** What the beam covers, for the other governorates' names. */
    beam: Box[];
}

interface Cell extends Spot {
    /** How far it is from the border. */
    clear: number;
}

/** A city's own land is too small for faces: it stands beside the country as well, this wide and here in the frame. */
export const INSET = { id: 'damascus', width: 0.22, x: 0.72, y: 0.88 };
/** Between a member's hexagon and the border, in the borders' own units: a small table makes a small frame, but never a wide margin. */
const MARGIN = 2.5;
/** Where a honeycomb of one size is tried, as parts of a cell. */
const TRIES = 4;
const SHIFTS = Array.from({ length: TRIES ** 2 }, (_, i) => [(i % TRIES) / TRIES, (2 * Math.floor(i / TRIES)) / TRIES]);
/** The next size to try, and how often to look between the last two. */
const SMALLER = 0.85;
const HALVES = 3;

const LAND = Object.entries(grid.land as Record<string, Ring[]>);

/** Where a line from west to east enters and leaves a governorate. */
function crossingsAt(y: number, rings: readonly Ring[]): number[] {
    return rings.flatMap((ring) => ring.flatMap(([ax, ay], i) => {
        const [bx, by] = ring[(i || ring.length) - 1];
        return ay > y !== by > y ? [((bx - ax) * (y - ay)) / (by - ay) + ax] : [];
    })).sort((a, b) => a - b);
}

/** How far a point is from the border, or null when that is less than `need`. */
function clearance(x: number, y: number, rings: readonly Ring[], need: number): number | null {
    let least = Infinity;
    for (const ring of rings) {
        for (let i = 0, last = ring.length - 1; i < ring.length; last = i++) {
            const ax = ring[i][0];
            const ay = ring[i][1];
            const dx = ring[last][0] - ax;
            const dy = ring[last][1] - ay;
            const way = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
            const offX = x - ax - way * dx;
            const offY = y - ay - way * dy;
            least = Math.min(least, offX * offX + offY * offY);
            if (least < need * need) return null;
        }
    }
    return Math.sqrt(least);
}

const ringArea = (ring: Ring): number => Math.abs(ring.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = ring[(i + 1) % ring.length];
    return sum + x * nextY - y * nextX;
}, 0) / 2);

function boundsOf(rings: readonly Ring[]): Box {
    const xs = rings.flatMap((ring) => ring.map(([x]) => x));
    const ys = rings.flatMap((ring) => ring.map(([, y]) => y));
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

const STRIP = 4;

/** A governorate's land cut into strips from west to east. */
function stripsOf(rings: readonly Ring[]): Box[] {
    const { top, bottom } = boundsOf(rings);
    return Array.from({ length: Math.ceil((bottom - top) / STRIP) }, (_, i) => top + i * STRIP).flatMap((from) => {
        const crossings = crossingsAt(from + STRIP / 2, rings);
        return crossings.flatMap((left, i) => (i % 2 ? [] : [{ left, right: crossings[i + 1], top: from, bottom: from + STRIP }]));
    });
}

/** The cells of one honeycomb that lie wholly inside the borders, the innermost first. */
function cellsInside(rings: readonly Ring[], { left, top, bottom }: Box, pitch: number, [shiftX, shiftY]: readonly number[], margin: number): Cell[] {
    const row = pitch * Math.sqrt(0.75);
    const need = (pitch * RADIUS) / COLUMN + margin;
    const cells: Cell[] = [];
    for (let r = 0, y = top + shiftY * row; y < bottom; r++, y += row) {
        const first = left + (shiftX + (r % 2) / 2) * pitch;
        const crossings = crossingsAt(y, rings);
        for (let i = 0; i < crossings.length; i += 2) {
            for (let x = first + Math.ceil((crossings[i] + need - first) / pitch) * pitch; x <= crossings[i + 1] - need; x += pitch) {
                const clear = clearance(x, y, rings, need);
                if (clear !== null) cells.push({ x, y, clear });
            }
        }
    }
    return cells.sort((a, b) => b.clear - a.clear);
}

/** The largest honeycomb with `count` whole cells inside a governorate's borders. */
function honeycombIn(rings: readonly Ring[], count: number, margin: number): { cells: Cell[]; pitch: number } {
    const bounds = boundsOf(rings);
    const fit = (pitch: number): Cell[] | null => SHIFTS
        .map((shift) => cellsInside(rings, bounds, pitch, shift, margin).slice(0, count))
        .filter((cells) => cells.length === count)
        .reduce<Cell[] | null>((best, cells) => (best && best[count - 1].clear >= cells[count - 1].clear ? best : cells), null);

    // Cells as large as this would leave no land between them; from there down to the first size that fits, then halfway back.
    let tooLarge = Math.sqrt(ringArea(rings[0]) / count / Math.sqrt(0.75));
    let pitch = tooLarge * SMALLER;
    let cells = fit(pitch);
    while (!cells) {
        tooLarge = pitch;
        pitch *= SMALLER;
        cells = fit(pitch);
    }
    for (let i = 0; i < HALVES; i++) {
        const between = (pitch + tooLarge) / 2;
        const larger = fit(between);
        if (larger) [pitch, cells] = [between, larger];
        else tooLarge = between;
    }
    return { cells, pitch };
}

/** From a point in the west to the two edges of a ring, as seen from there. */
function beamOf(from: Spot, ring: Ring): Ring {
    const angle = ([x, y]: readonly number[]): number => Math.atan2(y - from.y, x - from.x);
    const edges = ring.toSorted((a, b) => angle(a) - angle(b));
    return [[from.x, from.y], edges[0], edges[edges.length - 1]];
}

const pathOf = (ring: Ring): string => `M${ring.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;

/** Syria as it is, in the map's frame: every governorate is a honeycomb, its cells as large as its land allows its members. */
export function landLayout(members: readonly HouseMember[], map: MapLayout): LandLayout {
    /** From the borders' own units into the frame: this zoom, and this point in the middle of `at`. */
    const frame = (rings: readonly Ring[], zoom: number, at: Spot) => {
        const { left, right, top, bottom } = boundsOf(rings);
        const place = ({ x, y }: Spot): Spot => ({ x: at.x + (x - (left + right) / 2) * zoom, y: at.y + (y - (top + bottom) / 2) * zoom });
        const ringIn = (ring: Ring): Ring => ring.map(([x, y]) => place({ x, y })).map(({ x, y }) => [x, y]);
        return { zoom, place, ringIn };
    };
    const country = LAND.flatMap(([, rings]) => rings);
    const all = boundsOf(country);
    const whole = frame(country, Math.min(map.width / (all.right - all.left), map.height / (all.bottom - all.top)), { x: map.width / 2, y: map.height / 2 });
    const city = LAND.filter(([id]) => id === INSET.id).flatMap(([, rings]) => rings);
    const { left, right, top, bottom } = boundsOf(city);
    const inset = frame(city, (map.width * INSET.width) / (right - left), { x: map.width * INSET.x, y: map.height * INSET.y });
    const enlarged = city.map(inset.ringIn);
    const beam = beamOf(whole.place({ x: (left + right) / 2, y: (top + bottom) / 2 }), enlarged.flat());

    const placed = LAND.flatMap(([id, rings]) => {
        const keys = members.filter((member) => governorateIdOf(member.governorate_ar) === id).map(memberKey);
        if (!keys.length) return [];
        const { zoom, place } = id === INSET.id ? inset : whole;
        const { cells, pitch } = honeycombIn(rings, keys.length, (MARGIN * whole.zoom) / zoom);
        const spots = cells.map((cell): Spot => ({ ...place(cell), scale: (pitch * zoom) / COLUMN }));
        // Everyone goes to the nearest cell, so the elected and the appointed stay as mixed as on the map.
        const seats = assign(keys.map((key) => map.spots.get(key) as Spot), spots).map((member, i): [string, Spot] => [keys[member], spots[i]]);
        return [{ id, seats, area: areaOf(spots) }];
    });
    return {
        spots: new Map(placed.flatMap(({ seats }) => seats)),
        areas: Object.fromEntries(placed.map(({ id, area }): [string, Area] => [id, area])),
        borders: LAND.filter(([id]) => id !== INSET.id).flatMap(([, rings]) => rings.map((ring) => pathOf(whole.ringIn(ring)))).join(''),
        ground: Object.fromEntries(LAND.map(([id, rings]) => [id, stripsOf(rings.map((id === INSET.id ? inset : whole).ringIn))])),
        capital: {
            city: city.map((ring) => pathOf(whole.ringIn(ring))).join(''),
            enlarged: enlarged.map(pathOf).join(''),
            beam: pathOf(beam),
        },
        beam: stripsOf([beam]),
        width: map.width,
        height: map.height,
    };
}
