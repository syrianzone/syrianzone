<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Rx;
use App\Services\NewsMap\Reading\Words;

/** Whose flight it is and where it lands, so that two first flights do not become one story. */
final class Flights
{
    private const PORTS = ['damascus' => 'دمشق', 'aleppo' => 'حلب', 'deir' => 'دير (?:ال)?زور'];

    /** @return list<string> */
    public static function airlines(string $text): array
    {
        return array_keys(array_filter(Words::list('airlines'), fn (string $name): bool => Rx::has(Rx::ar($name), $text)));
    }

    public static function isAid(string $text): bool
    {
        return Rx::has(Rx::ar('برنامج (?:ال)?اغذيه|اغاث|مساعدات|شحن'), $text);
    }

    /** Two flights that land in different Syrian cities are two pieces of news. */
    public static function landApart(string $a, string $b): bool
    {
        return self::apart(self::ports($a), self::ports($b));
    }

    /** Different airlines, different Syrian airports, or an aid flight beside a passenger one. */
    public static function areTwo(string $a, string $b): bool
    {
        return self::apart(self::airlines($a), self::airlines($b)) || self::landApart($a, $b) || self::isAid($a) !== self::isAid($b);
    }

    /**
     * Both name something, and nothing in common.
     *
     * @param  list<string>  $a
     * @param  list<string>  $b
     */
    public static function apart(array $a, array $b): bool
    {
        return $a !== [] && $b !== [] && array_intersect($a, $b) === [];
    }

    /** @return list<string> */
    private static function ports(string $text): array
    {
        return array_keys(array_filter(self::PORTS, fn (string $city): bool => Rx::has(Rx::ar("مطار (?:ال)?(?:مدينه )?{$city}|(?:الي|من|في) (?:مدينه )?{$city}"), $text)));
    }
}
