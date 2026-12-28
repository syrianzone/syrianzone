<?php

namespace App\Services\NewsMap;

final class NewsMapRules
{
    /**
     * Query of GET /api/v1/news-stories.
     *
     * @return array<string, list<string>>
     */
    public static function publicIndex(): array
    {
        return [
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ];
    }

    /**
     * Query of /admin/news-map.
     *
     * @return array<string, list<string>>
     */
    public static function adminIndex(): array
    {
        return ['q' => ['nullable', 'string', 'max:200'], 'hidden' => ['nullable', 'boolean'], 'page' => ['nullable', 'integer', 'min:1']];
    }

    /**
     * Body of PUT /api/v1/admin/news-stories/{story}.
     *
     * @return array<string, list<string>>
     */
    public static function hide(): array
    {
        return ['hidden' => ['required', 'boolean']];
    }
}
