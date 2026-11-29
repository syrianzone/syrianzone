import { describe, expect, it } from 'vitest';
import { officialOf, portraitUrlOf, refreshedOfficialOf } from './api';
import type { GovtOfficialDetail } from './types';

const official = { id: 'off-1', portrait_url: 'https://cdn.example/p.webp' } as GovtOfficialDetail;

// The helpers read the envelope only; the pre-envelope keys are gone.
describe('govtcvs response readers', () => {
    it('reads the official from the envelope', () => {
        expect(officialOf({ data: official })).toBe(official);
        expect(officialOf({ official } as never)).toBeUndefined();
    });

    it('reads the refreshed official from included', () => {
        expect(refreshedOfficialOf({ data: null, included: { official } })).toBe(official);
        expect(refreshedOfficialOf({ data: null })).toBeUndefined();
    });

    it('reads the uploaded portrait from the official', () => {
        expect(portraitUrlOf({ data: official })).toBe('https://cdn.example/p.webp');
        expect(portraitUrlOf(undefined)).toBe('');
    });
});
