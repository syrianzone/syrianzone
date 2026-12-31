<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Arabic;
use App\Services\NewsMap\Reading\Rx;
use App\Services\NewsMap\Reading\Towns;
use App\Services\NewsMap\Reading\Words;

/**
 * What happened next: the earlier story about the same school, street, bakery
 * or crossing. Only a name in the headline links two stories.
 *
 * @phpstan-import-type Story from StoryBook
 *
 * @phpstan-type Subject array{0: string, 1: list<string>}
 */
final class Chain
{
    /** Their many stories are not one story: only a closing and its return are. */
    private const WHOLE = ['air', 'cross'];

    /** They end a name, and are themselves too wide to follow; a hospital is followed ward by ward. */
    private const TOO_WIDE = ['other', 'hosp'];

    /** Work begins and ends; two openings far apart are two events. */
    private const ONCE = ['museum', 'market', 'mosque', 'church', 'field', 'plant'];

    /** News of a road is about a road; a market or a mosque in it says where. */
    private const WAYS = ['st', 'rd', 'br', 'sq'];

    /** Days within which a return belongs to that closing. */
    private const AGAIN = 200;

    private const CYCLE = 'حلقه';

    /** @var array{kinds: array<string, string>, ends: list<string>, sorts: list<string>, beside: list<string>, order: list<string>} */
    private array $lists;

    public function __construct(private readonly Towns $towns)
    {
        $this->lists = Words::list('subjects');
    }

    /**
     * The link of the story this one goes on from.
     *
     * @param  Story  $story
     * @param  iterable<Story>  $earlier  Older stories, the newest first
     */
    public function before(array $story, iterable $earlier): ?string
    {
        $subject = $this->subject($story);
        if ($subject === null) {
            return null;
        }
        foreach ($earlier as $old) {
            if ($old['thing'] === $story['thing'] && self::inOnePlace($old, $story) && ($other = $this->subject($old)) && $this->goesOn($old, $story, $other, $subject)) {
                return $old['link'];
            }
        }

        return null;
    }

    /** @return Subject|null What a headline is about: the kind of place and its own name */
    public function named(string $title, string $thing): ?array
    {
        $words = $this->plain($title);
        foreach ($words as $i => $word) {
            $kind = $this->kind($word);
            if (! $kind || in_array($kind, self::TOO_WIDE, true) || $kind === 'ward' && $thing !== 'health' || $thing === 'road' && ! in_array($kind, self::WAYS, true)
                || $i && in_array($words[$i - 1], $this->lists['beside'], true) && ! in_array($kind, self::WHOLE, true) || in_array('بين', array_slice($words, max(0, $i - 3), min(3, $i)), true)) {
                continue;
            }
            $name = $this->nameAfter(array_slice($words, $i + 1), $kind);
            if ($kind === 'ward') {   // which ward, of which hospital
                $hospital = array_find_key($words, fn (string $other): bool => $this->kind($other) === 'hosp');
                $name = [...$name, '|', ...($hospital === null ? [] : $this->nameAfter(array_slice($words, $hospital + 1), ''))];
            }
            if ($kind === 'school' && $name !== []) {
                $name = [...$name, ...$this->cycles($words)];
            }
            if ($name !== [] && $name[0] !== '|') {
                return [$kind, $name];
            }
        }

        return null;
    }

    /**
     * The same name, even when one headline says more of it.
     *
     * @param  Subject  $a
     * @param  Subject  $b
     * @param  list<string>  $places  Roots of the places' names: they say where, not which
     */
    public static function isAlike(array $a, array $b, array $places): bool
    {
        $digits = fn (array $name): array => array_values(array_unique(array_filter($name, fn (string $word): bool => Rx::has('^\d+\z', $word))));
        if ($a[0] !== $b[0] || ! self::equal($digits($a[1]), $digits($b[1]))) {
            return false;
        }
        [$x, $y] = [self::own($a[1], $places), self::own($b[1], $places)];
        [$c, $d] = array_map(fn (array $name): array => array_values(array_filter($name, self::isCycle(...))), [$a[1], $b[1]]);
        // «المدرسة الخامسة»: the first cycle's or the second's?
        if (! self::equal($c, $d) && ($c && $d || array_diff($x, Words::list('subjects')['order']) === [])) {
            return false;
        }
        if ($a[0] === 'ward') {
            return $x === $y || $a[1] === $b[1];
        }
        if ($a[0] === 'rd') {
            [$x, $y] = [array_values(array_unique($x)), array_values(array_unique($y))];
            [$short, $long] = count($x) <= count($y) ? [$x, $y] : [$y, $x];

            // «طريق حلب» in Aleppo can be any road
            return self::equal($short, $long) && array_diff($short, $places) !== [] || count($short) > 1 && array_diff($short, $long) === [];
        }
        $size = min(count($x), count($y), $a[0] === 'school' ? 9 : 2);

        return array_slice($x, 0, $size) === array_slice($y, 0, $size);
    }

    /**
     * @param  list<array{name: string}>  $places
     * @return list<string>
     */
    public static function rootsOf(array $places): array
    {
        $roots = [];
        foreach ($places as $place) {
            $words = array_map(Arabic::stem(...), Arabic::words($place['name']));
            $roots = [...$roots, ...$words, implode('_', $words)];
        }

        return $roots;
    }

