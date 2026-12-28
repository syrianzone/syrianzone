<?php

namespace App\Http\Controllers;

use App\Services\Directories\DirectorySuggestionService;
use Inertia\Inertia;
use Inertia\Response;

/** /admin/justice: review visitor suggestions and issue reports for /justice. */
class JusticeAdminController extends Controller
{
    public function __construct(
        private readonly DirectorySuggestionService $suggestions,
    ) {}

    public function renderIndex(): Response
    {
        return Inertia::render('Admin/Justice/Index', [
            'pendingSuggestionsCount' => $this->suggestions->pendingCount('justice'),
        ]);
    }
}
