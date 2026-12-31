<?php

namespace App\Services\Abroad;

use App\Support\Facts;
use Illuminate\Validation\Rule;

/**
 * Validation for the Syrians-abroad directory. The allowed kinds, topics and
 * languages are the keys of resources/data/abroad-vocabulary.json.
 */
final class AbroadRules
{
    /** @return list<string> */
    public static function kinds(): array
    {
        return self::keys('kinds');
    }

    /** @return list<string> */
    public static function topics(): array
    {
        return self::keys('topics');
    }

    /** @return list<string> */
    public static function languages(): array
    {
        return self::keys('languages');
    }

    /** @return list<string> */
    public static function channels(): array
    {
        return array_values(array_map('strval', Facts::json('abroad-vocabulary')['channels'] ?? []));
    }

    /** @return list<string> */
    public static function verifiedVia(): array
    {
        return self::keys('verified_via');
    }

    /**
     * Query of GET /api/v1/abroad/resources.
     *
     * @return array<string, list<mixed>>
     */
    public static function publicResourceIndex(): array
    {
        return [
            'country' => ['nullable', 'string', 'max:64', 'regex:/^[a-z0-9-]+$/'],
            'kind' => ['nullable', 'string', Rule::in(self::kinds())],
            'topic' => ['nullable', 'string', Rule::in(self::topics())],
            'language' => ['nullable', 'string', Rule::in(self::languages())],
            'q' => ['nullable', 'string', 'max:100'],
        ];
    }

    /**
     * Filters for the admin MCP listing tool.
     *
     * @return array<string, list<mixed>>
     */
    public static function adminFilters(): array
    {
        return [
            'country' => ['nullable', 'string', 'max:64', 'regex:/^[a-z0-9-]+$/'],
            'kind' => ['nullable', 'string', Rule::in(self::kinds())],
            'link_status' => ['nullable', 'string', Rule::in(['ok', 'blocked', 'broken', 'unreachable', 'unchecked'])],
            'is_active' => ['nullable', 'boolean'],
            'q' => ['nullable', 'string', 'max:100'],
        ];
    }

    /**
     * Creating a host country in the Syrians-abroad directory.
     *
     * @return array<string, list<mixed>>
     */
    public static function storeCountry(): array
    {
        return [
            'slug' => ['required', 'string', 'min:2', 'max:64', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/', Rule::notIn(['global'])],
            'iso2' => ['required', 'string', 'size:2', 'regex:/^[A-Za-z]{2}$/'],
            'name_ar' => ['required', 'string', 'min:2', 'max:200'],
            'name_en' => ['required', 'string', 'min:2', 'max:200'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * Creating a resource in the Syrians-abroad directory.
     *
     * @return array<string, list<mixed>>
     */
    public static function storeResource(): array
    {
        return [
            'slug' => ['nullable', 'string', 'max:96', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/'],
            'country' => ['nullable', 'string', 'max:64', 'regex:/^[a-z0-9-]+$/'],
            'official_entity_id' => ['nullable', 'string', 'max:255', Rule::exists('official_entities', 'id')],
            'kind' => ['required', 'string', Rule::in(self::kinds())],
            'name_ar' => ['required', 'string', 'min:2', 'max:200'],
            'name_original' => ['nullable', 'string', 'max:200'],
            'name_original_lang' => ['nullable', 'string', 'max:8'],
            'publisher' => ['nullable', 'string', 'max:200'],
            'url' => ['required', 'url:http,https', 'max:2048'],
            'languages' => ['required', 'array', 'min:1'],
            'languages.*' => ['required', 'string', Rule::in(self::languages())],
            'topics' => ['required', 'array', 'min:1'],
            'topics.*' => ['required', 'string', Rule::in(self::topics())],
            'description_ar' => ['required', 'string', 'min:10', 'max:1000'],
            'channels' => ['nullable', 'array', 'max:10'],
            'channels.*.platform' => ['required', 'string', Rule::in(self::channels())],
            'channels.*.url' => ['required', 'url:http,https', 'max:2048'],
            'internal_path' => ['nullable', 'string', 'max:255', 'regex:/^\/[a-zA-Z0-9\/_-]*$/'],
            'sensitive' => ['sometimes', 'boolean'],
            'source_url' => ['nullable', 'url:http,https', 'max:2048'],
            'verified_at' => ['nullable', 'date_format:Y-m-d'],
            'verified_via' => ['nullable', 'string', Rule::in(self::verifiedVia())],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * Updating an existing resource.
     *
     * @return array<string, list<mixed>>
     */
    public static function updateResource(): array
    {
        return [
            'country' => ['sometimes', 'nullable', 'string', 'max:64', 'regex:/^[a-z0-9-]+$/'],
            'official_entity_id' => ['sometimes', 'nullable', 'string', 'max:255', Rule::exists('official_entities', 'id')],
            'kind' => ['sometimes', 'required', 'string', Rule::in(self::kinds())],
            'name_ar' => ['sometimes', 'required', 'string', 'min:2', 'max:200'],
            'name_original' => ['sometimes', 'nullable', 'string', 'max:200'],
            'name_original_lang' => ['sometimes', 'nullable', 'string', 'max:8'],
            'publisher' => ['sometimes', 'nullable', 'string', 'max:200'],
            'url' => ['sometimes', 'required', 'url:http,https', 'max:2048'],
            'languages' => ['sometimes', 'required', 'array', 'min:1'],
            'languages.*' => ['required', 'string', Rule::in(self::languages())],
            'topics' => ['sometimes', 'required', 'array', 'min:1'],
            'topics.*' => ['required', 'string', Rule::in(self::topics())],
            'description_ar' => ['sometimes', 'required', 'string', 'min:10', 'max:1000'],
            'channels' => ['sometimes', 'nullable', 'array', 'max:10'],
            'channels.*.platform' => ['required', 'string', Rule::in(self::channels())],
            'channels.*.url' => ['required', 'url:http,https', 'max:2048'],
            'internal_path' => ['sometimes', 'nullable', 'string', 'max:255', 'regex:/^\/[a-zA-Z0-9\/_-]*$/'],
            'sensitive' => ['sometimes', 'boolean'],
            'source_url' => ['sometimes', 'nullable', 'url:http,https', 'max:2048'],
            'verified_at' => ['sometimes', 'nullable', 'date_format:Y-m-d'],
            'verified_via' => ['sometimes', 'nullable', 'string', Rule::in(self::verifiedVia())],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:100000'],
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * Toggling visibility of an existing resource.
     *
     * @return array<string, list<mixed>>
     */
    public static function toggleResource(): array
    {
        return [
            'is_active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * MCP toggle requires explicit slug and target visibility.
     *
     * @return array<string, list<mixed>>
     */
    public static function mcpToggleResource(): array
    {
        return [
            'slug' => ['required', 'string', 'max:96', 'regex:/^[a-z0-9-]+$/'],
            'is_active' => ['required', 'boolean'],
        ];
    }

    /**
     * MCP update requires the target slug plus any editable fields.
     *
     * @return array<string, list<mixed>>
     */
    public static function mcpUpdateResource(): array
    {
        return [
            'slug' => ['required', 'string', 'max:96', 'regex:/^[a-z0-9-]+$/'],
            ...self::updateResource(),
        ];
    }

    /** @return list<string> */
    private static function keys(string $list): array
    {
        return array_values(array_map(
            fn (array $item): string => (string) $item['key'],
            Facts::json('abroad-vocabulary')[$list] ?? [],
        ));
    }
}
