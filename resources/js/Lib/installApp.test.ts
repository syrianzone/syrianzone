import { describe, expect, it } from 'vitest';
import { installGuideFor, installMoment, isCardDue, snoozed, type InstallEnvironment } from './installApp';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)';

function guide(userAgent: string, overrides: Partial<InstallEnvironment> = {}) {
    return installGuideFor({ userAgent, maxTouchPoints: 5, standalone: false, nativeApp: false, ...overrides });
}

describe('installGuideFor', () => {
    it.each([
        ['Safari on iPhone', `${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`, 'ios'],
        ['Chrome on iPhone', `${IPHONE} CriOS/143.0 Mobile/15E148 Safari/604.1`, 'ios'],
        ['Safari on iPad, which claims to be a Mac', `${MAC} Version/18.6 Safari/605.1.15`, 'ios'],
        ['Chrome on Android', `${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`, 'android'],
        ['Firefox on Android', 'Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0', 'android'],
        ['Facebook on iPhone', `${IPHONE} Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]`, 'in-app'],
        ['Facebook on Android', `${ANDROID} Version/4.0 Chrome/143.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0]`, 'in-app'],
        [
            'any other Android web view',
            'Mozilla/5.0 (Linux; Android 15; Pixel 8; wv) AppleWebKit/537.36 Version/4.0 Chrome/143.0 Mobile Safari/537.36',
            'in-app',
        ],
    ])('gives steps to %s', (_name, userAgent, expected) => {
        expect(guide(userAgent)).toBe(expected);
    });

    it('offers nothing on a computer', () => {
        expect(guide(`${MAC} Version/18.6 Safari/605.1.15`, { maxTouchPoints: 0 })).toBeNull();
        expect(guide('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36')).toBeNull();
    });

    it('offers nothing when the site already runs from the home screen', () => {
        expect(guide(`${IPHONE} Version/18.6 Mobile/15E148 Safari/604.1`, { standalone: true })).toBeNull();
    });

    it('offers nothing inside the native apps', () => {
        expect(guide(`${IPHONE} Mobile/15E148`)).toBeNull();
        expect(guide(`${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`, { nativeApp: true })).toBeNull();
    });
});

describe('isCardDue', () => {
    it('is due until the visitor answers', () => {
        expect(isCardDue(null, 1000)).toBe(true);
    });

    it.each(['2000', '2000,2'])('stays away until the quiet period ends (%s)', (stored) => {
        expect(isCardDue(stored, 1999)).toBe(false);
        expect(isCardDue(stored, 2000)).toBe(true);
    });

    it('never returns once the site is installed', () => {
        expect(isCardDue('done', Number.MAX_SAFE_INTEGER)).toBe(false);
    });

    it('treats an unreadable value as no answer', () => {
        expect(isCardDue('soon', 1000)).toBe(true);
    });
});

describe('snoozed', () => {
    const DAY = 24 * 60 * 60 * 1000;

    it('stays away longer after each «ليس الآن», up to 90 days', () => {
        let stored: string | null = null;
        const days = [0, 1, 2, 3].map(() => {
            stored = snoozed(stored, 0);
            return Number(stored.split(',')[0]) / DAY;
        });
        expect(days).toEqual([14, 30, 90, 90]);
    });

    it('counts an answer stored before the count existed', () => {
        expect(snoozed('1766500000000', 0)).toBe(`${30 * DAY},2`);
    });
});

describe('installMoment', () => {
    it('does not hurry a visitor on the first pages of a first visit', () => {
        expect(installMoment(false, 1)).toEqual({ trigger: 'time', wait: 45_000 });
        expect(installMoment(false, 2).trigger).toBe('time');
    });

    it('comes soon after the third page, or on a return visit', () => {
        expect(installMoment(false, 3)).toEqual({ trigger: 'pages', wait: 3_000 });
        expect(installMoment(true, 1)).toEqual({ trigger: 'return_visit', wait: 5_000 });
    });
});
