<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\PlaceReport;
use App\Services\Places\PlaceDirectory;
use App\Services\Places\PlaceModerationService;
use App\Services\Places\PlacePolicy;
use App\Services\Places\PlaceReportService;
use App\Services\Places\PlaceRules;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;

/**
 * Visitor reports on published places, and the moderation queue for them.
 *
 * Required by Google Play's user-generated-content policy for the mobile app,
 * which calls the same endpoint as the web.
 */
class PlaceReportController extends Controller
{
    public function store(Request $request, int $id, PlaceDirectory $directory, PlaceRules $rules, PlaceReportService $reports)
    {
        $user = $request->user();
        if ($user->is_banned) {
            return response()->json(['message' => 'تم حظر حسابك من المساهمة'], 403);
        }

        // Only published places are visible to other users, so only those can be reported.
        $place = $directory->findApproved($id);
        if (! $place) {
            return response()->json(['message' => 'العنصر غير موجود.'], 404);
        }

        $validated = $request->validate($rules->report(), $rules->reportMessages());

        $report = $reports->file($place, $user->id, $validated);

        // Nothing to return but the thank-you text, which is `meta.message`.
        if (! $report->wasRecentlyCreated) {
            $message = 'تم استلام بلاغك عن هذا المكان مسبقاً';

            return Envelope::make(null, meta: ['message' => $message]);
        }

        $message = 'شكراً لك، سنراجع البلاغ قريباً';

        return Envelope::make(null, 201, meta: ['message' => $message]);
    }

    public function index(Request $request, PlaceRules $rules, PlaceReportService $reports)
    {
        $validated = $request->validate($rules->reportFilters());
        $status = $validated['status'] ?? 'open';

        return Envelope::paginated($reports->queue($status)->through(fn (PlaceReport $r) => [
            'id' => $r->id,
            'reason' => $r->reason,
            'details' => $r->details,
            'status' => $r->status,
            'created_at' => $r->created_at,
            'user' => ['id' => $r->user->id, 'name' => $r->user->name],
            'place' => [
                'id' => $r->place->id,
                'name' => $r->place->name,
                'status' => $r->place->status,
            ],
        ]));
    }

    /**
     * dismiss: the report is unfounded.
     * unpublish: uphold it, take the place off the map (back to pending review)
     *            and close every open report on that place.
     *
     * Only open reports can be acted on, so a stale admin tab cannot re-hide a
     * place that was re-approved after an earlier report was handled.
     */
    public function resolve(Request $request, int $id, PlaceModerationService $places, PlacePolicy $policy, PlaceRules $rules, PlaceReportService $reports)
    {
        $validated = $request->validate($rules->reportDecision());
        $action = $validated['action'];

        // Deciding a report is an approval decision either way. Check it before
        // the reports change, so a refused unpublish cannot leave them resolved.
        $actor = Actor::fromRequest($request);
        $policy->authorize($actor, PlacePolicy::APPROVE);

        $report = $reports->closeOpen($id, $action);

        if ($report === null) {
            return response()->json(['message' => 'تمت معالجة هذا البلاغ مسبقاً'], 409);
        }

        // Outside the transaction: unpublish() clears the map cache, which must
        // happen after the status change is committed or a concurrent map read
        // could re-cache the still-approved pin.
        if ($action === 'unpublish' && $report->place()->value('status') === 'approved') {
            $places->unpublish($actor, $report->place_id);
        }

        $result = ['id' => $report->id, 'status' => $action === 'dismiss' ? 'dismissed' : 'resolved'];

        return Envelope::make($result);
    }
}
