import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { endPushSubscription, putPushSubscription } from './api';
import { parseChoice, readPushChoice, repairPushSubscription, savePushChoice } from './push';

vi.mock('./api', () => ({ putPushSubscription: vi.fn(), endPushSubscription: vi.fn() }));
const put = vi.mocked(putPushSubscription);
const end = vi.mocked(endPushSubscription);

const stored = { topics: ['jobs', 'prayer'], governorate: 'homs', endpoint: 'https://push.test/1', publicKey: 'key' };

describe('parseChoice', () => {
    it('reads what savePushChoice stored', () => {
        expect(parseChoice(JSON.stringify(stored))).toEqual({ ...stored, topics: ['prayer', 'jobs'] });
    });

    it('drops a topic the site no longer has, which the server would refuse', () => {
        expect(parseChoice(JSON.stringify({ ...stored, topics: ['jobs', 'retired'] }))?.topics).toEqual(['jobs']);
    });

    it.each([null, 'not json', '{}', '[]', '{"topics":"jobs"}'])('reads %s as no choice', (raw) => {
        expect(parseChoice(raw)).toBeNull();
    });
});

describe('saving a choice', () => {
    let storage: Map<string, string>;
    let full: boolean;

    beforeEach(() => {
        storage = new Map();
        full = false;
        put.mockReset().mockResolvedValue(undefined);
        end.mockReset().mockResolvedValue(undefined);

        let subscription: object | null = null;
        let made = 0;
        const pushManager = {
            getSubscription: async () => subscription,
            subscribe: async () => (subscription = { endpoint: `https://push.test/${++made}`, unsubscribe: async () => (subscription = null) }),
        };
        const registration = { pushManager };
        let queue: Promise<unknown> = Promise.resolve();
        const locks = {
            request: (_name: string, work: () => Promise<void>) => {
                const next = queue.then(work);
                queue = next.catch(() => undefined);
                return next;
            },
        };
        vi.stubGlobal('Notification', { permission: 'granted', requestPermission: async () => 'granted' });
        vi.stubGlobal('navigator', {
            locks,
            serviceWorker: { register: async () => registration, ready: Promise.resolve(registration), getRegistration: async () => registration },
        });
        vi.stubGlobal('localStorage', {
            getItem: (key: string) => storage.get(key) ?? null,
            setItem: (key: string, value: string) => {
                if (full) throw new Error('QuotaExceededError');
                storage.set(key, value);
            },
            removeItem: (key: string) => storage.delete(key),
        });
    });
    afterEach(() => vi.unstubAllGlobals());

    it('turns nothing on at the server when the browser cannot store the choice', async () => {
        full = true;

        await expect(savePushChoice({ topics: ['jobs'], governorate: null }, 'key')).rejects.toThrow('Quota');
        expect(put).not.toHaveBeenCalled();
    });

    it('keeps the last choice when the server refuses the new one', async () => {
        await savePushChoice({ topics: ['jobs'], governorate: null }, 'key');
        put.mockRejectedValueOnce(new Error('offline'));

        await expect(savePushChoice({ topics: ['jobs', 'promises'], governorate: null }, 'key')).rejects.toThrow('offline');
        expect(readPushChoice()?.topics).toEqual(['jobs']);
    });

    it('ends at the server a subscription the browser dropped', async () => {
        storage.set('sz-push', JSON.stringify({ ...stored, endpoint: 'https://push.test/dropped' }));

        await savePushChoice({ topics: [], governorate: null }, 'key');
        expect(end.mock.calls).toEqual([['https://push.test/dropped']]);
        expect(storage.size).toBe(0);
    });

    it('ends the old subscription when a repair makes a new one', async () => {
        storage.set('sz-push', JSON.stringify({ ...stored, endpoint: 'https://push.test/dropped' }));

        await repairPushSubscription();
        expect(end.mock.calls).toEqual([['https://push.test/dropped']]);
        expect(readPushChoice()?.endpoint).toBe('https://push.test/1');
    });

    it('does not let a slow repair undo a newer choice', async () => {
        storage.set('sz-push', JSON.stringify({ ...stored, topics: ['jobs'] }));
        let finishRepair = () => {};
        put.mockImplementationOnce(() => new Promise((resolve) => (finishRepair = () => resolve(undefined))));

        const repair = repairPushSubscription();
        const choice = savePushChoice({ topics: ['promises'], governorate: null }, 'key');
        await vi.waitFor(() => expect(put).toHaveBeenCalledTimes(1));
        finishRepair();
        await Promise.all([repair, choice]);

        expect(put.mock.calls.map(([, topics]) => topics)).toEqual([['jobs'], ['promises']]);
        expect(readPushChoice()?.topics).toEqual(['promises']);
    });
});
