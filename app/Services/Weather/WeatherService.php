<?php

namespace App\Services\Weather;

use App\Exceptions\UpstreamUnavailable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * Current conditions (OpenWeather) and a five-day forecast (Open-Meteo) for a
 * point, fetched server-side and cached; and the conditions now and tomorrow
 * at many points in one Open-Meteo call (`currentMany`, for the atlas).
 *
 * Server-side because the weather worker answers with a fixed
 * `access-control-allow-origin: https://syrian.zone`, so a browser call fails
 * everywhere except production, and so the answer can be cached.
 */
class WeatherService
{
    private const TTL = 600;

    // The forecast is a separate upstream with a much flatter curve: a daily
    // min/max does not meaningfully move every ten minutes, so it gets its own
    // key and its own ttl rather than being thrown away with the current reading.
    private const FORECAST_TTL = 3600;

    private const FORECAST_DAYS = 5;

    public const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';

    /**
     * The conditions at a point, labelled with the governorate slug (or
     * `custom`). The forecast is best effort: an empty list when its upstream
     * fails.
     *
     * @return array{governorate: string, temp: int, description: string, icon: string, forecast: list<array{date: string, min: int, max: int, code: int}>}
     *
     * @throws UpstreamUnavailable when the current-conditions upstream fails or
     *                             answers without a temperature (never cached)
     */
    public function current(string $governorate, float $lat, float $lon, string $cacheKey): array
    {
        $cached = Cache::get($cacheKey);
        if (is_array($cached)) {
            return $cached;
        }

        try {
            $response = Http::timeout(5)->get(config('services.openweather.url', 'https://api.openweathermap.org/data/2.5/weather'), [
                'lat' => $lat,
                'lon' => $lon,
                'appid' => config('services.openweather.key'),
                'units' => 'metric',
            ]);
        } catch (\Throwable $e) {
            throw new UpstreamUnavailable('weather', previous: $e);
        }

        $temp = $response->successful() ? $response->json('main.temp') : null;
        if (! is_numeric($temp)) {
            throw new UpstreamUnavailable('weather');
        }

        $payload = [
            'governorate' => $governorate,
            'temp' => (int) round((float) $temp),
            'description' => (string) ($response->json('weather.0.description') ?? ''),
            'icon' => (string) ($response->json('weather.0.icon') ?? ''),
            'forecast' => $this->forecast($lat, $lon),
        ];

        Cache::put($cacheKey, $payload, self::TTL);

        return $payload;
    }

    /**
     * The weather now and tomorrow at many points, in one Open-Meteo call.
     * Not cached here: the caller (AtlasLive) caches the whole answer and
     * keeps the last one for when the upstream fails.
     *
     * A point whose answer has no temperature is null: nothing is filled in.
     * Every other reading is null when Open-Meteo has none. The WMO code is
     * passed through raw; its Arabic label is in resources/data/weather.json.
     *
     * @param  array<string, array{lat: float, lng: float}>  $points
     * @return array<string, array{observed_at: string|null, temperature_c: float, apparent_temperature_c: float|null, humidity_pct: int|null, wind_kmh: float|null, wind_direction_deg: int|null, weather_code: int|null, is_day: bool|null, tomorrow: array{max_c: float|null, min_c: float|null, precipitation_mm: float|null, weather_code: int|null}|null}|null>
     *
     * @throws UpstreamUnavailable when the call fails or answers something unusable
     */
    public function currentMany(array $points): array
    {
        $answers = OpenMeteo::many('weather', self::FORECAST_URL, $points, [
            'current' => 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day',
            'daily' => 'temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code',
            'forecast_days' => 2,
        ]);

        return array_map(function (array $answer) {
            $current = is_array($answer['current'] ?? null) ? $answer['current'] : [];
            $temperature = OpenMeteo::float($current['temperature_2m'] ?? null);
            if ($temperature === null) {
                return null;
            }

            $daily = is_array($answer['daily'] ?? null) ? $answer['daily'] : [];
            $tomorrow = null;
            if (is_array($daily['time'] ?? null) && isset($daily['time'][1])) {
                $tomorrow = [
                    'max_c' => OpenMeteo::float($daily['temperature_2m_max'][1] ?? null),
                    'min_c' => OpenMeteo::float($daily['temperature_2m_min'][1] ?? null),
                    'precipitation_mm' => OpenMeteo::float($daily['precipitation_sum'][1] ?? null),
                    'weather_code' => OpenMeteo::int($daily['weather_code'][1] ?? null),
                ];
            }
            $isDay = OpenMeteo::int($current['is_day'] ?? null);

            return [
                'observed_at' => OpenMeteo::observedAt($answer),
                'temperature_c' => $temperature,
                'apparent_temperature_c' => OpenMeteo::float($current['apparent_temperature'] ?? null),
                'humidity_pct' => OpenMeteo::int($current['relative_humidity_2m'] ?? null),
                'wind_kmh' => OpenMeteo::float($current['wind_speed_10m'] ?? null),
                'wind_direction_deg' => OpenMeteo::int($current['wind_direction_10m'] ?? null),
                'weather_code' => OpenMeteo::int($current['weather_code'] ?? null),
                'is_day' => $isDay === null ? null : $isDay === 1,
                'tomorrow' => $tomorrow,
            ];
        }, $answers);
    }

    // Open-Meteo, the same provider and url conventions SyriaClimateService
    // already uses here: free, no key, and the daily block is exactly the three
    // series the widget needs. Every failure path returns [] rather than throwing,
    // because this runs inside a request whose primary job is current conditions.
    //
    // The WMO code is passed through raw. Its Arabic label, and the Arabic of the
    // `description` above, live in resources/data/weather.json (`Domain/weather`),
    // the same table SyriaClimateService and the environmental aggregator read, so
    // display vocabulary stays in one place instead of being split across the
    // boundary.
    /**
     * @return list<array{date: string, min: int, max: int, code: int}>
     */
    private function forecast(float $lat, float $lon): array
    {
        // Keyed by the point, not the label: every custom location is
        // labelled `custom`, and each must get its own forecast.
        $key = "weather:v3:forecast:{$lat}:{$lon}";
        $cached = Cache::get($key);
        if ($cached !== null) {
            return $cached;
        }

        try {
            $response = Http::timeout(5)->get(self::FORECAST_URL, [
                'latitude' => $lat,
                'longitude' => $lon,
                'daily' => 'temperature_2m_max,temperature_2m_min,weather_code',
                'timezone' => 'auto',
                'forecast_days' => self::FORECAST_DAYS,
            ]);
        } catch (\Throwable) {
            return [];
        }

        if (! $response->successful()) {
            return [];
        }

        $daily = $response->json('daily');
        if (! is_array($daily) || ! is_array($daily['time'] ?? null)) {
            return [];
        }

        $days = [];
        foreach ($daily['time'] as $i => $date) {
            $min = $daily['temperature_2m_min'][$i] ?? null;
            $max = $daily['temperature_2m_max'][$i] ?? null;
            if ($min === null || $max === null) {
                continue;
            }

            $days[] = [
                'date' => (string) $date,
                'min' => (int) round($min),
                'max' => (int) round($max),
                'code' => (int) ($daily['weather_code'][$i] ?? 0),
            ];
        }

        if ($days === []) {
            // not cached: a malformed answer must not stick for the whole ttl
            return [];
        }

        Cache::put($key, $days, self::FORECAST_TTL);

        return $days;
    }
}
