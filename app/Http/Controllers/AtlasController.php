<?php

namespace App\Http\Controllers;

use App\Services\Atlas\AtlasData;
use App\Support\Facts;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\File;
use Inertia\Inertia;
use Inertia\Response;

/**
 * `/atlas`: the drawn atlas of the governorates and the official districts.
 *
 * The page is rendered whole on the server from one prop: the current
 * datasets, measures, units and values (`AtlasData::summary()`, about 16 KB
 * gzipped). The drawing ships with the page (`resources/data/atlas-map.json`),
 * so the first paint is a coloured map, the list, the table and the sources,
 * with nothing to fetch. Only the district outlines (a chunk) and the live
 * weather (`/api/v1/atlas/environment`) load later.
 */
class AtlasController extends Controller
{
    public function index(AtlasData $atlas): Response
    {
        return Inertia::render('Atlas/Index', [
            'atlas' => $atlas->summary(),
        ]);
    }

    /**
     * Serve the selected Black Marble record's summary before its grid loads.
     */
    public function nights(Request $request): Response
    {
        $records = [
            'vnp46a3' => $this->nightsManifest('atlas-nights.json'),
        ];
        if (File::exists(resource_path('data/atlas-nights-vj146a3.json'))) {
            $records['vj146a3'] = $this->nightsManifest('atlas-nights-vj146a3.json');
        }

        $requested = $request->query('series');
        $series = is_string($requested) && isset($records[$requested]) ? $requested : 'vnp46a3';
        $manifest = $records[$series];

        $detailPath = resource_path('data/atlas-nights-detail.json');
        $detail = $series === 'vnp46a3' && File::exists($detailPath)
            ? json_decode(File::get($detailPath), true)
            : null;

        return Inertia::render('Atlas/Nights', [
            'nights' => $manifest,
            'seriesOptions' => collect($records)->map(fn (array $record, string $id) => [
                'id' => $id,
                'satellite' => $record['source']['satellite'],
            ])->values()->all(),
            'unavailableSeries' => $requested !== null && $series !== $requested,
            'detail' => ($detail['overview_sha256'] ?? null) === $manifest['grid']['packed_sha256'] ? $detail : null,
        ]);
    }

    private function nightsManifest(string $file): array
    {
        return json_decode(File::get(resource_path("data/{$file}")), true, 512, JSON_THROW_ON_ERROR);
    }

    /**
     * `/atlas/telecom`: connection speeds and cables on the same drawing. Its
     * figures are committed files built by `scripts/atlas/build-telecom.mjs`,
     * so it takes no props (docs/modules/atlas-telecom.md).
     */
    public function telecom(): Response
    {
        return Inertia::render('Atlas/Telecom');
    }

    /**
     * `/atlas/my-town`: one town's returns and night light. Its figures are
     * committed files built by `scripts/atlas/build-towns.mjs`, so it takes no
     * props (docs/modules/atlas-my-town.md).
     */
    public function myTown(): Response
    {
        return Inertia::render('Atlas/MyTown');
    }

    /**
     * `/atlas/vegetation`: Syria's vegetation cover and monitoring on the same
     * drawing (FAO 2024 land cover, FAO GIEWS / ASIS current condition, and
     * 2001–2025 historical trends). Its figures are committed files, so it
     * takes no props (docs/modules/atlas-vegetation.md).
     */
    public function vegetation(): Response
    {
        return Inertia::render('Atlas/Vegetation');
    }

    /** The telecom map's address until December 2026. Its shared links named a governorate (`?gov=aleppo`). */
    public function legacyTelecomMap(Request $request): RedirectResponse
    {
        $governorate = $request->query('gov');
        $known = is_string($governorate) && in_array($governorate, array_column(Facts::governorates(), 'id'), true);

        return redirect('/atlas/telecom'.($known ? "?u=gov:{$governorate}" : ''), 301);
    }
}
