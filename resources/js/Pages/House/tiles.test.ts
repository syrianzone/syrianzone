import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import grid from '../../../data/house-tiles.json';
import { buildHouseTiles } from '../../../../scripts/export-house-tiles.mjs';
import { buildRoster, governorateIdOf, memberKey } from './roster';
import { assign, hallLayout, HALF_WIDTH, mapLayout, shareCells, spreadAppointed, type Spot } from './tiles';

const members = buildRoster(undefined).filter((member) => member.status === 'active');
const counts: Record<string, number> = {};
members.forEach((member) => {
    const id = governorateIdOf(member.governorate_ar) as string;
    counts[id] = (counts[id] ?? 0) + 1;
});

type Cells = ReturnType<typeof shareCells>[string];

/** How many separate pieces a governorate's tiles make. */
function pieces(cells: readonly Spot[]): number {
    const left = new Set(cells);
    let count = 0;
    while (left.size > 0) {
        count++;
        const queue = [left.values().next().value as Spot];
        left.delete(queue[0]);
        for (const cell of queue) {
            for (const other of left) {
                if (Math.hypot(cell.x - other.x, cell.y - other.y) > grid.size * 1.9) continue;
                left.delete(other);
                queue.push(other);
            }
        }
    }
    return count;
}

describe('the honeycomb', () => {
    // Draws the whole map again: about 5 s on a slow machine.
    it('is the one its script draws today', { timeout: 30_000 }, () => {
        expect(grid).toEqual(buildHouseTiles(JSON.parse(readFileSync('resources/data/atlas-map.json', 'utf8'))));
    });

    it('gives every governorate one piece with a tile per member', () => {
        const shares = shareCells(counts);
        Object.entries(counts).forEach(([id, count]) => {
            expect(shares[id], id).toHaveLength(count);
            expect(pieces(shares[id]), id).toBe(1);
        });
    });

    it('stays in whole pieces when a governorate gains or loses a member', () => {
        const split = Object.keys(counts).flatMap((id) => [-1, 1].flatMap((change) => {
            const shares = shareCells({ ...counts, [id]: counts[id] + change });
            return Object.keys(shares).filter((other) => shares[other].length > 0 && pieces(shares[other]) > 1).map((other) => `${id}${change}: ${other}`);
        }));
        expect(split).toEqual([]);
    });
});

describe('assign', () => {
    it('finds the shortest total way, not the first one', () => {
        const from = [{ x: 0, y: 0 }, { x: 1, y: 0 }];
        expect(assign(from, [{ x: 1.4, y: 0 }, { x: -3, y: 0 }])).toEqual([1, 0]);
    });
});

describe('the map', () => {
    const map = mapLayout(members);

    it('seats every sitting member once, inside the drawing', () => {
        expect(map.spots.size).toBe(members.length);
        expect(new Set([...map.spots.values()].map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`)).size).toBe(members.length);
        map.spots.forEach(({ x, y }) => {
            expect(x).toBeGreaterThanOrEqual(HALF_WIDTH - 0.01);
            expect(x).toBeLessThanOrEqual(map.width - HALF_WIDTH + 0.01);
            expect(y).toBeGreaterThan(0);
            expect(y).toBeLessThan(map.height);
        });
    });

    it('keeps the governorates where they are: the coast in the west, Hasakah in the north-east, Daraa in the south', () => {
        expect(map.areas.latakia.x).toBeLessThan(map.areas.idlib.x);
        expect(map.areas.hasakah.x).toBeGreaterThan(map.areas.aleppo.x);
        expect(map.areas.hasakah.y).toBeLessThan(map.areas['deir-ez-zor'].y);
        expect(map.areas.daraa.y).toBeGreaterThan(map.areas.damascus.y);
    });

    it('seats the members of one governorate together', () => {
        Object.keys(counts).forEach((id) => {
            const own = members.filter((member) => governorateIdOf(member.governorate_ar) === id).map((member) => map.spots.get(memberKey(member)) as Spot);
            expect(pieces(own), id).toBe(1);
        });
    });

    it('mixes the elected and the appointed on the tiles they really get', () => {
        const aleppo = members.filter((member) => governorateIdOf(member.governorate_ar) === 'aleppo');
        const middle = (list: typeof members, axis: 'x' | 'y') => list.reduce((sum, member) => sum + (map.spots.get(memberKey(member)) as Spot)[axis], 0) / list.length;
        const appointed = aleppo.filter((member) => member.selection_method === 'تعيين');
        expect(Math.abs(middle(appointed, 'x') - middle(aleppo, 'x'))).toBeLessThan(grid.size);
        expect(Math.abs(middle(appointed, 'y') - middle(aleppo, 'y'))).toBeLessThan(grid.size);
    });

    // Sorted colours looked like a claim about north and south.
    it('spreads the appointed members over the governorate instead of gathering them on one side', () => {
        const cells = shareCells(counts).aleppo;
        const appointed = [...spreadAppointed(cells, 15)];
        expect(new Set(appointed).size).toBe(15);
        const mean = (list: Cells, axis: 'x' | 'y') => list.reduce((sum, cell) => sum + cell[axis], 0) / list.length;
        expect(Math.abs(mean(appointed, 'x') - mean(cells, 'x'))).toBeLessThan(grid.size);
        expect(Math.abs(mean(appointed, 'y') - mean(cells, 'y'))).toBeLessThan(grid.size);
    });
});

describe('the hall', () => {
    it('has a seat for a member whose governorate is not known', () => {
        const map = mapLayout(members);
        const lost = { ...members[0], member_number: 'new', governorate_ar: '' };
        expect(map.spots.size).toBe(members.length);
        expect(hallLayout([[...members, lost]], map).spots.size).toBe(members.length + 1);
    });

    it('has seats and a frame when no governorate is known', () => {
        const nowhere = members.map((member) => ({ ...member, governorate_ar: '', governorate_id: null }));
        const map = mapLayout(nowhere);
        expect(map.width).toBeGreaterThan(0);
        expect(map.height).toBeGreaterThan(0);
        const { spots } = hallLayout([nowhere], map);
        expect(spots.size).toBe(members.length);
        [...spots.values()].forEach(({ x, y }) => expect(Number.isFinite(x + y)).toBe(true));
    });

    it('gives each group its own block of seats', () => {
        const map = mapLayout(members);
        const elected = members.filter((member) => member.selection_method === 'انتخابات');
        const appointed = members.filter((member) => member.selection_method === 'تعيين');
        const hall = hallLayout([elected, appointed], map);
        expect(hall.spots.size).toBe(members.length);
        const x = (list: typeof members) => list.reduce((sum, member) => sum + (hall.spots.get(memberKey(member))?.x ?? 0), 0) / list.length;
        expect(x(elected)).toBeGreaterThan(x(appointed));
    });
});
