<?php

namespace App\Services\Atlas;

use App\Exceptions\UpstreamUnavailable;
use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasUnit;
use App\Services\Weather\AirQualityService;
use App\Services\Weather\OpenMeteo;
use App\Services\Weather\WeatherService;
use App\Support\Facts;
use Illuminate\Support\Facades\Cache;

/**
 * The atlas's live layer: the weather now and tomorrow (WeatherService) and
 * the air quality now (AirQualityService), at the 14 governorate capitals, or
 * at one district's centre when its card opens (D8). Fetched and cached,
 * never stored in the database.
 *
 * Weather is cached 10 minutes and air quality an hour. When an upstream
 * fails, its last answer (kept a day) is served marked `stale`, and the
 * upstream is not asked again for a minute. A part with no answer at all — a
 * failure, or an answer whose points are all null — is null in every unit;
 * when both parts have none, `environment()` throws and the caller answers
 * 503. Nothing is ever filled in: a reading the upstream lacks is null.
 */
final class AtlasLive
{
    public const WEATHER_TTL = 600;

    public const AIR_TTL = 3600;

    /** How long the last good answer is kept for when the upstream fails. */
    public const LAST_TTL = 86400;

    /** How long a failure stands before the upstream is asked again. */
    public const RETRY_AFTER = 60;

    private const KEY = 'atlas:live:v1';

    public const AIR_NOTE_AR = 'تقدير نموذجي (CAMS) وليس قياساً من محطة أرضية';

    public function __construct(
        private readonly WeatherService $weather,
        private readonly AirQualityService $air,
        private readonly ?string $directory = null,
    ) {}

    /**
     * The live readings of the governorates (no unit, or a `gov:` unit), or
     * of one district (`dist:…`). Null for an unknown unit.
     *
     * @return array{
     *     observed_at: string|null,
     *     stale: bool,
     *     sources: list<array{key: 'weather'|'air', name: string, landing_url: string, licence: string, licence_url: string, credit: string, note_ar: string|null, observed_at: string|null, stale: bool, available: bool}>,
     *     units: array<string, array{
     *         point: array{lat: float, lng: float},
     *         weather: array{observed_at: string|null, temperature_c: float, apparent_temperature_c: float|null, humidity_pct: int|null, wind_kmh: float|null, wind_direction_deg: int|null, weather_code: int|null, is_day: bool|null, tomorrow: array{max_c: float|null, min_c: float|null, precipitation_mm: float|null, weather_code: int|null}|null}|null,
     *         air: array{observed_at: string|null, us_aqi: int|null, pm2_5: float|null, pm10: float|null, dust: float|null}|null
     *     }>
     * }|null
     *
     * @throws UpstreamUnavailable when neither weather nor air quality has an answer, fresh or kept
     */
    public function environment(?string $unitId = null): ?array
    {
        if ($unitId === null || str_starts_with($unitId, 'gov:')) {
            $scope = 'governorates';
            $points = $this->governoratePoints();
            if ($unitId !== null && ! isset($points[$unitId])) {
                return null;
            }
        } else {
            $point = $this->districtPoint($unitId);
            if ($point === null) {
                return null;
            }
            $scope = $unitId;
            $points = [$unitId => $point];
        }

        $weather = $this->part('weather', $scope, self::WEATHER_TTL, fn () => $this->weather->currentMany($points));
        $air = $this->part('air', $scope, self::AIR_TTL, fn () => $this->air->currentMany($points));
        if ($weather === null && $air === null) {
            throw new UpstreamUnavailable('atlas-live');
        }

        $ids = $unitId === null ? array_keys($points) : [$unitId];
        $units = [];
        foreach ($ids as $id) {
            $units[$id] = [
                'point' => $points[$id],
                'weather' => $weather['readings'][$id] ?? null,
                'air' => $air['readings'][$id] ?? null,
            ];
        }

        $observed = fn (string $part) => collect($units)->pluck("{$part}.observed_at")->filter()->sort()->last();

        return [
            'observed_at' => $observed('weather') ?? $observed('air'),
            'stale' => ($weather['stale'] ?? false) || ($air['stale'] ?? false),
            'sources' => [
                [
                    'key' => 'weather',
                    'name' => 'Open-Meteo',
                    'landing_url' => 'https://open-meteo.com/en/docs',
                    'licence' => OpenMeteo::LICENCE,
                    'licence_url' => OpenMeteo::LICENCE_URL,
                    'credit' => 'Weather data by Open-Meteo.com',
                    'note_ar' => null,
                    'observed_at' => $observed('weather'),
                    'stale' => $weather['stale'] ?? false,
                    'available' => $weather !== null,
                ],
                [
                    'key' => 'air',
                    'name' => 'Open-Meteo Air Quality (CAMS)',
                    'landing_url' => 'https://open-meteo.com/en/docs/air-quality-api',
                    'licence' => OpenMeteo::LICENCE,
                    'licence_url' => OpenMeteo::LICENCE_URL,
                    'credit' => 'Generated using Copernicus Atmosphere Monitoring Service information, via Open-Meteo.com',
                    'note_ar' => self::AIR_NOTE_AR,
                    'observed_at' => $observed('air'),
                    'stale' => $air['stale'] ?? false,
                    'available' => $air !== null,
                ],
            ],
            'units' => $units,
        ];
    }

