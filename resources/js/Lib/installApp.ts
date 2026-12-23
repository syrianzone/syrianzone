// Installing the site on a phone's home screen: which steps fit this browser,
// whether to offer them now, and Chrome's own install dialog.
//
// iOS has no install API, so the visitor must follow written steps. Android
// browsers built on Chromium send `beforeinstallprompt`, sometimes only after
// the visitor has spent time on the site, so the written steps are the fallback.
import { useSyncExternalStore } from 'react';
import { trackEvent } from './analyticsConsent';

/** The set of steps that fits the browser. */
export type InstallGuide = 'ios' | 'android' | 'in-app';

export interface InstallEnvironment {
    userAgent: string;
    maxTouchPoints: number;
    /** The page already runs from the home screen. */
    standalone: boolean;
    /** The native Android app opened this tab. */
    nativeApp: boolean;
}

interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<unknown>;
    readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** 'done', or the epoch milliseconds until which the card stays away. */
const STORAGE_KEY = 'sz-install-card';
const QUIET_MS = 14 * 24 * 60 * 60 * 1000;

const IN_APP_BROWSER = /FBAN|FBAV|Instagram|Line\/|Twitter|Snapchat|TikTok|musical_ly|BytedanceWebview/i;

/** The steps for this browser, or null when the site cannot or need not be installed. */
export function installGuideFor({
    userAgent,
    maxTouchPoints,
    standalone,
    nativeApp,
}: InstallEnvironment): InstallGuide | null {
    if (standalone || nativeApp) return null;

    if (/Android/i.test(userAgent)) {
        return IN_APP_BROWSER.test(userAgent) || userAgent.includes('; wv)') ? 'in-app' : 'android';
    }

    // Safari on iPad sends a Mac user agent, and no Mac has a touch screen.
    const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
    if (!ios) return null;
    if (IN_APP_BROWSER.test(userAgent)) return 'in-app';

    // A web view with no Safari token can be the native iOS app: offer nothing.
    return userAgent.includes('Safari/') ? 'ios' : null;
}

export function isInstallCardDue(stored: string | null, now: number): boolean {
    if (stored === null) return true;
    if (stored === 'done') return false;
    // An unreadable value counts as "never answered".
    return !(now < Number(stored));
}

/**
 * The native Android app opens site pages in a Chrome Custom Tab and names itself
 * in the referrer of the first page only, so the tab remembers it.
 */
function openedByNativeApp(): boolean {
    const named = document.referrer.startsWith('android-app://zone.syrian.');
    try {
        if (named) sessionStorage.setItem('sz-native-app', '1');
        return sessionStorage.getItem('sz-native-app') === '1';
    } catch {
        return named;
    }
}

export function currentInstallGuide(): InstallGuide | null {
    if (typeof window === 'undefined') return null;
    return installGuideFor({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints ?? 0,
        standalone:
            window.matchMedia('(display-mode: standalone)').matches ||
            (navigator as Navigator & { standalone?: boolean }).standalone === true,
        nativeApp: openedByNativeApp(),
    });
}

/** The steps to offer on this page load, or null. */
export function dueInstallGuide(): InstallGuide | null {
    try {
        return isInstallCardDue(localStorage.getItem(STORAGE_KEY), Date.now()) ? currentInstallGuide() : null;
    } catch {
        // Blocked storage cannot remember a dismissal, so the card would return on every load.
        return null;
    }
}

function store(value: string): void {
    try {
        localStorage.setItem(STORAGE_KEY, value);
    } catch {
        // Storage filled up or got blocked after the read: the card returns on the next load.
    }
}

export function snoozeInstallCard(): void {
    // Another tab can have finished the install while this card was open.
    if (dueInstallGuide() === null) return;
    store(String(Date.now() + QUIET_MS));
}

export function finishInstallCard(): void {
    store('done');
}

let promptEvent: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setPromptEvent(event: BeforeInstallPromptEvent | null): void {
    promptEvent = event;
    for (const listener of listeners) listener();
}

/** Called once from app.tsx: the browser sends these events before any card exists. */
export function watchInstallPrompt(): void {
    openedByNativeApp();
    window.addEventListener('beforeinstallprompt', (event) => {
        // Desktop browsers send it too, and keep their own install button.
        if (currentInstallGuide() !== 'android') return;
        event.preventDefault();
        setPromptEvent(event as BeforeInstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => {
        finishInstallCard();
        setPromptEvent(null);
        trackEvent('pwa_install_action', {
            action: 'installed',
            guide: currentInstallGuide() ?? 'desktop',
        });
    });
}

/** Whether Chrome's install dialog can be opened now. */
export function useCanPromptInstall(): boolean {
    return useSyncExternalStore(
        (listener) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        () => promptEvent !== null,
        () => false,
    );
}

/** Opens Chrome's install dialog. An event works once, so it is dropped after use. */
export async function promptInstall(): Promise<boolean> {
    const event = promptEvent;
    if (!event) return false;
    setPromptEvent(null);
    await event.prompt();
    const accepted = (await event.userChoice).outcome === 'accepted';
    trackEvent('pwa_install_action', {
        action: accepted ? 'prompt_accepted' : 'prompt_dismissed',
        guide: currentInstallGuide() ?? 'android',
        can_prompt: true,
    });
    return accepted;
}
