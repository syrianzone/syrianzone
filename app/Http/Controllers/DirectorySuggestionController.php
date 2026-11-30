<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\DirectorySuggestion;
use App\Services\Directories\DirectorySuggestionRules;
use App\Services\Directories\DirectorySuggestionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public visitor submission endpoint for adding new entries or suggesting
 * corrections across `govtcvs`, `syofficial`, `govapps`, and `phonebook`.
 */
class DirectorySuggestionController extends Controller
{
    public function __construct(private readonly DirectorySuggestionService $service) {}

    public function store(Request $request, string $module): JsonResponse
    {
        if (! in_array($module, DirectorySuggestion::MODULES, true)) {
            abort(404);
        }

        $validated = $request->validate(
            DirectorySuggestionRules::store($module),
            DirectorySuggestionRules::storeMessages(),
        );

        $suggestion = $this->service->submit($request->user(), $module, $validated);

        $message = 'شكراً لمساهمتك، وصل اقتراحك وسيراجعه فريق التحرير قبل اعتماده.';

        return Envelope::make(
            ['id' => $suggestion->id],
            status: 201,
            meta: ['message' => $message],
            // previous: the pre-envelope keys, for one release (ADR-0003)
            previous: ['id' => $suggestion->id, 'message' => $message],
        );
    }
}
