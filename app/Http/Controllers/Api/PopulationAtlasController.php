<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Responses\CachedJson;
use App\Http\Responses\Envelope;
use App\Models\Population\PopulationDemographic;
use App\Services\Population\PopulationAtlas;
use App\Support\Facts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Inertia\Inertia;

class PopulationAtlasController extends Controller
{
    public const SUMMARY_CACHE_KEY = 'population_atlas_summary';

    /**
     * The atlas's master data: demographic figures by source, and rainfall.
     */
    public function getData(Request $request, PopulationAtlas $atlas): JsonResponse
    {
        $data = $atlas->master();

        $response = Envelope::make($data);
        // Published datasets that change with an import, the same for every
        // caller: cached for an hour, and a 304 when nothing changed.
        CachedJson::share($request, $response, 3600);

        return $response;
    }

    /**
     * The environmental report: weather and climate readings per city.
     */
    public function getEnvironmentalDetails(Request $request, PopulationAtlas $atlas): JsonResponse
    {
        $report = $atlas->environment();

        $response = Envelope::make($report);
        CachedJson::share($request, $response, 3600);

        return $response;
    }

    public function renderIndex()
    {
        // Compact SSR summary: the full atlas (all demographic sources +
        // rainfall years + environmental snapshots) is multi-hundred-KB and
        // stays client-fetched via /api, while the primary governorate
        // population breakdown rides in Inertia props so crawlers and first
        // paint get real figures and internal governorate links.
        $initialSummary = Cache::get(self::SUMMARY_CACHE_KEY);

        if ($initialSummary === null) {
            $initialSummary = $this->buildInitialSummary();
            if ($initialSummary !== null) {
                Cache::put(self::SUMMARY_CACHE_KEY, $initialSummary, 3600);
            }
        }

        return Inertia::render('Population/Index', [
            'initialSummary' => $initialSummary,
        ]);
    }

    /**
     * Compact governorate-level population snapshot for SSR on `/atlas`.
     *
     * Prefers governorate-level rows (`source_id = 4` or `note` mentioning
     * "governorate"), falling back to other `population` rows per governorate.
     *
     * @return array{
     *     source_id: int,
     *     note: ?string,
     *     date: ?string,
     *     source_url: ?string,
     *     total: int,
     *     governorates: list<array{id: string, name_ar: string, dataset_name_en: string, value: int, url: string}>
     * }|null
     */
    private function buildInitialSummary(): ?array
    {
        try {
            $rows = PopulationDemographic::query()
                ->where('data_type', 'population')
                ->get(['source_id', 'note', 'date', 'source_url', 'city_name', 'value']);
        } catch (\Throwable) {
            return null;
        }

        if ($rows->isEmpty()) {
            return null;
        }

        $preferred = [];
        $fallback = [];

        foreach ($rows as $row) {
            $gov = Facts::governorateByAnyName((string) $row->city_name);
            if ($gov === null || (int) $row->value <= 0) {
                continue;
            }

            $govId = (string) $gov['id'];
            $entry = [
                'source_id' => (int) $row->source_id,
                'value' => (int) $row->value,
                'date' => $row->date ? $row->date->format('Y-m-d') : null,
                'source_url' => filled($row->source_url) ? (string) $row->source_url : null,
                'note' => filled($row->note) ? (string) $row->note : null,
            ];

            $isGovernorateLevel = (int) $row->source_id === 4
                || stripos((string) $row->note, 'governorate') !== false;

            if ($isGovernorateLevel) {
                $preferred[$govId] = $entry;
            } elseif (! isset($fallback[$govId])) {
                $fallback[$govId] = $entry;
            }
        }

        $resolved = $preferred + $fallback;
        if ($resolved === []) {
            return null;
        }

        $metaEntry = reset($preferred) ?: reset($resolved);

        $ordered = Facts::governorates();
        usort($ordered, fn (array $a, array $b) => ((int) $a['sort_order']) <=> ((int) $b['sort_order']));

        $governorates = [];
        $total = 0;

        foreach ($ordered as $gov) {
            $id = (string) $gov['id'];
            $entry = $resolved[$id] ?? null;
            if ($entry === null) {
                continue;
            }

            $total += $entry['value'];

            $governorates[] = [
                'id' => $id,
                'name_ar' => (string) $gov['name_ar'],
                'dataset_name_en' => (string) $gov['dataset_name_en'],
                'value' => $entry['value'],
                'url' => '/governorates/'.$id,
            ];
        }

        if ($governorates === []) {
            return null;
        }

        return [
            'source_id' => $metaEntry['source_id'],
            'note' => $metaEntry['note'],
            'date' => $metaEntry['date'],
            'source_url' => $metaEntry['source_url'],
            'total' => $total,
            'governorates' => $governorates,
        ];
    }
}