    /** @param Story $story @return Subject|null */
    private function subject(array $story): ?array
    {
        return in_array($story['reach'], ['country', 'abroad'], true) ? null : $this->named($story['title'], $story['thing']);
    }

    /**
     * @param  Story  $old
     * @param  Story  $new
     */
    private static function inOnePlace(array $old, array $new): bool
    {
        $keys = fn (array $story): array => array_map(fn (array $place): string => $place['name'].'|'.($place['governorate'] ?? ''), $story['places']);

        return array_intersect($keys($old), $keys($new)) !== [];
    }

    /**
     * @param  Story  $old
     * @param  Story  $new
     * @param  Subject  $a
     * @param  Subject  $b
     */
    private function goesOn(array $old, array $new, array $a, array $b): bool
    {
        if (! self::isAlike($a, $b, self::rootsOf([...$old['places'], ...$new['places']]))
            || in_array($new['state'], ['needed', 'warning', 'announced'], true) && $this->sharedWords($old, $new) < 3) {
            return false;
        }
        $days = StoryBook::days($old['told_at'], $new['told_at']);
        if (in_array($a[0], self::WHOLE, true)) {   // the whole crossing or airport closed, and works again
            return $old['state'] === 'stopped' && in_array($new['state'], ['open', 'started'], true) && $days <= self::AGAIN
                && Rx::has(Words::of('chains.closed'), Arabic::norm($old['title'])) && Rx::has(Words::of('chains.back'), Arabic::norm($new['title']));
        }

        return ! (in_array($a[0], self::ONCE, true) && $old['state'] === 'open' && $days > 10);
    }

    /**
     * @param  Story  $old
     * @param  Story  $new
     */
    private function sharedWords(array $old, array $new): int
    {
        $names = array_column([...$old['places'], ...$new['places']], 'name');
        $bag = fn (array $story): array => array_merge(...array_map(fn (array $step): array => Bag::of($step['title'], $names), StoryBook::steps($story)));
        $kinds = array_fill_keys(array_map(Arabic::stem(...), array_keys($this->lists['kinds'])), true);

        return count(array_diff_key(array_intersect_key($bag($old), $bag($new)), $kinds));
    }

    private function kind(string $word): ?string
    {
        foreach (['وال', 'بال', 'لل', 'ال', 'و', 'ب', 'ل', ''] as $before) {
            if (str_starts_with($word, $before) && isset($this->lists['kinds'][substr($word, strlen($before))])) {
                return $this->lists['kinds'][substr($word, strlen($before))];
            }
        }

        return null;
    }

    /** @return list<string> The headline's words, with «في» for a town whose name begins like a thing: «جسر الشغور» */
    private function plain(string $title): array
    {
        $words = Arabic::words($title);
        $plain = [];
        for ($i = 0; $i < count($words); $i++) {
            $town = $this->kind($words[$i]) && $this->towns->knows(implode(' ', array_slice($words, $i, 2)));
            $plain[] = $town ? 'في' : $words[$i];
            $i += $town ? 1 : 0;
        }

        return $plain;
    }

    /**
     * The one to three words after a thing that are its name.
     *
     * @param  list<string>  $words
     * @return list<string>
     */
    private function nameAfter(array $words, string $kind): array
    {
        $words = array_slice($words, 0, 8);
        $name = [];
        for ($i = 0; $i < count($words); $i++) {
            // a town of two words is one end of the road
            $two = $kind === 'rd' && $this->towns->knows(implode(' ', [Rx::sub('^و(?=ال)', '', $words[$i]), ...array_slice($words, $i + 1, 1)]));
            $word = $words[$i] === 'الكليه' ? 'الكلي' : $words[$i];
            $root = $two ? implode('_', array_map(Arabic::stem(...), array_slice($words, $i, 2))) : Arabic::stem($word);
            $i += $two ? 1 : 0;
            if (in_array($word, $this->lists['sorts'], true) || $kind === 'rd' && $word === 'بين') {
                continue;
            }
            if (in_array($word, $this->lists['ends'], true) || $this->kind($word) || count($name) === 3) {
                break;
            }
            $name[] = $root;
        }

        return $name;
    }

    /**
     * «الحلقة الأولى» and «الحلقة الثانية» of a school are two schools.
     *
     * @param  list<string>  $words
     * @return list<string>
     */
    private function cycles(array $words): array
    {
        $cycles = [];
        foreach (array_slice($words, 0, -1) as $i => $word) {
            if ($word === self::CYCLE || $word === 'ال'.self::CYCLE) {
                $cycles[] = self::CYCLE.(Arabic::stem($words[$i + 1]) === 'اولي' ? '1' : '2');
            }
        }

        return $cycles;
    }

    private static function isCycle(string $word): bool
    {
        return str_starts_with($word, self::CYCLE);
    }

    /**
     * @param  list<string>  $name
     * @param  list<string>  $places
     * @return list<string>
     */
    private static function own(array $name, array $places): array
    {
        $words = array_values(array_filter($name, fn (string $word): bool => ! self::isCycle($word)));

        return array_values(array_diff($words, $places)) ?: $words;
    }

    /**
     * @param  list<string>  $a
     * @param  list<string>  $b
     */
    private static function equal(array $a, array $b): bool
    {
        return array_diff($a, $b) === [] && array_diff($b, $a) === [];
    }
}
