<?php

namespace App\Services\Martyrs;

use App\Support\Facts;
use Illuminate\Validation\Rule;

/** Validation rules for the memorial entries that come from visitors. */
final class MartyrRules
{
    /**
     * The facts a visitor states about a person, prefixed for the suggestion's
     * `payload.*` or bare for an editor.
     *
     * @return array<string, list<mixed>>
     */
    public static function facts(string $prefix = ''): array
    {
        return [
            $prefix.'role' => ['nullable', 'string', 'max:200'],
            $prefix.'governorate' => ['nullable', 'string', Rule::in(array_column(Facts::governorates(), 'id'))],
            $prefix.'died_on' => ['nullable', 'string', 'max:60'],
            $prefix.'bio' => ['nullable', 'string', 'max:600'],
        ];
    }

    /**
     * An editor correcting an entry, or hiding and showing it.
     *
     * @return array<string, list<mixed>>
     */
    public static function update(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'min:2', 'max:200'],
            ...self::facts(),
            'source_url' => ['nullable', 'url:http,https', 'max:2048'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }
}
