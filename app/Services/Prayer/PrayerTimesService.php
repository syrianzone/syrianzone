<?php

namespace App\Services\Prayer;

use App\Exceptions\UpstreamUnavailable;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Today's prayer timings for a point, from Aladhan, cached until Damascus
 * midnight. Aladhan also computes the Hijri date (Umm al-Qura basis), which is
 * passed through rather than adding a conversion library.
 */
class PrayerTimesService
{
    private const PRAYERS = ['Fajr', 'Sunrise', 'Dhuhr', 'Asr', 'Maghrib', 'Isha'];

    /**
     * The timings at a point for `$today` (a Damascus-zoned day), labelled
     * with the governorate slug (or `custom`). `timings` maps each prayer
     * Aladhan answered (Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha) to a bare
     * `HH:MM`; `hijri` is null when the upstream omits it; `timezone` is the
     * IANA zone the timings are wall-clock times in, null when unknown.
     *
     * @return array{governorate: string, latitude: float, longitude: float, method: int, timings: array<string, string>, hijri: array{day: string, month: string, year: string}|null, timezone: string|null}
     *
     * @throws UpstreamUnavailable when Aladhan fails or answers no timings
     *                             (never cached: a transient error must not
     *                             stick for the whole day)
     */
    public function today(string $governorate, float $lat, float $lon, int $method, string $cacheKey, CarbonInterface $today): array
    {
        $cached = Cache::get($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

        try {
            $response = Http::timeout(5)->get(rtrim(config('services.prayer.url'), '/').'/'.$today->format('d-m-Y'), [
                'latitude' => $lat,
                'longitude' => $lon,
                'method' => $method,
            ]);
        } catch (\Throwable $e) {
            throw new UpstreamUnavailable('prayer-times', previous: $e);
        }

        $timings = $response->successful() && $response->json('code') === 200 ? $response->json('data.timings') : null;
        if (! is_array($timings)) {
            throw new UpstreamUnavailable('prayer-times');
        }

        $normalized = [];
        foreach (self::PRAYERS as $prayer) {
            if (is_string($timings[$prayer] ?? null)) {
                // Upstream sends "04:00" or "04:00 (EEST)"; clients want bare HH:MM.
                $normalized[$prayer] = substr($timings[$prayer], 0, 5);
            }
        }

        if ($normalized === []) {
            throw new UpstreamUnavailable('prayer-times');
        }

        $payload = [
            'governorate' => $governorate,
            'latitude' => $lat,
            'longitude' => $lon,
            'method' => $method,
            'timings' => $normalized,
            'hijri' => $this->hijri($response->json('data.date.hijri')),
            'timezone' => $this->zone($response->json('data.meta.timezone')),
        ];

        // Expire with the day too, so a stale entry cannot outlive its key.
        Cache::put($cacheKey, $payload, $today->copy()->endOfDay()->timestamp - $today->timestamp + 1);

        return $payload;
    }

    /**
     * @return array{day: string, month: string, year: string}|null
     */
    private function hijri(mixed $hijri): ?array
    {
        if (! is_array($hijri) || ! isset($hijri['day'], $hijri['year']) || ! isset($hijri['month']['ar'])) {
            return null;
        }

        return [
            'day' => (string) $hijri['day'],
            'month' => (string) $hijri['month']['ar'],
            'year' => (string) $hijri['year'],
        ];
    }

    // Upstream data, so only a zone PHP knows is passed through.
    private function zone(mixed $zone): ?string
    {
        if (! is_string($zone) || $zone === '' || strlen($zone) > 64) {
            return null;
        }

        return in_array($zone, \DateTimeZone::listIdentifiers(), true) ? $zone : null;
    }
}
