// Last-visited page tracking (device-local) for the homepage "recent" badge.
// Policy: always show the single most recent page; visiting home (/) itself
// must never overwrite it. External sites cannot be recorded (no code runs
// there), so only in-app paths ever land here.
import { pathnameOf } from './routes';

const KEY = 'sz-last-page';

export function recordVisit(path: string): void {
    try {
        if (typeof window === 'undefined') return;
        const clean = pathnameOf(path);
        if (clean === '/') return;
        localStorage.setItem(KEY, JSON.stringify({ href: clean, at: Date.now() }));
    } catch {}
}

function lastVisit(): { href?: unknown; at?: unknown } | null {
    try {
        if (typeof window === 'undefined') return null;
        return JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
        return null;
    }
}

export function getLastPage(): string | null {
    const href = lastVisit()?.href;
    return typeof href === 'string' ? href : null;
}

/** When the visitor last opened a page here, in epoch milliseconds. */
export function getLastVisitAt(): number | null {
    const at = lastVisit()?.at;
    return typeof at === 'number' ? at : null;
}
