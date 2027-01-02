import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { savedOnAnotherDay } from '@/Lib/savedCopy';
import { savedCopyText } from './SavedCopyNotice';

const SOURCE = readFileSync(new URL('../../../public/sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://syrian.zone';
const GUEST_PAGE = { 'X-Guest-Page': '1', 'Content-Type': 'text/html' };

type Cache = 'CACHE_NAME' | 'RUNTIME_CACHE' | 'SAVED_CITIES_CACHE';

/** Runs public/sw.js against a fake Cache API and answers one GET request with it. */
function worker(network: () => Promise<Response>) {
    const stores = new Map<string, Map<string, Response>>();
    const keyOf = (request: Request | string) => (typeof request === 'string' ? new URL(request, ORIGIN).href : request.url);
    const open = async (name: string) => {
        if (!stores.has(name)) stores.set(name, new Map());
        const store = stores.get(name)!;
        return {
            match: async (request: Request | string) => store.get(keyOf(request))?.clone(),
            put: async (request: Request | string, response: Response) => void store.set(keyOf(request), response),
            delete: async (request: Request | string) => store.delete(keyOf(request)),
        };
    };
    const match = async (request: Request | string) => {
        for (const name of stores.keys()) {
            const hit = await (await open(name)).match(request);
            if (hit) return hit;
        }
        return undefined;
    };
    const handlers: Record<string, (event: unknown) => void> = {};
    const background: Promise<unknown>[] = [];
    const self = {
        location: { origin: ORIGIN },
        addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
    };
    const fetchMock = vi.fn(network);
    // The worker names pages by path; Node's Request wants the whole address.
    class SiteRequest extends Request {
        constructor(path: string, init?: RequestInit) { super(new URL(path, ORIGIN), init); }
    }
    new Function('self', 'caches', 'fetch', 'Request', SOURCE)(self, { open, match, has: async (name: string) => stores.has(name), keys: async () => [...stores.keys()] }, fetchMock, SiteRequest);
    const cacheName = (kind: Cache) => new RegExp(`const ${kind} = '([^']+)'`).exec(SOURCE)![1];

    return {
        fetchMock,
        save: async (kind: Cache, path: string, response: Response) =>
            (await open(cacheName(kind))).put(path, response),
        saved: async (kind: Cache, path: string) => (await open(cacheName(kind))).match(path),
        settled: () => Promise.all(background),
        get: (path: string, mode = 'cors', headers: Record<string, string> = {}): Promise<Response> => {
            let answer: Promise<Response> | undefined;
            handlers.fetch({
                request: { url: ORIGIN + path, method: 'GET', mode, headers: new Headers(headers) },
                respondWith: (response: Promise<Response>) => (answer = response),
                waitUntil: (work: Promise<unknown>) => void background.push(work),
            });
            return answer ?? Promise.reject(new Error('left to the browser'));
        },
    };
}

const at = (iso: string, body: string, headers: Record<string, string> = {}) =>
    new Response(body, { headers: { Date: new Date(iso).toUTCString(), ...headers } });
const never = () => new Promise<Response>(() => undefined);

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-27T18:00:00Z'));
});
afterEach(() => vi.useRealTimers());

describe('answers that belong to one day', () => {
    const PRAYER = '/api/v1/prayer-times?governorate=damascus&method=3';

    it('never shows another day\'s prayer times while the network answers', async () => {
        const sw = worker(async () => at('2026-12-27T18:00:00Z', 'today'));
        await sw.save('RUNTIME_CACHE', PRAYER, at('2026-12-26T18:00:00Z', 'yesterday'));

        expect(await (await sw.get(PRAYER)).text()).toBe('today');
        expect(await (await sw.saved('RUNTIME_CACHE', PRAYER))!.text()).toBe('today');
    });

    it('fails instead of passing another day off as today when there is no network', async () => {
        const sw = worker(async () => { throw new TypeError('offline'); });
        await sw.save('RUNTIME_CACHE', PRAYER, at('2026-12-26T18:00:00Z', 'yesterday'));

        await expect(sw.get(PRAYER)).rejects.toThrow('offline');
    });

    it('shows a copy saved the same day at once', async () => {
        const sw = worker(never);
        await sw.save('RUNTIME_CACHE', PRAYER, at('2026-12-27T03:00:00Z', 'this morning'));

        expect(await (await sw.get(PRAYER)).text()).toBe('this morning');
    });

    it('changes day at midnight in Damascus, not in UTC', async () => {
        vi.setSystemTime(new Date('2026-12-27T21:30:00Z')); // 00:30 on the 28th in Damascus
        const sw = worker(async () => at('2026-12-27T21:30:00Z', 'the 28th'));
        await sw.save('RUNTIME_CACHE', PRAYER, at('2026-12-27T20:00:00Z', 'the 27th'));

        expect(await (await sw.get(PRAYER)).text()).toBe('the 28th');
    });

    it('leaves the weather to the network', async () => {
        const sw = worker(never);
        await expect(sw.get('/api/v1/weather?lat=33.5&lon=36.3')).rejects.toThrow('left to the browser');
    });

    it('still opens other saved answers first', async () => {
        const sw = worker(never);
        await sw.save('RUNTIME_CACHE', '/api/v1/transit/cities', at('2026-12-01T00:00:00Z', 'cities'));

        expect(await (await sw.get('/api/v1/transit/cities')).text()).toBe('cities');
    });
});

