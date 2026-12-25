import grid from '../../../data/house-tiles.json';
import { governorateIdOf, memberKey, type HouseMember } from './roster';

/** A tile's centre, in the drawing's own units. */
export interface Spot {
    x: number;
    y: number;
    /** Its size beside a tile of the map; 1 when left out. */
    scale?: number;
}

export interface Box {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

interface Cell extends Spot {
    column: number;
    row: number;
}

/** The middle of a governorate's tiles, and what they cover. */
export type Area = Spot & Box;

export interface Layout {
    /** Where each member sits, by `memberKey`. */
    spots: ReadonlyMap<string, Spot>;
    width: number;
    height: number;
}

export interface MapLayout extends Layout {
    areas: Readonly<Record<string, Area>>;
}

export const COLUMN = Math.sqrt(3) * grid.size;
export const ROW = 1.5 * grid.size;
/** Smaller than its cell: neighbours never touch, in any picture. */
export const RADIUS = grid.size * 0.9;
export const HALF_WIDTH = (Math.sqrt(3) / 2) * RADIUS;
/** A seat in the hall is smaller than a tile on the map. */
const HALL_SCALE = 0.79;

/** What a tile covers. */
export const tileBox = ({ x, y, scale = 1 }: Spot): Box => ({
    left: x - HALF_WIDTH * scale,
    right: x + HALF_WIDTH * scale,
    top: y - RADIUS * scale,
    bottom: y + RADIUS * scale,
});

const isAppointed = (member: HouseMember): boolean => member.selection_method === 'تعيين';
const rowsDownRightToLeft = (a: Cell, b: Cell): number => a.row - b.row || b.column - a.column;

/**
 * The Hungarian method: which of `from` goes to each of `to` (same length) so
 * the squared distances add up to the least.
 */
export function assign(from: readonly Spot[], to: readonly Spot[]): number[] {
    const n = to.length;
    const u = new Array<number>(n + 1).fill(0);
    const v = new Array<number>(n + 1).fill(0);
    const taken = new Array<number>(n + 1).fill(0);
    const way = new Array<number>(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
        taken[0] = i;
        let column = 0;
        const least = new Array<number>(n + 1).fill(Infinity);
        const used = new Array<boolean>(n + 1).fill(false);
        do {
            used[column] = true;
            const row = taken[column];
            let delta = Infinity;
            let next = 0;
            for (let j = 1; j <= n; j++) {
                if (used[j]) continue;
                const cost = (from[row - 1].x - to[j - 1].x) ** 2 + (from[row - 1].y - to[j - 1].y) ** 2 - u[row] - v[j];
                if (cost < least[j]) {
                    least[j] = cost;
                    way[j] = column;
                }
                if (least[j] < delta) {
                    delta = least[j];
                    next = j;
                }
            }
            for (let j = 0; j <= n; j++) {
                if (used[j]) {
                    u[taken[j]] += delta;
                    v[j] -= delta;
                } else least[j] -= delta;
            }
            column = next;
        } while (taken[column] !== 0);
        while (column !== 0) {
            taken[column] = taken[way[column]];
            column = way[column];
        }
    }
    return to.map((_, j) => taken[j + 1] - 1);
}

/** Shares the country's cells between the governorates, each pulling the ones nearest to where it lies. */
export function shareCells(counts: Readonly<Record<string, number>>): Record<string, Cell[]> {
    const seats = Object.entries(counts).flatMap(([id, count]) => {
        const [x, y] = grid.centres[id as keyof typeof grid.centres];
        return Array.from({ length: count }, () => ({ id, x, y }));
    });
    if (seats.length > grid.cells.length) throw new Error(`${seats.length} members and ${grid.cells.length} tiles`);
    const cells = grid.cells.slice(0, seats.length)
        .map(([column, row]) => ({ column, row, x: (column + (row % 2) / 2) * COLUMN, y: row * ROW }));
    const owner = assign(seats, cells).map((seat) => seats[seat].id);
    return Object.fromEntries(Object.keys(counts).map((id) => [id, cells.filter((_, i) => owner[i] === id)]));
}

/** Neighbours on the grid stay neighbours in this order (a Z-order curve). */
function gridOrder({ column, row }: Cell): number {
    const x = 2 * column + (row % 2);
    let order = 0;
    for (let bit = 0; bit < 7; bit++) order += ((x >> bit) & 1) * 4 ** bit + ((row >> bit) & 1) * 2 * 4 ** bit;
    return order;
}

/**
 * Which tiles the appointed members take: every so many along the grid's order,
 * spread evenly. A tile's place says the governorate and nothing more, so the
 * two colours must not look like two areas of it.
 */
export function spreadAppointed(cells: readonly Cell[], appointed: number): Set<Cell> {
    const ordered = [...cells].sort((a, b) => gridOrder(a) - gridOrder(b));
    return new Set(Array.from({ length: appointed }, (_, i) => ordered[Math.floor(((i + 0.5) * cells.length) / appointed)]));
}

/** The free space between two hexagons, across the sides that face each other; negative when one is over the other. */
export function gap(a: Spot, b: Spot): number {
    const x = Math.abs(a.x - b.x);
    const y = Math.abs(a.y - b.y);
    return Math.max(x, x / 2 + (y * Math.sqrt(3)) / 2) - HALF_WIDTH * ((a.scale ?? 1) + (b.scale ?? 1));
}

/** The channel between two governorates, wider than between two members of one. */
const CHANNEL = 9;
const ROUNDS = 80;

/** How far each governorate moves until there is a channel around all of them. */
function moveApart(governorates: readonly (readonly Spot[])[]): Spot[] {
    let moves = governorates.map((): Spot => ({ x: 0, y: 0 }));
    for (let round = 0; round < ROUNDS; round++) {
        const pushes = moves.map((): Spot => ({ x: 0, y: 0 }));
        let closest = Infinity;
        governorates.forEach((own, i) => governorates.slice(0, i).forEach((others, j) => {
            const moved = own.map(({ x, y }) => ({ x: x + moves[i].x - moves[j].x, y: y + moves[i].y - moves[j].y }));
            let least = Infinity;
            let way = { x: 0, y: 0 };
            for (const a of moved) {
                for (const b of others) {
                    const space = gap(a, b);
                    if (space < least) [least, way] = [space, { x: a.x - b.x, y: a.y - b.y }];
                }
            }
            closest = Math.min(closest, least);
            if (least >= CHANNEL) return;
            const step = (CHANNEL - least) / 2 / Math.hypot(way.x, way.y);
            pushes[i] = { x: pushes[i].x + way.x * step, y: pushes[i].y + way.y * step };
            pushes[j] = { x: pushes[j].x - way.x * step, y: pushes[j].y - way.y * step };
        }));
        if (closest > CHANNEL - 0.5) break;
        moves = moves.map(({ x, y }, i) => ({ x: x + pushes[i].x, y: y + pushes[i].y }));
    }
    return moves;
}

const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

export function areaOf(spots: readonly Spot[]): Area {
    const boxes = spots.map(tileBox);
    return {
        x: mean(spots.map(({ x }) => x)),
        y: mean(spots.map(({ y }) => y)),
        left: Math.min(...boxes.map(({ left }) => left)),
        right: Math.max(...boxes.map(({ right }) => right)),
        top: Math.min(...boxes.map(({ top }) => top)),
        bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
    };
}

/** The frame when no member's governorate is known: about as large as the full map. */
const EMPTY: MapLayout = { spots: new Map(), areas: {}, width: 800, height: 690 };

/** Syria with one tile per member. In a governorate, names in order meet tiles read from the top right. */
export function mapLayout(members: readonly HouseMember[]): MapLayout {
    const byGovernorate = new Map<string, HouseMember[]>();
    members.forEach((member) => {
        const id = governorateIdOf(member.governorate_ar);
        if (id) byGovernorate.set(id, [...(byGovernorate.get(id) ?? []), member]);
    });
    if (!byGovernorate.size) return EMPTY;
    const shares = shareCells(Object.fromEntries([...byGovernorate].map(([id, list]) => [id, list.length])));
    const moves = moveApart([...byGovernorate.keys()].map((id) => shares[id]));

    const placed = [...byGovernorate].map(([id, list], i) => {
        const cells = shares[id];
        const place = ({ x, y }: Spot): Spot => ({ x: x + moves[i].x, y: y + moves[i].y });
        const appointed = spreadAppointed(cells, list.filter(isAppointed).length);
        const seat = (people: HouseMember[], tiles: Cell[]) => people.map((member, i) => ({ key: memberKey(member), ...place(tiles[i]) }));
        const inOrder = [...cells].sort(rowsDownRightToLeft);
        const seats = [
            ...seat(list.filter((member) => !isAppointed(member)), inOrder.filter((cell) => !appointed.has(cell))),
            ...seat(list.filter(isAppointed), inOrder.filter((cell) => appointed.has(cell))),
        ];
        return { id, seats, area: areaOf(seats) };
    });

    const left = Math.min(...placed.map(({ area }) => area.left));
    const top = Math.min(...placed.map(({ area }) => area.top));
    const move = (area: Area): Area => ({
        x: area.x - left, left: area.left - left, right: area.right - left,
        y: area.y - top, top: area.top - top, bottom: area.bottom - top,
    });
    return {
        spots: new Map(placed.flatMap(({ seats }) => seats.map(({ key, x, y }) => [key, { x: x - left, y: y - top }]))),
        areas: Object.fromEntries(placed.map(({ id, area }) => [id, move(area)])),
        width: Math.max(...placed.map(({ area }) => area.right)) - left,
        height: Math.max(...placed.map(({ area }) => area.bottom)) - top,
    };
}

const HALL_ROWS = 8;
/** How far the rows go on below the middle, in radians. */
const HALL_TURN = 0.1;

/** The arcs of a chamber, from the right end round to the left, sharing `count` seats by their length. */
function hallSeats(count: number, { width, height }: MapLayout): Spot[] {
    const outer = width / 2 - HALF_WIDTH * HALL_SCALE;
    const floor = (height + outer * (1 - Math.sin(HALL_TURN))) / 2;
    const radii = Array.from({ length: HALL_ROWS }, (_, row) => outer * (0.37 + (0.63 * row) / (HALL_ROWS - 1)));
    const length = radii.reduce((sum, radius) => sum + radius, 0);
    const perRow = radii.map((radius) => Math.floor((count * radius) / length));
    for (let i = 0, left = count - perRow.reduce((sum, seats) => sum + seats, 0); i < left; i++) perRow[HALL_ROWS - 1 - (i % HALL_ROWS)]++;
    return radii
        .flatMap((radius, row) => Array.from({ length: perRow[row] }, (_, i) => ({ radius, angle: -HALL_TURN + ((Math.PI + 2 * HALL_TURN) * i) / Math.max(1, perRow[row] - 1) })))
        .sort((a, b) => a.angle - b.angle || b.radius - a.radius)
        .map(({ radius, angle }) => ({ x: width / 2 + radius * Math.cos(angle), y: floor - radius * Math.sin(angle), scale: HALL_SCALE }));
}

/** The same members in a chamber, group beside group; inside a group everyone takes the seat nearest to their tile. */
export function hallLayout(groups: readonly (readonly HouseMember[])[], map: MapLayout): Layout {
    const keysOf = groups.map((group) => group.map(memberKey));
    const seats = hallSeats(keysOf.flat().length, map);
    // Who has no known governorate has no tile, but a seat.
    const middle = { x: map.width / 2, y: map.height / 2 };
    let first = 0;
    const spots = new Map(keysOf.flatMap((keys) => {
        const own = seats.slice(first, first += keys.length);
        return assign(keys.map((key) => map.spots.get(key) ?? middle), own).map((member, seat): [string, Spot] => [keys[member], own[seat]]);
    }));
    return { spots, width: map.width, height: map.height };
}
