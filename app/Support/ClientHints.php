<?php

namespace App\Support;

use App\Http\Middleware\PublicHtmlEdgeCache;
use Illuminate\Http\Request;

/**
 * What the browser will render with, as far as the request can tell the server.
 *
 * The page is rendered twice: once on the server (SSR) and once in the browser
 * when React hydrates it. Anything that only the browser knows (the visitor's
 * platform, the theme and font they picked, stored in localStorage) used to be
 * a fixed guess on the server, so the server HTML showed the guess (Ctrl K, the
 * default theme swatch) and the browser swapped in the real value right after
 * hydration: a visible blink on every full page load.
 *
 * These are the facts the request does carry: the platform and whether it is a
 * phone from the user agent (or its client hints), and the theme and font from
 * cookies that Lib/theme.ts, Lib/font.ts and the pre-paint script in
 * app.blade.php mirror from localStorage. The frontend uses them as the server snapshot of the hooks that
 * read the same values (Lib/clientHints.tsx), so SSR renders what the browser
 * renders. The browser's own reading still wins once hydrated; a hint that is
 * wrong (no cookie yet, a spoofed user agent) costs the old blink and nothing
 * more.
 */
final class ClientHints
{
    /**
     * @return array{platform: 'mac'|'other', mobile: bool, theme: string, font: string, syrianIp: bool}
     */
    public static function fromRequest(Request $request): array
    {
        $facts = Facts::themes();
        $syrianIp = self::isSyrianIp($request);

        // Edge-cacheable anonymous HTML is shared across visitors on the CDN
        // (Vary only splits on Accept-Encoding, X-Inertia, and CF-IPCountry),
        // so never bake visitor-specific cookies or UA/client hints into it.
        // The pre-paint script (#sz-boot) applies local preferences on load.
        if (PublicHtmlEdgeCache::isCandidate($request)) {
            $defaults = $facts['font']['defaults'];

            return [
                'platform' => 'other',
                'mobile' => false,
                'theme' => $facts['theme']['system'],
                'font' => $syrianIp ? $defaults['syrian'] : $defaults['other'],
                'syrianIp' => $syrianIp,
            ];
        }

        return [
            'platform' => self::isMac($request) ? 'mac' : 'other',
            'mobile' => self::isMobile($request),
            'theme' => self::theme($request, $facts),
            'font' => self::font($request, $facts, $syrianIp),
            'syrianIp' => $syrianIp,
        ];
    }

    /**
     * The visitor's country is Syria, per the edge (Cloudflare) or proxy header.
     * Picks the default font cohort.
     */
    public static function isSyrianIp(Request $request): bool
    {
        $country = $request->header('CF-IPCountry')
            ?: ($request->header('X-Country-Code')
            ?: ($request->server('HTTP_CF_IPCOUNTRY')
            ?: ''));

        return strtoupper((string) $country) === 'SY';
    }

    /**
     * Mirrors Lib/platform.ts, which tests `navigator.platform` for "Mac".
     * Chromium sends the platform as a client hint; every other browser has it
     * in the user agent. "Macintosh" rather than "Mac": an iPhone's user agent
     * says "like Mac OS X" but its `navigator.platform` is "iPhone", while an
     * iPad in desktop mode reports "Macintosh" and "MacIntel" alike.
     */
    public static function isMac(Request $request): bool
    {
        $platform = trim((string) $request->header('Sec-CH-UA-Platform'), "\" \t");
        if ($platform !== '') {
            return strcasecmp($platform, 'macOS') === 0;
        }

        return str_contains((string) $request->userAgent(), 'Macintosh');
    }

    /**
     * A phone, the best guess the server has at a narrow viewport (Lib/useIsMobile).
     * Chromium says so in a client hint; elsewhere "Mobi" in the user agent is
     * the conventional test (tablets leave it out).
     */
    public static function isMobile(Request $request): bool
    {
        $hint = trim((string) $request->header('Sec-CH-UA-Mobile'));
        if ($hint !== '') {
            return $hint === '?1';
        }

        return str_contains((string) $request->userAgent(), 'Mobi');
    }

    /**
     * The stored theme preference (`system` or a registry id).
     *
     * @param  array<string, mixed>  $facts
     */
    private static function theme(Request $request, array $facts): string
    {
        $system = $facts['theme']['system'];
        $value = $request->cookie($facts['theme']['cookie']);
        if (! is_string($value)) {
            return $system;
        }

        $ids = array_map(static fn (array $theme): string => $theme['id'], $facts['themes']);

        return in_array($value, $ids, true) ? $value : $system;
    }

    /**
     * The stored font preference, or the visitor's cohort default.
     *
     * @param  array<string, mixed>  $facts
     */
    private static function font(Request $request, array $facts, bool $syrianIp): string
    {
        $defaults = $facts['font']['defaults'];
        $value = $request->cookie($facts['font']['cookie']);

        if (is_string($value) && in_array($value, array_values($defaults), true)) {
            return $value;
        }

        return $syrianIp ? $defaults['syrian'] : $defaults['other'];
    }
}
