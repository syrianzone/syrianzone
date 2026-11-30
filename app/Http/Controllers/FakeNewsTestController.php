<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\FakeNews\FakeNewsRules;
use App\Services\FakeNews\FakeNewsStats;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class FakeNewsTestController extends Controller
{
    public const ROUND_SIZE = FakeNewsStats::ROUND_SIZE;

    public function __construct(private readonly FakeNewsStats $stats) {}

    public function index(): Response
    {
        return Inertia::render('FakeNewsTest/Index', [
            'initialStats' => $this->stats->snapshot(),
        ]);
    }

    /** The game's anonymous counters. */
    public function stats(): JsonResponse
    {
        $snapshot = $this->stats->snapshot();

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($snapshot, previous: $snapshot);
    }

    /** Count one answer to a claim; answers with the refreshed counters. */
    public function recordAnswer(Request $request): JsonResponse
    {
        $validated = $request->validate(FakeNewsRules::answer());

        $claimId = $validated['claim_id'];
        $column = $request->boolean('answer') ? 'true_count' : 'false_count';

        $this->stats->recordAnswer($claimId, $column);

        $snapshot = $this->stats->snapshot();

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($snapshot, previous: ['ok' => true, 'stats' => $snapshot]);
    }

    /** Count one finished round; answers with the refreshed counters. */
    public function recordResult(Request $request): JsonResponse
    {
        $validated = $request->validate(FakeNewsRules::result());

        $score = (int) $validated['score'];

        $this->stats->recordResult($score);

        $snapshot = $this->stats->snapshot();

        // previous: the pre-envelope keys, for one release (ADR-0003)
        return Envelope::make($snapshot, previous: ['ok' => true, 'stats' => $snapshot]);
    }
}
