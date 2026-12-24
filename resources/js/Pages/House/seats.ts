import map from '../../../data/atlas-map.json';

/**
 * Where every seat of the assembly sits in the three pictures of `/house`:
 * the chamber, the map of Syria, and one governorate up close. Plain geometry
 * in map units, so the page only has to move the seats between them.
 */

export interface Point {
    x: number;
    y: number;
}

export interface Seat extends Point {
    /** Radius in the same units. */
    r: number;
}

/** The part of the atlas drawing the stage shows: Syria, and the sea beside it for the seats of the small western governorates. */
export const VIEW = { x: 104, y: 134, width: 748, height: 586 } as const;

export const GOVERNORATE_SHAPES = map.governorates;
export const GOVERNORATE_LINES = map.governorateLines;
export const COUNTRY_OUTLINE = map.outline;

const SHAPE_BY_ID = new Map(map.governorates.map((shape) => [shape.id, shape]));

const MAP_SEAT_RADIUS = 6.1;
const MAP_SEAT_GAP = 13.6;
/** The chamber's arcs close a little past the half circle, around the rostrum in their middle. */
const HALL = { centre: { x: 374, y: 398 }, inner: 152, outer: 346, rows: 7, seatRadius: 10, overhang: 0.23 } as const;
/** The box the faces of one governorate fill, between its name above and the legend below. */
const CLOSE_UP = { x: 30, y: 96, width: 688, height: 424 } as const;
/** The radius a face is drawn at; every smaller seat is that face scaled down. */
export const FACE_RADIUS = 34;
/** Up to this many faces leave room for a name under each. */
export const NAMED_FACES = 20;
/** The height two lines of a name take under a face. */
const NAME_HEIGHT = 38;

/**
 * Where a governorate's seats gather, in atlas units, when its own label point
 * leaves no room. A governorate smaller than its seats has them in the sea
 * beside it, joined to it by a line.
 */
const CLUSTERS: Readonly<Record<string, Point & { outside?: boolean }>> = {
    aleppo: { x: 434, y: 268 },
    idlib: { x: 322, y: 336 },
    hama: { x: 420, y: 392 },
    homs: { x: 520, y: 470 },
    'rural-damascus': { x: 430, y: 588 },
    latakia: { x: 166, y: 322, outside: true },
    tartus: { x: 166, y: 424, outside: true },
    damascus: { x: 166, y: 520, outside: true },
    quneitra: { x: 166, y: 610, outside: true },
};

/** The middle of a governorate's seats, in stage units. */
export function clusterCentre(id: string): Point | null {
    const centre = CLUSTERS[id] ?? SHAPE_BY_ID.get(id)?.label;
    return centre ? { x: centre.x - VIEW.x, y: centre.y - VIEW.y } : null;
}

/** The line from seats in the sea to their governorate, in atlas units; null when they sit inside it. */
export function leaderLine(id: string, count: number): { from: Point; to: Point } | null {
    const cluster = CLUSTERS[id];
    const target = SHAPE_BY_ID.get(id)?.label;
    if (!cluster?.outside || !target) return null;
    const reach = Math.max(...honeycomb(count, MAP_SEAT_GAP).map(({ x }) => x)) + MAP_SEAT_RADIUS + 5;
    return { from: { x: cluster.x + reach, y: cluster.y }, to: { x: target.x, y: target.y } };
}

const ROW_HEIGHT = Math.sqrt(3) / 2;
const MOST_ROWS = 9;

/** Every way to split `count` seats into rows that each hold one more or one fewer than the row above. */
function rowSplits(count: number, rows: readonly number[] = []): number[][] {
    if (count === 0) return [[...rows]];
    if (count < 0 || rows.length === MOST_ROWS) return [];
    const last = rows.at(-1);
    const next = last === undefined ? Array.from({ length: count }, (_, i) => i + 1) : [last - 1, last + 1].filter((row) => row > 0);
    return next.flatMap((row) => rowSplits(count - row, [...rows, row]));
}

function cluster(rows: readonly number[]): Point[] {
    return rows.flatMap((inRow, row) => Array.from({ length: inRow }, (_, i) => ({
        x: (inRow - 1) / 2 - i,
        y: (row - (rows.length - 1) / 2) * ROW_HEIGHT,
    })));
}

const spreadOf = (points: readonly Point[]): number => points.reduce((sum, { x, y }) => sum + x * x + y * y, 0);

const roundestClusters = new Map<number, readonly Point[]>();

/** `count` points `gap` apart, as round a cluster as even rows allow, read from the top and from the right. */
function honeycomb(count: number, gap: number): Point[] {
    const known = roundestClusters.get(count);
    const unit = known ?? rowSplits(count).map(cluster).reduce((best, next) => (spreadOf(next) < spreadOf(best) ? next : best));
    if (!known) roundestClusters.set(count, unit);
    return unit.map(({ x, y }) => ({ x: x * gap, y: y * gap }));
}

