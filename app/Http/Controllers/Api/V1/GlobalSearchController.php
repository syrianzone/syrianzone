<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Search\GlobalSearch;
use App\Services\Search\SearchRules;
use App\Support\ArabicSearch;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class GlobalSearchController extends Controller
{
    public function __construct(private readonly GlobalSearch $search) {}

    /**
     * The site-wide search box: a few matches per module, keyed by module. A
     * query under two characters answers every module empty.
     */
    public function search(Request $request): JsonResponse
    {
        $validated = $request->validate(SearchRules::globalSearch());
        $raw = trim((string) ($validated['q'] ?? ''));

        if (mb_strlen($raw) < GlobalSearch::MIN_LENGTH) {
            $results = $this->search->results($raw);
        } else {
            $truncated = mb_substr($raw, 0, GlobalSearch::MAX_LENGTH);
            $folded = ArabicSearch::fold($truncated);
            $normalized = $folded !== '' ? $folded : mb_strtolower($truncated);
            $cacheKey = 'global_search:v1:'.sha1($normalized.'|'.mb_strtolower($truncated));

            $results = Cache::flexible($cacheKey, [60, 120], fn () => $this->search->results($truncated));

            // Avoid negative-caching zero-result queries (prevents cache pollution
            // from typos/garbage probes and keeps immediate post-backfill reads fresh).
            if (! $this->hasAnyMatch($results)) {
                Cache::forget($cacheKey);
            }
        }

        return Envelope::make($results)
            ->header('Cache-Control', 'public, max-age=60, stale-while-revalidate=120');
    }

    /**
     * @param  array<string, list<mixed>>  $results
     */
    private function hasAnyMatch(array $results): bool
    {
        foreach ($results as $items) {
            if ($items !== []) {
                return true;
            }
        }

        return false;
    }
}
