import { describe, expect, it } from 'vitest';
import { promiseOf, uploadedUrlOf } from './api';

// The readers take the envelope first and fall back to the pre-envelope keys a
// previous release still sends during a blue/green switch.
describe('promises response readers', () => {
    const promise = { id: 'p-1' };

    it('reads the promise from the envelope, then the old key', () => {
        expect(promiseOf({ data: promise })).toBe(promise);
        expect(promiseOf({ success: true, promise } as never)).toBe(promise);
        expect(promiseOf(undefined)).toBeUndefined();
    });

    it('reads an uploaded url from the envelope, then the old key', () => {
        expect(uploadedUrlOf({ data: { url: '/a.png' } })).toBe('/a.png');
        expect(uploadedUrlOf({ url: '/b.png' } as never)).toBe('/b.png');
        expect(uploadedUrlOf(undefined)).toBe('');
    });
});
