<?php

namespace App\Services\Population;

use App\Models\Population\PopulationDemographic;
use App\Models\Population\PopulationEnvironmentalLog;
use App\Models\Population\PopulationRainfall;
use App\Support\JsonMap;
use Illuminate\Support\Facades\Cache;

/**
 * The population atlas's two public datasets: the master data (demographic
 * figures by source, and rainfall by year) and the environmental report.
 * Both are remembered for an hour (PopulationCache).
 */
final class PopulationAtlas
{
    private const REMEMBER_SECONDS = 3600;

    /**
     * Demographic figures and rainfall.
     *
     * `groups` is keyed by data type (`population`, `idp`, `environmental`,
     * ...), each a list of sources whose `cities` map a city name to its
     * figure. `rainfall_data` is keyed by governorate p-code, each a list of
     * years. Both are JSON objects, also when empty.
     *
     * @return array{
     *     groups: array<string, list<array{source_id: int, note?: string|null, date?: string|null, source_url?: string|null, cities: array<string, int>}>>,
     *     rainfall_data: array<string, list<array{year: int, rainfall: float, rainfall_avg: float}>>
     * }
     */
    public function master(): array
    {
        $data = Cache::remember(PopulationCache::MASTER, self::REMEMBER_SECONDS, fn () => $this->buildMaster());

        return [
            'groups' => JsonMap::of($data['groups']),
            'rainfall_data' => JsonMap::of($data['rainfall_data']),
        ];
    }

    /**
     * The environmental report: per city, the stored weather and climate
     * readings, with country-level context and a summary.
     *
     * `cities` is keyed by city name. A city's six readings are objects whose
     * keys appear only when the weather source answered for them; a reading
     * with nothing in it is `{}`.
     *
     * @return array{
     *     metadata: array{country: string, report_date: string, data_sources: list<string>, cities_analyzed: int},
     *     cities: array<string, array{
     *         coordinates: array{latitude: float, longitude: float},
     *         population: int|null,
     *         current_conditions: array{temperature_celsius?: float|null, feels_like_celsius?: float|null, humidity_percent?: float|null, precipitation_mm?: float, wind_speed_kmh?: float, wind_direction_degrees?: float|null, pressure_msl_hpa?: float|null, pressure_surface_hpa?: float|null, cloud_cover_percent?: float|null, weather_description?: string},
     *         daily_forecast_summary: array{tomorrow_max_temp_c?: float|null, tomorrow_min_temp_c?: float|null, tomorrow_precipitation_mm?: float|null},
     *         climate_trends: array{temperature_trend_celsius?: float, temperature_change_rate_per_year?: float, rainfall_trend_mm?: float, average_annual_rainfall_mm?: float, avg_surface_pressure_hpa?: float},
     *         air_quality: array{estimated?: bool, method?: string, factors?: array{wind_speed_m_s: float, humidity_percent: float, cloud_cover_percent: float, pressure_msl_hpa: float}, estimated_aqi?: int, category?: string, health_recommendation?: string},
     *         drought_risk: array{dry_season_months?: list<int>, wet_season_months?: list<int>, annual_precipitation_mm?: float, drought_risk?: string, classification?: string},
     *         historical_summary: array{period_start?: string|null, period_end?: string|null, avg_max_temp_c?: float, avg_min_temp_c?: float, total_precipitation_mm?: float, max_wind_speed_kmh?: float, avg_surface_pressure_hpa?: float}
     *     }>,
     *     country_level: array{
     *         world_bank_climate_data: array{status: string},
     *         climate_context: array{classification: string, main_climate_challenges: list<string>, key_water_basins: list<string>}
     *     },
     *     summary: array{total_cities_analyzed: int, data_collection_date: string, key_findings: list<string>, recommendations: list<string>}
     * }
     */
    public function environment(): array
    {
        $report = Cache::remember(PopulationCache::ENVIRONMENT, self::REMEMBER_SECONDS, fn () => $this->buildEnvironment());

        // A reading with nothing in it is stored as an empty array: send it as
        // the object it is, like a filled one.
        foreach ($report['cities'] as $city => $entry) {
            foreach (['current_conditions', 'daily_forecast_summary', 'climate_trends', 'air_quality', 'drought_risk', 'historical_summary'] as $reading) {
                $report['cities'][$city][$reading] = JsonMap::of(is_array($entry[$reading] ?? null) ? $entry[$reading] : []);
            }
        }
        $report['cities'] = JsonMap::of($report['cities']);

        return $report;
    }

