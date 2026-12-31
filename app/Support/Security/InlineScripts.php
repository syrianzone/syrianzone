<?php

namespace App\Support\Security;

/**
 * Single source of truth for the static inline `<script>` bodies printed by
 * `resources/views/app.blade.php`.
 *
 * Keeping the exact script strings here lets `app.blade.php` render them and
 * `SecurityHeaders` compute their SHA-256 CSP hashes from the same bytes, so
 * public edge-cacheable HTML can use deterministic `'sha256-...'` hashes
 * instead of per-request random nonces without ever drifting out of sync.
 *
 * All dynamic per-response configuration (`IS_SYRIAN_IP`, theme/font registry
 * keys, Reverb client config, GA measurement id) is passed through a
 * non-executable `<script type="application/json" id="sz-boot">` element, which
 * CSP `script-src` ignores.
 */
final class InlineScripts
{
    /**
     * Theme & font flash-prevention plus boot globals (`IS_SYRIAN_IP`,
     * `REVERB_CONFIG`, `GA_ID`) hydrated from `<script id="sz-boot">`.
     */
    public const BOOT = <<<'JS'
(function(){
    var bootEl = document.getElementById('sz-boot');
    var cfg = {};
    try { cfg = bootEl ? (JSON.parse(bootEl.textContent || '{}') || {}) : {}; } catch (e) {}
    window.IS_SYRIAN_IP = !!cfg.isSyrianIp;
    if (cfg.reverb) {
        window.REVERB_CONFIG = window.REVERB_CONFIG || cfg.reverb;
    }
    if (cfg.gaId) {
        window.GA_ID = cfg.gaId;
    }
    try {
        function legacySetting(name) {
            try {
                var blob = localStorage.getItem(cfg.legacySettingsKey);
                return blob ? (JSON.parse(blob) || {})[name] : null;
            } catch (e) {
                return null;
            }
        }
        function mirrorCookie(name, value) {
            try {
                var current = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
                var stored = null;
                if (current) {
                    try { stored = decodeURIComponent(current[1]); } catch (e) { stored = undefined; }
                }
                if (stored === value) return;
                document.cookie = name + '=' + (value === null ? '' : encodeURIComponent(value)) + '; path=/; samesite=lax'
                    + (value === null ? '; max-age=0' : '; max-age=31536000')
                    + (location.protocol === 'https:' ? '; secure' : '');
            } catch (e) {}
        }
        var root = document.documentElement;
        mirrorCookie(cfg.themeCookie, localStorage.getItem(cfg.themeKey));
        mirrorCookie(cfg.fontCookie, localStorage.getItem(cfg.fontKey));

        var theme = localStorage.getItem(cfg.themeKey) || legacySetting('theme');
        if (!theme || theme === cfg.systemTheme) {
            theme = (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? cfg.darkDefaultTheme : cfg.lightDefaultTheme;
        }
        var darkIds = Array.isArray(cfg.darkThemeIds) ? cfg.darkThemeIds : [];
        var scheme = darkIds.indexOf(theme) !== -1 ? 'dark' : 'light';
        root.setAttribute('data-theme', theme);
        root.setAttribute('data-scheme', scheme);
        var schemeMeta = document.querySelector('meta[name="color-scheme"]');
        if (schemeMeta) {
            schemeMeta.setAttribute('content', scheme);
        }

        var font = localStorage.getItem(cfg.fontKey) || legacySetting('fontFamily');
        if (font !== cfg.syrianDefaultFont && font !== cfg.otherDefaultFont) {
            font = window.IS_SYRIAN_IP ? cfg.syrianDefaultFont : cfg.otherDefaultFont;
        }
        root.setAttribute('data-font', font);
    } catch (e) {}
})();
JS;

    /**
     * Force reload if bfcache restores a raw Inertia JSON response.
     */
    public const BFCACHE = <<<'JS'
window.addEventListener('pageshow', function (event) {
    if (event.persisted) {
        var root = document.getElementById('app');
        if (!root || !root.firstChild) {
            window.location.reload();
        }
    }
});
JS;

    /**
     * Register the PWA service worker after load.
     */
    public const SERVICE_WORKER = <<<'JS'
if ('serviceWorker' in navigator) {
    window.addEventListener('load', function() {
        navigator.serviceWorker.register('/sw.js')
            .then(function(reg) {
                console.log('Service Worker registered with scope: ', reg.scope);
            })
            .catch(function(err) {
                console.error('Service Worker registration failed: ', err);
            });
    });
}
JS;

    /**
     * All inline script bodies rendered by `app.blade.php`.
     *
     * @return list<string>
     */
    public static function all(): array
    {
        return [
            self::BOOT,
            self::BFCACHE,
            self::SERVICE_WORKER,
        ];
    }

    /**
     * CSP `'sha256-...'` source tokens matching every inline script in `app.blade.php`.
     *
     * @return list<string>
     */
    public static function cspHashes(): array
    {
        return array_map(
            static fn (string $script): string => "'sha256-".base64_encode(hash('sha256', $script, true))."'",
            self::all(),
        );
    }
}
