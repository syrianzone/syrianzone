<?php

namespace App\Services\Contributors;

/** Validation rules for the contributors board. */
final class ContributorRules
{
    /**
     * The board's page.
     *
     * @return array<string, mixed>
     */
    public static function index(): array
    {
        return ['page' => ['sometimes', 'integer', 'min:1']];
    }
}
