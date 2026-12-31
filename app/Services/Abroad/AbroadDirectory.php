<?php

namespace App\Services\Abroad;

use App\Models\AbroadCountry;
use App\Models\AbroadResource;
use App\Services\Edge\CloudflareEdgePurge;
use App\Support\ArabicSearch;
use Illuminate\Support\Facades\Cache;

/**
 * The one reader of the Syrians-abroad directory. The pages, the public API
 * and the share previews all take their rows from here, so they cannot
 * disagree. Only active rows are public; an empty table is an empty directory.
 */
final class AbroadDirectory
{
    public const CACHE_KEY = 'abroad:public_v1';

    private const CACHE_SECONDS = 300;

    public static function forgetCache(): void
    {
        Cache::forget(self::CACHE_KEY);
        CloudflareEdgePurge::purgePaths(['/abroad', '/api/v1/abroad']);
    }

    /**
     * Active host countries in display order, with how many resources and
     * Syrian missions each one lists.
     *
     * @return list<array{slug: string, iso2: string, name_ar: string, name_en: string, resource_count: int, mission_count: int}>
     */
    public function countries(): array
    {
        return $this->snapshot()['countries'];
    }

    /**
     * One active country by its slug, or null.
     *
     * @return array{slug: string, iso2: string, name_ar: string, name_en: string, resource_count: int, mission_count: int}|null
     */
    public function country(string $slug): ?array
    {
        foreach ($this->countries() as $country) {
            if ($country['slug'] === $slug) {
                return $country;
            }
        }

        return null;
    }

    /**
     * Active resources in display order. `$country` is a country slug, `global`
     * for the resources that apply in every country, or null for all of them.
     *
     * @return list<array{slug: string, country: string|null, official_entity_id: string|null, kind: string, name_ar: string, name_original: string|null, name_original_lang: string|null, publisher: string|null, url: string, languages: list<string>, topics: list<string>, description_ar: string, channels: list<array{platform: string, url: string}>, internal_path: string|null, sensitive: bool, source_url: string, verified_at: string, verified_via: string}>
     */
    public function resources(?string $country = null): array
    {
        $all = $this->snapshot()['resources'];

        if ($country === null) {
            return $all;
        }

        $wanted = $country === 'global' ? null : $country;

        return array_values(array_filter($all, fn (array $r): bool => $r['country'] === $wanted));
    }

    /**
     * One active country with the resources listed for it, or null.
     *
     * @return array{slug: string, iso2: string, name_ar: string, name_en: string, resource_count: int, mission_count: int, resources: list<array{slug: string, country: string|null, official_entity_id: string|null, kind: string, name_ar: string, name_original: string|null, name_original_lang: string|null, publisher: string|null, url: string, languages: list<string>, topics: list<string>, description_ar: string, channels: list<array{platform: string, url: string}>, internal_path: string|null, sensitive: bool, source_url: string, verified_at: string, verified_via: string}>}|null
     */
    public function countryWithResources(string $slug): ?array
    {
        $country = $this->country($slug);

        return $country === null ? null : [...$country, 'resources' => $this->resources($slug)];
    }

    /**
     * Resources matching every given filter: a country slug (or `global`), a
     * kind, a topic, a language, and free text over the names, publisher and
     * description (Arabic spelling variants fold together).
     *
     * @param  array{country?: string|null, kind?: string|null, topic?: string|null, language?: string|null, q?: string|null}  $filters
     * @return list<array{slug: string, country: string|null, official_entity_id: string|null, kind: string, name_ar: string, name_original: string|null, name_original_lang: string|null, publisher: string|null, url: string, languages: list<string>, topics: list<string>, description_ar: string, channels: list<array{platform: string, url: string}>, internal_path: string|null, sensitive: bool, source_url: string, verified_at: string, verified_via: string}>
     */
    public function search(array $filters): array
    {
        $kind = $filters['kind'] ?? null;
        $topic = $filters['topic'] ?? null;
        $language = $filters['language'] ?? null;
        $q = trim((string) ($filters['q'] ?? ''));
        $needle = $q === '' ? null : ArabicSearch::fold($q);

        $matches = [];
        foreach ($this->resources($filters['country'] ?? null) as $r) {
            if ($kind !== null && $r['kind'] !== $kind) {
                continue;
            }
            if ($topic !== null && ! in_array($topic, $r['topics'], true)) {
                continue;
            }
            if ($language !== null && ! in_array($language, $r['languages'], true)) {
                continue;
            }
            if ($needle !== null && ! str_contains(
                ArabicSearch::fold(implode(' ', array_filter([$r['name_ar'], $r['name_original'], $r['publisher'], $r['description_ar']]))),
                $needle,
            )) {
                continue;
            }
            $matches[] = $r;
        }

        return $matches;
    }

