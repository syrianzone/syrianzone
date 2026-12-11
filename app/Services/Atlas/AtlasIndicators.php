<?php

namespace App\Services\Atlas;

use App\Models\Atlas\AtlasIndicator;

/**
 * What each atlas measure is: its group, the source that feeds it, the page's
 * wording (doc 06 § Copy), its kind and its colour scale. `atlas:import` and
 * `AtlasIndicatorSeeder` write these rows; the importers then write each
 * measure's class breaks, which the legend and the map fills both read.
 *
 * Scales: `sequential` and `diverging` get breaks; `categorical` has fixed
 * ones; `none` is a figure for the card and the table, never a map fill.
 */
final class AtlasIndicators
{
    public const DTM = 'dtm-baseline';

    public const WORLDPOP = 'worldpop';

    public const RAINFALL = 'wfp-rainfall';

    public const CLIMATE = 'era5-climate';

    public const ADMIN = 'admin-divisions';

    public const AIR = 'open-meteo-air';

    public const WEATHER = 'open-meteo-weather';

    /** Rainfall against normal, in % of normal: very dry, dry, near normal, wet, very wet. */
    public const PERCENT_OF_NORMAL_BREAKS = [60, 85, 115, 140];

    /** The temperature now, in °C: cold, cool, mild, warm, hot. */
    public const TEMPERATURE_NOW_BREAKS = [5, 15, 25, 35];

    /** The US AQI's six published categories (good … hazardous). */
    public const US_AQI_BREAKS = [51, 101, 151, 201, 301];

    /**
     * @var list<array{key: string, group: string, source: string, label_ar: string, unit_ar: string|null, kind: string, scale: string, decimals: int}>
     */
    public const DEFINITIONS = [
        // Population (DTM).
        ['key' => 'population_total', 'group' => 'population', 'source' => self::DTM, 'label_ar' => 'عدد السكان (تقدير)', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'density', 'group' => 'population', 'source' => self::DTM, 'label_ar' => 'الكثافة السكانية', 'unit_ar' => 'نسمة/كم²', 'kind' => 'density', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'population_modelled', 'group' => 'population', 'source' => self::WORLDPOP, 'label_ar' => 'عدد السكان (نموذج WorldPop)', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'density_modelled', 'group' => 'population', 'source' => self::WORLDPOP, 'label_ar' => 'الكثافة السكانية (نموذج WorldPop)', 'unit_ar' => 'نسمة/كم²', 'kind' => 'density', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'residents', 'group' => 'population', 'source' => self::DTM, 'label_ar' => 'المقيمون', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'none', 'decimals' => 0],

        // Displacement and return (DTM).
        ['key' => 'idps', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'النازحون داخلياً', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'idp_returnees', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'العائدون من النزوح', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'idp_returnees_year', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'العائدون من النزوح منذ مطلع العام', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'none', 'decimals' => 0],
        ['key' => 'abroad_arrivals', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'العائدون من الخارج', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'abroad_arrivals_origin', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'العائدون من الخارج إلى مناطقهم الأصلية', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'none', 'decimals' => 0],
        ['key' => 'abroad_arrivals_elsewhere', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'العائدون من الخارج إلى مناطق أخرى', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'none', 'decimals' => 0],
        ['key' => 'abroad_arrivals_year', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'العائدون من الخارج منذ مطلع العام', 'unit_ar' => 'نسمة', 'kind' => 'count', 'scale' => 'none', 'decimals' => 0],
        ['key' => 'idp_share', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'نسبة النازحين', 'unit_ar' => '%', 'kind' => 'ratio', 'scale' => 'sequential', 'decimals' => 1],
        ['key' => 'returns_per_1000', 'group' => 'displacement', 'source' => self::DTM, 'label_ar' => 'العائدون لكل 1,000 نسمة', 'unit_ar' => 'لكل 1,000 نسمة', 'kind' => 'per_1000', 'scale' => 'sequential', 'decimals' => 0],

        // Climate: rainfall (WFP, CHIRPS).
        ['key' => 'rainfall_season_mm', 'group' => 'climate', 'source' => self::RAINFALL, 'label_ar' => 'هطول الموسم', 'unit_ar' => 'مم منذ 1 أيلول', 'kind' => 'mm', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'rainfall_season_normal_mm', 'group' => 'climate', 'source' => self::RAINFALL, 'label_ar' => 'معدل هطول الموسم حتى الآن', 'unit_ar' => 'مم', 'kind' => 'mm', 'scale' => 'none', 'decimals' => 0],
        ['key' => 'rainfall_pct_normal', 'group' => 'climate', 'source' => self::RAINFALL, 'label_ar' => 'الهطول مقارنةً بالمعدل', 'unit_ar' => '%', 'kind' => 'percent_of_normal', 'scale' => 'diverging', 'decimals' => 0],

        // Climate: the last 12 months at each governorate capital (ERA5).
        ['key' => 'temperature_12m_c', 'group' => 'climate', 'source' => self::CLIMATE, 'label_ar' => 'متوسط الحرارة في آخر 12 شهراً', 'unit_ar' => '°م', 'kind' => 'celsius', 'scale' => 'none', 'decimals' => 1],
        ['key' => 'temperature_anomaly_c', 'group' => 'climate', 'source' => self::CLIMATE, 'label_ar' => 'الحرارة مقارنةً بمعدل 1991–2020', 'unit_ar' => '°م', 'kind' => 'celsius_delta', 'scale' => 'none', 'decimals' => 1],
        ['key' => 'precipitation_12m_mm', 'group' => 'climate', 'source' => self::CLIMATE, 'label_ar' => 'هطول آخر 12 شهراً', 'unit_ar' => 'مم', 'kind' => 'mm', 'scale' => 'none', 'decimals' => 0],
        ['key' => 'precipitation_12m_pct_normal', 'group' => 'climate', 'source' => self::CLIMATE, 'label_ar' => 'هطول آخر 12 شهراً مقارنةً بمعدل 1991–2020', 'unit_ar' => '%', 'kind' => 'percent_of_normal', 'scale' => 'none', 'decimals' => 0],

        // Climate: the weather and air quality now, live and never stored (AtlasLive); defined here
        // for their fixed classes, so the legend and the fills read them like every other measure.
        ['key' => 'temperature_now_c', 'group' => 'climate', 'source' => self::WEATHER, 'label_ar' => 'الحرارة الآن', 'unit_ar' => '°م', 'kind' => 'celsius_now', 'scale' => 'diverging', 'decimals' => 0],
        ['key' => 'us_aqi', 'group' => 'climate', 'source' => self::AIR, 'label_ar' => 'جودة الهواء', 'unit_ar' => 'مؤشر AQI الأمريكي', 'kind' => 'aqi', 'scale' => 'categorical', 'decimals' => 0],

        // Administration (the official report).
        ['key' => 'admin_units', 'group' => 'admin', 'source' => self::ADMIN, 'label_ar' => 'عدد الوحدات الإدارية', 'unit_ar' => 'وحدة', 'kind' => 'count', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'subdistricts', 'group' => 'admin', 'source' => self::ADMIN, 'label_ar' => 'عدد النواحي', 'unit_ar' => 'ناحية', 'kind' => 'count', 'scale' => 'sequential', 'decimals' => 0],
        ['key' => 'area_km2', 'group' => 'admin', 'source' => self::ADMIN, 'label_ar' => 'المساحة', 'unit_ar' => 'كم²', 'kind' => 'km2', 'scale' => 'sequential', 'decimals' => 0],
    ];

