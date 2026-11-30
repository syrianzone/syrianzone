<?php

namespace App\Services\Transit;

use App\Models\City;
use App\Services\Places\PlaceRules;
use App\Support\ArabicSearch;
use App\Support\Google\PlacesBudget;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * POI search for the transit map ("where is the nearest mosque/cafe?").
 *
 * The CARTO vector tiles the map renders are draw-only — they expose no
 * search API — so this proxies geocoders built on the same underlying
 * OpenStreetMap data instead. The browser never calls a third-party host
 * directly (same rule as weather/events/prayer), and going through the app
 * gets us caching, throttling, and a stable payload.
 *
 * Strategy: Photon (free, keyless OSM geocoder) first; Google Places only as
 * a fallback when Photon answered with fewer than MIN_PHOTON_RESULTS, so paid
 * quota burns solely on misses, and never past the site-wide PlacesBudget.
 * Either upstream failing yields an empty list (never a 500); a Photon outage
 * is never cached and never sent to Google, and a result Google could not top
 * up is cached only briefly.
 */
class PoiSearch
{
    public function __construct(private readonly PlacesBudget $budget) {}

    private const MIN_PHOTON_RESULTS = 3;

    private const LIMIT = 8;

    private const CACHE_TTL = 86400;

    /** How long a result stands when Google was wanted but could not be asked. */
    private const DEGRADED_CACHE_TTL = 600;

    // Place-type synonym groups (Photon matches tokens literally, so without
    // expansion "جامع السلام" never finds a node named "مسجد السلام").
    // Expansion is Photon-only: Google's semantic matching already handles
    // synonyms, so expanding there would just burn quota.
    private const SYNONYM_GROUPS = [
        ['مسجد', 'جامع', 'مصلى', 'مصلي'],
        ['مقهى', 'كافيه', 'قهوة'],
        ['مطعم', 'مطاعم'],
        ['حديقة', 'منتزه', 'جنينة'],
        ['مستشفى', 'مشفى'],
        ['مدرسة', 'مدارس'],
        ['صيدلية', 'صيدليات'],
        ['مخبز', 'مخابز', 'فرن'],
    ];

    private const MAX_VARIANTS = 4; // original + up to 3 synonym swaps

    // OSM amenity/shop values worth an Arabic label; everything else falls
    // back to the raw value. Note amenity=place_of_worship carries no
    // religion in Photon responses, so it stays a generic "house of worship".
    private const OSM_LABELS = [
        'place_of_worship' => 'دار عبادة',
        'cafe' => 'مقهى',
        'restaurant' => 'مطعم',
        'fast_food' => 'وجبات سريعة',
        'bakery' => 'مخبز',
        'school' => 'مدرسة',
        'university' => 'جامعة',
        'hospital' => 'مستشفى',
        'pharmacy' => 'صيدلية',
        'bank' => 'مصرف',
        'fuel' => 'محطة وقود',
        'hotel' => 'فندق',
        'market' => 'سوق',
        'mall' => 'مركز تسوق',
        'park' => 'حديقة',
        'museum' => 'متحف',
        'library' => 'مكتبة',
        'cinema' => 'سينما',
    ];

    // Google place types worth an Arabic label (Google does distinguish
    // mosques, which is exactly why it is the fallback).
    private const GOOGLE_LABELS = [
        'mosque' => 'مسجد',
        'church' => 'كنيسة',
        'cafe' => 'مقهى',
        'restaurant' => 'مطعم',
        'school' => 'مدرسة',
        'hospital' => 'مستشفى',
        'pharmacy' => 'صيدلية',
        'bank' => 'مصرف',
        'gas_station' => 'محطة وقود',
        'lodging' => 'فندق',
        'park' => 'حديقة',
        'museum' => 'متحف',
        'library' => 'مكتبة',
        'movie_theater' => 'سينما',
        'bakery' => 'مخبز',
    ];