describe('the news headlines', () => {
    const FEED = '/api/v1/feed?source=jard';

    it('shows today\'s headlines, not the ones from the last visit', async () => {
        const sw = worker(async () => at('2026-12-27T18:00:00Z', 'today'));
        await sw.save('RUNTIME_CACHE', FEED, at('2026-12-18T18:00:00Z', 'nine days ago'));

        expect(await (await sw.get(FEED)).text()).toBe('today');
        expect(await (await sw.saved('RUNTIME_CACHE', FEED))!.text()).toBe('today');
    });

    it('shows the saved headlines without internet', async () => {
        const sw = worker(async () => { throw new TypeError('offline'); });
        await sw.save('RUNTIME_CACHE', FEED, at('2026-12-26T18:00:00Z', 'yesterday'));

        expect(await (await sw.get(FEED)).text()).toBe('yesterday');
    });
});

describe('a page on a connection that hangs', () => {
    const page = (iso: string, headers: Record<string, string> = GUEST_PAGE) => at(iso, `<!DOCTYPE html><html lang="ar"><body><script>{"props":{}}</script>${PAGE_DATA}saved</body></html>`, headers);
    const PAGE_DATA = '<script data-page="app" type="application/json">{"component":"Phonebook/Index","props":{"errors":{}}}</script>';
    const savedDate = (html: string) => JSON.parse(/<script data-page[^>]*>(.*?)<\/script>/.exec(html)![1]).props.savedCopyAt;

    it('opens the saved copy after four seconds and marks when it was saved', async () => {
        const sw = worker(never);
        await sw.save('CACHE_NAME', '/phonebook', page('2026-12-24T18:12:00Z'));

        const answer = sw.get('/phonebook', 'navigate');
        await vi.advanceTimersByTimeAsync(3900);
        let settled = false;
        void answer.then(() => (settled = true));
        await vi.advanceTimersByTimeAsync(0);
        expect(settled).toBe(false);

        await vi.advanceTimersByTimeAsync(200);
        const html = await (await answer).text();
        expect(savedDate(html)).toBe('Thu, 24 Dec 2026 18:12:00 GMT');
        expect(html).toContain('<script>{"props":{}}</script>');
    });

    it('prefers the network when it answers in time', async () => {
        const sw = worker(async () => at('2026-12-27T18:00:00Z', '<html>new</html>', GUEST_PAGE));
        await sw.save('CACHE_NAME', '/phonebook', page('2026-12-24T18:12:00Z'));

        expect(await (await sw.get('/phonebook', 'navigate')).text()).toBe('<html>new</html>');
    });

    it('keeps waiting when the page was never saved', async () => {
        const late = () => new Promise<Response>((resolve) => setTimeout(() => resolve(at('2026-12-27T18:00:09Z', 'late')), 9000));
        const sw = worker(late);

        const answer = sw.get('/phonebook', 'navigate');
        await vi.advanceTimersByTimeAsync(9000);
        expect(await (await answer).text()).toBe('late');
    });

    it('does not open the copy of a signed-in page, which may show another account', async () => {
        const late = () => new Promise<Response>((resolve) => setTimeout(() => resolve(at('2026-12-27T18:00:09Z', 'late')), 9000));
        const sw = worker(late);
        await sw.save('CACHE_NAME', '/phonebook', page('2026-12-24T18:12:00Z', { 'Cache-Control': 'no-cache, private', 'Content-Type': 'text/html' }));

        const answer = sw.get('/phonebook', 'navigate');
        await vi.advanceTimersByTimeAsync(9000);
        expect(await (await answer).text()).toBe('late');
    });

    it('gives a saved picture back as it was', async () => {
        const sw = worker(async () => { throw new TypeError('offline'); });
        const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00]);
        await sw.save('CACHE_NAME', '/images/a.png', new Response(picture, { headers: { 'Content-Type': 'image/png' } }));

        expect(new Uint8Array(await (await sw.get('/images/a.png', 'navigate')).arrayBuffer())).toEqual(picture);
    });

    it('forgets a page that is gone', async () => {
        const sw = worker(async () => new Response('gone', { status: 404 }));
        await sw.save('CACHE_NAME', '/phonebook', page('2026-12-24T18:12:00Z'));

        expect((await sw.get('/phonebook', 'navigate')).status).toBe(404);
        await sw.settled();
        expect(await sw.saved('CACHE_NAME', '/phonebook')).toBeUndefined();
    });

    it('marks the copy that opens without internet too', async () => {
        const sw = worker(async () => { throw new TypeError('offline'); });
        await sw.save('CACHE_NAME', '/phonebook', page('2026-12-24T18:12:00Z'));

        expect(savedDate(await (await sw.get('/phonebook', 'navigate')).text())).toBe('Thu, 24 Dec 2026 18:12:00 GMT');
    });

    it('marks a saved page that a link opens without internet', async () => {
        const inertia = { 'X-Inertia': 'true', 'Content-Type': 'application/json' };
        let online = true;
        const sw = worker(async () => {
            if (!online) throw new TypeError('offline');
            return at('2026-12-24T18:12:00Z', '{"component":"Jobs/Index","props":{}}', inertia);
        });
        const visit = async () => (await (await sw.get('/jobs', 'cors', { 'X-Inertia': 'true' })).json()).props;

        expect(await visit()).toEqual({});
        await sw.settled();
        online = false;
        expect(await visit()).toEqual({ savedCopyAt: 'Thu, 24 Dec 2026 18:12:00 GMT' });
    });
});