    /**
     * One part's readings: fresh from the cache or the upstream; on failure the
     * last good answer marked stale; or null when there is none. An answer
     * whose points are all null is no answer: it is not cached as fresh, so it
     * cannot replace the last good reading.
     *
     * @param  callable(): array<string, array<string, mixed>|null>  $fetch
     * @return array{readings: array<string, array<string, mixed>|null>, stale: bool}|null
     */
    private function part(string $part, string $scope, int $ttl, callable $fetch): ?array
    {
        $key = self::KEY.":{$part}:{$scope}";
        $cached = Cache::get($key);
        if (is_array($cached)) {
            $readings = $cached['readings'] ?? null;

            return is_array($readings) && $this->hasReading($readings) ? $cached : null;
        }

        try {
            $readings = $fetch();
        } catch (UpstreamUnavailable $e) {
            report($e);
            $readings = null;
        }

        if (! is_array($readings) || ! $this->hasReading($readings)) {
            $last = Cache::get("{$key}:last");
            $answer = is_array($last) && $this->hasReading($last) ? ['readings' => $last, 'stale' => true] : ['readings' => null, 'stale' => true];
            Cache::put($key, $answer, self::RETRY_AFTER);

            return $answer['readings'] === null ? null : $answer;
        }

        $answer = ['readings' => $readings, 'stale' => false];
        Cache::put($key, $answer, $ttl);
        Cache::put("{$key}:last", $readings, self::LAST_TTL);

        return $answer;
    }

    /** Whether a part's answer carries at least one reading. */
    private function hasReading(array $readings): bool
    {
        return array_filter($readings, fn (mixed $reading) => $reading !== null) !== [];
    }

    /** @return array<string, array{lat: float, lng: float}> keyed by `gov:…`, in the official order */
    private function governoratePoints(): array
    {
        $governorates = Facts::governorates();
        usort($governorates, fn (array $a, array $b) => ((int) $a['sort_order']) <=> ((int) $b['sort_order']));

        $points = [];
        foreach ($governorates as $governorate) {
            $points[AtlasUnit::governorateId((string) $governorate['id'])] = [
                'lat' => (float) $governorate['lat'],
                'lng' => (float) $governorate['lng'],
            ];
        }

        return $points;
    }

    /**
     * A district's centre: its most populous community in the current DTM
     * round, which is where most of its people feel the weather (and is
     * almost always the district's seat). Null for an unknown district, or
     * when no DTM round is imported.
     *
     * @return array{lat: float, lng: float}|null
     */
    public function districtPoint(string $unitId): ?array
    {
        $version = rescue(
            fn () => AtlasDataset::query()->current()->where('source', AtlasIndicators::DTM)->value('version'),
            null,
            report: false,
        );
        if (! is_string($version) || ! preg_match('/^[a-z0-9-]+$/', $version)) {
            return null;
        }

        $centres = Cache::rememberForever(self::KEY.":centres:{$version}", fn () => $this->districtCentres($version));

        return $centres[$unitId] ?? null;
    }

    /** @return array<string, array{lat: float, lng: float}> keyed by `dist:…` */
    private function districtCentres(string $version): array
    {
        $path = ($this->directory ?? storage_path('app/seed_data/atlas'))."/dtm/{$version}/locations.csv";
        $handle = is_file($path) ? fopen($path, 'r') : false;
        if ($handle === false) {
            return [];
        }

        $header = fgetcsv($handle, escape: '') ?: [];
        $column = array_flip(array_map('strval', $header));
        foreach (['district_id', 'district_match', 'lon', 'lat', 'total_population'] as $required) {
            if (! isset($column[$required])) {
                fclose($handle);

                return [];
            }
        }

        $best = [];
        while (($cells = fgetcsv($handle, escape: '')) !== false) {
            if (count($cells) !== count($header)) {
                continue;
            }
            // A location placed by its sub-district (`admin3`) has no usable point; a `swapped` one has
            // its longitude and latitude the wrong way round in the file (scripts/atlas/lib/dtm.mjs).
            $match = $cells[$column['district_match']];
            if (! in_array($match, ['inside', 'nearest', 'swapped'], true)
                || ! is_numeric($cells[$column['lon']]) || ! is_numeric($cells[$column['lat']])) {
                continue;
            }
            [$lng, $lat] = [(float) $cells[$column['lon']], (float) $cells[$column['lat']]];
            if ($match === 'swapped') {
                [$lng, $lat] = [$lat, $lng];
            }
            $id = AtlasUnit::districtId((string) $cells[$column['district_id']]);
            $population = (int) $cells[$column['total_population']];
            if (! isset($best[$id]) || $population > $best[$id]['population']) {
                $best[$id] = ['population' => $population, 'lat' => $lat, 'lng' => $lng];
            }
        }
        fclose($handle);

        return array_map(fn (array $centre) => ['lat' => round($centre['lat'], 4), 'lng' => round($centre['lng'], 4)], $best);
    }
}
