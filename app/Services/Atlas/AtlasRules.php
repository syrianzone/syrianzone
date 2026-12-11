<?php

namespace App\Services\Atlas;

use App\Models\Atlas\AtlasUnit;

/**
 * Validation for the atlas's public API (`/api/v1/atlas`).
 */
final class AtlasRules
{
    /** A unit id: `gov:aleppo`, `dist:aleppo/dayr-hafir`, `dist:damascus`. */
    public const UNIT_PATTERN = '(gov|dist):[a-z0-9-]+(\/[a-z0-9-]+)?';

    /** @return array<string, list<string>> */
    public static function publicIndex(): array
    {
        return [
            'level' => ['nullable', 'string', 'in:'.AtlasUnit::LEVEL_GOVERNORATE.','.AtlasUnit::LEVEL_DISTRICT],
        ];
    }

    /** @return array<string, list<string>> */
    public static function environment(): array
    {
        return [
            'unit' => ['nullable', 'string', 'max:80', 'regex:/^'.self::UNIT_PATTERN.'$/'],
        ];
    }
}
