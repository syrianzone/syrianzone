<?php

namespace App\Support;

use stdClass;

/**
 * A user's device settings in the types the contract documents.
 *
 * The settings endpoint validates loosely typed input (`"1"` is a boolean,
 * `"33.51"` a number), so values are cast here before they are stored, and
 * again when they are read, which brings rows saved before the cast to the
 * same types. Keys the API doesn't know pass through unchanged.
 */
final class UserSettings
{
    private const BOOLEANS = ['showWeather', 'showPrayerTimes', 'showEvents', 'useCustomCoords', 'muslimUseCustomCoords'];

    private const FLOATS = ['customLat', 'customLon', 'muslimLat', 'muslimLon'];

    private const INTEGERS = ['muslimMethod', 'quranLastPage', 'quranLastJuz', 'quranPageAt', 'quranRadioBytes', 'quranRadioSeconds'];

    /**
     * @param  array<string, mixed>  $settings
     * @return array<string, mixed>
     */
    public static function normalize(array $settings): array
    {
        foreach ($settings as $key => $value) {
            if ($value === null) {
                continue;
            }

            $settings[$key] = match (true) {
                in_array($key, self::BOOLEANS, true) => filter_var($value, FILTER_VALIDATE_BOOL, FILTER_NULL_ON_FAILURE),
                in_array($key, self::FLOATS, true) => is_numeric($value) ? (float) $value : null,
                in_array($key, self::INTEGERS, true) => is_numeric($value) ? (int) $value : null,
                $key === 'prayerLog' => is_array($value) ? self::prayerLog($value) : null,
                default => $value,
            };
        }

        return $settings;
    }

    /**
     * The settings for a response: normalized, with every keyed map (the
     * settings, the prayer log and each of its days) a JSON object.
     *
     * @param  array<string, mixed>  $settings
     * @return array<string, mixed>|stdClass
     */
    public static function present(array $settings): array|stdClass
    {
        $settings = self::normalize($settings);

        if (is_array($settings['prayerLog'] ?? null)) {
            $days = [];
            foreach ($settings['prayerLog'] as $day => $prayers) {
                $days[$day] = is_array($prayers) ? JsonMap::of($prayers) : null;
            }
            $settings['prayerLog'] = JsonMap::of($days);
        }

        return JsonMap::of($settings);
    }

    /**
     * @param  array<array-key, mixed>  $log
     * @return array<array-key, array<array-key, bool>|null>
     */
    private static function prayerLog(array $log): array
    {
        foreach ($log as $day => $prayers) {
            if (! is_array($prayers)) {
                $log[$day] = null;

                continue;
            }
            foreach ($prayers as $prayer => $done) {
                $prayers[$prayer] = (bool) filter_var($done, FILTER_VALIDATE_BOOL);
            }
            $log[$day] = $prayers;
        }

        return $log;
    }
}
