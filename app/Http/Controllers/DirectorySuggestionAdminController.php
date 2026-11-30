<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\DirectorySuggestion;
use App\Services\Directories\DirectorySuggestionRules;
use App\Services\Directories\DirectorySuggestionService;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Module-scoped admin review endpoints for visitor suggestions. Each module's
 * route group fixes its own `module` default and enforces its own
 * `ModuleCapabilityGuard` capability (`*.edit` for mutations, `:any` for reads).
 */
class DirectorySuggestionAdminController extends Controller
{
    public function __construct(private readonly DirectorySuggestionService $service) {}

    public function index(Request $request): JsonResponse
    {
        $module = (string) $request->route('module');
        $status = (string) $request->query('status', 'pending');

        $queue = $this->service->listForAdmin($module, $status);

        // The suggestions are `data`; the module's counts by status are `meta`.
        return Envelope::make(
            $queue['suggestions'],
            meta: ['counts' => $queue['counts']],
            // previous: the pre-envelope keys, for one release (ADR-0003)
            previous: $queue,
        );
    }

    public function accept(Request $request, int $id): JsonResponse
    {
        $module = (string) $request->route('module');
        $validated = $request->validate(DirectorySuggestionRules::review());

        $suggestion = $this->service->review(
            Actor::fromRequest($request),
            $module,
            $id,
            'accepted',
            $validated['resolution_note'] ?? null,
        );

        return $this->reviewed($suggestion, 'تم اعتماد الاقتراح ووضع علامة تمت المعالجة.');
    }

    public function dismiss(Request $request, int $id): JsonResponse
    {
        $module = (string) $request->route('module');
        $validated = $request->validate(DirectorySuggestionRules::review());

        $suggestion = $this->service->review(
            Actor::fromRequest($request),
            $module,
            $id,
            'dismissed',
            $validated['resolution_note'] ?? null,
        );

        return $this->reviewed($suggestion, 'تم إهمال الاقتراح.');
    }

    /**
     * A review's answer: the suggestion as it now stands is `data`, the
     * confirmation `meta.message`.
     */
    private function reviewed(DirectorySuggestion $suggestion, string $message): JsonResponse
    {
        $presented = $this->service->present($suggestion);

        return Envelope::make(
            $presented,
            meta: ['message' => $message],
            // previous: the pre-envelope keys, for one release (ADR-0003)
            previous: ['suggestion' => $presented, 'message' => $message],
        );
    }
}
