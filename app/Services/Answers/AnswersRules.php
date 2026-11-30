<?php

namespace App\Services\Answers;

/**
 * Validation rules for the newest-questions list proxied from the Apache
 * Answer instance.
 */
final class AnswersRules
{
    public const MAX_LIMIT = 20;

    /**
     * @return array<string, mixed>
     */
    public static function index(): array
    {
        return [
            'limit' => 'sometimes|integer|min:1|max:'.self::MAX_LIMIT,
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function indexMessages(): array
    {
        return [
            'limit.integer' => 'الحد يجب أن يكون رقماً',
            'limit.min' => 'الحد أصغر من المسموح',
            'limit.max' => 'الحد أكبر من المسموح',
        ];
    }
}
