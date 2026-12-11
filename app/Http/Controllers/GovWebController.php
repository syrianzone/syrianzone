<?php

namespace App\Http\Controllers;

use App\Services\GovWeb\GovWebService;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Public hub and per-site pages (`/gov-web` and `/gov-web/{slug}`) for the
 * Syrian Government Website Observatory and NANS guidelines checklist.
 */
class GovWebController extends Controller
{
    public function __construct(
        private readonly GovWebService $govWeb,
    ) {}

    public function index(): Response
    {
        return Inertia::render('GovWeb/Index', $this->govWeb->indexPayload());
    }

    public function show(string $slug): Response
    {
        $payload = $this->govWeb->showPayload($slug);
        abort_if($payload === null, 404);

        return Inertia::render('GovWeb/Show', $payload);
    }
}
