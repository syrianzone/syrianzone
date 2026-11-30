<?php

namespace App\Http\Controllers;

use App\Services\Abroad\AbroadDirectory;
use App\Support\Facts;
use Inertia\Inertia;
use Inertia\Response;

/** /abroad and /abroad/{country}: the Syrians-abroad directory pages. */
class AbroadController extends Controller
{
    public function __construct(
        private readonly AbroadDirectory $directory,
    ) {}

    public function index(): Response
    {
        return Inertia::render('Abroad/Index', [
            'countries' => $this->directory->countries(),
            'globalResources' => $this->directory->resources('global'),
            'verifiedAt' => $this->directory->lastVerifiedAt(),
            'missionsSourceUrl' => $this->missionsSourceUrl(),
        ]);
    }

    public function show(string $slug): Response
    {
        $country = $this->directory->country($slug);
        abort_if($country === null, 404);

        $missionsSourceUrl = $this->missionsSourceUrl();
        // A country without a Syrian mission says so "as of" the day the
        // ministry's missions page itself was last checked.
        $missionsPage = collect($this->directory->resources('global'))->firstWhere('url', $missionsSourceUrl);

        return Inertia::render('Abroad/Show', [
            'country' => $country,
            'resources' => $this->directory->resources($slug),
            'countries' => $this->directory->countries(),
            'missionsSourceUrl' => $missionsSourceUrl,
            'missionsCheckedAt' => $missionsPage['verified_at'] ?? null,
        ]);
    }

    /** The ministry's missions page, where every mission record comes from. */
    private function missionsSourceUrl(): string
    {
        return (string) (Facts::json('abroad')['meta']['missions_source_url'] ?? '');
    }
}