    /**
     * @return array{groups: array<string, mixed>, rainfall_data: array<string, mixed>}
     */
    private function buildMaster(): array
    {
        $demographics = PopulationDemographic::select('data_type', 'source_id', 'note', 'date', 'source_url', 'city_name', 'value')->get();
        $grouped = [];

        foreach ($demographics as $item) {
            $type = $item->data_type;
            $sourceId = $item->source_id;

            if (! isset($grouped[$type][$sourceId])) {
                $grouped[$type][$sourceId] = [
                    'source_id' => $sourceId,
                    'note' => $item->note,
                    'date' => $item->date ? $item->date->format('Y-m-d') : null,
                    'source_url' => $item->source_url,
                    'cities' => [],
                ];
            }

            $grouped[$type][$sourceId]['cities'][$item->city_name] = $item->value;
        }

        $formattedDemographics = [];
        foreach ($grouped as $type => $sources) {
            $formattedDemographics[$type] = array_values($sources);
        }

        $envLogs = PopulationEnvironmentalLog::pluck('city_name')->toArray();

        if (! empty($envLogs)) {
            $envCities = [];
            foreach ($envLogs as $city) {
                $envCities[$city] = 1;
            }

            $envAvailability = [
                [
                    'source_id' => 1,
                    'cities' => $envCities,
                ],
            ];

            if (! isset($formattedDemographics['environmental'])) {
                $formattedDemographics['environmental'] = $envAvailability;
            }
        }

        $rainfall = PopulationRainfall::select('pcode', 'year', 'rainfall', 'rainfall_avg')->orderBy('year')->get();
        $rainfallData = [];

        foreach ($rainfall as $item) {
            if (! isset($rainfallData[$item->pcode])) {
                $rainfallData[$item->pcode] = [];
            }

            $rainfallData[$item->pcode][] = [
                'year' => $item->year,
                'rainfall' => $item->rainfall,
                'rainfall_avg' => $item->rainfall_avg,
            ];
        }

        return [
            'groups' => $formattedDemographics,
            'rainfall_data' => $rainfallData,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function buildEnvironment(): array
    {
        $envLogs = PopulationEnvironmentalLog::select('city_name', 'lat', 'lon', 'population_ref', 'current_conditions', 'forecast_summary', 'climate_trends', 'air_quality', 'drought_risk', 'historical_summary')->get();
        $citiesData = [];

        foreach ($envLogs as $log) {
            $citiesData[$log->city_name] = [
                'coordinates' => [
                    'latitude' => $log->lat,
                    'longitude' => $log->lon,
                ],
                'population' => $log->population_ref,
                'current_conditions' => $log->current_conditions,
                'daily_forecast_summary' => $log->forecast_summary,
                'climate_trends' => $log->climate_trends,
                'air_quality' => $log->air_quality,
                'drought_risk' => $log->drought_risk,
                'historical_summary' => $log->historical_summary,
            ];
        }

        $metadata = [
            'country' => 'Syria',
            'report_date' => now()->toIso8601String(),
            'data_sources' => ['Open-Meteo', 'NASA POWER', 'World Bank Climate API'],
            'cities_analyzed' => count($citiesData),
        ];

        $countryLevel = [
            'world_bank_climate_data' => [
                'status' => 'Data available via SyriaClimateService',
            ],
            'climate_context' => [
                'classification' => 'Mostly semi-arid to arid',
                'main_climate_challenges' => [
                    'Water scarcity and declining groundwater levels',
                    'Increasing drought frequency and severity',
                    'Rising temperatures and heat waves',
                    'Rainfall pattern changes affecting agriculture',
                    'Air quality concerns in urban areas',
                ],
                'key_water_basins' => [
                    'Euphrates River Basin',
                    'Orontes River Basin',
                    'Yarmouk River Basin',
                    'Barada and Awaj Basin',
                    'Coastal Basin',
                ],
            ],
        ];

        $droughtHighCount = collect($citiesData)
            ->pluck('drought_risk.drought_risk')
            ->filter(fn ($r) => in_array($r, ['High', 'Very High']))
            ->count();

        $aqiPoorCount = collect($citiesData)
            ->pluck('air_quality.estimated_aqi')
            ->filter(fn ($aqi) => $aqi > 75)
            ->count();

        $keyFindings = [
            "{$droughtHighCount}/".count($citiesData).' cities at high/very high drought risk',
            "{$aqiPoorCount}/".count($citiesData).' cities with poor air quality conditions',
            'Generated by Laravel Climate Service at '.now()->toDateTimeString(),
        ];

        $summary = [
            'total_cities_analyzed' => count($citiesData),
            'data_collection_date' => now()->toIso8601String(),
            'key_findings' => $keyFindings,
            'recommendations' => [
                'Implement water conservation and efficient irrigation systems',
                'Develop drought-resistant agricultural practices',
                'Monitor air quality in major urban centers',
                'Enhance early warning systems for extreme weather events',
                'Invest in renewable energy to reduce pollution',
            ],
        ];

        return [
            'metadata' => $metadata,
            'cities' => $citiesData,
            'country_level' => $countryLevel,
            'summary' => $summary,
        ];
    }
}
