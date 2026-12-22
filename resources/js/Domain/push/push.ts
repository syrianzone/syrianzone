// This browser's push subscription and the topics it follows.
//
// The server has no way to tell a browser what it follows (there is no account),
// so the browser keeps its own copy of the choice.
import { currentInstallGuide, type InstallGuide } from '@/Lib/installApp';
import { putPushSubscription } from './api';
import { PUSH_TOPICS } from './topics';

const STORAGE_KEY = 'sz-push';

export interface PushChoice {
    topics: string[];
    /** Where to announce prayer times. */
    governorate: string | null;
}

interface StoredChoice extends PushChoice {
    endpoint: string;
    publicKey: string;
}

export type PushSupport =
    | { state: 'ready' | 'blocked' | 'unsupported' }
    /** iPhone allows notifications only from the home screen; an in-app browser never does. */
    | { state: 'needs-install'; guide: InstallGuide };

export function pushSupport(): PushSupport {
    if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
        return { state: Notification.permission === 'denied' ? 'blocked' : 'ready' };
    }
    const guide = currentInstallGuide();
    return guide === 'ios' || guide === 'in-app' ? { state: 'needs-install', guide } : { state: 'unsupported' };
}

/** A stored choice, without topics the site no longer has. Null when unreadable. */
export function parseChoice(raw: string | null): StoredChoice | null {
    try {
        const value = JSON.parse(raw ?? 'null') as Partial<StoredChoice> | null;
        if (!value || !Array.isArray(value.topics) || !value.endpoint || !value.publicKey) return null;
        return {
            topics: PUSH_TOPICS.map((topic) => topic.id).filter((id) => value.topics?.includes(id)),
            governorate: value.governorate ?? null,
            endpoint: value.endpoint,
            publicKey: value.publicKey,
        };
    } catch {
        return null;
    }
}

/** What this browser follows now. Without permission it follows nothing, whatever is stored. */
export function readPushChoice(): StoredChoice | null {
    try {
        if (Notification.permission !== 'granted') return null;
        return parseChoice(localStorage.getItem(STORAGE_KEY));
    } catch {
        return null;
    }
}

/**
 * Makes the browser follow exactly these topics. Call it from a click: the
 * browser asks for permission on the first topic. Resolves with false when the
 * visitor does not give it.
 */
export async function savePushChoice({ topics, governorate }: PushChoice, publicKey: string): Promise<boolean> {
    // First, while the click still counts as one: Safari refuses to ask later.
    if (topics.length > 0 && (await Notification.requestPermission()) !== 'granted') return false;

    // register() rejects when the worker cannot run; `ready` alone would wait forever.
    await navigator.serviceWorker.register('/sw.js');
    const { pushManager } = await navigator.serviceWorker.ready;
    let current = await pushManager.getSubscription();

    if (topics.length === 0) {
        if (current) {
            await putPushSubscription(current, [], null);
            await current.unsubscribe();
        }
        localStorage.removeItem(STORAGE_KEY);
        return true;
    }

    // A subscription only accepts messages signed with the key it was made for.
    if (current && readPushChoice()?.publicKey !== publicKey) {
        await current.unsubscribe();
        current = null;
    }

    const subscription =
        current ?? (await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey }));
    await putPushSubscription(subscription, topics, governorate);
    const stored: StoredChoice = { topics, governorate, endpoint: subscription.endpoint, publicKey };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
    return true;
}

/**
 * Browsers drop or replace a subscription without telling the site. On a visit
 * after that, this makes a new one with the same topics.
 */
export async function repairPushSubscription(): Promise<void> {
    const stored = readPushChoice();
    if (!stored || stored.topics.length === 0) return;

    const registration = await navigator.serviceWorker.getRegistration();
    const current = await registration?.pushManager.getSubscription();
    if (current?.endpoint === stored.endpoint) return;

    await savePushChoice(stored, stored.publicKey);
}
