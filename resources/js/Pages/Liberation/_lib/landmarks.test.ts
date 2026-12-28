import { describe, expect, it } from 'vitest';
import { buildLandmark, MODEL_STRIDE } from './landmarks';

type Corner = { at: number[]; normal: number[]; hub: number[] };

function corners(id: Parameters<typeof buildLandmark>[0]): Corner[] {
    const data = [...buildLandmark(id)];
    return Array.from({ length: data.length / MODEL_STRIDE }, (_, i) => {
        const row = data.slice(i * MODEL_STRIDE, (i + 1) * MODEL_STRIDE);
        return { at: row.slice(0, 3), normal: row.slice(3, 6), hub: row.slice(6) };
    });
}

describe('the norias of Hama', () => {
    const wheels = corners('norias').filter(({ hub }) => hub[1] > 0);

    it('turn each around its own hub', () => {
        const hubs = [...new Set(wheels.map(({ hub }) => hub.map((n) => n.toFixed(2)).join(' ')))];
        expect(hubs.sort()).toEqual(['-0.42 0.42', '0.42 0.30']);
        // A turning wheel stays where it stands: no part is farther from the hub than the rim.
        for (const { at, hub } of wheels) expect(Math.hypot(at[0] - hub[0], at[1] - hub[1])).toBeLessThan(hub[1] + 0.02);
    });

    it('take the light on the side that faces it', () => {
        const front = wheels.filter(({ normal }) => Math.abs(normal[2]) > 0.9);
        const middle = new Map([[-0.42, 0.05], [0.42, -0.02]]);
        for (const { at, normal, hub } of front) {
            const side = at[2] - (middle.get(Number(hub[0].toFixed(2))) as number);
            expect(Math.sign(normal[2])).toBe(Math.sign(side));
        }
        const rims = wheels.filter(({ normal }) => Math.abs(normal[2]) < 0.1);
        for (const { at, normal, hub } of rims) expect(normal[0] * (at[0] - hub[0]) + normal[1] * (at[1] - hub[1])).toBeGreaterThan(0);
    });
});

it('leaves the other landmarks standing still', () => {
    for (const id of ['citadel', 'khalid', 'umayyad', 'omari'] as const) expect(corners(id).every(({ hub }) => hub[1] === 0), id).toBe(true);
});
