<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Games\OfficialsQuizPool;
use App\Services\Games\OfficialsQuizRules;
use App\Services\Games\OfficialsQuizStats;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * «وجوه الدولة» (/games/officials): a face quiz on the current ministers,
 * governors and presidential advisors. Records anonymous per-question and
 * per-mode aggregate counters so players can compare against the average.
 */
class OfficialsGameController extends Controller
{
    public function __construct(
        private readonly OfficialsQuizPool $pool,
        private readonly OfficialsQuizStats $stats,
    ) {}

    public function show(): Response
    {
        return Inertia::render('Games/Officials/Index', array_merge(
            $this->pool->build(),
            ['initialStats' => $this->stats->snapshot()],
        ));
    }

    /** Anonymous community averages for each mode and round. */
    public function stats(): JsonResponse
    {
        return Envelope::make($this->stats->snapshot());
    }

    /** Count one answered question (mode × round × official); answers with the refreshed counters. */
    public function recordAnswer(Request $request): JsonResponse
    {
        $validated = $request->validate(OfficialsQuizRules::answer());

        $mode = (string) $validated['mode'];
        $round = (string) $validated['round'];

        if ($mode !== 'full' && $round !== $mode) {
            throw ValidationException::withMessages([
                'round' => ['The round must match the mode for single-round practice.'],
            ]);
        }

        $this->stats->recordAnswer(
            $mode,
            $round,
            (string) $validated['official_id'],
            $request->boolean('correct'),
        );

        return Envelope::make($this->stats->snapshot());
    }

    /** Count one finished run for a mode; answers with the refreshed counters. */
    public function recordResult(Request $request): JsonResponse
    {
        $validated = $request->validate(OfficialsQuizRules::result());

        $this->stats->recordResult(
            (string) $validated['mode'],
            (int) $validated['correct'],
            (int) $validated['total'],
        );

        return Envelope::make($this->stats->snapshot());
    }
}
