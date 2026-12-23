<?php

namespace App\Http\Controllers;

use App\Services\Atlas\AtlasData;
use App\Support\Facts;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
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
     * `/atlas/telecom`: connection speeds and cables on the same drawing. Its
     * figures are committed files built by `scripts/atlas/build-telecom.mjs`,
     * so it takes no props (docs/modules/atlas-telecom.md).
     */
    public function telecom(): Response
    {
        return Inertia::render('Atlas/Telecom');
    }

    /** The telecom map's address until December 2026. Its shared links named a governorate (`?gov=aleppo`). */
    public function legacyTelecomMap(Request $request): RedirectResponse
    {
        $governorate = $request->query('gov');
        $known = is_string($governorate) && in_array($governorate, array_column(Facts::governorates(), 'id'), true);

        return redirect('/atlas/telecom'.($known ? "?u=gov:{$governorate}" : ''), 301);
    }
}
