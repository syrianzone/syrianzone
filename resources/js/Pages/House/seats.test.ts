import { describe, expect, it } from 'vitest';
import { governorateByAnyName } from '@/Domain/geography/governorates';
import { MEMBERS_2026 } from './members2026';
import { closeUpSeats, clusterCentre, GOVERNORATE_SHAPES, hallSeats, leaderLine, mapSeats, nearestSeat, rostrumSeats, VIEW, zoomTo, type Seat } from './seats';

const counts = new Map<string, number>();
MEMBERS_2026.forEach((member) => {
    const id = governorateByAnyName(member.governorate_ar)?.id ?? 'unknown';
    counts.set(id, (counts.get(id) ?? 0) + 1);
});

/** The smallest space left between two seats; negative when they overlap. */
function tightestGap(seats: readonly Seat[]): number {
    let gap = Infinity;
    seats.forEach((a, i) => seats.slice(i + 1).forEach((b) => {
        gap = Math.min(gap, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r);
    }));
    return gap;
}

function insideStage(seats: readonly Seat[]): boolean {
    return seats.every(({ x, y, r }) => x - r >= 0 && y - r >= 0 && x + r <= VIEW.width && y + r <= VIEW.height);
}

describe('the seats of the assembly', () => {
    it('gives every member a governorate the map can draw', () => {
        expect(counts.has('unknown')).toBe(false);
        expect([...counts.keys()].every((id) => clusterCentre(id) !== null && zoomTo(id) !== null)).toBe(true);
    });

    it('puts every member on the map, no seat on another, all inside the stage', () => {
        const seats = [...counts].flatMap(([id, count]) => mapSeats(id, count));
        expect(seats).toHaveLength(MEMBERS_2026.length);
        expect(tightestGap(seats)).toBeGreaterThan(0.5);
        expect(insideStage(seats)).toBe(true);
    });

    it('keeps the seats of one governorate well away from the next', () => {
        const clusters = [...counts].map(([id, count]) => mapSeats(id, count));
        clusters.forEach((cluster, i) => clusters.slice(i + 1).forEach((other) => {
            const gaps = cluster.flatMap((a) => other.map((b) => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r));
            expect(Math.min(...gaps)).toBeGreaterThan(8);
        }));
    });

    it('joins the seats in the sea to their governorate, and only those', () => {
        const joined = GOVERNORATE_SHAPES.filter(({ id }) => leaderLine(id, 5)).map(({ id }) => id);
        expect(joined.sort()).toEqual(['damascus', 'latakia', 'quneitra', 'tartus']);
    });

    it('seats the chamber from the right, with room between the seats', () => {
        const seats = hallSeats(MEMBERS_2026.length - 4);
        expect(seats).toHaveLength(MEMBERS_2026.length - 4);
        expect(tightestGap(seats)).toBeGreaterThan(0.5);
        expect(insideStage(seats)).toBe(true);
        expect(seats[0].x).toBeGreaterThan(seats[seats.length - 1].x);
        expect(tightestGap([...seats, ...rostrumSeats(4)])).toBeGreaterThan(0.5);
        expect(hallSeats(0)).toEqual([]);
        expect(rostrumSeats(0)).toEqual([]);
    });

    it('fits the faces of any governorate, from one member to the largest', () => {
        for (let count = 1; count <= Math.max(...counts.values()); count += 1) {
            const seats = closeUpSeats(count);
            expect(seats).toHaveLength(count);
            expect(insideStage(seats)).toBe(true);
            if (count > 1) expect(tightestGap(seats)).toBeGreaterThan(4);
        }
    });

    it('zooms so that the governorate stays in the middle of the stage', () => {
        GOVERNORATE_SHAPES.forEach(({ id, focus }) => {
            const zoom = zoomTo(id);
            expect(zoom).not.toBeNull();
            expect((focus.x + focus.w / 2 - VIEW.x) * zoom!.scale + zoom!.x).toBeCloseTo(VIEW.width / 2);
            expect(zoom!.scale).toBeGreaterThan(1);
        });
        expect(zoomTo('nowhere')).toBeNull();
    });
});

describe('nearestSeat', () => {
    const seats = [{ x: 10, y: 10, r: 5 }, { x: 40, y: 10, r: 5 }];

    it('takes the seat under the pointer, or the closest within reach', () => {
        expect(nearestSeat(seats, 11, 10, 0)).toBe(0);
        expect(nearestSeat(seats, 30, 10, 8)).toBe(1);
    });

    it('takes none when the pointer is far from all of them', () => {
        expect(nearestSeat(seats, 25, 60, 8)).toBeNull();
        expect(nearestSeat([], 10, 10, 8)).toBeNull();
    });
});
