// Installing the site on a phone's home screen: which steps fit this browser,
// when to offer them, and Chrome's own install dialog.
//
// iOS has no install API, so the visitor must follow written steps. Android
// browsers built on Chromium send `beforeinstallprompt`, sometimes only after
// the visitor has spent time on the site, so the written steps are the fallback.
import { useSyncExternalStore } from 'react';
import { subscribeAnalyticsLoad, trackEvent, type AnalyticsEventMap } from './analyticsConsent';
import { gameAppAt, nameAppInHead, type GameApp } from './gameApps';
import { getLastVisitAt } from './visit';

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

/**
 * The cards that open by themselves, by the key of their answer: 'done', or the
 * epoch milliseconds until which the card stays away and how often it was put
 * off ('1766500000000,2').
 */
export const INSTALL_CARD = 'sz-install-card';
export const NOTIFY_CARD = 'sz-notify-card';
type CardKey = typeof INSTALL_CARD | typeof NOTIFY_CARD | `sz-game-app-${string}`;

/** Every game is an app of its own, so it gets an answer of its own. */
export function gameAppCard(game: GameApp): CardKey {
    return `sz-game-app-${game.slug}`;
}

/** Days a card stays away after the first, second and every later «ليس الآن». */
const QUIET_DAYS = [14, 30, 90];
const DAY_MS = 24 * 60 * 60 * 1000;

/** Why the install card opened: the sign that the site was already useful to the visitor. */
export type InstallTrigger = 'return_visit' | 'pages' | 'came_back' | 'time';

/** A gap this long between two pages makes the second one a new visit. */
const NEW_VISIT_MS = 30 * 60 * 1000;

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

export function isCardDue(stored: string | null, now: number): boolean {
    if (stored === null) return true;
    if (stored === 'done') return false;
    // An unreadable value counts as "never answered".
    return !(now < Number(stored.split(',')[0]));
}

/** What to store after «ليس الآن»: each one buys a longer quiet period. */
export function snoozed(stored: string | null, now: number): string {
    const [until, times] = (stored ?? '').split(',');
    const before = Number(times ?? (until ? 1 : 0)) || 0;
    const days = QUIET_DAYS[Math.min(before, QUIET_DAYS.length - 1)];
    return `${now + days * DAY_MS},${before + 1}`;
}

