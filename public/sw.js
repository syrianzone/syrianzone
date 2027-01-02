// The service worker's path lists are asserted by
// tests/Feature/Pwa/ServiceWorkerTest.php, which parses the literals below and
// fails if one stops matching a registered route (or a file in public/), or if a
// signed-in route is not covered by the no-cache list. Keep the path literals
// inside these constants so the test can read them.
const CACHE_NAME = 'syrian-zone-cache-v6';
// v9: evicts previously cached private /api/v1/quran-bookmarks responses.
const RUNTIME_CACHE = 'syrian-zone-runtime-v9';
// Cities the visitor chose to keep (Pages/Transit/_lib/savedCity.ts writes it).
// It is theirs to delete: no release of this worker may drop it.
const SAVED_CITIES_CACHE = 'syrian-zone-saved-cities';

// Minimal shell precached on install; section pages are cached on demand when
// visited so a first visit does not download ~1.9 MB of unused HTML.
const PRECACHE_PAGES = [
    '/',
];

// Static files precached with them.
const PRECACHE_ASSETS = [
    '/assets/logo-darkmode-v2.svg',
    '/assets/logo-lightmode-v2.svg',
    '/assets/favicon-v2.png',
    '/flag-replacer/1f1f8-1f1fe.svg',
    '/quran-data/hafs-16/manifest.json',
    '/quran-data/hafs-24/manifest.json',
];

const ASSETS_TO_CACHE = [...PRECACHE_PAGES, ...PRECACHE_ASSETS];

// Immutable static prefixes (content-hashed Vite assets, fonts, Quran shards, icons)
const IMMUTABLE_PATH_PREFIXES = [
    '/build/assets/',
    '/quran-data/',
    '/fonts/',
    '/assets/',
    '/icons/',
    '/syid-assets/',
    '/flag-replacer/',
    '/data/',
];

// Static files without a content hash in their name: the saved copy answers and
// is refreshed behind it.
const REVALIDATED_PATH_PREFIXES = ['/styles/'];

// Public GET API endpoints that should work offline with stale-while-revalidate
// (weather is not here: an old reading would look like the current one)
const OFFLINE_API_PATHS = [
    '/api/v1/transit/cities',
    '/api/v1/search/global',
    '/api/v1/places',
    '/api/v1/places/map',
    '/api/v1/hotels/map',
];

// Headlines: the saved copy opens only without internet, or the board would
// greet a returning visitor with the news of the last visit.
const NEWS_API_PATH = '/api/v1/feed';

// Answers for one day in Syria. A saved copy is used only on the day it was
// saved: an earlier day's prayer times carry nothing that tells them apart.
const TODAY_API_PATHS = [
    '/api/v1/prayer-times',
    '/api/v1/events/today',
    '/api/v1/recipes/today',
];

// How long a page load waits for the network before the saved copy opens.
const SAVED_PAGE_AFTER_MS = 4000;

// Generated bundle files the client reads, cached the same way.
const OFFLINE_BUILD_PATHS = ['/build/manifest.json'];

// Transit city routes & GeoJSON map data (/api/v1/transit/cities/{id}/routes | map-data)
const OFFLINE_API_PATTERNS = [/^\/api\/v1\/transit\/cities\/[^/]+\/(routes|map-data)$/];

// Signed-in and admin areas, never cached.
const NO_CACHE_PREFIXES = [
    '/admin',
    '/superadmin',
    '/transit/admin',
    '/api/v1/admin',
    '/auth/',
    '/api/v1/user',
    '/mcp',
    '/dashboard',
];

// A section's landing page, served when an offline visit cannot reach the
// exact page it asked for.
const SECTION_SHELLS = [
    { prefix: '/muslim', shell: '/muslim' },
    { prefix: '/transit', shell: '/transit' },
    { prefix: '/games', shell: '/games' },
    { prefix: '/aman', shell: '/aman' },
];

function isOfflineReadableApi(pathname) {
    if (OFFLINE_API_PATHS.includes(pathname) || OFFLINE_BUILD_PATHS.includes(pathname)) {
        return true;
    }

    return OFFLINE_API_PATTERNS.some((pattern) => pattern.test(pathname));
}

function isSensitiveOrAdminPath(pathname) {
    return NO_CACHE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isLiveAlertPath(pathname) {
    return /^\/(?:api\/v1\/)?alerts(?:\/|$)/.test(pathname);
}

async function removeCachedAlerts(name) {
    const cache = await caches.open(name);
    const requests = await cache.keys();
    await Promise.all(requests
        .filter((request) => isLiveAlertPath(new URL(request.url).pathname))
        .map((request) => cache.delete(request)));
}

// Install Event - Pre-cache minimal core shell (missing files never fail install)
self.addEventListener('install', (event) => {
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return Promise.all(
                ASSETS_TO_CACHE.map((url) =>
                    cache.add(url).catch(() => undefined),
                ),
            );
        }),
    );
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => {
            return Promise.all(
                keys.map((key) => {
                    if (key !== CACHE_NAME && key !== RUNTIME_CACHE && key !== SAVED_CITIES_CACHE) {
                        return caches.delete(key);
                    }
                    return removeCachedAlerts(key);
                }),
            );
        }),
    );
    self.clients.claim();
});

