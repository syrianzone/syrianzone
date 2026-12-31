<?php

namespace App\Http\Controllers;

use App\Services\Codex\CodexData;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Syrian Codex open-source community portal:
 *  - `/codex` — editorial introduction to Codex Syria, open-source principles, Discord charter, and featured projects
 *  - `/codex/projects` & `/codex/projects/{slug}` — curated directory of Syrian open-source projects
 *  - `/codex/explore` — Syrian GitHub open-source contributors directory (`/syrian-contributors` 301-redirects here)
 */
class CodexController extends Controller
{
    public function __construct(
        private readonly CodexData $data,
    ) {}

    public function index(): Response
    {
        $hub = $this->data->forHub();

        return Inertia::render('Codex/Index', [
            'featured_projects' => array_slice($hub['projects'], 0, 6),
            'community' => $hub['community'],
            'top_developers' => $hub['top_developers'],
            'stats' => $hub['stats'],
        ]);
    }

    public function projects(): Response
    {
        return Inertia::render('Codex/Projects', $this->data->forProjects());
    }

    public function show(string $slug): Response
    {
        $payload = $this->data->forProject($slug);
        abort_if($payload === null, 404);

        return Inertia::render('Codex/Show', $payload);
    }

    public function explore(): Response
    {
        return Inertia::render('Codex/Explore', $this->data->forExplore());
    }
}
