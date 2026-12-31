<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Models\Martyr;
use App\Services\Directories\DirectorySuggestionService;
use App\Services\Martyrs\MartyrRules;
use App\Services\Martyrs\MartyrService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** /admin/martyrs: visitor suggestions for the memorial, and the people they added. */
class MartyrsAdminController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(
        private readonly MartyrService $service,
        private readonly DirectorySuggestionService $suggestions,
    ) {}

    public function renderIndex(): Response
    {
        return Inertia::render('Admin/Martyrs/Index', [
            'martyrs' => $this->service->all()->map(fn (Martyr $martyr) => $this->service->present($martyr))->values()->all(),
            'pendingSuggestionsCount' => $this->suggestions->pendingCount('martyrs'),
        ]);
    }

    public function update(Request $request, string $slug): JsonResponse
    {
        $validated = $request->validate(MartyrRules::update());

        $martyr = $this->service->update(Actor::fromRequest($request), $slug, $validated);

        return $this->done('تم الحفظ بنجاح', $this->service->present($martyr));
    }
}
