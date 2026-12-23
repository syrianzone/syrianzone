<?php

namespace App\Services\GovWeb;

use Illuminate\Validation\Rule;

/**
 * Shared validation rules and controlled vocabularies for the `/gov-web` observatory.
 */
final class GovWebRules
{
    /** @var list<string> */
    public const CATEGORIES = [
        'ministry',
        'governorate',
        'authority',
        'university',
        'govapp',
        'media',
        'embassy',
        'other',
    ];

    /** @var list<string> */
    public const HEALTH_STATUSES = [
        'up',
        'degraded',
        'down',
        'geo_blocked',
        'soft_404',
        'unchecked',
    ];

    /** @var list<string> */
    public const AUDIT_HEALTH_STATUSES = [
        'up',
        'degraded',
        'down',
        'geo_blocked',
        'soft_404',
    ];

    /**
     * Statuses of a site the scanner could not open, or that answered with a server error: there was no page to score.
     *
     * @var list<string>
     */
    public const UNOPENED_STATUSES = ['down', 'geo_blocked'];

    /** @var list<string> */
    public const VANTAGES = [
        'external',
        'syria',
        'combined',
    ];

    /** @var list<string> */
    public const RULE_STATUSES = [
        'pass',
        'fail',
        'warn',
        'na',
    ];

    /** @var list<string> */
    public const MANUAL_STATUSES = [
        'pass',
        'fail',
        'na',
    ];

    /**
     * Public API query filters for `GET /api/v1/gov-web`.
     *
     * @return array<string, list<mixed>>
     */
    public static function publicIndex(): array
    {
        return [
            'category' => ['nullable', 'string', Rule::in(self::CATEGORIES)],
            'health' => ['nullable', 'string', Rule::in(self::HEALTH_STATUSES)],
            'q' => ['nullable', 'string', 'max:120'],
        ];
    }

    /**
     * Admin / MCP listing filters.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminFilters(): array
    {
        return [
            'category' => ['nullable', 'string', Rule::in(self::CATEGORIES)],
            'health_status' => ['nullable', 'string', Rule::in(self::HEALTH_STATUSES)],
            'is_active' => ['nullable', 'boolean'],
            'q' => ['nullable', 'string', 'max:120'],
        ];
    }

    /**
     * Fetch a single tracked site by slug or UUID.
     *
     * @return array<string, list<mixed>>
     */
    public static function getSite(): array
    {
        return [
            'slug' => ['nullable', 'string', 'max:160', 'required_without:id'],
            'id' => ['nullable', 'string', 'max:64', 'required_without:slug'],
        ];
    }

    /**
     * Create or update a tracked government website.
     *
     * When updating an existing site (matched by slug or model), `name_ar`,
     * `url`, and `category` may be omitted so callers can update metadata such
     * as `notes_ar`, `is_active`, or `ministry_slug` without re-specifying or
     * overwriting upstream directory links.
     *
     * @return array<string, list<mixed>>
     */
    public static function upsertSite(bool $isExisting = false): array
    {
        $requiredRule = $isExisting ? ['sometimes', 'required'] : ['required'];

        return [
            'slug' => ['nullable', 'string', 'min:2', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'name_ar' => [...$requiredRule, 'string', 'min:2', 'max:255'],
            'name_en' => ['nullable', 'string', 'max:255'],
            'url' => [...$requiredRule, 'url:http,https', 'max:2048'],
            'category' => [...$requiredRule, 'string', Rule::in(self::CATEGORIES)],
            'official_entity_id' => ['nullable', 'string', 'max:255'],
            'gov_app_id' => ['nullable', 'string', 'max:255'],
            'syrian_site_id' => ['nullable', 'integer', Rule::exists('syrian_sites', 'id')],
            'ministry_slug' => ['nullable', 'string', 'max:100', 'regex:/^[a-z0-9-]+$/'],
            'is_active' => ['sometimes', 'boolean'],
            'notes_ar' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * Record a monthly or manual scan audit snapshot for a site.
     *
     * @return array<string, list<mixed>>
     */
    public static function recordAudit(): array
    {
        return [
            'slug' => ['required', 'string', 'max:160', 'regex:/^[a-z0-9-]+$/'],
            'target_url' => ['nullable', 'url:http,https', 'max:2048'],
            'run_month' => ['nullable', 'string', 'regex:/^\d{4}-\d{2}$/'],
            'checked_at' => ['nullable', 'date'],
            'vantage' => ['nullable', 'string', Rule::in(self::VANTAGES)],
            'health_status' => ['required', 'string', Rule::in(self::AUDIT_HEALTH_STATUSES)],
            'http_status' => ['nullable', 'integer', 'min:100', 'max:599'],
            'final_url' => ['nullable', 'url:http,https', 'max:2048'],
            'response_time_ms' => ['nullable', 'integer', 'min:0', 'max:300000'],
            'tls_valid' => ['nullable', 'boolean'],
            'tls_expires_at' => ['nullable', 'date_format:Y-m-d'],
            'overall_score' => ['nullable', 'integer', 'min:0', 'max:100'],
            'automated_score' => ['nullable', 'integer', 'min:0', 'max:100'],
            'axis_scores' => ['nullable', 'array'],
            'axis_scores.identity_domain' => ['nullable', 'integer', 'min:0', 'max:100'],
            'axis_scores.security_tls' => ['nullable', 'integer', 'min:0', 'max:100'],
            'axis_scores.design_accessibility' => ['nullable', 'integer', 'min:0', 'max:100'],
            'axis_scores.content_services' => ['nullable', 'integer', 'min:0', 'max:100'],
            'rule_results' => ['nullable', 'array', 'max:200'],
            'rule_results.*.rule_id' => ['required', 'string', 'max:100'],
            'rule_results.*.status' => ['required', 'string', Rule::in(self::RULE_STATUSES)],
            'rule_results.*.detail' => ['nullable', 'string', 'max:1000'],
            'rule_results.*.value' => ['nullable'],
            'axe_violations_count' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'axe_summary' => ['nullable', 'array'],
            'soft_404_flags' => ['nullable', 'array', 'max:50'],
            'soft_404_flags.*' => ['string', 'max:255'],
            'scanner_version' => ['nullable', 'string', 'max:40'],
            'notes_ar' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * Record a scan audit snapshot when `slug` comes from the route parameter.
     *
     * @return array<string, list<mixed>>
     */
    public static function recordAuditBody(): array
    {
        $rules = self::recordAudit();
        unset($rules['slug']);

        return $rules;
    }

    /**
     * Update human-verified manual compliance checks on a site.
     *
     * @return array<string, list<mixed>>
     */
    public static function updateManualChecks(): array
    {
        return [
            'slug' => ['required', 'string', 'max:160', 'regex:/^[a-z0-9-]+$/'],
            'expected_url' => ['nullable', 'string', 'url:http,https', 'max:2048'],
            'checks' => ['required', 'array', 'min:1', 'max:100'],
            'checks.*.rule_id' => ['required', 'string', 'max:100'],
            'checks.*.status' => ['required', 'string', Rule::in(self::MANUAL_STATUSES)],
            'checks.*.note_ar' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * Update manual compliance checks when `slug` comes from the route parameter.
     *
     * @return array<string, list<mixed>>
     */
    public static function updateManualChecksBody(): array
    {
        $rules = self::updateManualChecks();
        unset($rules['slug']);

        return $rules;
    }
}
