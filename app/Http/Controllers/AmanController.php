<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Aman\AmanRules;
use App\Services\Aman\AmanStats;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AmanController extends Controller
{
    public function __construct(private readonly AmanStats $stats) {}

    public function index(): Response
    {
        return Inertia::render('Aman/Index', [
            'initialStats' => $this->stats->snapshot(),
        ]);
    }

    public function reels(): Response
    {
        return Inertia::render('Aman/Reels', [
            'initialStats' => $this->stats->snapshot(),
        ]);
    }

    public function simulator(): Response
    {
        return Inertia::render('Aman/Simulator', [
            'initialStats' => $this->stats->snapshot(),
        ]);
    }

    public function firstAid(): Response
    {
        return Inertia::render('Aman/FirstAid');
    }

    public function checklist(): Response
    {
        return Inertia::render('Aman/Checklist');
    }

    /** The Aman hub's anonymous counters. */
    public function stats(): JsonResponse
    {
        return Envelope::make($this->stats->snapshot());
    }

    /** Count one outcome for a reel or simulator scenario; answers with the refreshed counters. */
    public function recordAnswer(Request $request): JsonResponse
    {
        $validated = $request->validate(AmanRules::answer());

        $this->stats->recordAnswer((string) $validated['item_id'], (string) $validated['outcome']);

        return Envelope::make($this->stats->snapshot());
    }

    /** Count one finished simulator run; answers with the refreshed counters. */
    public function recordResult(Request $request): JsonResponse
    {
        $validated = $request->validate(AmanRules::result());

        $this->stats->recordResult((int) $validated['score']);

        return Envelope::make($this->stats->snapshot());
    }
}