describe('a city the visitor saved', () => {
    const offline = async () => { throw new TypeError('offline'); };

    it('opens with its own code when a release has cleared every other cache', async () => {
        const sw = worker(offline);
        await sw.save('SAVED_CITIES_CACHE', '/build/assets/app-old.js', at('2026-12-01T00:00:00Z', 'code'));
        await sw.save('SAVED_CITIES_CACHE', '/api/v1/transit/cities/homs/map-data', at('2026-12-01T00:00:00Z', 'lines'));
        await sw.save('SAVED_CITIES_CACHE', '/styles/styles/transit-dark.json', at('2026-12-01T00:00:00Z', 'style'));

        expect(await (await sw.get('/build/assets/app-old.js')).text()).toBe('code');
        expect(await (await sw.get('/api/v1/transit/cities/homs/map-data')).text()).toBe('lines');
        expect(await (await sw.get('/styles/styles/transit-dark.json')).text()).toBe('style');
    });

    it('answers for every line and trip of the city, before a copy from a visit', async () => {
        const sw = worker(offline);
        await sw.save('CACHE_NAME', '/transit/city/homs?route=homs-1', at('2026-12-20T00:00:00Z', 'visited'));
        await sw.save('SAVED_CITIES_CACHE', '/transit/city/homs', at('2026-12-01T00:00:00Z', 'saved'));

        expect(await (await sw.get('/transit/city/homs?route=homs-1', 'navigate')).text()).toBe('saved');
    });

    it('opens from a link inside the site, by loading its address in full', async () => {
        const sw = worker(offline);
        await sw.save('SAVED_CITIES_CACHE', '/transit/city/homs', at('2026-12-01T00:00:00Z', 'saved'));
        const visit = (path: string) => sw.get(path, 'cors', { 'X-Inertia': 'true' });

        const answer = await visit('/transit/city/homs?route=homs-1');
        expect(answer.status).toBe(409);
        expect(answer.headers.get('X-Inertia-Location')).toBe(`${ORIGIN}/transit/city/homs?route=homs-1`);
        expect((await visit('/transit/city/hama')).type).toBe('error');
    });

    it('gives way to the network when there is one', async () => {
        const sw = worker(async () => at('2026-12-27T18:00:00Z', 'fresh'));
        await sw.save('SAVED_CITIES_CACHE', '/transit/city/homs', at('2026-12-01T00:00:00Z', 'saved'));
        await sw.save('SAVED_CITIES_CACHE', '/api/v1/transit/cities/homs/map-data', at('2026-12-01T00:00:00Z', 'old lines'));

        expect(await (await sw.get('/transit/city/homs', 'navigate')).text()).toBe('fresh');
        expect(await (await sw.get('/api/v1/transit/cities/homs/map-data')).text()).toBe('fresh');
    });
});

describe('a page about one day', () => {
    it('knows a copy of an earlier day in Syria', () => {
        const now = new Date('2026-12-27T21:30:00Z'); // 00:30 on the 28th in Damascus
        expect(savedOnAnotherDay('Sun, 27 Dec 2026 20:00:00 GMT', now)).toBe(true);
        expect(savedOnAnotherDay('Sun, 27 Dec 2026 21:10:00 GMT', now)).toBe(false);
        expect(savedOnAnotherDay('', now)).toBe(true);
        expect(savedOnAnotherDay(undefined, now)).toBe(false);
    });
});

describe('the strip above a saved page', () => {
    it('says when the copy was saved, in Syrian time', () => {
        expect(savedCopyText('Thu, 24 Dec 2026 18:12:00 GMT')).toBe('نسخة محفوظة من 24 كانون الأول 2026، 9:12 مساءً');
        expect(savedCopyText('Thu, 24 Dec 2026 21:05:00 GMT')).toBe('نسخة محفوظة من 25 كانون الأول 2026، 12:05 صباحاً');
    });

    it('does not invent a date it does not have', () => {
        expect(savedCopyText('')).toBe('نسخة محفوظة على جهازك');
    });
});
