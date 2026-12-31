<?php

namespace App\Services\Universities;

use App\Models\University;
use App\Support\Facts;
use Illuminate\Validation\Rule;

/**
 * Validation rules for the public Syrian Universities API (`/api/v1/universities`).
 */
final class UniversityRules
{
    /**
     * @return array<string, mixed>
     */
    public static function publicIndex(): array
    {
        $governorateIds = array_column(Facts::governorates(), 'id');

        return [
            'sector' => ['sometimes', 'nullable', 'string', Rule::in(University::SECTORS)],
            'governorate' => ['sometimes', 'nullable', 'string', Rule::in($governorateIds)],
            'fee_tier' => ['sometimes', 'nullable', 'string', Rule::in(University::FEE_TIERS)],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
        ];
    }
}
