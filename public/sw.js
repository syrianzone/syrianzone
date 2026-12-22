// The service worker's path lists are asserted by
// tests/Feature/Pwa/ServiceWorkerTest.php, which parses the literals below and
// fails if one stops matching a registered route (or a file in public/), or if a
// signed-in route is not covered by the no-cache list. Keep the path literals
// inside these constants so the test can read them.
const CACHE_NAME = 'syrian-zone-cache-v6';
// v9: evicts previously cached private /api/v1/quran-bookmarks responses.
const RUNTIME_CACHE = 'syrian-zone-runtime-v9';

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

// Public GET API endpoints that should work offline with stale-while-revalidate
const OFFLINE_API_PATHS = [
    '/api/v1/prayer-times',
    '/api/v1/weather',
    '/api/v1/events/today',
    '/api/v1/recipes/today',
    '/api/v1/feed',
    '/api/v1/transit/cities',
    '/api/v1/search/global',
    '/api/v1/places',
    '/api/v1/places/map',
    '/api/v1/hotels/map',
];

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
                    if (key !== CACHE_NAME && key !== RUNTIME_CACHE) {
                        return caches.delete(key);
                    }
                }),
            );
        }),
    );
    self.clients.claim();
});

function runtimeCacheFirst(request) {
    return caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(request).then(
            (hit) =>
                hit ||
                fetch(request).then((response) => {
                    if (response && (response.status === 200 || response.type === 'opaque')) {
                        cache.put(request, response.clone()).catch(() => undefined);
                    }
                    return response;
                }),
        ),
    );
}

function runtimeStaleWhileRevalidate(request) {
    return caches.open(RUNTIME_CACHE).then((cache) =>
        cache.match(request).then((hit) => {
            const network = fetch(request)
                .then((response) => {
                    if (response && (response.status === 200 || response.type === 'opaque')) {
                        cache.put(request, response.clone()).catch(() => undefined);
                    }
                    return response;
                })
                .catch(() => hit);
            return hit || network;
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
            .catch(() => cache.match(request)),
    );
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
    if (isSensitiveOrAdminPath(url.pathname)) return;

    if (IMMUTABLE_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
        event.respondWith(runtimeCacheFirst(event.request));
        return;
    }

    if (isOfflineReadableApi(url.pathname)) {
        event.respondWith(runtimeStaleWhileRevalidate(event.request));
        return;
    }

    if (event.request.headers.get('X-Inertia')) {
        const qiblaVisit = url.pathname === '/muslim/qibla' || event.request.headers.has('X-Qibla-Document');
        if (!qiblaVisit && !url.pathname.startsWith('/api/')) {
            event.respondWith(runtimeNetworkFirst(event.request));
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

    event.respondWith(
        fetch(event.request)
            .then((response) => {
                if (response.status === 200) {
                    const responseClone = response.clone();
                    caches.open(CACHE_NAME).then((cache) => {
                        cache.put(event.request, responseClone);
                    });
                }
                return response;
            })
            .catch(async () => {
                const exact = await caches.match(event.request);
                if (exact) return exact;

                for (const { prefix, shell } of SECTION_SHELLS) {
                    if (url.pathname.startsWith(prefix)) {
                        return (await caches.match(shell)) || (await caches.match('/')) || undefined;
                    }
                }
                return (await caches.match('/')) || undefined;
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
