<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Services\Admin\AdminOverview;
use App\Services\Polls\PollDirectory;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AdminOverviewController extends Controller
{
    public function index(Request $request, AdminOverview $overview): Response
    {
        $user = $request->user();

        if (! $user || (! $user->isSuperAdmin() && $user->effectivePermissions() === [])) {
            abort(403);
        }

        return Inertia::render('Admin/Index', [
            'pendingCounts' => $overview->pendingCountsFor($user),
            'stats' => $user->isSuperAdmin() ? $overview->totals() : null,
        ]);
    }

    public function polls(Request $request, PollDirectory $polls): Response
    {
        return Inertia::render('Admin/Polls/Index', [
            'polls' => $polls->withCandidateCounts(latest: true),
        ]);
    }
}
