import { describe, expect, it } from 'vitest';
import { estimatedDateNote } from './constants';

describe('estimatedDateNote', () => {
    it('does not say a person was first seen in office beside the date they left', () => {
        expect(estimatedDateNote('first_seen', 'appointed')).toBe('أول ظهور رُصد في المنصب');
        expect(estimatedDateNote('first_seen', 'ended')).toBe('أول رصد للمغادرة');
    });

    it('marks only the dates nobody announced', () => {
        expect(estimatedDateNote('inferred_successor', 'ended')).toBe('مُستنتج من تعيين الخلف');
        expect(estimatedDateNote('exact', 'ended')).toBeNull();
        expect(estimatedDateNote(null, 'appointed')).toBeNull();
    });
});
