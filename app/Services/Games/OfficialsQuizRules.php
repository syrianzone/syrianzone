<?php

namespace App\Services\Games;

use Illuminate\Validation\Rule;

/**
 * Validation rules for the «وجوه الدولة» (/games/officials) anonymous stats API.
 */
final class OfficialsQuizRules
{
    /**
     * One answered question in a given mode and round.
     *
     * @return array<string, mixed>
     */
    public static function answer(): array
    {
        return [
            'mode' => ['required', 'string', Rule::in(OfficialsQuizStats::MODES)],
            'round' => ['required', 'string', Rule::in(OfficialsQuizStats::ROUNDS)],
            'official_id' => ['required', 'string', 'max:160', Rule::exists('govt_officials', 'slug')],
            'correct' => ['required', 'boolean'],
        ];
    }

    /**
     * One finished run in a given mode.
     *
     * @return array<string, mixed>
     */
    public static function result(): array
    {
        return [
            'mode' => ['required', 'string', Rule::in(OfficialsQuizStats::MODES)],
            'correct' => ['required', 'integer', 'min:0', 'max:50', 'lte:total'],
            'total' => ['required', 'integer', 'min:1', 'max:50'],
        ];
    }
}
