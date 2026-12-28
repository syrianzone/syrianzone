<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Arabic;
use App\Services\NewsMap\Reading\Towns;
use App\Services\NewsMap\Reading\Words;

/** The words of a headline that say which news it is, as roots. */
final class Bag
{
    /** @var array<string, true>|null */
    private static ?array $governorates = null;

    /**
     * @param  list<string>  $places  Names of its places, which say where and not what
     * @return array<string, true>
     */
    public static function of(string $title, array $places = []): array
    {
        self::$governorates ??= self::roots(Towns::GOVERNORATES);
        $said = array_filter(Arabic::words($title), fn (string $word): bool => mb_strlen($word) > 2 && ! in_array($word, Words::list('empty words')['join'], true));

        return array_diff_key(array_fill_keys(array_map(Arabic::stem(...), $said), true), self::$governorates, self::roots($places));
    }

    /**
     * How much of the shorter one the other shares, from 0 to 1.
     *
     * @param  array<string, true>  $a
     * @param  array<string, true>  $b
     */
    public static function shared(array $a, array $b): float
    {
        return count(array_intersect_key($a, $b)) / max(1, min(count($a), count($b)));
    }

    /**
     * @param  array<string>  $names
     * @return array<string, true>
     */
    private static function roots(array $names): array
    {
        return array_fill_keys(array_map(Arabic::stem(...), Arabic::words(implode(' ', $names))), true);
    }
}
