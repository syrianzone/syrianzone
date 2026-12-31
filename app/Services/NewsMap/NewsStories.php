<?php

namespace App\Services\NewsMap;

use App\Models\NewsChannel;
use App\Models\NewsStory;
use Carbon\CarbonImmutable;

/** The stories the news map shows, newest first. Days are days in Damascus. */
final class NewsStories
{
    public const TIMEZONE = 'Asia/Damascus';

    /**
     * Stories told from the first day to the last, both included.
     *
     * Positions are longitude, then latitude.
     *
     * @return list<array{link: string, told_at: string, title: string, short: string|null, reach: string, thing: string, state: string, number: array{value: float, unit: string}|null, places: list<array{name: string, governorate: string|null, country: string|null, at: list<float>}>, audience: string|null, abroad: list<array{name: string, governorate: string|null, country: string|null, at: list<float>}>, steps: list<array{link: string, told_at: string, state: string, title: string}>, follows: string|null, total: array{what: string, count: int}|null, road: array{ends: list<string>, line: list<list<float>>}|null, detour: array{at: list<float>, sides: list<array{side: string, at: list<float>}>, ways: list<array{from: string, to: string, meters_before: int, meters_now: int, before: list<list<float>>, now: list<list<float>>}>}|null}>
     */
    public function between(?string $from = null, ?string $to = null): array
    {
        return NewsStory::query()
            ->shown()
            ->when($from, fn ($query) => $query->where('told_at', '>=', self::startOf($from)))
            ->when($to, fn ($query) => $query->where('told_at', '<', self::startOf($to)->addDay()))
            ->orderByDesc('told_at')
            ->orderByDesc('link')
            ->get()
            ->map(fn (NewsStory $story): array => self::present($story))
            ->values()
            ->all();
    }

    /** When the official channels were last read; until the first time, the newest story we have. */
    public function readAt(): ?string
    {
        $at = NewsChannel::query()->whereNot('name', JardSync::NAME)->max('read_at') ?? NewsStory::query()->max('told_at');

        return $at ? CarbonImmutable::parse($at, 'UTC')->setTimezone(self::TIMEZONE)->toIso8601String() : null;
    }

    private static function startOf(string $day): CarbonImmutable
    {
        return CarbonImmutable::parse($day, self::TIMEZONE)->startOfDay()->utc();
    }

    /** @return array<string, mixed> */
    private static function present(NewsStory $story): array
    {
        $details = $story->details;

        return [
            'link' => $story->link,
            'told_at' => $story->told_at->setTimezone(self::TIMEZONE)->toIso8601String(),
            'title' => $story->title,
            'short' => $story->short,
            'reach' => $story->reach,
            'thing' => $story->thing,
            'state' => $story->state,
            'number' => $details['number'] ?? null,
            'places' => self::places($details['places'] ?? []),
            'audience' => $details['audience'] ?? null,
            'abroad' => self::places($details['abroad'] ?? []),
            'steps' => $details['steps'] ?? [],
            'follows' => $details['follows'] ?? null,
            'total' => $details['total'] ?? null,
            'road' => $details['road'] ?? null,
            'detour' => $details['detour'] ?? null,
        ];
    }

    /**
     * @param  list<array{name: string, governorate?: string, country?: string, at: list<float>}>  $places
     * @return list<array{name: string, governorate: string|null, country: string|null, at: list<float>}>
     */
    private static function places(array $places): array
    {
        return array_map(fn (array $place): array => [
            'name' => $place['name'],
            'governorate' => $place['governorate'] ?? null,
            'country' => $place['country'] ?? null,
            'at' => $place['at'],
        ], $places);
    }
}
