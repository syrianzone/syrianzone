<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Arabic;
use App\Services\NewsMap\Reading\Found;
use App\Services\NewsMap\Reading\Rx;
use App\Services\NewsMap\Reading\Words;

/**
 * The same news told by two channels in other words. Two stories are one only
 * when the place, the days and the words agree.
 *
 * @phpstan-import-type Story from StoryBook
 */
final class Twins
{
    public const DAYS = 3;

    private const FAMILIES = [
        'water river sewage', 'road bus', 'gate port cross', 'school uni', 'trees farm garden', 'home rubble mine', 'light', 'phone', 'health', 'bread fuel market work', 'office consul', 'weather',
    ];

    /** One began and the other ended it: two pieces of news. */
    private const OPPOSITE = [
        ['stopped', 'started'], ['warning', 'started'], ['stopped', 'open'], ['warning', 'open'], ['needed', 'open'],
    ];

    private const SCALE = ['الف' => 1e3, 'الاف' => 1e3, 'مليون' => 1e6, 'مليار' => 1e9];

    public function __construct(private readonly Chain $chain) {}

    /**
     * @param  Story  $a
     * @param  Story  $b
     */
    public function areOne(array $a, array $b): bool
    {
        return $this->areTwins($a, $b) || self::areOneLaunch($a, $b);
    }

    /** Words somebody said about the country are not a change in it. */
    public static function isSpeech(string $title): bool
    {
        $said = '\s+(?:\S+\s+){0,3}?'.Words::of('speeches.who').'(?!\w)';

        return Rx::has('^["“«]?[^"“”«»]{12,}(?<=\S)["”»]'.$said.'|(?<!\w)في كلم(?:ته|تها|ة له|ة لها) (?:خلال|أمام|في)|^(?:[^"“”«»]*\W)?أبرز ما جاء في|^\W*تصريح(?: رسمي)? ?(?:ل|بشأن|وزير|معاون|مدير|من)', $title);
    }

    /**
     * The later story tells the news; the posts of both are its steps.
     *
     * @param  Story  $a
     * @param  Story  $b
     * @return Story
     */
    public static function merge(array $a, array $b): array
    {
        [$later, $earlier] = $a['told_at'] >= $b['told_at'] ? [$a, $b] : [$b, $a];
        $steps = array_values(array_column([...StoryBook::steps($earlier), ...StoryBook::steps($later)], null, 'link'));
        usort($steps, fn (array $x, array $y): int => $x['told_at'] <=> $y['told_at'] ?: ($x['link'] === $later['link']) <=> ($y['link'] === $later['link']));
        $story = [...$later, 'steps' => $steps];
        if ($earlier['reach'] === 'town' && in_array($later['reach'], ['governorate', 'city'], true)) {
            $story = [...$story, 'reach' => 'town', 'places' => $earlier['places']];
        }
        if ($earlier['state'] === 'open' && $later['state'] === 'started') {
            $story['state'] = 'open';
            $story['steps'][count($steps) - 1]['state'] = 'open';
        }
        foreach (['number', 'follows', 'total', 'abroad', 'road', 'ends', 'audience', 'detour'] as $key) {
            $story[$key] = $story[$key] ?: $earlier[$key];
        }

        return $story;
    }

