<?php

namespace App\Services\Prayer;

use App\Support\Facts;

/**
 * Validation rules for today's prayer times: a governorate from the shared
 * table, or custom coordinates, and an AlAdhan calculation method.
 */
final class PrayerRules
{
    /**
     * @return array<string, mixed>
     */
    public static function show(): array
    {
        return [
            'governorate' => 'nullable|string|in:'.implode(',', array_column(Facts::governorates(), 'id')),
            'latitude' => 'nullable|numeric|between:-90,90',
            'longitude' => 'nullable|numeric|between:-180,180',
            'method' => 'nullable|integer|in:'.implode(',', Facts::prayerMethodIds()),
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function showMessages(): array
    {
        return [
            'governorate.in' => 'محافظة غير معروفة',
            'method.in' => 'طريقة حساب غير معروفة',
        ];
    }
}
