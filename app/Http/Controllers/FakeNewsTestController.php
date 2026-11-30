<?php

namespace App\Http\Controllers;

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

    public function stats(): JsonResponse
    {
        return response()->json($this->stats->snapshot());
    }

    public function recordAnswer(Request $request): JsonResponse
    {
        $validated = $request->validate(FakeNewsRules::answer());

        $claimId = $validated['claim_id'];
        $column = $request->boolean('answer') ? 'true_count' : 'false_count';

        $this->stats->recordAnswer($claimId, $column);

        return response()->json([
            'ok' => true,
            'stats' => $this->stats->snapshot(),
        ]);
    }

    public function recordResult(Request $request): JsonResponse
    {
        $validated = $request->validate(FakeNewsRules::result());

        $score = (int) $validated['score'];

        $this->stats->recordResult($score);

        return response()->json([
            'ok' => true,
            'stats' => $this->stats->snapshot(),
        ]);
    }
}
