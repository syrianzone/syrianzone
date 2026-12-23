import { describe, expect, it } from 'vitest';
import type { GovtMovementItem } from '@/Domain/govtcvs/types';
import { filterMovements, movementFilterFacets, readMovementFilters, visibleMovements } from './movementFilters';

const facets = movementFilterFacets([]);
const movement = (event: 'appointed' | 'ended') =>
    ({ id: `t1:${event}`, movement_kind: 'transition', date: '2026-05-09', official_name_ar: event }) as unknown as GovtMovementItem;
const movements = [movement('appointed'), movement('ended')];

function shown(url: string): string[] {
    const value = readMovementFilters(url, facets);
    return visibleMovements(filterMovements(movements, value), value).map((item) => item.official_name_ar);
}

describe('movement kind filter', () => {
    it('separates taking a post from leaving one', () => {
        expect(shown('/govtcvs/movements?kind=appointed')).toEqual(['appointed']);
        expect(shown('/govtcvs/movements?kind=ended')).toEqual(['ended']);
    });

    it('keeps links shared with the former kinds working', () => {
        expect(shown('/govtcvs/movements?kind=appointment')).toEqual(['appointed']);
        expect(shown('/govtcvs/movements?kind=exit')).toEqual(['ended']);
        expect(shown('/govtcvs/movements?kind=transition')).toEqual(['appointed', 'ended']);
    });
});