    /**
     * @param  Story  $a
     * @param  Story  $b
     */
    private function areTwins(array $a, array $b): bool
    {
        $days = abs(strtotime($a['told_at']) - strtotime($b['told_at'])) / 86400;
        $states = [$a['state'], $b['state']];
        if ($days > (in_array('weather', [$a['thing'], $b['thing']], true) ? .75 : self::DAYS) || in_array($states, self::OPPOSITE, true) || in_array(array_reverse($states), self::OPPOSITE, true)
            || $a['detour'] || $b['detour'] || $a['road'] && $b['road']) {
            return false;
        }
        $at = self::together($a, $b);
        if ($at === null) {
            return false;
        }
        $names = implode(' ', array_column([...$a['places'], ...$b['places']], 'name'));
        [$x, $y] = [self::words($a['title'], $names), self::words($b['title'], $names)];
        $same = count(array_intersect_key($x, $y));
        $share = Bag::shared($x, $y);
        $kin = self::family($a['thing']) === self::family($b['thing']);
        [$m, $n] = [self::numbers($a['title']), self::numbers($b['title'])];
        $number = array_intersect($m, $n) !== [];
        if ($number && $same >= 2) {
            return true;
        }
        if ($m && $n && ! $number && $share < .8) {
            return false;   // two different amounts are two pieces of news
        }
        if ($kin && $a['state'] === $b['state'] && $this->nameOneThing($a, $b)) {
            return true;
        }
        if ($a['reach'] === 'country') {   // ministries repeat the same words for every notice
            return $share >= .9 && $same >= 5 && $days <= 2;
        }

        return $share >= .75 && $same >= ($kin ? 3 : 4) || $kin && $at === 'same' && $a['reach'] === 'town' && $share >= .6 && $same >= 3 && $days <= 2;
    }

    /**
     * Two channels, the same day, the same governorate, and both tell that
     * something was launched or opened there.
     *
     * @param  Story  $a
     * @param  Story  $b
     */
    private static function areOneLaunch(array $a, array $b): bool
    {
        $launch = Words::of('twins.launch');
        [$m, $n] = [self::numbers($a['title']), self::numbers($b['title'])];
        $governorates = fn (array $story): array => array_column($story['places'], 'governorate');

        return abs(strtotime($a['told_at']) - strtotime($b['told_at'])) <= 12 * 3600 && StoryBook::channel($a['link']) !== StoryBook::channel($b['link'])
            && $a['thing'] === $b['thing'] && $a['state'] === $b['state'] && $a['reach'] === 'governorate' && $b['reach'] === 'governorate'
            && count($a['places']) === 1 && $governorates($a) === $governorates($b)
            && Rx::has($launch, Arabic::letters($a['title'])) && Rx::has($launch, Arabic::letters($b['title'])) && ! ($m && $n && array_intersect($m, $n) === []);
    }

    private static function family(string $thing): ?int
    {
        return array_find_key(self::FAMILIES, fn (string $things): bool => in_array($thing, explode(' ', $things), true));
    }

    /**
     * 'same': one place; 'inside': a town in the governorate the other names;
     * null: apart.
     *
     * @param  Story  $a
     * @param  Story  $b
     */
    private static function together(array $a, array $b): ?string
    {
        $far = ['country', 'abroad'];
        if (in_array($a['reach'], $far, true) || in_array($b['reach'], $far, true)) {
            return $a['reach'] === $b['reach'] && ($a['reach'] === 'country' || $a['places'][0]['name'] === $b['places'][0]['name']) ? 'same' : null;
        }
        [$x, $y] = array_map(fn (array $story): array => array_values(array_unique(array_column($story['places'], 'governorate'))), [$a, $b]);
        if (array_intersect($x, $y) === []) {
            return null;
        }
        if ($a['reach'] === 'town' && $b['reach'] === 'town') {
            return array_any($a['places'], fn (array $p): bool => array_any($b['places'], fn (array $q): bool => self::stem(Arabic::letters($p['name'])) === self::stem(Arabic::letters($q['name'])) || self::km($p['at'], $q['at']) < .8)) ? 'same' : null;
        }
        if ($a['reach'] !== 'town' && $b['reach'] !== 'town') {
            return array_diff($x, $y) === [] && array_diff($y, $x) === [] ? 'same' : 'inside';
        }
        [$town, $wide] = $a['reach'] === 'town' ? [$a, $b] : [$b, $a];
        $said = Arabic::letters($wide['title']);   // the wider post must name the town itself

        return array_any($town['places'], fn (array $place): bool => str_contains($said, Arabic::letters($place['name'])) || mb_strlen($place['name']) > 4 && str_contains($said, self::stem(Arabic::letters($place['name'])))) ? 'inside' : null;
    }