// What a saved city keeps: its page, its lines, its code and its map's fonts and
// styles. Matched by path, as Vary would refuse the copy the page asked for itself.
async function savedCityFile(path) {
    if (!(await caches.has(SAVED_CITIES_CACHE))) return undefined;
    return (await caches.open(SAVED_CITIES_CACHE)).match(path, { ignoreVary: true });
}

async function runtimeCacheFirst(request) {
    const cache = await caches.open(RUNTIME_CACHE);
    if (request.cache !== 'reload') {
        const hit = (await cache.match(request)) || (await savedCityFile(request.url));
        if (hit) return hit;
    }
    const response = await fetch(request);
    if (response && (response.status === 200 || response.type === 'opaque')) {
        cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
}

function dayInSyria(date) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(date);
}

function savedToday(response) {
    const saved = new Date(response.headers.get('Date') || NaN);
    return !Number.isNaN(saved.getTime()) && dayInSyria(saved) === dayInSyria(new Date());
}

function runtimeStaleWhileRevalidate(request, isUsable = () => true) {
    return caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(request).then((saved) => {
            const hit = saved && isUsable(saved) ? saved : undefined;
            const network = fetch(request)
                .then((response) => {
                    if (response && (response.status === 200 || response.type === 'opaque')) {
                        cache.put(request, response.clone()).catch(() => undefined);
                    }
                    return response;
                });
            if (!hit) {
                return network.catch(async (error) => {
                    const kept = await savedCityFile(request.url);
                    if (kept && isUsable(kept)) return kept;
                    throw error;
                });
            }
            network.catch(() => undefined);
            return hit;
        }),
    );
}

function runtimeNetworkFirst(request, cacheName = RUNTIME_CACHE) {
    return caches.open(cacheName).then((cache) =>
        fetch(request)
            .then((response) => {
                if (response && response.status === 200) {
                    cache.put(request, response.clone()).catch(() => undefined);
                }
                return response;
            })
            .catch(() => cache.match(request).then(markSaved)),
    );
}

// A saved page says when it was saved in its own data (`props.savedCopyAt`): the
// strip above it prints that, and a page about one day can tell that it is old.
async function markSaved(response) {
    const isHtml = Boolean(response?.headers.get('Content-Type')?.includes('text/html'));
    // Anything else, such as a picture opened in a tab, goes back byte for byte.
    if (!isHtml && !response?.headers.has('X-Inertia')) return response;
    const body = await response.text();
    const headers = new Headers(response.headers);
    headers.delete('Content-Encoding');
    headers.delete('Content-Length');
    const data = isHtml ? body.indexOf('<script data-page=') : 0;
    const props = data < 0 ? -1 : body.indexOf('"props":{', data);
    if (props < 0) return new Response(body, { headers });
    const at = props + '"props":{'.length;
    const mark = `"savedCopyAt":${JSON.stringify(headers.get('Date') || '')}${body[at] === '}' ? '' : ','}`;
    return new Response(body.slice(0, at) + mark + body.slice(at), { headers });
}

// The page of a city the visitor saved. It reads its line, stop or trip from the
// query string in the browser, so one document answers for all of them. It goes
// before a page kept by an ordinary visit, whose code may not have been kept.
async function savedCityPage(pathname) {
    if (!pathname.startsWith('/transit/city/')) return undefined;
    const page = await savedCityFile(pathname);
    return page && markSaved(page);
}

// A link to a saved city, followed inside the site. The site asked for the page's
// data and only the document is kept, so it is told to load the address in full.
async function savedCityVisit(url) {
    if (!url.pathname.startsWith('/transit/city/') || !(await savedCityFile(url.pathname))) return Response.error();
    return new Response(null, { status: 409, headers: { 'X-Inertia-Location': url.href } });
}

// The saved copy to open while the network still hangs. Only a page drawn for a
// guest (PublicHtmlEdgeCache.php marks it): another account may have been signed in.
async function savedGuestPage(request) {
    const city = await savedCityPage(new URL(request.url).pathname);
    if (city) return city;
    const hit = await (await caches.open(CACHE_NAME)).match(request);
    return hit?.headers.has('X-Guest-Page') && !hit.redirected ? markSaved(hit) : undefined;
}

