<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Models\Crossing;
use App\Services\Civic\CivicRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CrossingApiController extends Controller
{
    /**
     * Active border crossings and ports, filtered by the query.
     *
     * @response array{data: list<array{id: int|null, slug: string, name_ar: string, name_en: string|null, country: string|null, governorate: string|null, type: string, status: string, hours_ar: string|null, notes_ar: string|null, phone: string|null, lat: float|null, lng: float|null, sort_order: int, direction: string|null, operation_type: string|null, windows: list<array{h24?: bool, start?: string, end?: string, label?: string}>, maps_url: string|null, opening_soon: bool, override: array{status?: string, message?: string}|null}>, meta: array{total: int, source: string|null, source_url: string|null, as_of: string|null}}
     */
    public function index(Request $request): JsonResponse
    {
        $payload = Crossing::publicDataset();
        $items = $payload['crossings'];

        $filters = $request->validate(CivicRules::publicCrossingIndex());
        $type = trim((string) ($filters['type'] ?? ''));
        $country = trim((string) ($filters['country'] ?? ''));
        $governorate = trim((string) ($filters['governorate'] ?? ''));
        $status = trim((string) ($filters['status'] ?? ''));
        $direction = trim((string) ($filters['direction'] ?? ''));
        $q = trim((string) ($filters['q'] ?? ''));

        if ($type !== '') {
            $items = array_values(array_filter($items, fn (array $c) => ($c['type'] ?? null) === $type));
        }
        if ($country !== '') {
            $items = array_values(array_filter($items, fn (array $c) => ($c['country'] ?? null) === $country));
        }
        if ($governorate !== '') {
            $items = array_values(array_filter($items, fn (array $c) => ($c['governorate'] ?? null) === $governorate));
        }
        if ($status !== '') {
            $items = array_values(array_filter($items, fn (array $c) => ($c['status'] ?? null) === $status));
        }
        if ($direction !== '') {
            $items = array_values(array_filter($items, fn (array $c) => ($c['direction'] ?? null) === $direction));
        }
        if ($q !== '') {
            $needle = mb_strtolower($q);
            $items = array_values(array_filter($items, function (array $c) use ($needle): bool {
                $haystack = mb_strtolower(implode(' ', array_filter([
                    $c['name_ar'] ?? '',
                    $c['name_en'] ?? '',
                    $c['slug'] ?? '',
                    $c['country'] ?? '',
                    $c['governorate'] ?? '',
                    $c['notes_ar'] ?? '',
                ])));

                return str_contains($haystack, $needle);
            }));
        }

        return CachedJson::make($request, [
            'data' => array_map(self::present(...), $items),
            'meta' => ['total' => count($items), ...self::source($payload['meta'])],
        ]);
    }

    /**
     * One active crossing by its slug.
     *
     * @response array{data: array{id: int|null, slug: string, name_ar: string, name_en: string|null, country: string|null, governorate: string|null, type: string, status: string, hours_ar: string|null, notes_ar: string|null, phone: string|null, lat: float|null, lng: float|null, sort_order: int, direction: string|null, operation_type: string|null, windows: list<array{h24?: bool, start?: string, end?: string, label?: string}>, maps_url: string|null, opening_soon: bool, override: array{status?: string, message?: string}|null}, meta: array{source: string|null, source_url: string|null, as_of: string|null}}
     */
    public function show(Request $request, string $slug): JsonResponse
    {
        $payload = Crossing::publicDataset();

        foreach ($payload['crossings'] as $item) {
            if (($item['slug'] ?? null) === $slug) {
                return CachedJson::make($request, [
                    'data' => self::present($item),
                    'meta' => self::source($payload['meta']),
                ]);
            }
        }

        abort(404);
    }

    /**
     * A crossing as the API documents it, whichever store it came from (the
     * table, or the JSON snapshot it falls back to). Only the documented
     * keys of a work window or an override are passed on.
     *
     * @param  array<string, mixed>  $c
     * @return array<string, mixed>
     */
    private static function present(array $c): array
    {
        $string = fn (mixed $v): ?string => is_scalar($v) && (string) $v !== '' ? (string) $v : null;
        $float = fn (mixed $v): ?float => is_numeric($v) ? (float) $v : null;

        $windows = [];
        foreach (is_array($c['windows'] ?? null) ? $c['windows'] : [] as $window) {
            if (! is_array($window)) {
                continue;
            }
            $windows[] = (object) array_filter([
                'h24' => isset($window['h24']) ? (bool) $window['h24'] : null,
                'start' => $string($window['start'] ?? null),
                'end' => $string($window['end'] ?? null),
                'label' => $string($window['label'] ?? null),
            ], fn ($v) => $v !== null);
        }

        $override = is_array($c['override'] ?? null)
            ? (object) array_filter([
                'status' => $string($c['override']['status'] ?? null),
                'message' => $string($c['override']['message'] ?? null),
            ], fn ($v) => $v !== null)
            : null;

        return [
            'id' => isset($c['id']) ? (int) $c['id'] : null,
            'slug' => (string) $c['slug'],
            'name_ar' => (string) ($c['name_ar'] ?? ''),
            'name_en' => $string($c['name_en'] ?? null),
            'country' => $string($c['country'] ?? null),
            'governorate' => $string($c['governorate'] ?? null),
            'type' => (string) ($c['type'] ?? 'crossing'),
            'status' => (string) ($c['status'] ?? 'unknown'),
            'hours_ar' => $string($c['hours_ar'] ?? null),
            'notes_ar' => $string($c['notes_ar'] ?? null),
            'phone' => $string($c['phone'] ?? null),
            'lat' => $float($c['lat'] ?? null),
            'lng' => $float($c['lng'] ?? null),
            'sort_order' => (int) ($c['sort_order'] ?? 0),
            'direction' => $string($c['direction'] ?? null),
            'operation_type' => $string($c['opType'] ?? null),
            'windows' => $windows,
            'maps_url' => $string($c['mapsUrl'] ?? null),
            'opening_soon' => (bool) ($c['openingSoon'] ?? false),
            'override' => $override,
        ];
    }

    /**
     * Where the dataset comes from, as the snapshot names it.
     *
     * @param  array<string, mixed>  $meta
     * @return array{source: string|null, source_url: string|null, as_of: string|null}
     */
    private static function source(array $meta): array
    {
        return [
            'source' => isset($meta['source']) ? (string) $meta['source'] : null,
            'source_url' => isset($meta['sourceUrl']) ? (string) $meta['sourceUrl'] : null,
            'as_of' => isset($meta['asOf']) ? (string) $meta['asOf'] : null,
        ];
    }
}
