<?php

namespace App\Services\Governorates;

/**
 * Validation for reading the governorates hub.
 */
final class GovernorateRules
{
    /**
     * The whole hub, or one governorate's detail by its id.
     *
     * @return array<string, mixed>
     */
    public static function lookup(): array
    {
        return ['id' => 'sometimes|nullable|string|max:64'];
    }
}
