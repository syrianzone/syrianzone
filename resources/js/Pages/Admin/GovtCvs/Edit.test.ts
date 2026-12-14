import { describe, expect, it } from 'vitest';
import { SOCIAL_PLATFORMS } from '@/Domain/syofficial/social';
import { toSocialsForm, toSocialsPayload } from './Edit';

describe('Admin GovtCvs Edit socials helpers', () => {
    it('initializes only canonical SOCIAL_PLATFORMS keys and excludes synthetic or non-URL values', () => {
        const form = toSocialsForm({
            twitter: '  https://x.com/syrian_official  ',
            facebook: 'https://facebook.com/syrian.official',
            website: 'not-a-url',
            telegram: '@syrian_official',
            x_handle: 'syrian_official',
            unknown_platform: 'https://example.com/profile',
        });

        expect(Object.keys(form)).toEqual(SOCIAL_PLATFORMS.map((platform) => platform.key));
        expect(form.twitter).toBe('https://x.com/syrian_official');
        expect(form.facebook).toBe('https://facebook.com/syrian.official');
        expect(form.website).toBe('');
        expect(form.telegram).toBe('');
        expect('x_handle' in form).toBe(false);
        expect('unknown_platform' in form).toBe(false);
    });

    it('submits only canonical non-empty trimmed platform values', () => {
        const payload = toSocialsPayload({
            ...toSocialsForm(null),
            twitter: '  https://x.com/official  ',
            facebook: '   ',
            x_handle: 'official',
            extra_key: 'https://example.com',
        });

        expect(payload).toEqual({
            twitter: 'https://x.com/official',
        });
    });

    it('returns an empty object when all social inputs are cleared', () => {
        const payload = toSocialsPayload({
            ...toSocialsForm({ twitter: 'https://x.com/official', x_handle: 'official' }),
            twitter: '   ',
        });

        expect(payload).toEqual({});
        expect(payload).not.toBeNull();
        expect(payload).not.toBeUndefined();
    });
});
