<?php

namespace App\Http\Controllers\Recipes;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Models\RecipeReport;
use App\Services\Recipes\RecipePresenter;
use App\Services\Recipes\RecipeReportService;
use App\Services\Recipes\RecipeRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Contributor JSON API controller for submitting and viewing recipe & list
 * reports (/api/v1/recipe-reports and /api/v1/me/recipe-reports).
 */
class RecipeReportApiController extends Controller
{
    public function __construct(
        private readonly RecipeReportService $reports,
        private readonly RecipePresenter $presenter,
    ) {}

    public function mine(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::publicIndex(), RecipeRules::messages());
        $perPage = (int) ($validated['per_page'] ?? 20);

        $page = $this->reports->userReports(Actor::fromRequest($request), $perPage)
            ->through(fn (RecipeReport $report): array => $this->presenter->report($report));

        return Envelope::paginated($page);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeRules::storeReport(), RecipeRules::messages());
        $report = $this->reports->submit(Actor::fromRequest($request), $validated);

        return Envelope::make($this->presenter->report($report), 201, meta: [
            'message' => 'تم إرسال البلاغ بنجاح، شكراً لمساهمتك.',
        ]);
    }
}
