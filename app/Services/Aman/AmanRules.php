<?php

namespace App\Services\Aman;

use Illuminate\Validation\Rule;

/**
 * Validation rules for the Aman digital safety hub: one interaction outcome
 * for a reel or simulator item, and the score of a finished simulator run.
 */
final class AmanRules
{
    /**
     * An outcome for one Aman reel or simulator scenario.
     *
     * @return array<string, mixed>
     */
    public static function answer(): array
    {
        return [
            'item_id' => ['required', 'string', Rule::in(AmanStats::itemIds())],
            'outcome' => ['required', 'string', Rule::in(['safe', 'trapped'])],
        ];
    }

    /**
     * The score of a finished simulator run, at most one point per scenario.
     *
     * @return array<string, mixed>
     */
    public static function result(): array
    {
        return [
            'score' => ['required', 'integer', 'min:0', 'max:'.AmanStats::ROUND_SIZE],
        ];
    }
}
