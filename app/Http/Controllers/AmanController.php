<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Aman\AmanRules;
use App\Services\Aman\AmanStats;
use App\Support\Facts;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class AmanController extends Controller
{
    private const VALID_TRACKS = [
        'fintech',
        'post_sanctions',
        'social',
        'privacy',
        'misinfo',
        'first_aid',
    ];

    public function __construct(private readonly AmanStats $stats) {}

    public function index(): Response
    {
        return Inertia::render('Aman/Index');
    }

    public function reels(Request $request): Response
    {
        $track = trim((string) $request->query('track', ''));
        $initialTrack = in_array($track, self::VALID_TRACKS, true) ? $track : null;

        $reelId = trim((string) $request->query('reel', ''));
        $initialReelId = null;
        if ($reelId !== '') {
            /** @var list<array{id: string, track?: string}> $reels */
            $reels = Facts::json('aman-reels');
            foreach ($reels as $reel) {
                if (($reel['id'] ?? null) === $reelId) {
                    $initialReelId = $reelId;
                    if ($initialTrack !== null && ($reel['track'] ?? null) !== $initialTrack) {
                        $initialTrack = null;
                    }
                    break;
                }
            }
        }

        return Inertia::render('Aman/Reels', [
            'initialStats' => $this->stats->snapshot(),
            'initialTrack' => $initialTrack,
            'initialReelId' => $initialReelId,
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

    public function checklist(Request $request): Response
    {
        $listId = trim((string) $request->query('list', ''));
        $initialListId = null;
        if ($listId !== '') {
            /** @var list<array{id: string}> $lists */
            $lists = Facts::json('aman-checklist');
            foreach ($lists as $list) {
                if (($list['id'] ?? null) === $listId) {
                    $initialListId = $listId;
                    break;
                }
            }
        }

        return Inertia::render('Aman/Checklist', [
            'initialListId' => $initialListId,
        ]);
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
