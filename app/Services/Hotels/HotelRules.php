<?php

namespace App\Services\Hotels;

/**
 * The validation rules of the public hotels API.
 */
final class HotelRules
{
    /**
     * The list filters (/hotels).
     *
     * @return array<string, string>
     */
    public static function filters(): array
    {
        return [
            'city' => 'sometimes|string|max:100',
            'q' => 'sometimes|string|max:100',
            'min_stars' => 'sometimes|integer|min:1|max:5',
            'max_price' => 'sometimes|numeric|min:0',
            'page' => 'sometimes|integer|min:1',
        ];
    }
}
