<?php

namespace App\Http\Controllers;

use App\Services\Atlas\AtlasData;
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
}
