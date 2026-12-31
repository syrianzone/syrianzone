<?php

namespace App\Services\Events;

use App\Exceptions\UpstreamUnavailable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Events from the F3alia GraphQL API, filtered to "happening today" (or not
 * finished yet) here because the upstream query can only filter by start
 * date, normalized and cached for the day.
 */
class EventsService
{
    private const TTL = 600;

    private const LIMIT = 10;

    // fetched wide because the "today" filter runs here, not upstream: asking for
    // 10 would let a run of future-dated events crowd out today's.
    private const FETCH_SIZE = 60;

    private const QUERY = <<<'GRAPHQL'
        query GetEvents($province: Province, $fromDate: Date, $size: Int!) {
            getAllEventsForVisitor(page: 0, size: $size, province: $province, fromDate: $fromDate) {
                totalElements
                content {
                    id
                    name
                    address
                    isOnline
                    eventLink
                    province
                    provinceName
                    isFree
                    ticketPrice
                    eventDate
                    eventTime
                    endDate
                    endTime
                    category { nameAr nameEn }
                    owner { organizerName logoImage }
                }
            }
        }
        GRAPHQL;

    /**
     * Up to ten events for a governorate (its F3alia province, or null for all
     * of Syria). An empty governorate falls back to all of Syria rather than
     * showing nothing, and says so in `is_fallback`.
     *
     * @param  'today'|'upcoming'  $scope
     * @return array{governorate: string, is_fallback: bool, events: list<array{id: string, name: string, description: string, url: string, address: string, is_online: bool, is_free: bool, ticket_price: float|null, event_date: string, event_time: string|null, province: string, provinceName: string, category: string|null, organizer: string|null}>}
     *
     * @throws UpstreamUnavailable when F3alia fails or answers no list (never cached)
     */
    public function forDay(string $governorate, ?string $province, string $scope, string $today): array
    {
        // The date is part of the key so a cached payload cannot outlive the
        // day it describes: at midnight every key rolls over.
        $cacheKey = "events:v2:{$scope}:{$governorate}:{$today}";
        $cached = Cache::get($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

        $events = $this->fetch($province, $today, $scope);

        $isFallback = false;
        if ($events === [] && $province !== null) {
            $all = $this->fetch(null, $today, $scope);
            if ($all !== []) {
                $events = $all;
                $isFallback = true;
            }
        }

        $payload = [
            'governorate' => $governorate,
            'is_fallback' => $isFallback,
            'events' => array_slice($events, 0, self::LIMIT),
        ];

        Cache::put($cacheKey, $payload, self::TTL);

        return $payload;
    }

    // The normalized events for the scope. Any upstream problem throws, and a
    // failure is never cached: a transient error must not stick for the whole ttl.
    /**
     * @return list<array{id: string, name: string, description: string, url: string, address: string, is_online: bool, is_free: bool, ticket_price: float|null, event_date: string, event_time: string|null, province: string, provinceName: string, category: string|null, organizer: string|null}>
     *
     * @throws UpstreamUnavailable
     */
    private function fetch(?string $province, string $today, string $scope): array
    {
        try {
            $response = Http::timeout(8)
                ->acceptJson()
                ->post(config('services.events.url'), [
                    'query' => self::QUERY,
                    'variables' => [
                        'province' => $province,
                        'fromDate' => $today,
                        'size' => self::FETCH_SIZE,
                    ],
                ]);
        } catch (\Throwable $e) {
            throw new UpstreamUnavailable('events', previous: $e);
        }

        if (! $response->successful()) {
            throw new UpstreamUnavailable('events');
        }

        // graphql answers 200 with an `errors` array on a failed query, so the
        // status code alone says nothing about whether we got data
        if (! empty($response->json('errors'))) {
            throw new UpstreamUnavailable('events');
        }

        $content = $response->json('data.getAllEventsForVisitor.content');
        if (! is_array($content)) {
            throw new UpstreamUnavailable('events');
        }

        $events = [];
        foreach ($content as $raw) {
            if (! is_array($raw) || ! isset($raw['id'])) {
                continue;
            }
            $matches = $scope === 'upcoming'
                ? $this->happeningFrom($raw, $today)
                : $this->happeningToday($raw, $today);
            if (! $matches) {
                continue;
            }
            $events[] = $this->normalize($raw);
        }

        if ($scope === 'upcoming') {
            usort($events, fn (array $a, array $b) => [$a['event_date'], $a['event_time'] ?? ''] <=> [$b['event_date'], $b['event_time'] ?? '']);
        }

        return $events;
    }

    // "Today" is an interval, not a start date. A workshop running the 16th to the
    // 30th is happening today; one starting tomorrow is not. Upstream only offers
    // fromDate, so the interval test lives here.
    private function happeningToday(array $raw, string $today): bool
    {
        $start = $raw['eventDate'] ?? null;
        if (! is_string($start) || $start === '') {
            return false;
        }

        $end = $raw['endDate'] ?? null;
        // a single-day event has no distinct end, so it ends when it starts
        $end = is_string($end) && $end !== '' ? $end : $start;

        // iso dates compare correctly as strings
        return $start <= $today && $end >= $today;
    }

    // Anything that has not finished yet: the homepage spotlight asks for the
    // next event, not only today's.
    private function happeningFrom(array $raw, string $today): bool
    {
        $start = $raw['eventDate'] ?? null;
        if (! is_string($start) || $start === '') {
            return false;
        }

        return $start >= $today;
    }

    /**
     * @return array{id: string, name: string, description: string, url: string, address: string, is_online: bool, is_free: bool, ticket_price: float|null, event_date: string, event_time: string|null, province: string, provinceName: string, category: string|null, organizer: string|null}
     */
    private function normalize(array $raw): array
    {
        $id = (string) $raw['id'];
        $category = $raw['category'] ?? null;
        $owner = $raw['owner'] ?? null;
        $isFree = (bool) ($raw['isFree'] ?? false);
        $price = $raw['ticketPrice'] ?? null;

        return [
            'id' => $id,
            'name' => (string) ($raw['name'] ?? ''),
            'description' => (string) ($raw['description'] ?? ''),
            // some rows come back without a link; the platform resolves an event by id
            'url' => ! empty($raw['eventLink'])
                ? (string) $raw['eventLink']
                : "https://app.f3alia.com/?event_id={$id}",
            'address' => (string) ($raw['address'] ?? ''),
            'is_online' => (bool) ($raw['isOnline'] ?? false),
            'is_free' => $isFree,
            // null rather than 0 for a free event, so the widget never renders "0 ل.س"
            'ticket_price' => $isFree || $price === null ? null : (float) $price,
            'event_date' => (string) ($raw['eventDate'] ?? ''),
            'event_time' => ! empty($raw['eventTime']) ? (string) $raw['eventTime'] : null,
            // the event's own province, for the "showing all of Syria" fallback label
            'province' => (string) ($raw['province'] ?? ''),
            'provinceName' => (string) ($raw['provinceName'] ?? ''),
            'category' => ! empty($category['nameAr']) ? (string) $category['nameAr'] : null,
            'organizer' => ! empty($owner['organizerName']) ? (string) $owner['organizerName'] : null,
        ];
    }
}
