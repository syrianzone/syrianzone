<?php

namespace App\Services\Events;

use App\Support\Facts;

/**
 * Validation rules for the events list. The governorate key is validated
 * against the shared governorate table rather than passed through, so the
 * endpoint cannot become an open GraphQL proxy and the cache stays bounded.
 */
final class EventsRules
{
    // the all-syria option: no province filter upstream
    public const ALL = 'all';

    // `today` is the "happening now" list the widgets show; `upcoming` is the next
    // event the homepage spotlight shows. Both are answered from the same query.
    public const SCOPES = ['today', 'upcoming'];

    /**
     * @return array<string, mixed>
     */
    public static function today(): array
    {
        $keys = array_merge(array_keys(self::provinces()), [self::ALL]);

        return [
            'governorate' => 'required|string|in:'.implode(',', $keys),
            'scope' => 'sometimes|in:'.implode(',', self::SCOPES),
        ];
    }

    /**
     * @return array<string, string>
     */
    public static function todayMessages(): array
    {
        return [
            'governorate.required' => 'المحافظة مطلوبة',
            'governorate.in' => 'محافظة غير معروفة',
            'scope.in' => 'نطاق غير معروف',
        ];
    }

    /**
     * Governorate id => the F3alia province enum upstream uses.
     *
     * @return array<string, string>
     */
    public static function provinces(): array
    {
        $out = [];
        foreach (Facts::governorates() as $row) {
            $out[$row['id']] = $row['f3alia_province'];
        }

        return $out;
    }
}
