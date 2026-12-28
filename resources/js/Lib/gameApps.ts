// The games that a phone can install as apps of their own: the ones with an `app`
// in resources/data/games.json. App\Support\GameApps reads the same file for the
// manifests and for the first page. See docs/modules/pwa.md, "Game apps".
import raw from '../../data/games.json';
import { isUnderPath } from './routes';

export interface GameApp {
    /** The game's slug in the registry. */
    slug: string;
    title: string;
    path: string;
    /** Behind the opening screen, and the phone's bar over the game. */
    color: string;
    /** The square icon. */
    icon: string;
}

export const GAME_APPS: GameApp[] = raw.flatMap((game) =>
    'app' in game && game.app
        ? [
              {
                  slug: game.slug,
                  title: game.title,
                  path: 'href' in game && game.href ? game.href : `/games/${game.slug}`,
                  color: game.app.color,
                  icon: `/assets/games/apps/${game.app.icon}-192.png`,
              },
          ]
        : [],
);

/** The app a page belongs to: a game's page, and every page under it. */
export function gameAppAt(path: string): GameApp | null {
    return GAME_APPS.find((app) => isUnderPath(path, app.path)) ?? null;
}

/**
 * Names the app that this page installs, as resources/views/app.blade.php does for
 * the first page. A phone reads these when the visitor installs, not when the page loads.
 */
export function nameAppInHead(app: GameApp | null): void {
    const icon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    const bar = document.querySelector<HTMLMetaElement>('#sz-app-color');
    document.querySelector('link[rel="manifest"]')?.setAttribute('href', app ? `${app.path}/manifest.json` : '/manifest.json');
    icon?.setAttribute('href', app?.icon ?? icon.dataset.site ?? '');
    if (app) bar?.setAttribute('content', app.color);
    bar?.setAttribute('media', app ? '(display-mode: standalone)' : 'not all');
}
