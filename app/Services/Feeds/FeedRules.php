<?php

namespace App\Services\Feeds;

/**
 * Validation rules for a news feed request: one of the known sources.
 */
final class FeedRules
{
    /**
     * @return array<string, mixed>
     */
    public static function show(): array
    {
        return [
            'source' => 'required|string|in:'.implode(',', array_keys(FeedService::SOURCES)),
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function showMessages(): array
    {
        return [
            'source.required' => 'المصدر مطلوب',
            'source.in' => 'مصدر غير معروف',
        ];
    }
}
