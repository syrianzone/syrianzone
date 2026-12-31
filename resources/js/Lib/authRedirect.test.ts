import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { appendQueryParams, googleLoginHref, signInErrorMessage } from './authRedirect';

describe('signInErrorMessage', () => {
    it('explains every refusal AuthController sends home', () => {
        const controller = readFileSync(new URL('../../../app/Http/Controllers/AuthController.php', import.meta.url), 'utf8');
        const codes = [...controller.matchAll(/\/\?error=(\w+)/g)].map((match) => match[1]);

        expect(new Set(codes)).toEqual(new Set(['auth_failed', 'account_deleted', 'banned']));
        for (const code of codes) expect(signInErrorMessage(code), code).toMatch(/[ء-ي]/);
    });

    it('says nothing for an address it does not know', () => {
        expect(signInErrorMessage(null)).toBeNull();
        expect(signInErrorMessage('constructor')).toBeNull();
    });
});

describe('googleLoginHref', () => {
    it('encodes a valid relative path with query string', () => {
        expect(googleLoginHref('/mishwar?place=5')).toBe(
            '/auth/google?redirect=%2Fmishwar%3Fplace%3D5',
        );
    });

    it('encodes a simple relative path', () => {
        expect(googleLoginHref('/promises/12')).toBe(
            '/auth/google?redirect=%2Fpromises%2F12',
        );
    });

    it('falls back to / for open-redirect or invalid inputs', () => {
        expect(googleLoginHref('https://evil.com')).toBe('/auth/google?redirect=%2F');
        expect(googleLoginHref('//evil.com')).toBe('/auth/google?redirect=%2F');
        expect(googleLoginHref('javascript:alert(1)')).toBe('/auth/google?redirect=%2F');
        expect(googleLoginHref('')).toBe('/auth/google?redirect=%2F');
    });
});

describe('appendQueryParams', () => {
    it('appends params to a path with or without existing query string', () => {
        expect(appendQueryParams('/syofficial', { suggest: '1', suggest_target: 'min-interior' })).toBe(
            '/syofficial?suggest=1&suggest_target=min-interior',
        );
        expect(appendQueryParams('/promises?status=open', { suggest: '1', empty: null })).toBe(
            '/promises?status=open&suggest=1',
        );
    });

    it('falls back to / when given an unsafe path', () => {
        expect(appendQueryParams('https://evil.com', { suggest: '1' })).toBe('/?suggest=1');
    });
});
