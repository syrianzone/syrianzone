<?php

namespace App\Services\NewsMap\Reading;

use App\Support\Facts;

/** The word lists of the reader, by name: resources/data/news-map-words.json. */
final class Words
{
    /** @var array<string, string> */
    private static array $joined = [];

    /** The words of a list as one pattern: any of them. */
    public static function of(string $name): string
    {
        return self::$joined[$name] ??= implode('|', (array) Facts::json('news-map-words')['patterns'][$name]);
    }

    /** @return array<mixed> */
    public static function list(string $name): array
    {
        return Facts::json('news-map-words')['lists'][$name];
    }
}
