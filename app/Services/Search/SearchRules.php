<?php

namespace App\Services\Search;

/**
 * What the cross-module search accepts.
 */
final class SearchRules
{
    /**
     * The global search query. Bounded so a request cannot carry kilobytes of
     * pattern; the search itself reads the first 80 characters, and answers
     * nothing below two.
     *
     * @return array<string, string>
     */
    public static function globalSearch(): array
    {
        return ['q' => 'nullable|string|max:255'];
    }
}
