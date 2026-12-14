<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicRules;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SyrianSiteApiController extends Controller
{
    public function __construct(
        private readonly CivicDirectory $civic,
    ) {}

    /**
     * Active Syrian sites, filtered by the query.
     *
     * @response array{data: list<array{id: int, slug: string, name: string, description: string|null, url: string, category: string|null, type: string|null, tags: list<string>, icon_url: string|null, sort_order: int, source: 'site'|'official_entity'|'gov_app', source_id: string}>, meta: array{total: int}}
     */
    public function index(Request $request): JsonResponse
    {
        $items = $this->civic->activeSitePayloads();

        $filters = $request->validate(CivicRules::publicSiteIndex());
        $category = trim((string) ($filters['category'] ?? ''));
        $tag = trim((string) ($filters['tag'] ?? ''));
        $q = trim((string) ($filters['q'] ?? ''));

        if ($category !== '') {
            $items = array_values(array_filter($items, fn (array $s) => ($s['category'] ?? null) === $category));
        }
        if ($tag !== '') {
            $needleTag = mb_strtolower($tag);
            $items = array_values(array_filter($items, function (array $s) use ($needleTag): bool {
                foreach ($s['tags'] ?? [] as $t) {
                    if (mb_strtolower((string) $t) === $needleTag) {
                        return true;
                    }
                }

                return false;
            }));
        }
        if ($q !== '') {
            $needle = mb_strtolower($q);
            $items = array_values(array_filter($items, function (array $s) use ($needle): bool {
                $haystack = mb_strtolower(implode(' ', array_filter([
                    $s['name'] ?? '',
                    $s['slug'] ?? '',
                    $s['description'] ?? '',
                    $s['category'] ?? '',
                    $s['url'] ?? '',
                ])));

                return str_contains($haystack, $needle);
            }));
        }

        return CachedJson::make($request, [
            'data' => $items,
            'meta' => ['total' => count($items)],
        ]);
    }

    /**
     * One active site by its slug.
     *
     * @response array{data: array{id: int, slug: string, name: string, description: string|null, url: string, category: string|null, type: string|null, tags: list<string>, icon_url: string|null, sort_order: int, source: 'site'|'official_entity'|'gov_app', source_id: string}}
     */
    public function show(Request $request, string $slug): JsonResponse
    {
        foreach ($this->civic->activeSitePayloads() as $site) {
            if (($site['slug'] ?? null) === $slug) {
                return CachedJson::make($request, ['data' => $site]);
            }
        }

        abort(404);
    }
}
