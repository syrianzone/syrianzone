<?php

namespace App\Services\Places;

use App\Support\Facts;
use App\Support\Google\PlacesBudget;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Google Places text search, proxied so the key stays server side. Results are
 * biased to the same Syria box the submit form enforces and remembered per
 * query for a day.
 */
final class PlaceGeocoder
{
    private const REMEMBER_SECONDS = 86400;

    public function __construct(private readonly PlacesBudget $budget) {}

    /**
     * Up to five named positions for a query. Empty when nothing matches, and
     * also when the lookup could not be made (no key, the site-wide budget is
     * spent, Google failed): `remembers()` tells the two apart.
     *
     * @return list<array{name: string, address: string, lat: float, lng: float}>
     */
    public function suggest(string $query): array
    {
        $key = config('services.google_places.key');
        if (! $key) {
            return [];
        }

        $query = $this->normalized($query);
        $cacheKey = $this->cacheKey($query);
        $suggestions = Cache::get($cacheKey);
        if (is_array($suggestions)) {
            return $suggestions;
        }

        // past the site-wide Google budget the search simply has no suggestions
        if (! $this->budget->allow()) {
            return [];
        }

        try {
            $response = Http::timeout(5)
                ->withHeaders([
                    'X-Goog-Api-Key' => $key,
                    'X-Goog-FieldMask' => 'places.displayName,places.formattedAddress,places.location',
                ])
                ->post('https://places.googleapis.com/v1/places:searchText', [
                    'textQuery' => $query,
                    'languageCode' => 'ar',
                    'regionCode' => Facts::syria()['country_code'],
                    'locationBias' => ['rectangle' => [
                        'low' => ['latitude' => (float) PlaceRules::latMin(), 'longitude' => (float) PlaceRules::lngMin()],
                        'high' => ['latitude' => (float) PlaceRules::latMax(), 'longitude' => (float) PlaceRules::lngMax()],
                    ]],
                    'maxResultCount' => 5,
                ]);
        } catch (\Throwable) {
            return [];
        }

        if (! $response->successful()) {
            // failures are not remembered so a transient error does not stick for a day
            return [];
        }

        // Keep only results with a name and a position, then type each field:
        // Google's coordinates are numbers, and the contract says so.
        $suggestions = collect($response->json('places') ?? [])
            ->filter(fn ($p) => ($p['displayName']['text'] ?? '') !== ''
              && isset($p['location']['latitude'], $p['location']['longitude']))
            ->map(fn ($p) => [
                'name' => (string) $p['displayName']['text'],
                'address' => (string) ($p['formattedAddress'] ?? ''),
                'lat' => (float) $p['location']['latitude'],
                'lng' => (float) $p['location']['longitude'],
            ])
            ->values()
            ->all();
        Cache::put($cacheKey, $suggestions, self::REMEMBER_SECONDS);

        return $suggestions;
    }

    /**
     * Whether the query has a remembered answer: a lookup that succeeded, even
     * with no match. A failed lookup is never remembered.
     */
    public function remembers(string $query): bool
    {
        return config('services.google_places.key') && is_array(Cache::get($this->cacheKey($this->normalized($query))));
    }

    // one cache entry per query, not per spelling of it: case and spacing
    // variants of a query must not each cost a paid call
    private function normalized(string $query): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', $query));
    }

    private function cacheKey(string $query): string
    {
        return 'places:geo:'.md5(mb_strtolower($query));
    }
}
