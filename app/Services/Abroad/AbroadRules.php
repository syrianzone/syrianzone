<?php

namespace App\Services\Abroad;

use App\Support\Facts;
use Illuminate\Validation\Rule;

/**
 * Validation for the Syrians-abroad directory. The allowed kinds, topics and
 * languages are the keys of resources/data/abroad-vocabulary.json.
 */
final class AbroadRules
{
    /** @return list<string> */
    public static function kinds(): array
    {
        return self::keys('kinds');
    }

    /** @return list<string> */
    public static function topics(): array
    {
        return self::keys('topics');
    }

    /** @return list<string> */
    public static function languages(): array
    {
        return self::keys('languages');
    }

    /** @return list<string> */
    public static function channels(): array
    {
        return array_values(array_map('strval', Facts::json('abroad-vocabulary')['channels'] ?? []));
    }

    /** @return list<string> */
    public static function verifiedVia(): array
    {
        return self::keys('verified_via');
    }

    /**
     * Query of GET /api/v1/abroad/resources.
     *
     * @return array<string, list<mixed>>
     */
    public static function publicResourceIndex(): array
    {
        return [
            'country' => ['nullable', 'string', 'max:64', 'regex:/^[a-z0-9-]+$/'],
            'kind' => ['nullable', 'string', Rule::in(self::kinds())],
            'topic' => ['nullable', 'string', Rule::in(self::topics())],
            'language' => ['nullable', 'string', Rule::in(self::languages())],
            'q' => ['nullable', 'string', 'max:100'],
        ];
    }

    /** @return list<string> */
    private static function keys(string $list): array
    {
        return array_values(array_map(
            fn (array $item): string => (string) $item['key'],
            Facts::json('abroad-vocabulary')[$list] ?? [],
        ));
    }
}
