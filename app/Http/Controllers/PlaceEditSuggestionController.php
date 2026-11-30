<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\AnswersAdminWrites;
use App\Http\Responses\Envelope;
use App\Services\Places\PlaceEditSuggestionService;
use App\Services\Places\PlacePresenter;
use App\Services\Places\PlaceRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Visitor structured edit suggestions for published Mishwar places and their
 * moderation endpoints.
 */
class PlaceEditSuggestionController extends Controller
{
    use AnswersAdminWrites;

    public function __construct(
        private readonly PlaceEditSuggestionService $service,
        private readonly PlacePresenter $presenter,
        private readonly PlaceRules $rules,
    ) {}

    public function store(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate($this->rules->editSuggestion(), $this->rules->messages());

        $suggestion = $this->service->submit($request->user(), $id, $validated);

        return Envelope::make(
            ['id' => $suggestion->id],
            201,
            meta: ['message' => 'شكراً لمساهمتك، وصل اقتراح التعديل وسيراجعه المشرفون.'],
        );
    }

    public function index(Request $request): JsonResponse
    {
        $status = (string) $request->query('status', 'pending');
        $paginator = $this->service->queue($status);

        return Envelope::make(
            $paginator->getCollection()->map(fn ($s) => $this->presenter->editSuggestion($s))->values()->all(),
            meta: [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        );
    }

    public function approve(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate($this->rules->reviewEditSuggestion());

        $suggestion = $this->service->approve(
            Actor::fromRequest($request),
            $id,
            $validated['resolution_note'] ?? null,
        );

        return $this->done(
            'تم اعتماد التعديل وتطبيقه على المكان بنجاح.',
            $this->presenter->editSuggestion($suggestion),
        );
    }

    public function reject(Request $request, int $id): JsonResponse
    {
        $validated = $request->validate($this->rules->reviewEditSuggestion());

        $suggestion = $this->service->reject(
            Actor::fromRequest($request),
            $id,
            $validated['resolution_note'] ?? null,
        );

        return $this->done(
            'تم رفض اقتراح التعديل.',
            $this->presenter->editSuggestion($suggestion),
        );
    }
}
