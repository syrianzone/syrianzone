<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Arabic;
use App\Services\NewsMap\Reading\Rx;
use App\Services\NewsMap\Reading\Words;

/**
 * The short headline: the channel's own words, without what for, with whom and
 * the rest. Nothing is added or put another way.
 */
final class ShortTitle
{
    private const FITS = 62;

    private const TOO_LONG = 100;

    private const STATES = ['need', 'plan', 'stop', 'warn', 'move', 'open', 'begin'];

    /**
     * @param  list<string>  $places  The names of the story's places; one of them stays in it
     * @param  bool  $long  A governorate's channel writes sentences, SANA writes headlines
     */
    public static function of(string $title, array $places, bool $long): string
    {
        $title = Rx::sub(Rx::ar(Words::of('titles.pictures of')), '', $title);
        $short = self::headline($long ? self::sentence($title, $places) : $title, $places);
        if ($long || mb_strlen($short) <= self::TOO_LONG) {
            return $short;
        }
        $other = self::headline(self::sentence($title, $places), $places);

        return mb_strlen($other) < mb_strlen($short) ? $other : $short;
    }

    /** @param list<string> $places */
    private static function headline(string $title, array $places): string
    {
        $title = Rx::strip($title, ' .،');
        $parts = array_values(array_filter(array_map(fn (string $part): string => Rx::strip($part, ' .،'), Rx::split('\s*(?:\.{2,}|…)\s*', $title)), fn (string $part): bool => $part !== ''));
        if (mb_strlen($title) <= self::FITS && count($parts) < 2) {
            return $title;
        }
        $keep = array_values(array_filter($places, fn (string $name): bool => str_contains($title, $name)));
        $best = implode(' .. ', $parts);
        foreach ($parts as $i => $part) {
            if (count(Rx::words($part)) >= 4 && self::tells($part) && self::isWhole($part) && self::names($part, $keep) && ! Rx::starts(Words::of('titles.reason first'), $part)
                // speaks of something named in the part left out
                && ($i === 0 || ! Rx::has('(?<!\w)\w{3,}(?:ها|هما|هم)(?!\w)', $part))) {
                $best = $part;
                break;
            }
        }

        return self::withoutWhy($best, $keep);
    }

    /** @param list<string> $keep */
    private static function withoutWhy(string $s, array $keep): string
    {
        $why = Words::of('titles.why');
        foreach (["[،,]\\s*(?:و)?(?:{$why})", "\\s(?:{$why})(?!\\w).*"] as $pattern) {
            if (mb_strlen($s) <= self::FITS) {
                break;
            }
            foreach (Rx::all($pattern, $s) as $found) {
                $cut = Rx::strip(substr($s, 0, $found->start), ' ،,');
                // «افتتاح مركز»: such a word still waits for what it is for
                if (count(Rx::words($cut)) >= 5 && self::tells($cut) && self::isWhole($cut) && ! Rx::has(Words::of('titles.waits for more'), $cut) && self::names($cut, $keep)) {
                    $s = $cut;
                    break;
                }
            }
        }

        return $s;
    }

    /**
     * A channel's long sentence without its opening, its helpers and its date.
     *
     * @param  list<string>  $places
     */
    private static function sentence(string $title, array $places): string
    {
        $title = Rx::sub(Rx::ar(Words::of('titles.and')), '', $title);
        $s = mb_strlen($title) > self::FITS ? Rx::strip(Rx::split('(?<=[^\d\W]{2})\. (?=\w)', Rx::strip($title))[0], ' .،') : $title;
        $places = array_values(array_filter($places, fn (string $name): bool => str_contains($s, $name)));
        $helped = Rx::ar(Words::of('titles.helpers'));
        $start = Rx::ar('^').$helped.Rx::ar('[^،؛]*(?:، ?و[^،؛]*)*، ?(?=\w)');
        $hangs = Rx::ar(Words::of('titles.still hangs'));
        $lead = Rx::ar(Words::of('posts.lead'));
        $today = Rx::ar(Words::of('titles.today'));
        // a helper between two commas goes with every name that hangs on it
        $between = Rx::ar(' ?، ?').$helped.Rx::ar('[^،؛]*(?:، ?(?:و|السيد|المهندس|الدكتور)[^،؛]*)*(?:،(?! ?و)|$)');
        $steps = [
            $start, $lead, $hangs, $lead, $hangs, $today, $between, ' '.$helped.Rx::ar('[^،؛.\"«]{3,90}?(?<! علي)(?<! في)(?= (?:مشروعا?|حمله|اعمال|مبادره)(?!\w))'),
            Rx::ar(Words::of('posts.purpose')), Rx::ar(Words::of('titles.by means of')), Rx::ar(Words::of('titles.after a comma')), $between,
        ];
        foreach ($steps as $step) {
            if (mb_strlen($s) <= self::FITS) {
                break;
            }
            if ($step === $between && Rx::starts($start, $s)) {
                continue;
            }
            $cut = Rx::sub('\s+', ' ', Rx::sub($step, $step === $today || $step === $between ? ' ' : '', $s, 1));
            $cut = Rx::strip(Rx::sub('\s+([،.])', '\1', $cut), ' ،,.؛');
            $fits = count(Rx::words($cut)) >= 5 && self::tells($cut) && self::isWhole($cut) && self::names($cut, $places);
            // an hour that leans on «اليوم» keeps it
            $leans = $step === $today && $cut !== $s && Rx::has('الساعة \S+$', Rx::strip(substr($s, 0, Rx::find($today, $s)->start ?? 0)));
            if ($cut !== $s && ($fits || $step === $lead && Rx::starts($hangs, $cut)) && ! $leans) {
                $s = $cut;
            }
        }

        return $s !== $title && Rx::starts($hangs, $s) ? $title : $s;
    }

    /** A name alone is not news. */
    private static function tells(string $s): bool
    {
        $s = Arabic::norm($s);

        return array_any(self::STATES, fn (string $state): bool => Rx::has(Rx::word(Words::of("states.{$state}")), $s));
    }

    private static function isWhole(string $s): bool
    {
        return substr_count($s, '"') % 2 === 0 && substr_count($s, '“') === substr_count($s, '”')
            && substr_count($s, '«') === substr_count($s, '»') && substr_count($s, '(') === substr_count($s, ')');
    }

    /** @param list<string> $names */
    private static function names(string $s, array $names): bool
    {
        return $names === [] || array_any($names, fn (string $name): bool => str_contains($s, $name));
    }
}
