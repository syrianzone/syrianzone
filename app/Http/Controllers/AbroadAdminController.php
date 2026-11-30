<?php

namespace App\Http\Controllers;

use App\Services\Abroad\AbroadDirectory;
use App\Services\Directories\DirectorySuggestionService;
use Inertia\Inertia;
use Inertia\Response;

/** /admin/abroad: editorial overview and visitor suggestions review for the Syrians-abroad directory. */
class AbroadAdminController extends Controller
{
    public function __construct(
        private readonly AbroadDirectory $directory,
        private readonly DirectorySuggestionService $suggestions,
    ) {}

    public function renderIndex(): Response
    {
        $listing = $this->directory->adminListing();

        return Inertia::render('Admin/Abroad/Index', [
            'countries' => $listing['countries'],
            'resources' => $listing['resources'],
            'pendingSuggestionsCount' => $this->suggestions->pendingCount('abroad'),
        ]);
    }
}
