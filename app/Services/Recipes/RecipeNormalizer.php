<?php

namespace App\Services\Recipes;

/**
 * Normalises legacy and user-submitted recipe JSON structures into a single
 * canonical shape shared by the DB, API presenters, OpenAPI contract, SSR, and
 * Schema.org JSON-LD.
 *
 * Legacy Wasfatna recipes used 3 shapes for `steps` (flat string list,
 * associative phase map, and list of `{name, items}` objects) and 3 shapes for
 * `time_needed` (`null`, `{"raw": "..."}`, and Arabic phase-keyed maps).
 */
final class RecipeNormalizer
{
    /**
     * Normalize `steps` to `list<array{name: string|null, items: list<string>}>`.
     *
     * @return list<array{name: string|null, items: list<string>}>
     */
    public static function steps(mixed $raw): array
    {
        if (! is_array($raw) || $raw === []) {
            return [];
        }

        if (array_is_list($raw)) {
            $first = $raw[0];

            // Shape A: flat list of strings
            if (is_string($first)) {
                $items = self::cleanStringList($raw);

                return $items === [] ? [] : [['name' => null, 'items' => $items]];
            }

            // Shape B: canonical list of `{name, items}` groups
            $groups = [];
            foreach ($raw as $entry) {
                if (is_string($entry)) {
                    $trimmed = trim($entry);
                    if ($trimmed !== '') {
                        $groups[] = ['name' => null, 'items' => [$trimmed]];
                    }

                    continue;
                }

                if (! is_array($entry)) {
                    continue;
                }

                $items = self::cleanStringList($entry['items'] ?? ($entry['steps'] ?? []));
                if ($items === []) {
                    continue;
                }

                $name = isset($entry['name']) && is_string($entry['name']) ? trim($entry['name']) : null;
                $groups[] = [
                    'name' => $name !== '' ? $name : null,
                    'items' => $items,
                ];
            }

            return $groups;
        }

        // Shape C: associative phase map `{"التحضير": ["..."], ...}`
        $groups = [];
        foreach ($raw as $groupName => $groupSteps) {
            $items = is_array($groupSteps)
                ? self::cleanStringList($groupSteps)
                : (is_string($groupSteps) && trim($groupSteps) !== '' ? [trim($groupSteps)] : []);

            if ($items === []) {
                continue;
            }

            $name = trim((string) $groupName);
            $groups[] = [
                'name' => $name !== '' ? $name : null,
                'items' => $items,
            ];
        }

        return $groups;
    }

    /**
     * Normalize `time_needed` to `list<array{label: string, value: string}>`.
     *
     * @return list<array{label: string, value: string}>
     */
    public static function timeNeeded(mixed $raw): array
    {
        if ($raw === null || $raw === '') {
            return [];
        }

        if (is_string($raw)) {
            $trimmed = self::westernDigits(trim($raw));

            return $trimmed === '' ? [] : [['label' => 'الوقت الكلي', 'value' => $trimmed]];
        }

        if (! is_array($raw) || $raw === []) {
            return [];
        }

        if (array_is_list($raw)) {
            $out = [];
            foreach ($raw as $entry) {
                if (is_array($entry) && isset($entry['value']) && is_scalar($entry['value'])) {
                    $value = self::westernDigits(trim((string) $entry['value']));
                    if ($value === '') {
                        continue;
                    }
                    $label = isset($entry['label']) && is_scalar($entry['label'])
                        ? trim((string) $entry['label'])
                        : 'الوقت الكلي';
                    $out[] = [
                        'label' => $label === '' || $label === 'raw' ? 'الوقت الكلي' : $label,
                        'value' => $value,
                    ];
                }
            }

            return $out;
        }

        // Associative map (`{"raw": "30 دقيقة"}` or `{"التحضير": "15 دقيقة", "الطبخ": "45 دقيقة"}`)
        $out = [];
        foreach ($raw as $label => $value) {
            if (! is_scalar($value)) {
                continue;
            }
            $cleanValue = self::westernDigits(trim((string) $value));
            $cleanLabel = trim((string) $label);
            if ($cleanValue === '' && $cleanLabel === '') {
                continue;
            }
            if ($cleanValue === '') {
                $cleanValue = self::westernDigits($cleanLabel);
                $cleanLabel = 'الوقت الكلي';
            } elseif ($cleanLabel === '' || $cleanLabel === 'raw') {
                $cleanLabel = 'الوقت الكلي';
            }
            $out[] = [
                'label' => $cleanLabel,
                'value' => $cleanValue,
            ];
        }

        return $out;
    }

    /**
     * Replace Eastern Arabic-Indic digits with Western 0-9 digits.
     */
    public static function westernDigits(string $text): string
    {
        return str_replace(
            ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩', '۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'],
            ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
            $text,
        );
    }

    /**
     * Best-effort parser from normalized `time_needed` items to an ISO-8601
     * duration string (e.g. `PT45M`, `PT1H30M`) for Schema.org `Recipe.totalTime`.
     * Returns null when the free-text durations cannot be summed reliably.
     *
     * @param  list<array{label: string, value: string}>  $times
     */
    public static function totalIsoDuration(array $times): ?string
    {
        $totalMinutes = 0;

        foreach ($times as $entry) {
            $text = self::westernDigits($entry['value']);
            $matched = false;

            if (preg_match('/(\d+)\s*(?:ساعة|ساعات|ساعه|ساعتين|hour|hours|hr|hrs|h)\b/u', $text, $m)) {
                $totalMinutes += ((int) $m[1]) * 60;
                $matched = true;
            } elseif (preg_match('/\bساعتين\b|\bساعتان\b/u', $text)) {
                $totalMinutes += 120;
                $matched = true;
            } elseif (preg_match('/\bنصف\s*ساعة\b|\bنص\s*ساعة\b|\bنصف\s*ساعه\b/u', $text)) {
                $totalMinutes += 30;
                $matched = true;
            } elseif (preg_match('/\bربع\s*ساعة\b|\bربع\s*ساعه\b/u', $text)) {
                $totalMinutes += 15;
                $matched = true;
            } elseif (preg_match('/\bساعة\b|\bساعه\b/u', $text)) {
                $totalMinutes += 60;
                $matched = true;
            }

            if (preg_match('/(\d+)\s*(?:دقيقة|دقائق|دقيقه|min|mins|minute|minutes|m)\b/u', $text, $m)) {
                $totalMinutes += (int) $m[1];
                $matched = true;
            }

            if (! $matched && preg_match('/^\s*(\d+)\s*$/', $text, $m)) {
                $totalMinutes += (int) $m[1];
            }
        }

        if ($totalMinutes <= 0 || $totalMinutes > 24 * 60 * 7) {
            return null;
        }

        $hours = intdiv($totalMinutes, 60);
        $minutes = $totalMinutes % 60;

        if ($hours > 0 && $minutes > 0) {
            return "PT{$hours}H{$minutes}M";
        }

        return $hours > 0 ? "PT{$hours}H" : "PT{$minutes}M";
    }

    /**
     * @return list<string>
     */
    private static function cleanStringList(mixed $raw): array
    {
        if (! is_array($raw)) {
            return [];
        }

        $out = [];
        foreach ($raw as $item) {
            if (is_string($item)) {
                $trimmed = trim($item);
                if ($trimmed !== '') {
                    $out[] = $trimmed;
                }
            }
        }

        return $out;
    }
}
