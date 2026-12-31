<?php

namespace App\Services\Alerts;

use App\Support\Facts;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

final class EmergencyAlertRules
{
    public static function sourceUrl(?string $value, int $maxLength = 1000): ?string
    {
        $url = trim($value ?? '');
        if (strlen($url) > $maxLength || filter_var($url, FILTER_VALIDATE_URL) === false) {
            return null;
        }

        $parts = parse_url($url);
        if (! is_array($parts) || strtolower($parts['scheme'] ?? '') !== 'https'
            || isset($parts['user']) || isset($parts['pass']) || ($parts['port'] ?? 443) !== 443) {
            return null;
        }

        $host = strtolower($parts['host'] ?? '');
        $allowed = (array) config('alerts.allowed_hosts', []);

        return in_array($host, $allowed, true) ? $url : null;
    }

    public const SCOPES = ['active', 'archive', 'all'];

    public const SEVERITIES = ['Extreme', 'Severe', 'Moderate', 'Minor', 'Unknown'];

    public const CATEGORIES = [
        'Geo', 'Met', 'Safety', 'Security', 'Rescue', 'Fire',
        'Health', 'Env', 'Transport', 'Infra', 'CBRNE', 'Other',
    ];

    public const LIFECYCLE_STATUSES = ['active', 'upcoming', 'expired', 'cancelled', 'superseded'];

    public static function normalizeIndexQuery(Request $request): void
    {
        $value = $request->query('include_superseded');
        if (in_array($value, ['true', 'false', '1', '0'], true)) {
            $request->merge(['include_superseded' => $value === 'true' || $value === '1']);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public static function publicIndex(): array
    {
        $governorateIds = array_values(array_filter(array_map(
            static fn (array $gov): string => (string) ($gov['id'] ?? ''),
            Facts::governorates(),
        )));

        return [
            'scope' => ['nullable', 'string', Rule::in(self::SCOPES)],
            'severity' => ['nullable', 'string', Rule::in(self::SEVERITIES)],
            'category' => ['nullable', 'string', Rule::in(self::CATEGORIES)],
            'governorate' => ['nullable', 'string', Rule::in([...$governorateIds, 'nationwide'])],
            'status' => ['nullable', 'string', Rule::in(self::LIFECYCLE_STATUSES)],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
            'q' => ['nullable', 'string', 'max:120'],
            'include_superseded' => ['nullable', 'boolean'],
            'severities' => ['nullable', 'array', 'list', 'max:5'],
            'severities.*' => ['filled', 'string', Rule::in(self::SEVERITIES)],
            'categories' => ['nullable', 'array', 'list', 'max:12'],
            'categories.*' => ['filled', 'string', Rule::in(self::CATEGORIES)],
            'governorates' => ['nullable', 'array', 'list', 'max:15'],
            'governorates.*' => ['filled', 'string', Rule::in([...$governorateIds, 'nationwide'])],
            'statuses' => ['nullable', 'array', 'list', 'max:5'],
            'statuses.*' => ['filled', 'string', Rule::in(self::LIFECYCLE_STATUSES)],
            'page' => ['nullable', 'integer', 'min:1'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:50'],
        ];
    }
}
