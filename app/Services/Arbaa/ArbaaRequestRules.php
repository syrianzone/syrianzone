<?php

namespace App\Services\Arbaa;

use App\Models\ArbaaGame;
use App\Support\Arbaa\ArbaaRules;
use Illuminate\Validation\Rule;

/**
 * Validation rules for the online «الأربعة تربح» endpoints. The game rules
 * themselves are App\Support\Arbaa\ArbaaRules.
 */
final class ArbaaRequestRules
{
    /** A handle: 3-20 Arabic or Latin letters, digits and underscores. */
    public const HANDLE_PATTERN = '/^[\p{Arabic}A-Za-z0-9_]+$/u';

    /**
     * @return array<string, mixed>
     */
    public static function handle(): array
    {
        return [
            'handle' => ['required', 'string', 'min:3', 'max:20', 'regex:'.self::HANDLE_PATTERN],
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function handleMessages(): array
    {
        return [
            'handle.required' => 'اكتب لقباً.',
            'handle.min' => 'اللقب من 3 أحرف على الأقل.',
            'handle.max' => 'اللقب من 20 حرفاً على الأكثر.',
            'handle.regex' => 'يتكوّن اللقب من حروف عربية أو لاتينية وأرقام وشرطة سفلية (_) فقط.',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function create(): array
    {
        return [
            'pace' => ['required', 'string', Rule::in(array_keys(ArbaaGame::PACES))],
        ];
    }

    /**
     * A move: the column (0-6) and the number of moves the client saw (0-41).
     *
     * @return array<string, mixed>
     */
    public static function move(): array
    {
        return [
            'column' => ['required', 'integer', 'min:0', 'max:'.(ArbaaRules::COLS - 1)],
            'ply' => ['required', 'integer', 'min:0', 'max:'.(ArbaaRules::CELLS - 1)],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function leaderboard(): array
    {
        return [
            'page' => ['sometimes', 'integer', 'min:1', 'max:10000'],
        ];
    }
}