    /**
     * Up to eight places matching the query near a city (the whole Syria box
     * without one): Photon first, Google Places only to top up thin results.
     * An upstream failure yields fewer or no places, never an error. A full
     * answer is cached for a day, one Google could not top up for ten minutes,
     * and a Photon failure not at all.
     *
     * @return list<array{name: string, category: string, lat: float, lng: float, district: string|null, city: string|null, address: string|null, source: 'osm'|'google'}>
     */
    public function search(string $query, ?string $cityId): array
    {
        $box = $this->bboxForCity($cityId);
        // The shared Arabic fold: «مقهى» and «مقهي» are one query, and the
        // variants below are derived from it, so the key covers all of them.
        $q = self::normalizeQuery($query);
        $cacheKey = 'poi:search:v2:'.md5($q.'|'.implode(',', $box));

        $places = Cache::get($cacheKey);
        if (! is_array($places)) {
            [$places, $photonAnswered] = $this->fromPhoton($q, $box);

            // A Photon outage is not a miss: sending it to Google would put
            // every query on the paid quota for as long as Photon is down.
            if (! $photonAnswered) {
                return $places;
            }

            $ttl = self::CACHE_TTL;
            if (count($places) < self::MIN_PHOTON_RESULTS && config('services.google_places.key')) {
                $topped = $this->mergeGoogleFallback($places, $query, $box);
                $ttl = $topped === null ? self::DEGRADED_CACHE_TTL : self::CACHE_TTL;
                $places = $topped ?? $places;
            }

            Cache::put($cacheKey, $places, $ttl);
        }

        return $places;
    }

    private static function text(mixed $value): ?string
    {
        return is_string($value) && trim($value) !== '' ? trim($value) : null;
    }

    /**
     * City bounds as [minLng, minLat, maxLng, maxLat] for biasing. Unknown or
     * unreadable geometry falls back to the Syria box — never a 404, the box
     * is only a soft bias for both upstreams.
     */
    private function bboxForCity(?string $cityId): array
    {
        if ($cityId) {
            try {
                $row = City::select(DB::raw('ST_AsGeoJSON(bounds) as geojson'))
                    ->where('id', $cityId)
                    ->first();
                $geo = $row ? json_decode($row->geojson, true) : null;
                $box = $this->bboxOfGeometry($geo);
                if ($box) {
                    return $box;
                }
            } catch (\Throwable) {
                // fall through to the Syria box
            }
        }

        // Whole-Syria fallback box: the same box the Mishwar submit form enforces.
        return PlaceRules::syriaBox();
    }

    private function bboxOfGeometry(?array $geo): ?array
    {
        if (! is_array($geo) || ! isset($geo['coordinates']) || ! is_array($geo['coordinates'])) {
            return null;
        }

        $lngs = $lats = [];
        $walk = function ($node) use (&$walk, &$lngs, &$lats) {
            if (is_array($node) && count($node) === 2 && is_numeric($node[0] ?? null) && is_numeric($node[1] ?? null)) {
                $lngs[] = (float) $node[0];
                $lats[] = (float) $node[1];

                return;
            }
            if (is_array($node)) {
                foreach ($node as $child) {
                    $walk($child);
                }
            }
        };
        $walk($geo['coordinates']);

        if ($lngs === []) {
            return null;
        }

        return [min($lngs), min($lats), max($lngs), max($lats)];
    }

