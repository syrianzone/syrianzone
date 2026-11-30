<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

/**
 * Looks up a store listing's icon. Public (no page of this site calls it; the
 * route is part of the documented API), so every input is capped and a miss
 * is remembered: an unknown id must not be a fresh upstream fetch each time.
 */
class AppIconController extends Controller
{
    private const HIT_TTL_HOURS = 24;

    // Short: a miss may be an upstream hiccup, or a listing not published yet.
    private const MISS_TTL_MINUTES = 10;

    // Apple ids are 9 to 10 digits today; Android caps a package name at 255.
    private const APPLE_ID_MAX = 20;

    private const PLAY_PACKAGE_MAX = 255;

    public function show(Request $request): JsonResponse
    {
        $store = $request->query('store');

        if ($store === 'apple') {
            $id = $request->query('id');
            if (! is_string($id) || $id === '' || ! ctype_digit($id) || strlen($id) > self::APPLE_ID_MAX) {
                return response()->json([
                    'message' => 'معرّف متجر آبل غير صالح أو مفقود.',
                    'icon' => null,
                ], 400);
            }

            $cacheKey = 'app_icon_apple_'.$id;
            $icon = $this->remembered($cacheKey, function () use ($id) {
                $response = Http::timeout(10)->get('https://itunes.apple.com/lookup?id='.$id);
                if (! $response->successful()) {
                    return null;
                }

                $data = $response->json();

                return $data['results'][0]['artworkUrl512'] ?? $data['results'][0]['artworkUrl100'] ?? null;
            });

            return $this->found($icon);
        }

        if ($store === 'play') {
            $package = $request->query('package');
            if (! is_string($package) || strlen($package) > self::PLAY_PACKAGE_MAX || ! preg_match('/^[a-zA-Z0-9._]+$/', $package)) {
                return response()->json([
                    'message' => 'اسم حزمة متجر جوجل بلاي غير صالح أو مفقود.',
                    'icon' => null,
                ], 400);
            }

            $cacheKey = 'app_icon_play_'.$package;
            $icon = $this->remembered($cacheKey, function () use ($package) {
                $response = Http::timeout(10)->withHeaders([
                    'User-Agent' => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                ])->get('https://play.google.com/store/apps/details?id='.$package.'&hl=en');

                if (! $response->successful()) {
                    return null;
                }

                $html = $response->body();

                if (preg_match('/<script type="application\/ld\+json">(.*?)<\/script>/s', $html, $matches)) {
                    $json = json_decode($matches[1], true);
                    if (! empty($json['image'])) {
                        return $json['image'];
                    }
                }

                if (preg_match('/<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)["\']/', $html, $matches)) {
                    return $matches[1];
                }

                return null;
            });

            return $this->found($icon);
        }

        return response()->json([
            'message' => 'المتجر غير مدعوم.',
            'icon' => null,
        ], 400);
    }

    /** The icon's URL as `data.icon`, null when the store has no such listing. */
    private function found(?string $icon): JsonResponse
    {
        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make(['icon' => $icon], previous: ['icon' => $icon]);
    }

    /**
     * The cached icon URL, or the lookup's answer. A miss is cached too (as an
     * empty string, since the cache cannot tell a stored null from no entry),
     * and so is an upstream failure, both for a much shorter time.
     *
     * @param  \Closure(): ?string  $lookup
     */
    private function remembered(string $cacheKey, \Closure $lookup): ?string
    {
        $cached = cache()->get($cacheKey);
        if (is_string($cached)) {
            return $cached !== '' ? $cached : null;
        }

        try {
            $icon = $lookup();
        } catch (\Throwable) {
            $icon = null;
        }
        $icon = is_string($icon) && $icon !== '' ? $icon : null;

        cache()->put($cacheKey, $icon ?? '', $icon !== null ? now()->addHours(self::HIT_TTL_HOURS) : now()->addMinutes(self::MISS_TTL_MINUTES));

        return $icon;
    }
}
