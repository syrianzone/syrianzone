<?php

namespace App\Services\FakeNews;

use Illuminate\Validation\Rule;

/**
 * Validation rules for the fake news game: one answer to a claim, and the
 * score of a finished round.
 */
final class FakeNewsRules
{
    /**
     * An answer to one of the game's claims.
     *
     * @return array<string, mixed>
     */
    public static function answer(): array
    {
        $claimIds = FakeNewsStats::claimIds();

        return [
            'claim_id' => ['required', 'string', Rule::in($claimIds)],
            'answer' => ['required', 'boolean'],
        ];
    }

    /**
     * The score of a finished round, at most one point per claim in the round.
     *
     * @return array<string, mixed>
     */
    public static function result(): array
    {
        $maxScore = FakeNewsStats::ROUND_SIZE;

        return [
            'score' => ['required', 'integer', 'min:0', "max:{$maxScore}"],
        ];
    }
}