// Keeps the newest copy of a page, and drops the copy of a page that is gone.
function refreshSavedPage(request, response) {
    const gone = response.status === 404 || response.status === 410;
    if (response.status !== 200 && !gone) return undefined;
    const copy = gone ? undefined : response.clone();
    return caches.open(CACHE_NAME).then((cache) => (copy ? cache.put(request, copy) : cache.delete(request)));
}

function cacheDocumentIfMissing(pathname, search = '') {
    const docUrl = pathname + search;
    return caches.open(CACHE_NAME).then((cache) =>
        cache.match(docUrl).then((hit) => {
            if (hit) return;
            return fetch(new Request(docUrl, { credentials: 'same-origin' }))
                .then((res) => {
                    if (res && res.status === 200) {
                        return cache.put(docUrl, res.clone());
                    }
                })
                .catch(() => undefined);
        }),
    );
}

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;

    const url = new URL(event.request.url);

    // Cross-origin recitation audio, cached on demand.
    if (url.origin === 'https://everyayah.com') {
        event.respondWith(runtimeCacheFirst(event.request));
        return;
    }

    if (url.origin !== self.location.origin) return;
    if (isSensitiveOrAdminPath(url.pathname) || isLiveAlertPath(url.pathname)) return;

    if (IMMUTABLE_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
        event.respondWith(runtimeCacheFirst(event.request));
        return;
    }

    if (REVALIDATED_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
        event.respondWith(runtimeStaleWhileRevalidate(event.request));
        return;
    }

    if (TODAY_API_PATHS.includes(url.pathname)) {
        event.respondWith(runtimeStaleWhileRevalidate(event.request, savedToday));
        return;
    }

    if (url.pathname === NEWS_API_PATH) {
        event.respondWith(runtimeNetworkFirst(event.request));
        return;
    }

    if (isOfflineReadableApi(url.pathname)) {
        event.respondWith(runtimeStaleWhileRevalidate(event.request));
        return;
    }

    if (event.request.headers.get('X-Inertia')) {
        const qiblaVisit = url.pathname === '/muslim/qibla' || event.request.headers.has('X-Qibla-Document');
        if (!qiblaVisit && !url.pathname.startsWith('/api/')) {
            event.respondWith(runtimeNetworkFirst(event.request).then(async (page) => page || savedCityVisit(url)));
            // Also warm the HTML document (and its section shell) in the background
            // so reloading this visited route offline serves the section rather than `/`.
            const section = SECTION_SHELLS.find((entry) => url.pathname.startsWith(entry.prefix));
            const warmups = [cacheDocumentIfMissing(url.pathname, url.search)];
            if (section && section.shell !== url.pathname) {
                warmups.push(cacheDocumentIfMissing(section.shell));
            }
            event.waitUntil(Promise.all(warmups));
        }
        return;
    }

    if (
        event.request.mode !== 'navigate' ||
        url.pathname.startsWith('/api/') ||
        event.request.headers.get('X-Requested-With')
    ) {
        return;
    }

    let saving;
    const network = fetch(event.request).then((response) => {
        saving = refreshSavedPage(event.request, response);
        return response;
    });
    const savedWhileWaiting = new Promise((resolve) => setTimeout(resolve, SAVED_PAGE_AFTER_MS))
        .then(() => savedGuestPage(event.request))
        .then((page) => page || network);

    // A late answer still refreshes the saved copy for the next visit.
    event.waitUntil(network.then(() => saving).catch(() => undefined));
    event.respondWith(
        Promise.race([network, savedWhileWaiting]).catch(async () => {
            const city = await savedCityPage(url.pathname);
            if (city) return city;

            const exact = await caches.match(event.request);
            if (exact) return markSaved(exact);

            // Not saved, but visited: the query string is still read in the browser.
            if (url.pathname.startsWith('/transit/city/')) {
                const visited = await caches.match(url.pathname);
                if (visited) return markSaved(visited);
            }

            const shell = SECTION_SHELLS.find(({ prefix }) => url.pathname.startsWith(prefix))?.shell;
            return markSaved((shell && (await caches.match(shell))) || (await caches.match('/')));
        }),
    );
});

// Push notifications. app/Services/Push/PushSender.php writes the payload.
self.addEventListener('push', (event) => {
    if (!event.data) return;
    const { title, body, url, tag } = event.data.json();
    event.waitUntil(
        self.registration.showNotification(title, {
            body,
            tag,
            // The new message replaces the topic's last one, and still alerts.
            renotify: true,
            dir: 'rtl',
            lang: 'ar',
            icon: '/assets/icon-192-v2.png',
            badge: '/assets/badge-96-v1.png',
            data: { url },
        }),
    );
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const url = new URL(event.notification.data.url, self.location.origin).href;
    event.waitUntil(
        self.clients.matchAll({ type: 'window' }).then((windows) => {
            const open = windows.find((client) => client.url === url);
            return open ? open.focus() : self.clients.openWindow(url);
        }),
    );
});
