<?php

namespace App\Services\Abroad;

use App\Models\AbroadCountry;
use App\Models\AbroadResource;

/**
 * Canonical admin representation of Syrians-abroad countries and resources,
 * shared by the Inertia admin page, the admin JSON API, and the admin MCP tools.
 */
final class AbroadPresenter
{
    /**
     * @return array{id: int, slug: string, iso2: string, name_ar: string, name_en: string, sort_order: int, is_active: bool}
     */
    public function country(AbroadCountry $country): array
    {
        return [
            'id' => $country->id,
            'slug' => $country->slug,
            'iso2' => $country->iso2,
            'name_ar' => $country->name_ar,
            'name_en' => $country->name_en,
            'sort_order' => $country->sort_order,
            'is_active' => $country->is_active,
        ];
    }

    /**
     * @return array{slug: string, country: string|null, country_name_ar: string|null, kind: string, name_ar: string, name_original: string|null, name_original_lang: string|null, publisher: string|null, url: string, languages: list<string>, topics: list<string>, description_ar: string, channels: list<array{platform: string, url: string}>, internal_path: string|null, sensitive: bool, source_url: string, verified_at: string|null, verified_via: string, link_status: string|null, link_http_status: int|null, link_checked_at: string|null, sort_order: int, is_active: bool}
     */
    public function resource(AbroadResource $resource): array
    {
        $channels = [];
        foreach (is_array($resource->channels) ? $resource->channels : [] as $channel) {
            if (is_array($channel) && isset($channel['platform'], $channel['url'])) {
                $channels[] = [
                    'platform' => (string) $channel['platform'],
                    'url' => (string) $channel['url'],
                ];
            }
        }

        return [
            'slug' => $resource->slug,
            'country' => $resource->country?->slug,
            'country_name_ar' => $resource->country?->name_ar,
            'kind' => $resource->kind,
            'name_ar' => $resource->name_ar,
            'name_original' => $resource->name_original,
            'name_original_lang' => $resource->name_original_lang,
            'publisher' => $resource->publisher,
            'url' => $resource->url,
            'languages' => array_values(array_map('strval', $resource->languages ?? [])),
            'topics' => array_values(array_map('strval', $resource->topics ?? [])),
            'description_ar' => $resource->description_ar,
            'channels' => $channels,
            'internal_path' => $resource->internal_path,
            'sensitive' => (bool) $resource->sensitive,
            'source_url' => $resource->source_url,
            'verified_at' => $resource->verified_at?->toDateString(),
            'verified_via' => $resource->verified_via,
            'link_status' => $resource->link_status,
            'link_http_status' => $resource->link_http_status,
            'link_checked_at' => $resource->link_checked_at?->toIso8601String(),
            'sort_order' => (int) $resource->sort_order,
            'is_active' => (bool) $resource->is_active,
        ];
    }
}
