<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Services\Chess\ChessReactionRules;
use App\Services\Chess\ChessReactions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ChessReactionController extends Controller
{
    public function __construct(private readonly ChessReactions $reactions) {}

    /** Current reactions visible to the two players. Each side has at most one. */
    public function index(Request $request, string $code): JsonResponse
    {
        return Envelope::make($this->reactions->current($request->user(), $code))
            ->header('Cache-Control', 'no-store, private');
    }

    /** Show a preset reaction for five seconds, during play or within 30 seconds of the finish. */
    public function store(Request $request, string $code): JsonResponse
    {
        $data = $request->validate(ChessReactionRules::store(), ChessReactionRules::messages());
        ChessReactionRules::rejectExtraFields($request->keys());

        return Envelope::make($this->reactions->send($request->user(), $code, $data['reaction']), 201)
            ->header('Cache-Control', 'no-store, private');
    }
}