    /** The most recent date any listed resource was checked, as YYYY-MM-DD. */
    public function lastVerifiedAt(): ?string
    {
        $dates = array_column($this->snapshot()['resources'], 'verified_at');

        return $dates === [] ? null : max($dates);
    }

    /**
     * @return array{countries: list<array{slug: string, iso2: string, name_ar: string, name_en: string, resource_count: int, mission_count: int}>, resources: list<array{slug: string, country: string|null, official_entity_id: string|null, kind: string, name_ar: string, name_original: string|null, name_original_lang: string|null, publisher: string|null, url: string, languages: list<string>, topics: list<string>, description_ar: string, channels: list<array{platform: string, url: string}>, internal_path: string|null, sensitive: bool, source_url: string, verified_at: string, verified_via: string}>}
     */
    private function snapshot(): array
    {
        return Cache::flexible(self::CACHE_KEY, [self::CACHE_SECONDS, self::CACHE_SECONDS * 2], function (): array {
            $countries = AbroadCountry::active()->ordered()->get();
            $slugById = $countries->pluck('slug', 'id')->all();

            $resources = AbroadResource::active()
                ->with('officialEntity:id,socials,is_active')
                ->ordered()
                ->get()
                // A resource whose country is inactive is not public either.
                ->filter(fn (AbroadResource $r): bool => $r->abroad_country_id === null || isset($slugById[$r->abroad_country_id]))
                ->map(fn (AbroadResource $r): array => self::present($r, $r->abroad_country_id === null ? null : $slugById[$r->abroad_country_id]))
                ->values()
                ->all();

            $counts = [];
            foreach ($resources as $resource) {
                if ($resource['country'] === null) {
                    continue;
                }
                $counts[$resource['country']]['resources'] = ($counts[$resource['country']]['resources'] ?? 0) + 1;
                if ($resource['kind'] === 'mission') {
                    $counts[$resource['country']]['missions'] = ($counts[$resource['country']]['missions'] ?? 0) + 1;
                }
            }

            return [
                'countries' => $countries->map(fn (AbroadCountry $c): array => [
                    'slug' => $c->slug,
                    'iso2' => $c->iso2,
                    'name_ar' => $c->name_ar,
                    'name_en' => $c->name_en,
                    'resource_count' => $counts[$c->slug]['resources'] ?? 0,
                    'mission_count' => $counts[$c->slug]['missions'] ?? 0,
                ])->values()->all(),
                'resources' => $resources,
            ];
        });
    }

    /**
     * @return array{slug: string, country: string|null, official_entity_id: string|null, kind: string, name_ar: string, name_original: string|null, name_original_lang: string|null, publisher: string|null, url: string, languages: list<string>, topics: list<string>, description_ar: string, channels: list<array{platform: string, url: string}>, internal_path: string|null, sensitive: bool, source_url: string, verified_at: string, verified_via: string}
     */
    private static function present(AbroadResource $r, ?string $countrySlug): array
    {
        return [
            'slug' => $r->slug,
            'country' => $countrySlug,
            'official_entity_id' => $r->official_entity_id,
            'kind' => $r->kind,
            'name_ar' => $r->name_ar,
            'name_original' => $r->name_original,
            'name_original_lang' => $r->name_original_lang,
            'publisher' => $r->publisher,
            'url' => $r->url,
            'languages' => array_values(array_map('strval', $r->languages ?? [])),
            'topics' => array_values(array_map('strval', $r->topics ?? [])),
            'description_ar' => $r->description_ar,
            'channels' => $r->resolvedChannels(),
            'internal_path' => $r->internal_path,
            'sensitive' => $r->sensitive,
            'source_url' => $r->source_url,
            'verified_at' => $r->verified_at->toDateString(),
            'verified_via' => $r->verified_via,
        ];
    }
}
