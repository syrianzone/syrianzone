<?php

namespace App\Services\Weather;

use App\Exceptions\UpstreamUnavailable;

/**
 * Air quality now at many points, from the Open-Meteo Air Quality API, which
 * serves the CAMS global model (Copernicus Atmosphere Monitoring Service,
 * about 0.4°). It is a model estimate, not a ground station's measurement,
 * and the page says so.
 *
 * Replaces the old atlas's `estimateAirQuality()`, which derived an "AQI"
 * from the weather. Every figure here is the model's; a figure it lacks is
 * null, never computed.
 */
class AirQualityService
{
    public const URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';

    /**
     * Not cached here: the caller (AtlasLive) caches the whole answer. A
     * point the model gave nothing for is null.
     *
     * @param  array<string, array{lat: float, lng: float}>  $points
     * @return array<string, array{observed_at: string|null, us_aqi: int|null, pm2_5: float|null, pm10: float|null, dust: float|null}|null>
     *
     * @throws UpstreamUnavailable when the call fails or answers something unusable
     */
    public function currentMany(array $points): array
    {
        $answers = OpenMeteo::many('air-quality', self::URL, $points, [
            'current' => 'us_aqi,pm2_5,pm10,dust',
        ]);

        return array_map(function (array $answer) {
            $current = is_array($answer['current'] ?? null) ? $answer['current'] : [];
            $reading = [
                'us_aqi' => OpenMeteo::int($current['us_aqi'] ?? null),
                'pm2_5' => OpenMeteo::float($current['pm2_5'] ?? null),
                'pm10' => OpenMeteo::float($current['pm10'] ?? null),
                'dust' => OpenMeteo::float($current['dust'] ?? null),
            ];
            if (array_filter($reading, fn ($value) => $value !== null) === []) {
                return null;
            }

            return ['observed_at' => OpenMeteo::observedAt($answer)] + $reading;
        }, $answers);
    }
}
