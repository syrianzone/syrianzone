<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Arabic;
use App\Services\NewsMap\Reading\SanaReader;

/**
 * Several posts about one thing are one story with its stages: the same road,
 * the same job in the same town, a service that stopped and came back.
 *
 * @phpstan-import-type Story from StoryBook
 */
final class Joiner
{
    /** The same road, or the same job in the same town, can take weeks. */
    public const DAYS = 75;

    private const RANK = ['town' => 3, 'city' => 2, 'governorate' => 1, 'country' => 0];

    /** Subjects the first reading does not tell apart. */
    private const GATES = ['gate', 'cross', 'port'];

    /** Three posts say enough about a story's words. */
    private const WORDS = 25;

    /**
     * The story a new one belongs to.
     *
     * @param  Story  $new
     * @param  array<int, Story>  $told
     */
    public function find(array $new, array $told): ?int
    {
        uasort($told, fn (array $a, array $b): int => self::began($b) <=> self::began($a));

        return $new['outage'] ? self::findOutage($new, $told) : self::findStory($new, $told);
    }

    /**
     * @param  Story  $story
     * @param  Story  $new
     * @return Story
     */
    public static function join(array $story, array $new): array
    {
        $steps = StoryBook::steps($story);
        $step = StoryBook::steps($new)[0];
        if ($new['told_at'] < $story['told_at']) {   // a post that was read late changes nothing that is told
            $main = array_pop($steps);

            return [...$story, 'steps' => [...StoryBook::byTime([...$steps, $step]), $main]];
        }
        $steps = StoryBook::byTime([...$steps, $step]);
        foreach (array_keys($steps) as $i) {
            // told again a few days after it opened: still open, not started once more
            if ($i && $steps[$i - 1]['state'] === 'open' && $steps[$i]['state'] === 'started' && StoryBook::days($steps[$i - 1]['told_at'], $steps[$i]['told_at']) <= 10) {
                $steps[$i]['state'] = 'open';
            }
        }
        $exact = self::RANK[$new['reach']] >= self::RANK[$story['reach']] ? $new : $story;

        return [   // the newest post tells the story, with its own number or none: an older number stands in its own step
            ...$story, 'link' => $new['link'], 'title' => $new['title'], 'short' => $new['short'], 'told_at' => $new['told_at'], 'state' => $steps[count($steps) - 1]['state'],
            'number' => $new['number'], 'reach' => $exact['reach'], 'places' => $exact['places'], 'ends' => $new['ends'] ?? $story['ends'],
            'steps' => $steps,
        ];
    }

    /**
     * @param  Story  $new
     * @param  array<int, Story>  $told
     */
    private static function findStory(array $new, array $told): ?int
    {
        [$governorates, $towns] = [self::governorates($new), self::towns($new)];
        $gate = in_array($new['thing'], self::GATES, true);
        $words = self::words($new);
        foreach ($told as $key => $old) {
            $days = StoryBook::days(self::began($old), $new['told_at']);
            if ($days > ($new['thing'] === 'weather' ? 1 : self::DAYS)) {
                break;
            }
            if ($old['notice']) {
                continue;
            }
            if ($new['ends'] && $old['ends'] && array_diff($new['ends'], $old['ends']) === [] && array_diff($old['ends'], $new['ends']) === []) {
                return $key;
            }
            if ($old['thing'] !== $new['thing'] && ! ($gate && in_array($old['thing'], self::GATES, true)) || $old['outage'] && $new['state'] !== 'open'
                || $gate && Flights::areTwo($new['title'], $old['title'])) {
                continue;
            }
            [$there, $others] = [self::governorates($old), self::towns($old)];
            $town = array_intersect($towns, $others) !== [];
            if (array_intersect($governorates, $there) === [] && ($governorates || $there) || $towns && $others && ! $town) {
                continue;
            }
            $shared = Bag::shared($words, self::words($old));
            $number = $new['number'] ? self::lastNumber($old) : null;
            if ($number && $new['number'] != $number && $shared < .75
                || $days > 6 && ! ($town && $shared >= .5 && in_array($old['state'], ['started', 'needed'], true) && ! $new['site'])) {
                continue;
            }
            if ($shared >= ($town ? .34 : (($towns === []) !== ($others === []) ? .7 : .55))) {
                return $key;
            }
        }

        return null;
    }

    /**
     * The same service in the same place: it stops once, and it comes back.
     *
     * @param  Story  $new
     * @param  array<int, Story>  $told
     */
    private static function findOutage(array $new, array $told): ?int
    {
        [$governorates, $towns] = [self::governorates($new), self::towns($new)];
        foreach ($told as $key => $old) {
            $days = StoryBook::days(self::began($old), $new['told_at']);
            if ($days > 10) {
                return null;
            }
            [$there, $others] = [self::governorates($old), self::towns($old)];
            if (! $old['outage'] || $old['thing'] !== $new['thing'] || array_intersect($governorates, $there) === [] || $towns && $others && array_intersect($towns, $others) === []) {
                continue;
            }
            if ($old['state'] === 'open' && $new['state'] === 'stopped') {
                return null;
            }
            // one town that is back does not bring the whole governorate back
            $back = $new['state'] === 'open' && $old['state'] !== 'open';
            if ($back ? array_diff($there, $governorates) === [] && ! ($towns && ! $others)
                : $days <= 3 && array_diff($there, $governorates) === [] && array_diff($governorates, $there) === [] && ($towns === []) === ($others === [])) {
                return $key;
            }
        }

        return null;
    }

    /** Days are counted from a story's first post: a long one does not grow for ever. @param Story $story */
    private static function began(array $story): string
    {
        return StoryBook::steps($story)[0]['told_at'];
    }

    /** @param Story $story @return array{value: float, unit: string}|null Its number, or the last one an earlier post of it told */
    private static function lastNumber(array $story): ?array
    {
        if ($story['number']) {
            return $story['number'];
        }
        foreach (array_reverse(StoryBook::steps($story)) as $step) {
            if ($number = SanaReader::number(Arabic::norm($step['title']))) {
                return ['value' => (float) $number[0], 'unit' => $number[1]];
            }
        }

        return null;
    }

    /** @param Story $story @return list<string> */
    private static function governorates(array $story): array
    {
        return array_values(array_unique(array_column($story['places'], 'governorate')));
    }

    /** @param Story $story @return list<string> The towns, by where they stand: names repeat */
    private static function towns(array $story): array
    {
        return $story['reach'] === 'town' ? array_map(fn (array $place): string => implode(',', $place['at']), $story['places']) : [];
    }

    /** @param Story $story @return array<string, true> */
    private static function words(array $story): array
    {
        $names = array_column($story['places'], 'name');
        $words = [];
        foreach (StoryBook::steps($story) as $step) {
            if (count($words) < self::WORDS) {
                $words += Bag::of($step['title'], $names);
            }
        }

        return $words;
    }
}
