<?php

namespace App\Services\Jobs;

use App\Models\JobListing;
use App\Support\Facts;
use Illuminate\Validation\Rule;

/**
 * Validation for the jobs section. The allowed organisation types, fields and
 * employment types are the keys of resources/data/jobs-vocabulary.json.
 */
final class JobRules
{
    /** @return list<string> */
    public static function orgTypes(): array
    {
        return array_column(Facts::json('jobs-vocabulary')['org_types'], 'key');
    }

    /** @return list<string> */
    public static function fields(): array
    {
        return array_column(Facts::json('jobs-vocabulary')['fields'], 'key');
    }

    /** @return list<string> */
    public static function employmentTypes(): array
    {
        return array_column(Facts::json('jobs-vocabulary')['employment_types'], 'key');
    }

    /** @return list<string> */
    public static function governorates(): array
    {
        return array_column(Facts::governorates(), 'id');
    }

    /**
     * Query of GET /api/v1/jobs.
     *
     * @return array<string, list<mixed>>
     */
    public static function publicIndex(): array
    {
        return [
            'governorate' => ['nullable', 'string', Rule::in([...self::governorates(), 'abroad', 'remote'])],
            'field' => ['nullable', 'string', Rule::in(self::fields())],
            'org_type' => ['nullable', 'string', Rule::in(self::orgTypes())],
            'employment_type' => ['nullable', 'string', Rule::in(self::employmentTypes())],
            'q' => ['nullable', 'string', 'max:100'],
        ];
    }

    /**
     * Adding a job by hand.
     *
     * @return array<string, list<mixed>>
     */
    public static function store(): array
    {
        return [
            'title' => ['required', 'string', 'min:2', 'max:200'],
            'organization' => ['required', 'string', 'min:2', 'max:200'],
            'org_type' => ['required', 'string', Rule::in(self::orgTypes())],
            'unit' => ['nullable', 'string', 'max:200'],
            'field' => ['required', 'string', Rule::in(self::fields())],
            'employment_type' => ['nullable', 'string', Rule::in(self::employmentTypes())],
            'governorate' => ['nullable', 'string', Rule::in(self::governorates())],
            'place' => ['nullable', 'string', 'max:200'],
            'country' => ['nullable', 'string', 'max:64'],
            'is_remote' => ['sometimes', 'boolean'],
            'url' => ['required', 'url:http,https', 'max:2048'],
            'posted_at' => ['nullable', 'date_format:Y-m-d'],
            'deadline' => ['nullable', 'date_format:Y-m-d'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * Editing a job. Every field is optional; `status` closes or reopens it.
     *
     * @return array<string, list<mixed>>
     */
    public static function update(): array
    {
        $rules = array_map(
            fn (array $rule): array => $rule[0] === 'sometimes' ? $rule : ['sometimes', ...$rule],
            self::store(),
        );

        return [...$rules, 'status' => ['sometimes', 'string', Rule::in([JobListing::OPEN, JobListing::CLOSED])]];
    }

    /** @return array<string, list<mixed>> */
    public static function toggle(): array
    {
        return ['is_active' => ['sometimes', 'boolean']];
    }

    /**
     * Admin listing filters for MCP / admin queries.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminFilters(): array
    {
        return [
            'status' => ['sometimes', 'string', Rule::in([JobListing::OPEN, JobListing::CLOSED])],
            'origin' => ['sometimes', 'string', Rule::in([JobListing::ORIGIN_MANUAL, JobListing::ORIGIN_SYNC])],
            'is_active' => ['sometimes', 'boolean'],
            'field' => ['sometimes', 'string', Rule::in(self::fields())],
            'org_type' => ['sometimes', 'string', Rule::in(self::orgTypes())],
            'governorate' => ['sometimes', 'string', Rule::in([...self::governorates(), 'abroad', 'remote'])],
            'q' => ['sometimes', 'string', 'max:100'],
        ];
    }

    /**
     * MCP update requires the target slug plus any editable fields.
     *
     * @return array<string, list<mixed>>
     */
    public static function mcpUpdate(): array
    {
        return [
            'slug' => ['required', 'string', 'max:191'],
            ...self::update(),
        ];
    }

    /**
     * MCP toggle requires explicit slug and target visibility.
     *
     * @return array<string, list<mixed>>
     */
    public static function mcpToggle(): array
    {
        return [
            'slug' => ['required', 'string', 'max:191'],
            'is_active' => ['required', 'boolean'],
        ];
    }
}