    /**
     * Both headlines name the same school, street, bakery or dam.
     *
     * @param  Story  $a
     * @param  Story  $b
     */
    private function nameOneThing(array $a, array $b): bool
    {
        if (in_array($a['reach'], ['country', 'abroad'], true) || array_intersect([$a['thing'], $b['thing']], ['gate', 'port']) !== []) {
            return false;   // one airport has many first flights
        }
        $first = fn (array $story): string => self::stem(Arabic::letters($story['places'][0]['name']));
        if ($a['thing'] === 'cross' && $a['state'] === 'open' && $a['reach'] === 'town' && $b['reach'] === 'town' && $first($a) === $first($b)) {
            return true;
        }
        $x = $this->chain->named($a['title'], $a['thing']) ?? self::dam($a['title']);
        $y = $this->chain->named($b['title'], $b['thing']) ?? self::dam($b['title']);
        $places = array_merge(...array_map(fn (array $place): array => array_map(Arabic::stem(...), Arabic::words($place['name'])), [...$a['places'], ...$b['places']]));

        return $x && $y && Chain::isAlike($x, $y, $places) && array_diff($x[1], $places) !== [];
    }

    /** @return array{0: string, 1: list<string>}|null */
    private static function dam(string $title): ?array
    {
        $found = Rx::find(Words::of('twins.dam or canal'), Arabic::letters($title));

        return $found ? ['dam', array_map(Arabic::stem(...), Rx::words((string) $found->group(1)))] : null;
    }

    /** @return array<string, true> The words of a headline that say which news it is */
    private static function words(string $title, string $places): array
    {
        $empty = Words::list('empty words')['twins'];
        $names = array_map(fn (Found $found): string => self::stem($found->text), Rx::all('[\x{0621}-\x{064a}]{2,}', Arabic::letters($places)));
        // a campaign has a hundred streets, and the company's own name is not what it did
        $title = Rx::sub(Words::of('twins.company'), ' ', Rx::sub(Words::of('twins.campaign'), ' ', Arabic::letters($title)));
        $words = [];
        foreach (Rx::all('[\x{0621}-\x{064a}]{3,}', $title) as $found) {
            $root = self::stem($found->text);
            if (! in_array($found->text, $empty, true) && ! in_array($root, $empty, true) && ! in_array($root, $names, true)) {
                $words[$root] = true;
            }
        }

        return $words;
    }

    /** @return list<float> Numbers large enough to be the news; years are not */
    private static function numbers(string $title): array
    {
        $numbers = [];
        foreach (Rx::all('(\d[\d,.]*)\s*([\x{0621}-\x{064a}]*)', Arabic::letters($title)) as $found) {
            $digits = str_replace(',', '', trim(Arabic::digits((string) $found->group(1)), '.,'));
            $value = is_numeric($digits) ? (float) $digits * (self::SCALE[$found->group(2)] ?? 1) : 0;
            if ($value >= 100 && ! ($value >= 2010 && $value <= 2030)) {
                $numbers[] = $value;
            }
        }

        return $numbers;
    }

    private static function stem(string $word): string
    {
        $cut = false;
        foreach (['وال', 'بال', 'لل', 'فال', 'كال', 'ال'] as $before) {
            if (str_starts_with($word, $before) && mb_strlen($word) - mb_strlen($before) >= 3) {
                [$word, $cut] = [substr($word, strlen($before)), true];
                break;
            }
        }
        if (! $cut && in_array(mb_substr($word, 0, 1), ['و', 'ب', 'ل'], true) && mb_strlen($word) >= 5) {
            $word = mb_substr($word, 1);
        }
        foreach (['يه', 'ات', 'ون', 'ين', 'ها', 'ه', 'ي'] as $after) {
            if (str_ends_with($word, $after) && mb_strlen($word) - mb_strlen($after) >= 3) {
                return substr($word, 0, -strlen($after));
            }
        }

        return $word;
    }

    /**
     * @param  list<float>  $a
     * @param  list<float>  $b
     */
    private static function km(array $a, array $b): float
    {
        return hypot(($a[0] - $b[0]) * cos(deg2rad($a[1])) * 111.2, ($a[1] - $b[1]) * 111.2);
    }
}
