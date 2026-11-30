<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Responses\Envelope;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicRules;
use App\Support\Auth\Actor;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CrossingAdminController extends Controller
{
    public function __construct(
        private readonly CivicDirectory $civic,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $crossings = $this->civic->searchCrossings(
            type: $request->filled('type') ? (string) $request->query('type') : null,
            status: $request->filled('status') ? (string) $request->query('status') : null,
            isActive: $request->has('is_active') && $request->query('is_active') !== ''
                ? filter_var($request->query('is_active'), FILTER_VALIDATE_BOOLEAN)
                : null,
            q: $request->filled('q') ? trim((string) $request->query('q')) : null,
        );

        return Envelope::make($crossings->values());
    }

    public function store(Request $request, CivicEditor $editor): JsonResponse
    {
        $data = $request->validate(CivicRules::crossing());

        $crossing = $editor->createCrossing(Actor::fromRequest($request), $data);

        return Envelope::make($crossing, 201);
    }

    public function update(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $crossing = $this->civic->crossingOrFail($id);
        $data = $request->validate(CivicRules::crossing($id, isUpdate: true));

        return Envelope::make($editor->updateCrossing(Actor::fromRequest($request), $crossing, $data));
    }

    public function destroy(Request $request, CivicEditor $editor, int $id): JsonResponse
    {
        $editor->deleteCrossing(Actor::fromRequest($request), $this->civic->crossingOrFail($id));

        return Envelope::make(null);
    }
}
