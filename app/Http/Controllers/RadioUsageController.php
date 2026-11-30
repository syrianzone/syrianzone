<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Account\AccountRules;
use App\Services\Account\RadioUsage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * Quran listening data-usage accounting.
 *
 * The client cannot read how many bytes a media element pulled, so it sends a
 * *delta* of listening time and the byte count that time implies. Deltas
 * rather than totals, because the counter is per user across devices: two
 * phones listening at once must both count, which last-write-wins on a total
 * cannot do.
 */
class RadioUsageController extends Controller
{
    public function add(Request $request, RadioUsage $usage): JsonResponse
    {
        $user = $request->user();
        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.', 'error' => 'Unauthenticated'], 401);
        }

        $validated = $request->validate(AccountRules::radioUsage());

        $deltaSeconds = (int) $validated['seconds'];
        $deltaBytes = (int) $validated['bytes'];

        $totals = $usage->add($user, $deltaSeconds, $deltaBytes);

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($totals, previous: ['status' => 'ok', 'totals' => $totals]);
    }

    /** Zero the user's totals. The client clears its own counters alongside. */
    public function clear(Request $request): JsonResponse|Response
    {
        $user = $request->user();
        if (! $user) {
            return response()->json(['message' => 'Unauthenticated.', 'error' => 'Unauthenticated'], 401);
        }

        $settings = $user->settings ?? [];
        $settings[RadioUsage::BYTES_KEY] = 0;
        $settings[RadioUsage::SECONDS_KEY] = 0;
        $user->settings = $settings;
        $user->save();

        // No release of the web app reads a body here.
        return response()->noContent();
    }
}
