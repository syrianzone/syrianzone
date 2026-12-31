import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildShareMessage, crossingGroup, formatIntl, hoursLines, statusOf, trafficNote, windowLabel, windowOpen, type Crossing } from './crossings';

const crossing = (over: Partial<Crossing> = {}): Crossing => ({
    n: 1,
    slug: 'gate',
    name: 'منفذ تجريبي',
    intl: '963989860267',
    category: 'crossing',
    status: 'open',
    country: 'لبنان',
    direction: 'west',
    lat: 34.6,
    lon: 36.1,
    opType: 'مسافرين وتجاري',
    hours_ar: null,
    windows: [{ start: '08:00', end: '17:00' }],
    mapsUrl: 'https://maps.google.com/?q=34.6,36.1',
    openingSoon: false,
    override: null,
    ...over,
});

const at = (time: string) => {
    const [h, m] = time.split(':').map(Number);
    return h * 60 + m;
};

describe('statusOf', () => {
    it('follows the working hours of a crossing open to passengers', () => {
        expect(statusOf(crossing(), null)).toBe('pending');
        expect(statusOf(crossing(), at('07:59'))).toBe('closed');
        expect(statusOf(crossing(), at('08:00'))).toBe('open');
        expect(statusOf(crossing(), at('17:00'))).toBe('closed');
    });

    it('obeys the status an admin saved, whatever the hour', () => {
        expect(statusOf(crossing({ status: 'closed' }), at('12:00'))).toBe('closed');
        expect(statusOf(crossing({ status: 'unknown' }), at('12:00'))).toBe('unknown');
        expect(statusOf(crossing({ status: 'opening_soon', openingSoon: true }), at('12:00'))).toBe('opening');
    });

    it('does not call a crossing without published hours closed', () => {
        expect(statusOf(crossing({ windows: [] }), at('12:00'))).toBe('unknown');
    });

    it('says goods only when no passenger can cross', () => {
        const tanf = crossing({ opType: 'تجاري', windows: [{ h24: true }] });
        expect(statusOf(tanf, at('12:00'))).toBe('goods');

        const semalka = crossing({
            windows: [
                { label: 'مسافرين', start: '08:30', end: '17:00' },
                { label: 'تجاري', start: '08:30', end: '20:30' },
            ],
        });
        expect(statusOf(semalka, at('12:00'))).toBe('open');
        expect(statusOf(semalka, at('18:00'))).toBe('goods');
        expect(statusOf(semalka, at('21:00'))).toBe('closed');
    });

    it('believes trade-only traffic over the labels left on the windows', () => {
        const passengers = { label: 'مسافرين', start: '08:30', end: '17:00' };
        const trade = { label: 'تجاري', start: '08:30', end: '20:30' };
        const semalka = crossing({ opType: 'تجاري فقط', windows: [passengers, trade] });

        expect(statusOf(semalka, at('12:00'))).toBe('goods');
        expect(windowOpen(semalka, passengers, at('12:00'))).toBe(false);
        expect(windowOpen(semalka, trade, at('12:00'))).toBe(true);
    });

    it('keeps mixed and passenger traffic open', () => {
        for (const opType of ['مسافرين وتجاري', 'مسافرين، وشحن إغاثي إنساني فقط', 'عودة السوريين من لبنان فقط', 'ركاب وشحن', 'حركة الأشخاص والبضائع', null]) {
            expect(statusOf(crossing({ opType }), at('12:00')), String(opType)).toBe('open');
        }
    });
});

describe('trafficNote', () => {
    const windows = [
        { label: 'مسافرين', start: '08:30', end: '17:00' },
        { label: 'تجاري', start: '08:30', end: '20:30' },
    ];

    it('leaves out only what the window labels already say', () => {
        expect(trafficNote(crossing({ windows }))).toBeNull();
        expect(trafficNote(crossing())).toBe('مسافرين وتجاري');
        expect(trafficNote(crossing({ windows, opType: 'مسافرين وتجاري للسوريين فقط' }))).toBe('مسافرين وتجاري للسوريين فقط');
        expect(trafficNote(crossing({ windows, opType: null }))).toBeNull();
    });
});

describe('windowOpen', () => {
    const allDay = { h24: true };

    it('never shows an open window on a crossing that is closed', () => {
        expect(windowOpen(crossing({ status: 'closed', windows: [allDay] }), allDay, at('12:00'))).toBe(false);
        expect(windowOpen(crossing({ override: { status: 'closed' }, windows: [allDay] }), allDay, at('12:00'))).toBe(false);
    });

    it('claims nothing when the hours do not decide the status', () => {
        expect(windowOpen(crossing({ status: 'unknown', windows: [allDay] }), allDay, at('12:00'))).toBeNull();
        expect(windowOpen(crossing({ override: { status: 'open' } }), crossing().windows[0], at('23:00'))).toBeNull();
        expect(windowOpen(crossing(), crossing().windows[0], null)).toBeNull();
    });

    it('follows the clock otherwise', () => {
        expect(windowOpen(crossing(), crossing().windows[0], at('12:00'))).toBe(true);
        expect(windowOpen(crossing(), crossing().windows[0], at('18:00'))).toBe(false);
    });
});

describe('hours text', () => {
    it('names midnight instead of printing 12:00 in the morning', () => {
        expect(windowLabel({ start: '07:00', end: '00:00' })).toBe('7:00 ص – منتصف الليل');
        expect(windowLabel({ start: '08:30', end: '20:00' })).toBe('8:30 ص – 8:00 م');
    });

    it('lists every window, and the written hours when there is none', () => {
        expect(
            hoursLines(
                crossing({
                    windows: [
                        { label: 'مسافرين', start: '09:00', end: '05:00' },
                        { label: 'تجاري', start: '09:00', end: '21:00' },
                    ],
                }),
            ),
        ).toEqual(['مسافرين: 9:00 ص – 5:00 ص', 'تجاري: 9:00 ص – 9:00 م']);
        expect(hoursLines(crossing({ windows: [], hours_ar: 'من الأحد إلى الخميس' }))).toEqual(['من الأحد إلى الخميس']);
        expect(hoursLines(crossing({ windows: [] }))).toEqual([]);
    });
});

it('groups the digits of a Syrian mobile number only', () => {
    expect(formatIntl('963989860267')).toBe('+963 989 860 267');
    expect(formatIntl('96311223344')).toBe('+96311223344');
});

describe('rows the admin adds without every detail', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('still belong to a group', () => {
        expect(crossingGroup(crossing())).toBe('west');
        expect(crossingGroup(crossing({ direction: null, category: 'port' }))).toBe('sea');
        expect(crossingGroup(crossing({ direction: null }))).toBe('other');
    });

    it('share without an empty phone or map line', () => {
        vi.stubGlobal('window', { location: { origin: 'https://syrian.zone' } });
        const message = buildShareMessage(crossing({ intl: null, mapsUrl: null, opType: 'تجاري' }), 'goods');
        expect(message).toContain('مفتوح للشحن فقط');
        expect(message).not.toMatch(/واتساب|الموقع|null/);
    });
});
