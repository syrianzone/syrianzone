import { getGovernorateNameAr } from '@/Domain/geography/governorates';
import { governorateIdOf, memberKey, type HouseMember } from './roster';
import { INSET, type LandLayout } from './land';
import { tileBox, type Box, type MapLayout, type Spot } from './tiles';

type Side = 'left' | 'right' | 'top' | 'bottom';

export interface Label {
    side: Side;
    /** The middle of the name's edge that faces its tiles. */
    spot: Spot;
    /** What the name covers. */
    box: Box;
    /** From the tiles almost to a name that found no room beside them. */
    line: { from: Spot; to: Spot } | null;
}

/** The side of its tiles where a governorate's name reads best. */
const SIDES: Record<string, Side> = {
    latakia: 'left', tartus: 'left', damascus: 'left', quneitra: 'left',
    idlib: 'top', aleppo: 'top', hasakah: 'top', raqqa: 'top',
    'deir-ez-zor': 'right', homs: 'right', 'rural-damascus': 'right', sweida: 'right',
    daraa: 'bottom', hama: 'left',
};

/** On its real land, Idlib's free side is the west. */
const SIDES_ON_LAND: Record<string, Side> = { ...SIDES, idlib: 'left' };

/** Where a name goes when its own side has no room left, as when a map with fewer members is narrower. */
const ELSEWHERE: readonly Side[] = ['bottom', 'top', 'left', 'right'];

/** The size of a name in the drawing's units where the map is smallest. */
const LETTER = 10;
const LINE_HEIGHT = 23;
/** Between a name and its tiles. */
const GAP = { left: 11, right: 11, top: 5, bottom: 5 };
/** How far a name may stand outside the drawing. */
const MARGIN = { left: 112, right: 32, top: 40, bottom: 40 };
/** Further than this from its tiles, a name needs a line to them. */
const NEAR = 10;
/** Between such a line and its name. */
const TAIL = 5;
const STEP = 1.5;

export const overlap = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

const around = ({ x, y }: Spot, width: number, height: number, side: Side): Box => ({
    left: side === 'left' ? x - width : side === 'right' ? x : x - width / 2,
    right: side === 'left' ? x : side === 'right' ? x + width : x + width / 2,
    top: side === 'top' ? y - height : side === 'bottom' ? y : y - height / 2,
    bottom: side === 'top' ? y : side === 'bottom' ? y + height : y + height / 2,
});

/** Distances to look at from the middle outwards: 0, 1.5, -1.5, 3, -3... */
const ALONG = Array.from({ length: 97 }, (_, i) => Math.ceil(i / 2) * (i % 2 ? STEP : -STEP));
/** How much further a name goes to keep its line from passing behind a tile. */
const BEHIND = 40;

/** The free place nearest to the middle of the governorate's side, or null. A line may cross land, but no tile and no name. */
function place(side: Side, width: number, middle: Spot, own: readonly Box[], taken: readonly Box[], land: readonly Box[], map: MapLayout): Label | null {
    const sideways = side === 'left' || side === 'right';
    const out = side === 'left' || side === 'top' ? -1 : 1;
    const reach = sideways ? LINE_HEIGHT / 2 : width / 2;
    const point = (across: number, at: number): Spot => (sideways ? { x: across, y: at } : { x: at, y: across });
    let best: Label | null = null;
    let least = Infinity;
    for (const along of ALONG) {
        if (Math.abs(along) >= least) break;
        const at = (sideways ? middle.y : middle.x) + along;
        const beside = (half: number): number[] => own
            .filter((box) => (sideways ? box.top < at + half && box.bottom > at - half : box.left < at + half && box.right > at - half))
            .map((box) => box[side] * out);
        const facing = beside(0);
        if (!facing.length) continue;
        const from = point(Math.max(...facing) * out, at);
        const near = Math.max(...beside(reach)) + GAP[side];
        for (let away = 0; away <= 180 && Math.abs(along) + away * 1.5 < least; away += STEP) {
            const spot = point((near + away) * out, at);
            const box = around(spot, width, LINE_HEIGHT, side);
            const inside = box.left > -MARGIN.left && box.right < map.width + MARGIN.right && box.top > -MARGIN.top && box.bottom < map.height + MARGIN.bottom;
            if (!inside) break;
            if ([taken, land].some((boxes) => boxes.some((other) => overlap(box, other)))) continue;
            const line = away > NEAR ? { from, to: point((near + away - TAIL) * out, at) } : null;
            const cost = Math.abs(along) + away * 1.5 + (line ? BEHIND * crossed(line, own, taken) : 0);
            if (cost < least) {
                best = { side, spot, box, line };
                least = cost;
            }
            break;
        }
    }
    return best;
}

/** How many tiles and names a line passes behind. */
export function crossed({ from, to }: NonNullable<Label['line']>, own: readonly Box[], taken: readonly Box[]): number {
    const path = { left: Math.min(from.x, to.x) - 1.5, right: Math.max(from.x, to.x) + 1.5, top: Math.min(from.y, to.y) - 1.5, bottom: Math.max(from.y, to.y) + 1.5 };
    return taken.filter((other) => !own.includes(other) && overlap(path, other)).length;
}

/** Where every governorate's name stands: on its own side of the tiles where it can, over no tile, no land and no other name. */
export function mapLabels(map: MapLayout | LandLayout, members: readonly HouseMember[]): Record<string, Label> {
    const tiles = members.flatMap((member) => {
        const spot = map.spots.get(memberKey(member));
        return spot ? [{ id: governorateIdOf(member.governorate_ar), box: tileBox(spot) }] : [];
    });
    const ground = 'ground' in map ? map.ground : null;
    const land = Object.values(ground ?? {}).flat();
    return Object.entries(ground ? SIDES_ON_LAND : SIDES).reduce<Record<string, Label>>((labels, [id, side]) => {
        if (!map.areas[id]) return labels;
        const own = ground?.[id] ?? tiles.filter((tile) => tile.id === id).map(({ box }) => box);
        const taken = [...tiles.map(({ box }) => box), ...Object.values(labels).map(({ box }) => box)];
        // The beam ends at the enlarged city, and so carries only that city's name.
        const off = 'beam' in map && id !== INSET.id ? [...land, ...map.beam] : land;
        const width = (getGovernorateNameAr(id).length + 3) * LETTER;
        const label = [side, ...ELSEWHERE].reduce<Label | null>((found, next) => found ?? place(next, width, map.areas[id], own, taken, off, map), null);
        return label ? { ...labels, [id]: label } : labels;
    }, {});
}