/** The chamber: `count` seats on concentric arcs, ordered from the right end to the left one. */
export function hallSeats(count: number): Seat[] {
    if (count === 0) return [];
    const radii = Array.from({ length: HALL.rows }, (_, row) => HALL.inner + ((HALL.outer - HALL.inner) * row) / (HALL.rows - 1));
    const length = radii.reduce((sum, radius) => sum + radius, 0);
    const perRow = radii.map((radius) => Math.floor((count * radius) / length));
    const missing = count - perRow.reduce((sum, seats) => sum + seats, 0);
    for (let i = 0; i < missing; i += 1) perRow[HALL.rows - 1 - (i % HALL.rows)] += 1;
    const sweep = Math.PI + 2 * HALL.overhang;

    return radii
        .flatMap((radius, row) => Array.from({ length: perRow[row] }, (_, i) => ({
            angle: perRow[row] === 1 ? Math.PI / 2 : -HALL.overhang + (sweep * i) / (perRow[row] - 1),
            radius,
        })))
        .sort((a, b) => a.angle - b.angle || b.radius - a.radius)
        .map(({ angle, radius }) => ({
            x: HALL.centre.x + radius * Math.cos(angle),
            y: HALL.centre.y - radius * Math.sin(angle),
            r: HALL.seatRadius,
        }));
}

/** The rostrum facing the chamber: the speaker behind, the other officers in a row before them. */
export function rostrumSeats(count: number): Seat[] {
    const { x, y } = HALL.centre;
    return Array.from({ length: count }, (_, i) => (i === 0
        ? { x, y: y + 14, r: 13 }
        : { x: x + ((count - 2) / 2 - (i - 1)) * 34, y: y + 48, r: HALL.seatRadius }));
}

/** One governorate's seats on the whole map, gathered around its middle. */
export function mapSeats(id: string, count: number): Seat[] {
    const centre = clusterCentre(id);
    if (!centre) return [];
    return honeycomb(count, MAP_SEAT_GAP).map((point) => ({ x: centre.x + point.x, y: centre.y + point.y, r: MAP_SEAT_RADIUS }));
}

/** How many faces one row of a close-up holds: few enough to leave each name its width. */
export function closeUpColumns(count: number): number {
    if (count <= 6) return Math.min(count, 3);
    if (count <= 12) return 4;
    return count <= NAMED_FACES ? 5 : 9;
}

/** The same seats up close: even rows of faces, each with room for its name while there are few. */
export function closeUpSeats(count: number): Seat[] {
    if (count === 0) return [];
    const rows = Math.ceil(count / closeUpColumns(count));
    const cell = { width: CLOSE_UP.width / Math.ceil(count / rows), height: Math.min(CLOSE_UP.height / rows, 170) };
    const under = count <= NAMED_FACES ? NAME_HEIGHT : 0;
    const r = Math.min(FACE_RADIUS, cell.width * 0.42, (cell.height - under) / 2 - 3);
    const top = CLOSE_UP.y + (CLOSE_UP.height - cell.height * rows) / 2;
    const middle = CLOSE_UP.x + CLOSE_UP.width / 2;
    return Array.from({ length: rows }, (_, row) => {
        const inRow = Math.floor(count / rows) + (row < count % rows ? 1 : 0);
        return Array.from({ length: inRow }, (_, i) => ({
            x: middle + ((inRow - 1) / 2 - i) * cell.width,
            y: top + cell.height * (row + 0.5) - under / 2,
            r,
        }));
    }).flat();
}

export interface Zoom extends Point {
    scale: number;
}

/** Moves the whole map so that one governorate fills the stage: point × scale + (x, y). */
export function zoomTo(id: string): Zoom | null {
    const box = SHAPE_BY_ID.get(id)?.focus;
    if (!box) return null;
    const scale = Math.min(VIEW.width / box.w, VIEW.height / box.h);
    return {
        scale,
        x: VIEW.width / 2 - (box.x + box.w / 2 - VIEW.x) * scale,
        y: VIEW.height / 2 - (box.y + box.h / 2 - VIEW.y) * scale,
    };
}

/** The seat under a pointer, or the nearest one a finger could have meant. */
export function nearestSeat(seats: readonly Seat[], x: number, y: number, slack: number): number | null {
    let nearest: number | null = null;
    let best = Infinity;
    seats.forEach((seat, index) => {
        const distance = Math.hypot(seat.x - x, seat.y - y) - seat.r;
        if (distance < best && distance <= slack) {
            best = distance;
            nearest = index;
        }
    });
    return nearest;
}
