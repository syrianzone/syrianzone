import { router } from '@inertiajs/react';
import { describe, expect, it, vi } from 'vitest';
import { afterFailedVisit, watchFailedVisits, type StartedVisit } from './failedVisit';

const visit = (part: Partial<StartedVisit> = {}): StartedVisit => ({
    url: new URL('https://syrian.zone/phonebook?q=1'),
    method: 'get',
    only: [],
    except: [],
    ...part,
});

describe('a visit the server refused', () => {
    it('opens the page the reader pressed, not a link they only passed over', () => {
        const listeners: Record<string, (event: unknown) => unknown> = {};
        vi.spyOn(router, 'on').mockImplementation(((type: string, listener: (event: unknown) => unknown) => {
            listeners[type] = listener;
            return () => undefined;
        }) as typeof router.on);
        const assign = vi.fn();
        vi.stubGlobal('window', { location: { assign } });
        const start = (path: string, prefetch: boolean) => {
            const event = { detail: { visit: { ...visit({ url: new URL(path, 'https://syrian.zone') }), prefetch } } };
            expect(listeners.before?.(event)).toBeUndefined();
            listeners.start?.(event);
        };

        watchFailedVisits();
        start('/jobs', false);
        start('/games', true);
        listeners.httpException({ preventDefault: () => undefined, detail: { response: { status: 503, headers: {} } } });

        expect(assign.mock.calls).toEqual([['https://syrian.zone/jobs']]);
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('opens the address of a page that failed', () => {
        expect(afterFailedVisit(visit(), 500)).toEqual({ open: 'https://syrian.zone/phonebook?q=1' });
    });

    it('keeps the reader on a form, with a message', () => {
        expect(afterFailedVisit(visit({ method: 'post' }), 419)).toEqual({ say: expect.stringContaining('انتهت صلاحية الصفحة') });
        expect(afterFailedVisit(visit({ method: 'post' }), 429)).toEqual({ say: expect.stringContaining('انتظر دقيقة') });
        expect(afterFailedVisit(visit({ method: 'post' }), 500)).toEqual({ say: expect.stringContaining('تعذّر تنفيذ الطلب') });
    });

    it('does not reload the page when only a part of it failed', () => {
        expect(afterFailedVisit(visit({ only: ['rows'] }), 503)).toHaveProperty('say');
        expect(afterFailedVisit(null, 503)).toHaveProperty('say');
    });
});
