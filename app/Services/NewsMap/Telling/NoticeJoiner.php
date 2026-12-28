<?php

namespace App\Services\NewsMap\Telling;

use App\Services\NewsMap\Reading\Abroad;
use App\Services\NewsMap\Reading\Rx;
use App\Services\NewsMap\Reading\Words;

/**
 * Joins the posts of one announcement: the same exam dates, the same first
 * flight told by the airline, the ministry and SANA.
 *
 * @phpstan-import-type Story from StoryBook
 */
final class NoticeJoiner
{
    private const DAYS = 35;

    public function __construct(private readonly Abroad $abroad) {}

    /**
     * The story of the same post, else the announcement a new one belongs to,
     * else the story on the map that tells the same.
     *
     * @param  Story  $new
     * @param  array<int, Story>  $told  The newest first
     */
    public function find(array $new, array $told): ?int
    {
        return array_find_key($told, fn (array $old): bool => in_array($new['link'], array_column(StoryBook::steps($old), 'link'), true))
            ?? array_find_key($told, fn (array $old): bool => $old['notice'] && $this->areOne($new, $old))
            ?? array_find_key($told, fn (array $old): bool => ! $old['notice'] && $this->tellsIt($old, $new));
    }

    /**
     * @param  Story  $story
     * @param  Story  $new
     * @return Story
     */
    public function join(array $story, array $new): array
    {
        if (! $story['notice']) {
            return self::attach($story, $new);
        }
        [$main, $other] = self::rank($new) > self::rank($story) ? [$new, $story] : [$story, $new];
        $steps = array_filter([...StoryBook::steps($story), ...StoryBook::steps($new)], fn (array $step): bool => $step['link'] !== $main['link'] && $step['told_at'] <= $main['told_at']);
        $far = $this->together([...self::far($main), ...self::far($other)]);

        return [
            ...$main, 'row' => $story['row'], 'steps' => $steps ? [...StoryBook::byTime(array_values($steps)), StoryBook::step($main)] : [],
            'reach' => $far ? 'abroad' : $main['reach'], 'places' => $far ?: $main['places'], 'follows' => $story['follows'],
        ];
    }

    /**
     * A story on the map takes in the announcement of the same news.
     *
     * @param  Story  $story
     * @param  Story  $notice
     * @return Story
     */
    public static function attach(array $story, array $notice): array
    {
        $known = array_column(StoryBook::steps($story), 'link');
        $more = array_filter(StoryBook::steps($notice), fn (array $step): bool => ! in_array($step['link'], $known, true) && $step['told_at'] <= $story['told_at']);
        $steps = StoryBook::steps($story);
        $main = array_pop($steps);

        return [
            ...$story, 'abroad' => $story['abroad'] ?: self::far($notice),
            'steps' => $more ? [...StoryBook::byTime([...$steps, ...array_values($more)]), $main] : $story['steps'],
        ];
    }

    /**
     * Whether a story on the map tells the same as an announcement: the first
     * flight from an airport, the same school dates.
     *
     * @param  Story  $story
     * @param  Story  $notice
     */
    public function tellsIt(array $story, array $notice): bool
    {
        if (array_intersect(array_column(StoryBook::steps($story), 'link'), array_column(StoryBook::steps($notice), 'link')) !== []) {
            return true;
        }
        $days = self::daysApart($story, $notice);
        if ($notice['thing'] === 'gate' && $story['thing'] === 'gate' && $story['abroad'] && ! Flights::isAid($story['title'])) {
            return $this->meet(self::far($notice), $story['abroad']) && ! Flights::landApart($notice['title'], $story['title'])
                && ! Flights::apart(Flights::airlines($notice['title']), Flights::airlines($story['title']))
                && ($story['state'] === 'stopped') === ($notice['state'] === 'stopped') && $days >= -self::DAYS && $days <= 5;
        }
        if ($notice['audience'] === 'edu' && in_array($story['thing'], ['school', 'uni'], true) && abs($days) <= 2) {
            [$a, $b] = [self::words($story), self::words($notice)];

            return count(array_intersect_key($a, $b)) >= .6 * max(3, min(count($a), count($b)));
        }

        return false;
    }