    /**
     * The places Photon found, and whether it answered every query: false when
     * any request failed, so the caller can tell "few results" from "no answer".
     *
     * @return array{0: list<array{name: string, category: string, lat: float, lng: float, district: string|null, city: string|null, address: string|null, source: 'osm'|'google'}>, 1: bool}
     */
    private function fromPhoton(string $q, array $box): array
    {
        // Original query plus synonym swaps, fired in parallel (Photon is
        // free). Original-query hits keep their order first; variant hits
        // append after, so exact matches always outrank expansions.
        $queries = $this->expandPhotonQueries($q);

        try {
            $responses = Http::pool(fn ($pool) => array_map(
                fn ($qq) => $pool->timeout(8)->get('https://photon.komoot.io/api/', [
                    'q' => $qq,
                    'limit' => self::LIMIT,
                    'bbox' => implode(',', $box),
                ]),
                $queries
            ));
        } catch (\Throwable) {
            return [[], false];
        }

        $places = [];
        $seen = [];
        $answered = true;
        foreach ($responses as $response) {
            if (! $response instanceof Response || ! $response->successful()) {
                $answered = false;
            }
        }
        foreach ($responses as $response) {
            // A transport failure (host unreachable, DNS, timeout) surfaces in a
            // pool as a ConnectionException element, not a Response, so guard on
            // the type before calling successful(); otherwise one dead upstream
            // 500s the whole endpoint.
            if (! $response instanceof Response || ! $response->successful()) {
                continue;
            }
            foreach ($response->json('features') ?? [] as $f) {
                $place = $this->normalizePhotonFeature($f);
                if ($place === null) {
                    continue;
                }
                // De-dupe across variants: the same node comes back for every
                // spelling at identical coordinates.
                $key = mb_strtolower($place['name']).'|'.round($place['lat'], 4).','.round($place['lng'], 4);
                if (isset($seen[$key])) {
                    continue;
                }
                $seen[$key] = true;
                $places[] = $place;
                if (count($places) >= self::LIMIT) {
                    break 2;
                }
            }
        }

        return [$places, $answered];
    }

    /**
     * @return array{name: string, category: string, lat: float, lng: float, district: string|null, city: string|null, address: string|null, source: 'osm'|'google'}|null
     */
    private function normalizePhotonFeature(array $f): ?array
    {
        // NOTE: no `lang` parameter on the request — Photon 400s on languages
        // it was not imported with (verified: lang=ar → HTTP 400, always
        // empty). Local names (Arabic for Syrian POIs) come back natively.
        $props = $f['properties'] ?? [];
        $coords = $f['geometry']['coordinates'] ?? null;
        $name = trim((string) ($props['name'] ?? ''));
        if ($name === '' || ! is_array($coords) || count($coords) < 2) {
            return null;
        }

        $osmValue = (string) ($props['osm_value'] ?? '');

        return [
            'name' => $name,
            'category' => self::OSM_LABELS[$osmValue] ?? ($osmValue !== '' ? $osmValue : 'مكان'),
            'lat' => (float) $coords[1],
            'lng' => (float) $coords[0],
            'district' => self::text($props['district'] ?? $props['suburb'] ?? $props['borough'] ?? null),
            'city' => self::text($props['city'] ?? $props['town'] ?? $props['village'] ?? $props['county'] ?? $props['state'] ?? null),
            'address' => null,
            'source' => 'osm',
        ];
    }

    /**
     * The query both the cache key and the upstreams see: the shared Arabic
     * fold, so two spellings of one place («مقهى»/«مقهي») share a cache entry
     * and expand to the same synonym variants.
     */
    private static function normalizeQuery(string $s): string
    {
        return ArabicSearch::fold($s);
    }

    /**
     * If the (normalized) query contains exactly one known place-type word,
     * return the query plus variants with each synonym swapped in
     * (article-aware: "الجامع" expands to "المسجد", not "مسجد"). Anything
     * else — no type word, or several — returns the single query unchanged,
     * bounding upstream fan-out.
     *
     * @return string[]
     */
    private function expandPhotonQueries(string $q): array
    {
        $tokens = preg_split('/\s+/u', $q);
        $hits = [];
        foreach ($tokens as $i => $t) {
            // The query is folded (`normalizeQuery`), the groups are authored:
            // fold both sides or «مقهى» stops matching its own synonym list.
            $word = ArabicSearch::fold(self::stripArticle($t));
            foreach (self::SYNONYM_GROUPS as $g) {
                if (in_array($word, array_map(ArabicSearch::fold(...), $g), true)) {
                    $hits[$i] = $g;
                    break;
                }
            }
        }

        if (count($hits) !== 1) {
            return [$q];
        }

        $i = array_key_first($hits);
        $hadArticle = self::stripArticle($tokens[$i]) !== $tokens[$i];
        $base = ArabicSearch::fold($q);
        $out = [$q];
        foreach ($hits[$i] as $member) {
            $rep = $hadArticle ? 'ال'.$member : $member;
            $variant = $tokens;
            $variant[$i] = $rep;
            $variantQuery = implode(' ', $variant);
            // A swap that folds back to the query itself is the same upstream
            // search: «مقهى» and the synonym «مقهي» are one request.
            if (ArabicSearch::fold($variantQuery) === $base) {
                continue;
            }
            $out[] = $variantQuery;
            if (count($out) >= self::MAX_VARIANTS) {
                break;
            }
        }

        return $out;
    }

