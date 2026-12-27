import { router } from '@inertiajs/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterFailedVisit, watchFailedVisits, type StartedVisit } from './failedVisit';
import { notify } from './notify';

const visit = (part: Partial<StartedVisit> = {}): StartedVisit => ({
    url: new URL('https://syrian.zone/phonebook?q=1'),
    method: 'get',
    only: [],
    except: [],
    ...part,
});

describe('a visit the server refused', () => {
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

describe('which visit a failure belongs to', () => {
    const listeners: Record<string, (event: unknown) => unknown> = {};
    const open = vi.fn();
    const say = vi.spyOn(notify, 'error').mockImplementation(() => '');
    const at = (path: string, part: object = {}) => ({ ...visit({ url: new URL(path, 'https://syrian.zone') }), ...part });
    const fire = (type: string, detail: object) => listeners[type]({ preventDefault: () => undefined, detail });
    const fail = (status: number) => fire('httpException', { response: { status, headers: {} } });

    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('window', { location: { assign: open } });
        vi.spyOn(router, 'on').mockImplementation(((type: string, listener: (event: unknown) => unknown) => {
            listeners[type] = listener;
            return () => undefined;
        }) as typeof router.on);
        open.mockClear();
        say.mockClear();
        watchFailedVisits();
    });
    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('keeps the new page when an older reload fails behind it', () => {
        const reload = at('/admin/jobs', { only: ['jobs'] });
        fire('before', { visit: reload });
        fire('before', { visit: at('/phonebook') });
        fail(503);
        fire('finish', { visit: reload });
        vi.runAllTimers();

        expect(open).not.toHaveBeenCalled();
        expect(say).toHaveBeenCalledTimes(1);
    });

    it('opens the link that was pressed when its page had been loaded ahead and failed', () => {
        fire('before', { visit: at('/jobs') });
        fire('before', { visit: at('/games', { prefetch: true }) });
        fail(503);
        vi.runAllTimers();

        expect(open.mock.calls).toEqual([['https://syrian.zone/jobs']]);
    });

    it('answers a failure once', () => {
        const jobs = at('/jobs');
        fire('before', { visit: jobs });
        fail(500);
        fire('finish', { visit: jobs });
        fire('finish', { visit: at('/phonebook') });
        vi.runAllTimers();

        expect(open.mock.calls).toEqual([['https://syrian.zone/jobs']]);
    });
});
