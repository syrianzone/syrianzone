import type { SiteLink } from '@/Lib/siteLinks';

export const SHORTCUT_LIMIT = 6;
const DEFAULT_PINS = ['roznama', 'muslim', 'currency', 'transit', 'jobs', 'mishwar'];

// Pins are IDs into the live catalogue. Never render a stored destination or
// resurrect a service the admin removed. Custom URLs still use the account.
export function linkKey(link: SiteLink) {
    return link.id || link.href;
}

export function shortcutsFor(links: SiteLink[], pins: string[] | null) {
    const byKey = new Map(links.map(link => [linkKey(link), link]));
    const keys = pins ?? [...DEFAULT_PINS, ...byKey.keys()];
    return [...new Set(keys)].flatMap(key => byKey.get(key) ?? []).slice(0, SHORTCUT_LIMIT);
}

export const defaultDirectory = { pins: null as string[] | null, shortcuts: true, captions: true, motion: true };
export type DirectoryPrefs = typeof defaultDirectory;
const KEY = 'sz-home-directory';

export function readDirectory(): DirectoryPrefs {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
        return {
            pins: Array.isArray(saved?.pins) ? saved.pins.filter((v: unknown) => typeof v === 'string') : null,
            shortcuts: saved?.shortcuts !== false,
            captions: saved?.captions !== false,
            motion: saved?.motion !== false && !reduced,
        };
    } catch {
        return { ...defaultDirectory, motion: !reduced };
    }
}

export function saveDirectory(prefs: DirectoryPrefs) {
    try {
        localStorage.setItem(KEY, JSON.stringify(prefs));
    } catch {
        // Private browsing can disable storage; the in-memory state still works.
    }
}
