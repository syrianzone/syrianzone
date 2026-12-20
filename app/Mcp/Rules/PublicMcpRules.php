<?php

namespace App\Mcp\Rules;

use App\Models\Atlas\AtlasUnit;
use App\Services\Civic\CivicRules;
use App\Services\GovWeb\GovWebRules;
use App\Services\Places\PlaceRules;
use App\Services\Polls\PollRules;
use App\Support\Facts;
use App\Support\Governorates;
use Illuminate\Validation\Rule;

/**
 * Input validation rules for the read-only Public MCP server (`/mcp/public`).
 *
 * Composes module Rules classes with optional single-record detail parameters
 * (`id`, `slug`, `number`, `member_number`) so public MCP tools stay thin and
 * strictly aligned with Public API v1 validation.
 */
final class PublicMcpRules
{
    /**
     * @return array<string, mixed>
     */
    public static function promises(): array
    {
        return [
            'number' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
            'state' => ['sometimes', 'nullable', 'string', 'max:64'],
            'sector' => ['sometimes', 'nullable', 'string', 'max:64'],
            'governorate' => ['sometimes', 'nullable', 'string', Rule::in(Governorates::slugs())],
            'speaker_id' => ['sometimes', 'nullable', 'string', 'max:64'],
            'institution_id' => ['sometimes', 'nullable', 'string', 'max:64'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function crossings(): array
    {
        return [
            ...CivicRules::publicCrossingIndex(),
            'slug' => ['sometimes', 'nullable', 'string', 'max:128', 'regex:/^[a-z0-9-]+$/'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function officials(): array
    {
        return [
            'slug' => ['sometimes', 'nullable', 'string', 'max:160', 'regex:/^[a-z0-9-]+$/'],
            'movements' => ['sometimes', 'boolean'],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
            'status' => ['sometimes', 'nullable', 'string', 'max:32'],
            'tier' => ['sometimes', 'nullable', 'string', 'max:64'],
            'institution_id' => ['sometimes', 'nullable', 'string', 'max:64'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function govApps(): array
    {
        return [
            'id' => ['sometimes', 'nullable', 'string', 'max:128', 'regex:/^[A-Za-z0-9_-]+$/'],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function govWebSites(): array
    {
        return [
            ...GovWebRules::publicIndex(),
            'slug' => ['sometimes', 'nullable', 'string', 'max:160', 'regex:/^[a-z0-9-]+$/'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function syrianSites(): array
    {
        return [
            ...CivicRules::publicSiteIndex(),
            'slug' => ['sometimes', 'nullable', 'string', 'max:128', 'regex:/^[a-z0-9-]+$/'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function houseMembers(): array
    {
        return [
            ...CivicRules::publicHouseIndex(),
            'member_number' => ['sometimes', 'nullable', 'string', 'max:64', 'regex:/^[0-9A-Za-z-]+$/'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function places(): array
    {
        return [
            'id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'category' => ['sometimes', 'nullable', 'string', Rule::in(PlaceRules::categories())],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
            'sort' => ['sometimes', 'nullable', 'string', Rule::in(['newest', 'popular'])],
            'governorate' => ['sometimes', 'nullable', 'string', Rule::in(array_column(Facts::governorates(), 'id'))],
            'page' => ['sometimes', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function transit(): array
    {
        return [
            'city_id' => ['sometimes', 'nullable', 'string', 'max:64'],
            'q' => ['sometimes', 'nullable', 'string', 'max:100'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function atlas(): array
    {
        return [
            'level' => ['sometimes', 'nullable', 'string', Rule::in([AtlasUnit::LEVEL_GOVERNORATE, AtlasUnit::LEVEL_DISTRICT])],
            'unit' => ['sometimes', 'nullable', 'string', 'max:80', 'regex:/^'.\App\Services\Atlas\AtlasRules::UNIT_PATTERN.'$/'],
            'include_history' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function polls(): array
    {
        return [
            'slug' => ['sometimes', 'nullable', 'string', 'max:120'],
            'status' => ['sometimes', 'nullable', 'string', Rule::in([...PollRules::STATUSES, PollRules::DB_STATUS_ALIAS])],
            'include_scores' => ['sometimes', 'boolean'],
        ];
    }
}
