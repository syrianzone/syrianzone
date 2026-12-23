import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const SOURCE = readFileSync(new URL('../../../../public/sw.js', import.meta.url), 'utf8');

/** Runs public/sw.js against a fake worker scope and fires one of its events. */
function worker(windows: Array<{ url: string; focus: () => void }> = []) {
    const handlers: Record<string, (event: unknown) => void> = {};
    const self = {
        location: { origin: 'https://syrian.zone' },
        addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
        registration: { showNotification: vi.fn(async () => undefined) },
        clients: { matchAll: async () => windows, openWindow: vi.fn(async () => undefined) },
    };
    new Function('self', SOURCE)(self);

    const fire = async (type: string, event: object) => {
        let work: unknown;
        handlers[type]({ ...event, waitUntil: (promise: unknown) => (work = promise) });
        await work;
    };
    return { self, fire };
}

const tapped = { close: vi.fn(), data: { url: '/jobs' } };

describe('push notifications in the service worker', () => {
    it('shows the message the server sent', async () => {
        const { self, fire } = worker();
        const message = { title: 'فرص عمل جديدة: 2', body: 'نص', url: '/jobs', tag: 'jobs' };
        await fire('push', { data: { json: () => message } });

        expect(self.registration.showNotification).toHaveBeenCalledWith(
            message.title,
            expect.objectContaining({ body: 'نص', tag: 'jobs', dir: 'rtl', data: { url: '/jobs' } }),
        );
    });

    it('opens the page on a tap', async () => {
        const { self, fire } = worker([{ url: 'https://syrian.zone/', focus: vi.fn() }]);
        await fire('notificationclick', { notification: tapped });

        expect(self.clients.openWindow).toHaveBeenCalledWith('https://syrian.zone/jobs');
    });

    it('goes back to the page when it is already open', async () => {
        const focus = vi.fn();
        const { self, fire } = worker([{ url: 'https://syrian.zone/jobs', focus }]);
        await fire('notificationclick', { notification: tapped });

        expect(focus).toHaveBeenCalled();
        expect(self.clients.openWindow).not.toHaveBeenCalled();
    });
});
