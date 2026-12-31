<!DOCTYPE html>
<html lang="{{ str_replace('_', '-', app()->getLocale()) }}" dir="rtl" suppressHydrationWarning>
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    {{-- Lets the OS text-size setting scale the root font size: every size is
         rem-based and no root font-size is set, so the layout scales with it. --}}
    <meta name="text-scale" content="scale">
    {{-- Lets the browser theme native UI and the pre-CSS canvas. The inline
         theme script below rewrites it to the resolved theme's scheme. --}}
    <meta name="color-scheme" content="light dark">
    @php
        $cspNonce = \Illuminate\Support\Facades\Vite::cspNonce();
        $hasCspNonce = is_string($cspNonce) && $cspNonce !== '';
        $nonceAttr = $hasCspNonce ? ' nonce="'.e($cspNonce).'"' : '';
    @endphp
    @if ($hasCspNonce)
    <meta name="csrf-token" content="{{ csrf_token() }}">
    {!! \Sentry\Laravel\Integration::sentryMeta() !!}
    @endif

    {{-- Per-page SEO and share-preview tags, printed here on every response.
         They never depend on the React tree or on the SSR process: a page that
         renders nothing on the server, or an SSR outage, still sends a
         complete <head> to crawlers and link-preview scrapers. Each tag
         carries `data-inertia` so <SeoHead> replaces it, rather than duplicating
         it, during client-side navigation. See docs/guidelines/seo.md. --}}
    <title data-inertia>{{ $meta['title'] ?? config('app.name', 'المساحة السورية | Syrian Zone') }}</title>

    @isset($meta)
    <meta name="description" content="{{ $meta['description'] }}" data-inertia>
    <link rel="canonical" href="{{ $meta['canonical'] }}" data-inertia>
    <meta name="robots" content="{{ $meta['robots'] }}" data-inertia>
    <meta property="og:site_name" content="{{ config('seo.site_name', 'Syrian Zone') }}" data-inertia>
    <meta property="og:locale" content="ar_SY" data-inertia>
    <meta property="og:title" content="{{ $meta['og_title'] }}" data-inertia>
    <meta property="og:description" content="{{ $meta['description'] }}" data-inertia>
    <meta property="og:type" content="{{ $meta['type'] }}" data-inertia>
    <meta property="og:url" content="{{ $meta['url'] }}" data-inertia>
    <meta property="og:image" content="{{ $meta['image'] }}" data-inertia>
    <meta property="og:image:type" content="{{ $meta['image_type'] }}" data-inertia>
    <meta property="og:image:width" content="{{ $meta['image_width'] }}" data-inertia>
    <meta property="og:image:height" content="{{ $meta['image_height'] }}" data-inertia>
    <meta property="og:image:alt" content="{{ $meta['og_title'] }}" data-inertia>
    <meta name="twitter:card" content="summary_large_image" data-inertia>
    <meta name="twitter:title" content="{{ $meta['og_title'] }}" data-inertia>
    <meta name="twitter:description" content="{{ $meta['description'] }}" data-inertia>
    <meta name="twitter:image" content="{{ $meta['image'] }}" data-inertia>
    @if (!empty($meta['twitter_site'] ?? config('seo.twitter_site')))
    <meta name="twitter:site" content="{{ $meta['twitter_site'] ?? config('seo.twitter_site') }}" data-inertia>
    @endif
    @if (!empty($meta['markdown_alternate']))
    <link rel="alternate" type="text/markdown" href="{{ $meta['markdown_alternate'] }}" data-inertia>
    @endif
    @if (!empty($meta['json_ld']))
    {{-- No nonce here on purpose: JSON-LD is a non-executable data block, so
         script-src does not apply to it, and SeoHead re-injects the same block
         client-side after navigation, where no server nonce exists. --}}
    <script type="application/ld+json" data-inertia>{!! $meta['json_ld'] !!}</script>
    @endif
    @endisset
    
    @php
        $isSyrianIp = \App\Support\ClientHints::isSyrianIp(request());

        // The theme record shared with Lib/theme.ts and Lib/font.ts. Everything
        // the pre-paint script may name (storage keys, the system preference id,
        // the font defaults, which theme ids are dark) comes from this one file.
        $themeFacts = \App\Support\Facts::themes();
        $darkThemeIds = array_values(array_map(
            static fn (array $theme): string => $theme['id'],
            array_filter($themeFacts['themes'], static fn (array $theme): bool => $theme['isDark']),
        ));
        $themesById = array_column($themeFacts['themes'], null, 'id');
        $lightThemeColor = $themesById[$themeFacts['theme']['defaults']['light']]['bg'] ?? '#f7f6f1';
        $darkThemeColor = $themesById[$themeFacts['theme']['defaults']['dark']]['bg'] ?? '#0e1129';
        $bootConfig = [
            'isSyrianIp' => $isSyrianIp,
            'themeKey' => $themeFacts['theme']['key'],
            'systemTheme' => $themeFacts['theme']['system'],
            'lightDefaultTheme' => $themeFacts['theme']['defaults']['light'],
            'darkDefaultTheme' => $themeFacts['theme']['defaults']['dark'],
            'themeCookie' => $themeFacts['theme']['cookie'],
            'fontKey' => $themeFacts['font']['key'],
            'fontCookie' => $themeFacts['font']['cookie'],
            'legacySettingsKey' => $themeFacts['legacySettingsKey'],
            'syrianDefaultFont' => $themeFacts['font']['defaults']['syrian'],
            'otherDefaultFont' => $themeFacts['font']['defaults']['other'],
            'darkThemeIds' => $darkThemeIds,
            'reverb' => [
                'host' => (string) config('broadcasting.connections.reverb.client.host'),
                'port' => (int) config('broadcasting.connections.reverb.client.port', 443),
                'scheme' => (string) config('broadcasting.connections.reverb.client.scheme', 'https'),
                'key' => (string) config('broadcasting.connections.reverb.key'),
            ],
        ];
        if (config('services.google_analytics.id')) {
            $bootConfig['gaId'] = (string) config('services.google_analytics.id');
        }

        // The app a phone installs from this page: a game's own, or the site.
        // Lib/gameApps.ts keeps the color, the manifest and the icon below in
        // step with the page during client-side navigation.
        $gameApp = \App\Support\GameApps::at(request()->path());
    @endphp
    {{-- First, because a browser takes the first theme-color that applies. --}}
    <meta name="theme-color" id="sz-app-color" media="{{ $gameApp ? '(display-mode: standalone)' : 'not all' }}" content="{{ $gameApp['color'] ?? $lightThemeColor }}">
    <meta name="theme-color" media="(prefers-color-scheme: light)" content="{{ $lightThemeColor }}">
    <meta name="theme-color" media="(prefers-color-scheme: dark)" content="{{ $darkThemeColor }}">

    {{-- Fonts. IBM Plex Sans Arabic is self-hosted (public/fonts, declared in
         app.css): the Google Fonts stylesheet was render-blocking and cost two
         preconnects and a second origin. The family itself is picked at runtime
         from localStorage (the key in resources/data/themes.json, see
         Lib/font.ts), so the server only knows the *default* cohort, from
         IS_SYRIAN_IP below. Preload the one weight nearly all text uses (400)
         only for the cohort whose default is the webfont: visitors defaulted to
         the system stack must not download a file they will never render with. A
         repeat visitor on a non-Syrian IP who explicitly chose the system stack
         still fetches this one file. --}}
    @unless ($isSyrianIp)
    <link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/ibm-plex-sans-arabic/ibm-plex-sans-arabic-regular.woff2">
    <link rel="preload" as="font" type="font/woff2" crossorigin href="/fonts/beiruti/Beiruti-VariableFont_wght.woff2">
    @endunless

    <link rel="manifest" href="{{ $gameApp ? $gameApp['path'].'/manifest.json' : '/manifest.json' }}" />
    <link rel="icon" type="image/svg+xml" href="/assets/favicon-v2.svg" />
    <link rel="icon" type="image/png" href="/assets/favicon-v2.png" />
    <link rel="apple-touch-icon" href="{{ $gameApp ? $gameApp['art'].'-192.png' : '/assets/apple-touch-icon-v3.png' }}" data-site="/assets/apple-touch-icon-v3.png" />

    <!-- Dynamic boot configuration (non-executable JSON block, exempt from CSP
         script-src) plus static pre-paint script (InlineScripts::BOOT) that
         applies data-theme, data-scheme, and data-font before first paint so
         public edge-cacheable HTML can use deterministic SHA-256 CSP hashes. -->
    <script type="application/json" id="sz-boot">{!! json_encode($bootConfig, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) !!}</script>
    <script{!! $nonceAttr !!}>{!! \App\Support\Security\InlineScripts::BOOT !!}</script>
    
    @php
        $viteEntries = ['resources/js/app.tsx'];
        $pageComponent = is_array($page ?? null) ? ($page['component'] ?? null) : null;
        // Keep in sync with DEFERRED_PAGES in resources/js/Lib/pages.ts.
        $deferredPrefixes = ['Transit/admin'];
        $isDeferredComponent = is_string($pageComponent) && collect($deferredPrefixes)->contains(
            static fn (string $prefix): bool => $pageComponent === $prefix || str_starts_with($pageComponent, $prefix.'/')
        );

        if (
            is_string($pageComponent)
            && $pageComponent !== ''
            && ! str_contains($pageComponent, '..')
            && ! $isDeferredComponent
            && is_file(resource_path("js/Pages/{$pageComponent}.tsx"))
        ) {
            $componentEntry = "resources/js/Pages/{$pageComponent}.tsx";
            $vite = app(\Illuminate\Foundation\Vite::class);
            if ($vite->isRunningHot()) {
                $viteEntries[] = $componentEntry;
            } else {
                $manifestPath = public_path('build/manifest.json');
                if (is_file($manifestPath)) {
                    static $viteManifestCache = [];
                    $mtime = (int) @filemtime($manifestPath);
                    if (! isset($viteManifestCache[$manifestPath]) || $viteManifestCache[$manifestPath]['mtime'] !== $mtime) {
                        $viteManifestCache[$manifestPath] = [
                            'mtime' => $mtime,
                            'data' => json_decode((string) file_get_contents($manifestPath), true),
                        ];
                    }
                    $manifest = $viteManifestCache[$manifestPath]['data'] ?? null;
                    if (is_array($manifest) && isset($manifest[$componentEntry])) {
                        $viteEntries[] = $componentEntry;
                    }
                }
            }
        }
    @endphp
    @viteReactRefresh
    @vite($viteEntries)
    @inertiaHead
</head>
<body class="font-sans antialiased">
    @inertia

    <!-- bfcache: force reload if browser restores a cached Inertia XHR response (shows raw JSON) -->
    <script{!! $nonceAttr !!}>{!! \App\Support\Security\InlineScripts::BFCACHE !!}</script>

    <script{!! $nonceAttr !!}>{!! \App\Support\Security\InlineScripts::SERVICE_WORKER !!}</script>
</body>
</html>