    /**
     * @param  Story  $new
     * @param  Story  $old
     */
    private function areOne(array $new, array $old): bool
    {
        $days = self::daysApart($old, $new);
        if ($new['audience'] !== $old['audience'] || abs($days) > self::DAYS) {
            return false;
        }

        return array_any(StoryBook::steps($old), fn (array $step): bool => $this->isSame($new, [...$old, ...$step]));
    }

    /**
     * @param  Story  $new
     * @param  Story  $old
     */
    private function isSame(array $new, array $old): bool
    {
        if (($new['state'] === 'stopped') !== ($old['state'] === 'stopped')) {
            return false;
        }
        $days = self::daysApart($old, $new);
        $shared = Bag::shared(self::words($new), self::words($old));
        $where = array_column($new['places'], 'governorate') === array_column($old['places'], 'governorate');
        if ($new['audience'] === 'edu') {
            return $days <= 3 && $where && $shared >= .55 || $days <= 1 && $shared >= .75;
        }
        if ($new['audience'] === 'papers') {
            return $days <= 5 && $where;
        }
        if ($new['thing'] !== $old['thing']) {
            return false;
        }
        [$far, $there] = [self::far($new), self::far($old)];
        if ($new['thing'] === 'gate') {
            $near = $this->meet($far, $there) && ! Flights::apart(Flights::airlines($new['title']), Flights::airlines($old['title'])) || ! ($far && $there) && $shared >= .6;

            return $near && ! Flights::landApart($new['title'], $old['title']) && $days <= self::DAYS && ($old['state'] !== 'open' || $days <= 5);
        }
        if ($new['state'] === 'open' && $old['state'] === 'open') {
            return $this->meet($far, $there) && $days <= 5;
        }

        return $days <= 4 && $shared >= .5 && (! $far || ! $there || $this->meet($far, $there));
    }

    /**
     * Which post tells it best: the thing itself, in somebody else's words,
     * with the cities, on the last day, the earliest that day.
     *
     * @param  Story  $story
     * @return list<mixed>
     */
    private static function rank(array $story): array
    {
        $own = Rx::has(Words::of('notices.own voice'), $story['title']);

        return [in_array($story['state'], ['open', 'stopped'], true) ? 2 : 1, ! $own, self::far($story) !== [], substr($story['told_at'], 0, 10), -strtotime($story['told_at'])];
    }

    /** @param Story $story @return list<array<string, mixed>> The cities abroad it speaks of */
    private static function far(array $story): array
    {
        return $story['notice'] ? ($story['reach'] === 'abroad' ? $story['places'] : []) : $story['abroad'];
    }

    /**
     * The same city, or a country and a city of it.
     *
     * @param  list<array<string, mixed>>  $a
     * @param  list<array<string, mixed>>  $b
     */
    private function meet(array $a, array $b): bool
    {
        return array_any($a, fn (array $x): bool => array_any($b, fn (array $y): bool => $x['country'] === $y['country'] && ($x['name'] === $y['name'] || $this->isCountry($x) || $this->isCountry($y))));
    }

    /** @param array<string, mixed> $place */
    private function isCountry(array $place): bool
    {
        return $this->abroad->country($place['country'])[0] === $place['name'];
    }

    /**
     * Each city once; a country only when none of its cities is named.
     *
     * @param  list<array<string, mixed>>  $places
     * @return list<array<string, mixed>>
     */
    private function together(array $places): array
    {
        $places = array_column($places, null, 'name');
        $cities = array_column(array_filter($places, fn (array $place): bool => ! $this->isCountry($place)), 'country');

        return array_slice(array_values(array_filter($places, fn (array $place): bool => ! $this->isCountry($place) || ! in_array($place['country'], $cities, true))), 0, 6);
    }

    /** @param Story $story @return array<string, true> */
    private static function words(array $story): array
    {
        return Bag::of($story['title'], $story['reach'] === 'abroad' ? [] : array_column($story['places'], 'name'));
    }

    /**
     * Whole days from the first one's date to the second's.
     *
     * @param  Story  $from
     * @param  Story  $to
     */
    private static function daysApart(array $from, array $to): int
    {
        return (int) round((strtotime(substr($to['told_at'], 0, 10)) - strtotime(substr($from['told_at'], 0, 10))) / 86400);
    }
}