/** Whether a visitor who has seen this many pages is ready for the offer, and how long to wait. */
export function installMoment(returning: boolean, pages: number): { trigger: InstallTrigger; wait: number } {
    if (returning) return { trigger: 'return_visit', wait: 5_000 };
    if (pages >= 3) return { trigger: 'pages', wait: 3_000 };
    return { trigger: 'time', wait: 45_000 };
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

/** The page runs from the home screen, not in a browser tab. */
export function isStandalone(): boolean {
    return (
        window.matchMedia('(display-mode: standalone)').matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
}

export function currentInstallGuide(): InstallGuide | null {
    if (typeof window === 'undefined' || isStandalone()) return null;
    return deviceGuide();
}

/** The same, also once the site is installed: which kind of phone this is. */
export function deviceGuide(): InstallGuide | null {
    return installGuideFor({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints ?? 0,
        standalone: false,
        nativeApp: openedByNativeApp(),
    });
}

/** Answers that full storage refused. They count until the page closes. */
const unsaved = new Map<CardKey, string>();

/** The answer a card got. Blocked storage reads as 'done': a card that cannot remember a no must not open. */
function answer(card: CardKey): string | null {
    try {
        const saved = localStorage.getItem(card);
        return saved === 'done' ? saved : (unsaved.get(card) ?? saved);
    } catch {
        return 'done';
    }
}

const listeners = new Set<() => void>();

function notifyListeners(): void {
    for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);
    // Another tab answered.
    window.addEventListener('storage', listener);
    return () => {
        listeners.delete(listener);
        window.removeEventListener('storage', listener);
    };
}

function store(card: CardKey, value: string): void {
    try {
        localStorage.setItem(card, value);
        unsaved.delete(card);
    } catch {
        // Storage filled up or got blocked after the read: the card returns on the next load.
        unsaved.set(card, value);
    }
    notifyListeners();
}

export function snoozeCard(card: CardKey): void {
    // Another tab can have finished the install while this card was open.
    if (!isCardDue(answer(card), Date.now())) return;
    store(card, snoozed(answer(card), Date.now()));
}

export function finishCard(card: CardKey): void {
    store(card, 'done');
}

/** The steps for the site itself, or null. In a game the phone would install the game. */
function siteInstallGuide(): InstallGuide | null {
    return pageGame === null ? currentInstallGuide() : null;
}

/** The steps to offer now, or null. */
export function dueInstallGuide(): InstallGuide | null {
    return isCardDue(answer(INSTALL_CARD), Date.now()) ? siteInstallGuide() : null;
}

/**
 * Whether to ask a visitor who opened the site from the home screen to pick
 * notifications. On an iPhone this is the first place where that is possible.
 */
export function isNotifyCardDue(): boolean {
    return (
        isStandalone() &&
        'PushManager' in window &&
        'Notification' in window &&
        Notification.permission === 'default' &&
        isCardDue(answer(NOTIFY_CARD), Date.now())
    );
}

const FIRST_OPEN_KEY = 'sz-first-open';

/** iOS reports no install, so the first launch from the home screen is the only sign of one. */
function countFirstOpen(): void {
    try {
        if (!isStandalone() || localStorage.getItem(FIRST_OPEN_KEY) !== null) return;
    } catch {
        return;
    }
    const unsubscribe = subscribeAnalyticsLoad(() => {
        if (!trackEvent('pwa_install_action', { action: 'first_open', guide: deviceGuide() ?? 'desktop', game: pageGame?.slug })) return;
        unsubscribe();
        try {
            localStorage.setItem(FIRST_OPEN_KEY, '1');
        } catch {
            // Full storage: the next launch may count again.
        }
    });
}

export function useNotifyCardDue(): boolean {
    return useSyncExternalStore(subscribe, isNotifyCardDue, () => false);
}

/** Typing, reading a dialog, another card or the steps inside a page, or away: not the time to open a card. */
export function isVisitorBusy(): boolean {
    return (
        document.hidden ||
        document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') === true ||
        document.querySelector('[role="dialog"], [role="alertdialog"], [data-site-popup], [data-install-steps]') !== null
    );
}

let returning = false;

/** The visitor was here before this visit. Known from the start, because this visit overwrites the record. */
export function isReturningVisitor(): boolean {
    return returning;
}

/** The game whose page is open, when it is an app of its own. */
let pageGame: GameApp | null = null;

let promptEvent: BeforeInstallPromptEvent | null = null;

function setPromptEvent(event: BeforeInstallPromptEvent | null): void {
    promptEvent = event;
    notifyListeners();
}

/** The page changed: from here on the phone installs this game, or the site. */
export function setPageGame(game: GameApp | null): void {
    if (game === pageGame) return;
    pageGame = game;
    nameAppInHead(game);
    // It would install what the last page was. The browser sends a new one.
    setPromptEvent(null);
}

/** Called once from app.tsx, before the first render and before analytics loads: the browser sends these events before any card exists. */
export function watchInstallPrompt(): void {
    openedByNativeApp();
    pageGame = gameAppAt(window.location.pathname);
    const lastVisitAt = getLastVisitAt();
    returning = lastVisitAt !== null && Date.now() - lastVisitAt > NEW_VISIT_MS;
    countFirstOpen();
    window.addEventListener('beforeinstallprompt', (event) => {
        // Desktop browsers send it too, and keep their own install button.
        if (currentInstallGuide() !== 'android') return;
        event.preventDefault();
        setPromptEvent(event as BeforeInstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => {
        finishCard(pageGame ? gameAppCard(pageGame) : INSTALL_CARD);
        setPromptEvent(null);
        trackEvent('pwa_install_action', {
            action: 'installed',
            guide: currentInstallGuide() ?? 'desktop',
            game: pageGame?.slug,
        });
    });
}

/** Whether Chrome's install dialog can be opened now. */
export function useCanPromptInstall(): boolean {
    return useSyncExternalStore(
        subscribe,
        () => promptEvent !== null,
        () => false,
    );
}

/** The steps to offer after «ليس الآن», while the cards stay away, or null. */
function putOffInstallGuide(): InstallGuide | null {
    const stored = answer(INSTALL_CARD);
    return stored === 'done' || isCardDue(stored, Date.now()) ? null : siteInstallGuide();
}

/** The steps for an offer that is part of a page, or null when it should not show now. */
export function useInstallOffer(when: 'due' | 'put-off'): InstallGuide | null {
    return useSyncExternalStore(subscribe, when === 'due' ? dueInstallGuide : putOffInstallGuide, () => null);
}

/** Opens Chrome's install dialog. An event works once, so it is dropped after use. */
export async function promptInstall(surface: AnalyticsEventMap['pwa_install_action']['surface']): Promise<boolean> {
    const event = promptEvent;
    if (!event) return false;
    const game = pageGame?.slug;
    setPromptEvent(null);
    await event.prompt();
    const accepted = (await event.userChoice).outcome === 'accepted';
    trackEvent('pwa_install_action', {
        action: accepted ? 'prompt_accepted' : 'prompt_dismissed',
        guide: currentInstallGuide() ?? 'android',
        surface,
        game,
        can_prompt: true,
    });
    return accepted;
}

/**
 * The steps that put the open game on the home screen, or null. On Android only
 * when Chrome's own dialog can open: without it the game, or the whole site, is
 * usually there already.
 */
function gameInstallGuide(): InstallGuide | null {
    if (pageGame === null) return null;
    const guide = currentInstallGuide();
    return guide === 'ios' || (guide === 'android' && promptEvent !== null) ? guide : null;
}

function dueGameInstallGuide(): InstallGuide | null {
    return pageGame !== null && isCardDue(answer(gameAppCard(pageGame)), Date.now()) ? gameInstallGuide() : null;
}

/** The offer of the open game as an app: 'due' is not answered yet, 'always' is a place the visitor opens to look for it. */
export function useGameInstallOffer(when: 'due' | 'always'): { game: GameApp; guide: InstallGuide } | null {
    const game = useSyncExternalStore(subscribe, () => pageGame, () => null);
    const guide = useSyncExternalStore(subscribe, when === 'due' ? dueGameInstallGuide : gameInstallGuide, () => null);
    return game && guide && { game, guide };
}
