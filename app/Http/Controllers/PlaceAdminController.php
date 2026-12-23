<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Places\PlaceAuditService;
use App\Services\Places\PlaceMergeService;
use App\Services\Places\PlaceModerationService;
use App\Services\Places\PlacePresenter;
use App\Services\Places\PlaceRules;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Inertia\Inertia;

/**
 * HTTP adapter for places moderation.
 *
 * Every write delegates to PlaceModerationService, which is also what the agent
 * MCP tools call. Domain refusals (PlaceActionException) are rendered into
 * standardized JSON error responses by the global exception handler in
 * bootstrap/app.php. Validation rules and their Arabic messages come from
 * PlaceRules, shared with the public submission form.
 */
class PlaceAdminController extends Controller
{
    public function renderIndex()
    {
        return Inertia::render('Admin/Places/Index');
    }

    public function index(Request $request, PlacePresenter $presenter, PlaceRules $rules)
    {
        $validated = $request->validate($rules->adminFilters());
        $status = $validated['status'] ?? 'pending';

        $page = $presenter
            ->paginate($status, 20, $request->user()->id)
            ->through(fn ($p) => $presenter->item($p));

        return Envelope::paginated($page);
    }

    public function update(int $id, Request $request, PlaceModerationService $places, PlacePresenter $presenter, PlaceRules $rules)
    {
        $validated = $request->validate($rules->edit(), $rules->messages());

        $places->update(Actor::fromRequest($request), $id, $validated);
        $place = $presenter->item($presenter->present($places->findOrFail($id), $request->user()->id));

        return Envelope::make($place);
    }

    public function addPhoto(int $id, Request $request, PlaceModerationService $places, PlacePresenter $presenter, PlaceRules $rules)
    {
        $request->validate($rules->photo(), $rules->messages());

        $photo = $presenter->photo($places->addPhoto(Actor::fromRequest($request), $id, $request->file('photo')));

        return Envelope::make($photo, 201);
    }

    public function deletePhoto(Request $request, int $id, PlaceModerationService $places)
    {
        $places->deletePhoto(Actor::fromRequest($request), $id);

        return response()->json(null, 204);
    }

    public function approve(Request $request, int $id, PlaceModerationService $places)
    {
        $place = $places->approve(Actor::fromRequest($request), $id);
        $result = ['id' => $place->id, 'status' => 'approved'];

        return Envelope::make($result);
    }

    public function reject(Request $request, int $id, PlaceModerationService $places, PlaceRules $rules)
    {
        $validated = $request->validate($rules->rejection(), $rules->rejectionMessages());

        $place = $places->reject(Actor::fromRequest($request), $id, $validated['reason'] ?? null);
        $result = ['id' => $place->id, 'status' => 'rejected'];

        return Envelope::make($result);
    }

    public function destroy(Request $request, int $id, PlaceModerationService $places)
    {
        $places->delete(Actor::fromRequest($request), $id);

        return response()->json(null, 204);
    }

    public function rotatePhoto(Request $request, int $id, PlaceModerationService $places, PlacePresenter $presenter)
    {
        $photo = $presenter->photoUrls($places->rotatePhoto(Actor::fromRequest($request), $id));

        return Envelope::make($photo);
    }

    public function replacePhoto(int $id, Request $request, PlaceModerationService $places, PlacePresenter $presenter, PlaceRules $rules)
    {
        $request->validate($rules->photo(), $rules->messages());

        $photo = $presenter->photoUrls($places->replacePhoto(Actor::fromRequest($request), $id, $request->file('photo')));

        return Envelope::make($photo);
    }

    public function audit(Request $request, PlaceAuditService $audit, PlaceRules $rules)
    {
        $validated = $request->validate($rules->auditFilters());
        $kinds = $validated['kinds'] ?? null;
        $limit = (int) ($validated['limit'] ?? PlaceAuditService::DEFAULT_LIMIT);

        $result = $audit->audit($kinds, $limit);

        return Envelope::make($result);
    }

    public function merge(Request $request, PlaceMergeService $merge, PlaceRules $rules)
    {
        $validated = $request->validate($rules->merge());

        $result = $merge->merge(
            Actor::fromRequest($request),
            sourceId: (int) $validated['source_id'],
            targetId: (int) $validated['target_id'],
            keepDescription: (string) ($validated['keep_description'] ?? PlaceMergeService::KEEP_TARGET),
            dryRun: (bool) ($validated['dry_run'] ?? true),
        );

        return Envelope::make($result);
    }
}