    /** Kinds whose values may be below zero. */
    public const SIGNED_KINDS = ['celsius', 'celsius_delta', 'celsius_now'];

    /** Writes the definitions. Breaks written by an import are kept; fixed breaks are (re)written here, and a measure that is no map fill has none. */
    public static function sync(): void
    {
        foreach (self::DEFINITIONS as $order => $definition) {
            $indicator = AtlasIndicator::query()->firstOrNew(['key' => $definition['key']]);
            $indicator->fill($definition + ['sort_order' => $order + 1]);
            $fixed = self::fixedBreaks($definition['kind']);
            if ($definition['scale'] === 'none') {
                $indicator->breaks = null;
            } elseif ($fixed !== null) {
                $indicator->breaks = ['governorate' => $fixed, 'district' => $fixed];
            }
            $indicator->save();
        }
    }

    /** @return list<int|float>|null */
    public static function fixedBreaks(string $kind): ?array
    {
        return match ($kind) {
            'percent_of_normal' => self::PERCENT_OF_NORMAL_BREAKS,
            'celsius_now' => self::TEMPERATURE_NOW_BREAKS,
            'aqi' => self::US_AQI_BREAKS,
            default => null,
        };
    }

    /** @return list<string> */
    public static function keysOf(string $source): array
    {
        return array_values(array_map(
            fn (array $definition) => $definition['key'],
            array_filter(self::DEFINITIONS, fn (array $definition) => $definition['source'] === $source),
        ));
    }

    /** @return array{key: string, group: string, source: string, label_ar: string, unit_ar: string|null, kind: string, scale: string, decimals: int}|null */
    public static function definition(string $key): ?array
    {
        foreach (self::DEFINITIONS as $definition) {
            if ($definition['key'] === $key) {
                return $definition;
            }
        }

        return null;
    }
}
