<?php

namespace App\Services\Ministries;

/**
 * Validation for reading the ministries directory.
 */
final class MinistryRules
{
    /**
     * Filtering the public HTTP list: only what that endpoint reads.
     *
     * @return array<string, mixed>
     */
    public static function publicIndex(): array
    {
        return [
            'kind' => 'sometimes|nullable|string|max:64',
            'status' => 'sometimes|nullable|string|max:64',
            'q' => 'sometimes|nullable|string|max:120',
        ];
    }

    /**
     * One ministry's detail by its slug, or the index narrowed by kind,
     * status and a search text.
     *
     * @return array<string, mixed>
     */
    public static function search(): array
    {
        return [
            'slug' => 'sometimes|nullable|string|max:120',
            'kind' => 'sometimes|nullable|in:ministry,sovereign',
            'status' => 'sometimes|nullable|string|max:64',
            'q' => 'sometimes|nullable|string|max:120',
        ];
    }
}
