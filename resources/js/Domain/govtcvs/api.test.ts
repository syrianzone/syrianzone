import { describe, expect, it } from 'vitest';
import { officialOf, portraitUrlOf, refreshedOfficialOf } from './api';
import type { GovtOfficialDetail } from './types';

const official = { id: 'off-1', portrait_url: 'https://cdn.example/p.webp' } as GovtOfficialDetail;

// The helpers read the envelope, and fall back to the pre-envelope keys a
// previous release still sends during a blue/green switch.
describe('govtcvs response readers', () => {
    it('reads the official from the envelope', () => {
        expect(officialOf({ data: official })).toBe(official);
    });

    it('falls back to the old official key', () => {
        expect(officialOf({ official } as never)).toBe(official);
    });

    it('reads the refreshed official from included, then the old key', () => {
        expect(refreshedOfficialOf({ data: null, included: { official } })).toBe(official);
        expect(refreshedOfficialOf({ success: true, official } as never)).toBe(official);
        expect(refreshedOfficialOf({ data: null })).toBeUndefined();
    });

    it('reads the uploaded portrait from the official, then the old url key', () => {
        expect(portraitUrlOf({ data: official })).toBe('https://cdn.example/p.webp');
        expect(portraitUrlOf({ url: 'https://cdn.example/old.webp' } as never)).toBe('https://cdn.example/old.webp');
        expect(portraitUrlOf(undefined)).toBe('');
    });
});