    private static function stripArticle(string $token): string
    {
        if (mb_strlen($token) > 3 && str_starts_with($token, 'ال')) {
            return mb_substr($token, 2);
        }

        return $token;
    }

    /**
     * Top up thin Photon results with Google Places (paid). Google rows incl.
     * mosques come first only when Photon found nothing at all; otherwise they
     * append after OSM rows. Null when Google could not be asked: the budget
     * is spent, or the request failed.
     *
     * @param  list<array{name: string, category: string, lat: float, lng: float, district: string|null, city: string|null, address: string|null, source: 'osm'|'google'}>  $places
     * @return list<array{name: string, category: string, lat: float, lng: float, district: string|null, city: string|null, address: string|null, source: 'osm'|'google'}>|null
     */
    private function mergeGoogleFallback(array $places, string $q, array $box): ?array
    {
        $key = config('services.google_places.key');
        if (! $key || ! $this->budget->allow()) {
            return null;
        }

        try {
            $response = Http::timeout(8)
                ->withHeaders([
                    'X-Goog-Api-Key' => $key,
                    'X-Goog-FieldMask' => 'places.displayName,places.formattedAddress,places.location,places.types',
                ])
                ->post('https://places.googleapis.com/v1/places:searchText', [
                    'textQuery' => $q,
                    'languageCode' => 'ar',
                    'regionCode' => 'SY',
                    'locationBias' => ['rectangle' => [
                        'low' => ['latitude' => $box[1], 'longitude' => $box[0]],
                        'high' => ['latitude' => $box[3], 'longitude' => $box[2]],
                    ]],
                    'maxResultCount' => self::LIMIT,
                ]);
        } catch (\Throwable) {
            return null;
        }

        if (! $response->successful()) {
            return null;
        }

        $google = collect($response->json('places') ?? [])
            ->map(function ($p) {
                $name = $p['displayName']['text'] ?? '';
                $lat = $p['location']['latitude'] ?? null;
                $lng = $p['location']['longitude'] ?? null;
                if ($name === '' || $lat === null || $lng === null) {
                    return null;
                }

                $label = 'مكان';
                foreach ((array) ($p['types'] ?? []) as $type) {
                    if (isset(self::GOOGLE_LABELS[$type])) {
                        $label = self::GOOGLE_LABELS[$type];
                        break;
                    }
                }

                return [
                    'name' => (string) $name,
                    'category' => $label,
                    'lat' => (float) $lat,
                    'lng' => (float) $lng,
                    'district' => null,
                    'city' => null,
                    'address' => self::text($p['formattedAddress'] ?? null),
                    'source' => 'google',
                ];
            })
            ->filter()
            ->values()
            ->all();

        // De-dupe by rounded coordinates so the same venue from both
        // upstreams does not appear twice.
        $seen = [];
        foreach ($places as $p) {
            $seen[round($p['lat'], 4).','.round($p['lng'], 4)] = true;
        }
        foreach ($google as $g) {
            $k = round($g['lat'], 4).','.round($g['lng'], 4);
            if (! isset($seen[$k])) {
                $seen[$k] = true;
                $places[] = $g;
            }
        }

        return array_slice($places, 0, self::LIMIT);
    }
}
