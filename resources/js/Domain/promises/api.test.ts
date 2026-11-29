import { describe, expect, it } from 'vitest';
import { messageOf, promiseOf, uploadedUrlOf, votesOf } from './api';

// The readers take the envelope only; the pre-envelope keys are gone.
describe('promises response readers', () => {
    const promise = { id: 'p-1' };

    it('reads the promise from the envelope', () => {
        expect(promiseOf({ data: promise })).toBe(promise);
        expect(promiseOf({ success: true, promise } as never)).toBeUndefined();
        expect(promiseOf(undefined)).toBeUndefined();
    });

    it('reads an uploaded url from the envelope', () => {
        expect(uploadedUrlOf({ data: { url: '/a.png' } })).toBe('/a.png');
        expect(uploadedUrlOf({ url: '/b.png' } as never)).toBe('');
        expect(uploadedUrlOf(undefined)).toBe('');
    });
});

describe('promises visitor response readers', () => {
    it('reads a vote tally from the envelope', () => {
        expect(votesOf({ data: { yes: 2, no: 1 } })).toEqual({ yes: 2, no: 1 });
        expect(votesOf({ votes: { yes: 1, no: 0 } } as never)).toBeUndefined();
    });

    it('reads a submission message from meta', () => {
        expect(messageOf({ data: null, meta: { message: 'شكراً' } })).toBe('شكراً');
        expect(messageOf({ message: 'قديم' } as never)).toBeUndefined();
        expect(messageOf(undefined)).toBeUndefined();
    });
});
