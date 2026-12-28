import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_APPS, gameAppAt, nameAppInHead } from './gameApps';
import { dueInstallGuide, gameAppCard, setPageGame } from './installApp';

const TARNEEB = gameAppAt('/games/tarneeb')!;

/** The three tags of resources/views/app.blade.php that name the app. */
function stubHead() {
    const tag = (attributes: Record<string, string>, dataset = {}) => ({
        attributes,
        dataset,
        setAttribute: (name: string, value: string) => void (attributes[name] = value),
    });
    const head = {
        'link[rel="manifest"]': tag({ href: '/manifest.json' }),
        'link[rel="apple-touch-icon"]': tag({ href: '/site.png' }, { site: '/site.png' }),
        '#sz-app-color': tag({ media: 'not all', content: '#fff' }),
    };
    vi.stubGlobal('document', { referrer: '', querySelector: (selector: keyof typeof head) => head[selector] ?? null });
    return head;
}

function stubIphone() {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal('navigator', {
        maxTouchPoints: 5,
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 Version/18.6 Mobile/15E148 Safari/604.1',
    });
    const none = { getItem: () => null, setItem: () => undefined };
    vi.stubGlobal('localStorage', none);
    vi.stubGlobal('sessionStorage', none);
}

afterEach(() => {
    stubHead();
    setPageGame(null);
    vi.unstubAllGlobals();
});

describe('gameAppAt', () => {
    it('finds the game of a page, and of a page under it', () => {
        for (const app of GAME_APPS) expect(gameAppAt(app.path)).toBe(app);
        expect(gameAppAt('/games/solitaire')?.slug).toBe('solitare');
        expect(gameAppAt('/games/tarneeb/play/ABC')).toBe(TARNEEB);
    });

    it.each(['/', '/games', '/games/jisr', '/games/tarneebx', '/tarneeb'])('leaves %s to the site', (path) => {
        expect(gameAppAt(path)).toBeNull();
    });

    it('gives no game a path under another: a phone keeps such apps apart by their paths', () => {
        for (const app of GAME_APPS) expect(GAME_APPS.filter(({ path }) => `${path}/`.startsWith(`${app.path}/`))).toEqual([app]);
    });
});

describe('the app a page installs', () => {
    it('is the game while its page is open, and the site after it', () => {
        const head = stubHead();
        nameAppInHead(TARNEEB);
        expect(head['link[rel="manifest"]'].attributes.href).toBe('/games/tarneeb/manifest.json');
        expect(head['link[rel="apple-touch-icon"]'].attributes.href).toBe(TARNEEB.icon);
        expect(head['#sz-app-color'].attributes).toEqual({ media: '(display-mode: standalone)', content: TARNEEB.color });

        nameAppInHead(null);
        expect(head['link[rel="manifest"]'].attributes.href).toBe('/manifest.json');
        expect(head['link[rel="apple-touch-icon"]'].attributes.href).toBe('/site.png');
        expect(head['#sz-app-color'].attributes.media).toBe('not all');
    });

    it('is not offered as the site inside a game', () => {
        stubHead();
        stubIphone();
        expect(dueInstallGuide()).toBe('ios');
        setPageGame(TARNEEB);
        expect(dueInstallGuide()).toBeNull();
        setPageGame(null);
        expect(dueInstallGuide()).toBe('ios');
    });

    it('keeps an answer for every game', () => {
        expect(new Set(GAME_APPS.map(gameAppCard)).size).toBe(GAME_APPS.length);
    });
});
