<?php

namespace App\Services\Weather;

use App\Exceptions\UpstreamUnavailable;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Http;

/**
 * One Open-Meteo request for many points. Open-Meteo takes comma-separated
 * `latitude` and `longitude` and answers a list in the same order (a single
 * point answers one object), so the 14 governorate capitals take one call.
 *
 * Shared by WeatherService (forecast API) and AirQualityService (air-quality
 * API). Open-Meteo's data is CC BY 4.0 (https://open-meteo.com/en/licence).
 */
final class OpenMeteo
{
    public const LICENCE = 'CC BY 4.0';

    public const LICENCE_URL = 'https://open-meteo.com/en/licence';

    /**
     * Each point's answer, keyed like `$points`.
     *
     * @param  array<string, array{lat: float, lng: float}>  $points
     * @param  array<string, string|int>  $query  everything but the coordinates
     * @return array<string, array<string, mixed>>
     *
     * @throws UpstreamUnavailable when the call fails, or answers something
     *                             other than one object per point
     */
    public static function many(string $service, string $url, array $points, array $query): array
    {
        if ($points === []) {
            return [];
        }

        try {
            $response = Http::timeout(8)->get($url, [
                'latitude' => implode(',', array_map(fn (array $point) => self::coordinate($point['lat']), $points)),
                'longitude' => implode(',', array_map(fn (array $point) => self::coordinate($point['lng']), $points)),
                'timezone' => 'auto',
            ] + $query);
        } catch (\Throwable $e) {
            throw new UpstreamUnavailable($service, previous: $e);
        }

        $body = $response->successful() ? $response->json() : null;
        if (is_array($body) && ! array_is_list($body)) {
            $body = [$body];
        }
        if (! is_array($body) || count($body) !== count($points) || ! array_is_list($body)) {
            throw new UpstreamUnavailable($service);
        }

        $answers = [];
        foreach (array_keys($points) as $i => $key) {
            if (! is_array($body[$i])) {
                throw new UpstreamUnavailable($service);
            }
            $answers[$key] = $body[$i];
        }

        return $answers;
    }

    /**
     * The instant a `current` block describes, in UTC: Open-Meteo gives the
     * local time without an offset, and the offset beside it. Null when the
     * answer has no usable time.
     *
     * @param  array<string, mixed>  $answer
     */
    public static function observedAt(array $answer): ?string
    {
        $time = $answer['current']['time'] ?? null;
        if (! is_string($time)) {
            return null;
        }
        try {
            $local = CarbonImmutable::createFromFormat('Y-m-d\TH:i', $time, 'UTC');
        } catch (\Throwable) {
            return null;
        }
        if ($local === null) {
            return null;
        }

        return $local->subSeconds((int) ($answer['utc_offset_seconds'] ?? 0))->format('Y-m-d\TH:i\Z');
    }

    /** A reading as a float, or null when Open-Meteo has none (never 0 for "unknown"). */
    public static function float(mixed $value): ?float
    {
        return is_int($value) || is_float($value) ? (float) $value : null;
    }

    /** A reading as an int, or null. */
    public static function int(mixed $value): ?int
    {
        return is_int($value) || is_float($value) ? (int) round($value) : null;
    }

    private static function coordinate(float $value): string
    {
        return rtrim(rtrim(sprintf('%.4F', $value), '0'), '.');
    }
}
