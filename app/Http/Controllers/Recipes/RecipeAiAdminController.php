<?php

namespace App\Http\Controllers\Recipes;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Recipes\RecipeAiRules;
use App\Services\Recipes\RecipeAiService;
use App\Services\Recipes\RecipeBulkImportService;
use App\Services\Recipes\RecipeRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Staff JSON API controller for Gemini recipe structuring, batch auto-tagging,
 * and bulk JSON recipe import (/api/v1/admin/recipes/ai/* and bulk-import).
 */
class RecipeAiAdminController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(
        private readonly RecipeAiService $ai,
        private readonly RecipeBulkImportService $importer,
    ) {}

    public function models(Request $request): JsonResponse
    {
        return Envelope::make($this->ai->models(Actor::fromRequest($request)));
    }

    public function process(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeAiRules::process(), RecipeRules::messages());

        return Envelope::make($this->ai->process(Actor::fromRequest($request), $validated));
    }

    public function bulkTag(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeAiRules::bulkTag(), RecipeRules::messages());

        return $this->done(
            'تمت معالجة الوسوم بالذكاء الاصطناعي.',
            $this->ai->bulkTag(Actor::fromRequest($request), $validated['ids']),
        );
    }

    public function bulkImport(Request $request): JsonResponse
    {
        $validated = $request->validate(RecipeAiRules::bulkImport(), RecipeRules::messages());

        return $this->done(
            'تمت عملية الاستيراد الجماعي.',
            $this->importer->import(Actor::fromRequest($request), $validated),
        );
    }
}
