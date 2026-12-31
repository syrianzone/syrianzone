<?php

namespace App\Services\Universities;

use App\Models\City;
use App\Models\GovWebSite;
use App\Models\OfficialEntity;
use App\Models\University;
use App\Support\ArabicSearch;
use App\Support\CanonicalHost;
use App\Support\Facts;
use App\Support\JsonMap;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Canonical reader for the Syrian Universities directory (`/universities` and
 * `/universities/{slug}`), cross-linking live SyOfficial logos/socials,
 * GovWeb health scores, Governorates, Ministry of Higher Education, Transit,
 * and university job portals without duplicating their records.
 */
final class UniversityDirectory
{
    private const GENERATION_KEY = 'universities:published:generation';

    private const CACHE_TTL = 3600;

    private function generation(): string
    {
        return Cache::rememberForever(self::GENERATION_KEY, fn (): string => (string) Str::uuid());
    }

    public function forget(): void
    {
        Cache::forever(self::GENERATION_KEY, (string) Str::uuid());
    }

    /**
     * All active universities hydrated with their active campuses, live
     * SyOfficial entity (logo + socials), GovWeb status, and job portal link.
     *
     * @return list<array{id: int, slug: string, url: string, official_entity_id: string|null, sector: string, name_ar: string, name_en: string, short_name: string|null, aliases: list<string>, founded_year: int|null, website_url: string|null, logo_url: string|null, socials: array<string, string>, gov_web: array{slug: string, url: string, score: int|null, health_status: string}|null, jobs_portal_url: string|null, briefing_ar: string, briefing_en: string|null, highlights: list<string>, fee_tier: string, fees_summary_ar: string, fees_annual_range_syp: string|null, fees_annual_range_usd: string|null, fees_notes_ar: string|null, fees_academic_year: string|null, fees_source_url: string|null, languages: list<string>, admission_note_ar: string|null, data_status: string, governorate_ids: list<string>, campuses_count: int, campuses: list<array{id: int, slug: string, university_slug: string, is_primary: bool, campus_label_ar: string|null, campus_label_en: string|null, name_ar: string, name_en: string, governorate_id: string, governorate_ar: string, city_ar: string, city_en: string|null, lat: float, lng: float, google_maps_query_ar: string|null, address_ar: string|null, phones: list<string>, email: string|null, briefing_ar: string, highlights: list<string>, majors: list<array{name_ar: string, name_en: string, degree_ar: string, duration_years: int|null, note_ar: string|null}>, facilities: list<string>, fees_notes_ar: string|null, transit_url: string|null, transit_city_ar: string|null}>}>
     */
    public function all(): array
    {
        if (! Schema::hasTable('universities') || ! Schema::hasTable('university_campuses')) {
            return [];
        }

        return Cache::remember('universities:all:'.$this->generation(), self::CACHE_TTL, function (): array {
            $universities = University::query()
                ->active()
                ->ordered()
                ->with(['campuses' => fn ($q) => $q->active()->orderBy('order_column')->orderBy('id')])
                ->get();

            if ($universities->isEmpty()) {
                return [];
            }

            $officialIds = $universities->pluck('official_entity_id')->filter()->unique()->values()->all();
            $officialById = ($officialIds !== [] && Schema::hasTable('official_entities'))
                ? OfficialEntity::query()
                    ->whereIn('id', $officialIds)
                    ->where('is_active', true)
                    ->get()
                    ->keyBy('id')
                : collect();

            $govWebByEntity = [];
            $govWebByHost = [];
            if (Schema::hasTable('gov_web_sites')) {
                $sites = GovWebSite::query()
                    ->where('is_active', true)
                    ->where(function ($q) use ($officialIds): void {
                        $q->where('category', 'university');
                        if ($officialIds !== []) {
                            $q->orWhereIn('official_entity_id', $officialIds);
                        }
                    })
                    ->get(['slug', 'official_entity_id', 'canonical_host', 'latest_score', 'latest_health_status']);

                foreach ($sites as $site) {
                    $payload = [
                        'slug' => (string) $site->slug,
                        'url' => '/gov-web/'.$site->slug,
                        'score' => $site->latest_score !== null ? (int) $site->latest_score : null,
                        'health_status' => (string) ($site->latest_health_status ?: 'unchecked'),
                    ];
                    if ($site->official_entity_id) {
                        $govWebByEntity[(string) $site->official_entity_id] = $payload;
                    }
                    if ($site->canonical_host) {
                        $govWebByHost[strtolower((string) $site->canonical_host)] = $payload;
                    }
                }
            }

            $jobPortalByHost = $this->jobPortalsByHost();
            $transitCitiesByGov = $this->transitCitiesByGovernorate();
            $govMetaById = [];
            foreach (Facts::governorates() as $gov) {
                $govMetaById[$gov['id']] = $gov;
            }

            $result = [];
            foreach ($universities as $uni) {
                /** @var OfficialEntity|null $entity */
                $entity = $uni->official_entity_id ? $officialById->get($uni->official_entity_id) : null;
                $socials = [];
                if (is_array($entity?->socials)) {
                    foreach ($entity->socials as $k => $v) {
                        if (is_string($k) && is_string($v) && trim($v) !== '') {
                            $socials[$k] = trim($v);
                        }
                    }
                }

                $websiteUrl = $uni->website_url ?: ($socials['website'] ?? null);
                $host = is_string($websiteUrl) ? CanonicalHost::extract($websiteUrl) : '';

                $logo = $this->cleanLogo($entity?->image);
                $govWeb = ($uni->official_entity_id && isset($govWebByEntity[$uni->official_entity_id]))
                    ? $govWebByEntity[$uni->official_entity_id]
                    : ($host !== '' && isset($govWebByHost[$host]) ? $govWebByHost[$host] : null);

                $campuses = [];
                foreach ($uni->campuses as $campus) {
                    $govInfo = $govMetaById[$campus->governorate_id] ?? null;
                    $transitCity = $transitCitiesByGov[$campus->governorate_id] ?? null;

                    $campuses[] = [
                        'id' => (int) $campus->id,
                        'slug' => (string) $campus->slug,
                        'university_slug' => (string) $uni->slug,
                        'is_primary' => (bool) $campus->is_primary,
                        'campus_label_ar' => $campus->campus_label_ar,
                        'campus_label_en' => $campus->campus_label_en,
                        'name_ar' => (string) $campus->name_ar,
                        'name_en' => (string) $campus->name_en,
                        'governorate_id' => (string) $campus->governorate_id,
                        'governorate_ar' => (string) ($govInfo['name_ar'] ?? $campus->governorate_id),
                        'city_ar' => (string) $campus->city_ar,
                        'city_en' => $campus->city_en,
                        'lat' => (float) $campus->lat,
                        'lng' => (float) $campus->lng,
                        'google_maps_query_ar' => $campus->google_maps_query_ar,
                        'address_ar' => $campus->address_ar,
                        'phones' => array_values((array) ($campus->phones ?? [])),
                        'email' => $campus->email,
                        'briefing_ar' => $campus->briefing_ar ?: (string) $uni->briefing_ar,
                        'highlights' => array_values((array) ($campus->highlights ?: $uni->highlights ?: [])),
                        'majors' => array_values((array) ($campus->majors ?? [])),
                        'facilities' => array_values((array) ($campus->facilities ?? [])),
                        'fees_notes_ar' => $campus->fees_notes_ar ?: $uni->fees_notes_ar,
                        'transit_url' => $transitCity ? '/transit/city/'.$transitCity['id'] : null,
                        'transit_city_ar' => $transitCity['name_ar'] ?? null,
                    ];
                }

                if ($campuses === []) {
                    continue;
                }

                $governorateIds = array_values(array_unique(array_column($campuses, 'governorate_id')));

                $result[] = [
                    'id' => (int) $uni->id,
                    'slug' => (string) $uni->slug,
                    'url' => '/universities/'.$uni->slug,
                    'official_entity_id' => $uni->official_entity_id,
                    'sector' => (string) $uni->sector,
                    'name_ar' => (string) $uni->name_ar,
                    'name_en' => (string) $uni->name_en,
                    'short_name' => $uni->short_name,
                    'aliases' => array_values((array) ($uni->aliases ?? [])),
                    'founded_year' => $uni->founded_year,
                    'website_url' => $websiteUrl,
                    'logo_url' => $logo,
                    'socials' => JsonMap::of($socials),
                    'gov_web' => $govWeb,
                    'jobs_portal_url' => $host !== '' ? ($jobPortalByHost[$host] ?? null) : null,
                    'briefing_ar' => (string) $uni->briefing_ar,
                    'briefing_en' => $uni->briefing_en,
                    'highlights' => array_values((array) ($uni->highlights ?? [])),
                    'fee_tier' => (string) $uni->fee_tier,
                    'fees_summary_ar' => (string) $uni->fees_summary_ar,
                    'fees_annual_range_syp' => $uni->fees_annual_range_syp,
                    'fees_annual_range_usd' => $uni->fees_annual_range_usd,
                    'fees_notes_ar' => $uni->fees_notes_ar,
                    'fees_academic_year' => $uni->fees_academic_year,
                    'fees_source_url' => $uni->fees_source_url,
                    'languages' => array_values((array) ($uni->languages ?? ['ar'])),
                    'admission_note_ar' => $uni->admission_note_ar,
                    'data_status' => (string) $uni->data_status,
                    'governorate_ids' => $governorateIds,
                    'campuses_count' => count($campuses),
                    'campuses' => $campuses,
                ];
            }

            return $result;
        });
    }

    /**
     * Props for the interactive hub (`/universities`).
     *
     * @return array<string, mixed>
     */
    public function forHub(): array
    {
        $universities = $this->all();
        $campuses = [];
        $sectorUniCounts = ['public' => 0, 'private' => 0, 'higher_institute' => 0, 'virtual' => 0];
        $governorateCampusCounts = [];

        foreach ($universities as $uni) {
            $sectorUniCounts[$uni['sector']] = ($sectorUniCounts[$uni['sector']] ?? 0) + 1;

            foreach ($uni['campuses'] as $campus) {
                $governorateCampusCounts[$campus['governorate_id']] = ($governorateCampusCounts[$campus['governorate_id']] ?? 0) + 1;

                $campuses[] = [
                    'id' => $campus['id'],
                    'slug' => $campus['slug'],
                    'university_slug' => $uni['slug'],
                    'university_url' => $uni['url'],
                    'university_name_ar' => $uni['name_ar'],
                    'university_name_en' => $uni['name_en'],
                    'short_name' => $uni['short_name'],
                    'aliases' => $uni['aliases'],
                    'sector' => $uni['sector'],
                    'founded_year' => $uni['founded_year'],
                    'logo_url' => $uni['logo_url'],
                    'website_url' => $uni['website_url'],
                    'socials' => $uni['socials'],
                    'gov_web' => $uni['gov_web'],
                    'fee_tier' => $uni['fee_tier'],
                    'fees_summary_ar' => $uni['fees_summary_ar'],
                    'fees_annual_range_syp' => $uni['fees_annual_range_syp'],
                    'fees_annual_range_usd' => $uni['fees_annual_range_usd'],
                    'fees_notes_ar' => $campus['fees_notes_ar'] ?: $uni['fees_notes_ar'],
                    'fees_academic_year' => $uni['fees_academic_year'],
                    'languages' => $uni['languages'],
                    'admission_note_ar' => $uni['admission_note_ar'],
                    'data_status' => $uni['data_status'],
                    'is_multi_campus' => $uni['campuses_count'] > 1,
                    'campuses_count' => $uni['campuses_count'],
                    'campus_label_ar' => $campus['campus_label_ar'],
                    'name_ar' => $campus['name_ar'],
                    'name_en' => $campus['name_en'],
                    'governorate_id' => $campus['governorate_id'],
                    'governorate_ar' => $campus['governorate_ar'],
                    'city_ar' => $campus['city_ar'],
                    'lat' => $campus['lat'],
                    'lng' => $campus['lng'],
                    'google_maps_query_ar' => $campus['google_maps_query_ar'],
                    'address_ar' => $campus['address_ar'],
                    'phones' => $campus['phones'],
                    'email' => $campus['email'],
                    'briefing_ar' => $campus['briefing_ar'],
                    'highlights' => $campus['highlights'],
                    'majors' => $campus['majors'],
                    'facilities' => $campus['facilities'],
                    'transit_url' => $campus['transit_url'],
                    'transit_city_ar' => $campus['transit_city_ar'],
                ];
            }
        }

        $governorates = [];
        foreach (Facts::governorates() as $gov) {
            $count = $governorateCampusCounts[$gov['id']] ?? 0;
            if ($count > 0) {
                $governorates[] = [
                    'id' => $gov['id'],
                    'name_ar' => $gov['name_ar'],
                    'name_en' => $gov['name_en'],
                    'lat' => (float) $gov['lat'],
                    'lng' => (float) $gov['lng'],
                    'count' => $count,
                ];
            }
        }

        $meta = Facts::json('universities')['meta'] ?? [];

        return [
            'campuses' => $campuses,
            'governorates' => $governorates,
            'stats' => [
                'universities' => count($universities),
                'campuses' => count($campuses),
                'governorates' => count($governorates),
                'public' => $sectorUniCounts['public'],
                'private' => $sectorUniCounts['private'],
                'higher_institute' => $sectorUniCounts['higher_institute'],
                'virtual' => $sectorUniCounts['virtual'],
            ],
            'meta' => [
                'fees_academic_year' => (string) ($meta['feesAcademicYear'] ?? ''),
                'fees_disclaimer_ar' => (string) ($meta['feesDisclaimerAr'] ?? ''),
                'last_reviewed' => (string) ($meta['lastReviewed'] ?? ''),
                'attribution' => $meta['attribution'] ?? null,
            ],
        ];
    }

    /**
     * Find one university by slug for `/universities/{slug}`.
     *
     * @return array{university: array{id: int, slug: string, url: string, official_entity_id: string|null, sector: string, name_ar: string, name_en: string, short_name: string|null, aliases: list<string>, founded_year: int|null, website_url: string|null, logo_url: string|null, socials: array<string, string>, gov_web: array{slug: string, url: string, score: int|null, health_status: string}|null, jobs_portal_url: string|null, briefing_ar: string, briefing_en: string|null, highlights: list<string>, fee_tier: string, fees_summary_ar: string, fees_annual_range_syp: string|null, fees_annual_range_usd: string|null, fees_notes_ar: string|null, fees_academic_year: string|null, fees_source_url: string|null, languages: list<string>, admission_note_ar: string|null, data_status: string, governorate_ids: list<string>, campuses_count: int, campuses: list<array{id: int, slug: string, university_slug: string, is_primary: bool, campus_label_ar: string|null, campus_label_en: string|null, name_ar: string, name_en: string, governorate_id: string, governorate_ar: string, city_ar: string, city_en: string|null, lat: float, lng: float, google_maps_query_ar: string|null, address_ar: string|null, phones: list<string>, email: string|null, briefing_ar: string, highlights: list<string>, majors: list<array{name_ar: string, name_en: string, degree_ar: string, duration_years: int|null, note_ar: string|null}>, facilities: list<string>, fees_notes_ar: string|null, transit_url: string|null, transit_city_ar: string|null}>}, related: list<array{slug: string, url: string, name_ar: string, short_name: string|null, sector: string, fee_tier: string, logo_url: string|null, city_ar: string, campuses_count: int}>, related_by_governorate: array<string, list<array{slug: string, url: string, name_ar: string, short_name: string|null, sector: string, fee_tier: string, logo_url: string|null, city_ar: string, campuses_count: int}>>, meta: array{fees_academic_year: string, fees_disclaimer_ar: string, last_reviewed: string, attribution: array{project: string, authorHandle: string, repoUrl: string, liveUrl?: string, noteAr: string}|null}}|null
     */
    public function forUniversity(string $slug): ?array
    {
        $all = $this->all();
        $found = null;
        foreach ($all as $uni) {
            if ($uni['slug'] === $slug) {
                $found = $uni;
                break;
            }
        }

        if ($found === null) {
            return null;
        }

        $primaryGov = $found['campuses'][0]['governorate_id'] ?? null;
        $relatedByGovernorate = [];

        foreach ($found['governorate_ids'] as $govId) {
            $govRelated = [];
            foreach ($all as $other) {
                if ($other['slug'] === $found['slug']) {
                    continue;
                }
                if (! in_array($govId, $other['governorate_ids'], true)) {
                    continue;
                }
                $matchingCampus = null;
                foreach ($other['campuses'] as $campus) {
                    if ($campus['governorate_id'] === $govId) {
                        $matchingCampus = $campus;
                        break;
                    }
                }
                $relatedUrl = $other['url'];
                if ($other['campuses_count'] > 1 && $matchingCampus !== null && ! $matchingCampus['is_primary']) {
                    $relatedUrl .= '?campus='.$matchingCampus['slug'];
                }
                $govRelated[] = [
                    'slug' => $other['slug'],
                    'url' => $relatedUrl,
                    'name_ar' => $other['name_ar'],
                    'short_name' => $other['short_name'],
                    'sector' => $other['sector'],
                    'fee_tier' => $other['fee_tier'],
                    'logo_url' => $other['logo_url'],
                    'city_ar' => $matchingCampus['city_ar'] ?? ($other['campuses'][0]['city_ar'] ?? ''),
                    'campuses_count' => $other['campuses_count'],
                ];
            }
            $relatedByGovernorate[$govId] = array_slice($govRelated, 0, 6);
        }

        $related = $primaryGov !== null ? ($relatedByGovernorate[$primaryGov] ?? []) : [];

        $meta = Facts::json('universities')['meta'] ?? [];

        return [
            'university' => $found,
            'related' => $related,
            'related_by_governorate' => $relatedByGovernorate,
            'meta' => [
                'fees_academic_year' => (string) ($meta['feesAcademicYear'] ?? ''),
                'fees_disclaimer_ar' => (string) ($meta['feesDisclaimerAr'] ?? ''),
                'last_reviewed' => (string) ($meta['lastReviewed'] ?? ''),
                'attribution' => $meta['attribution'] ?? null,
            ],
        ];
    }

    /**
     * When someone opens a campus slug under `/universities/{slug}`, resolve its
     * parent university slug so we can redirect to `/universities/{parent}?campus={campus}`.
     *
     * @return array{university_slug: string, campus_slug: string}|null
     */
    public function resolveCampusRedirect(string $campusSlug): ?array
    {
        foreach ($this->all() as $uni) {
            foreach ($uni['campuses'] as $campus) {
                if ($campus['slug'] === $campusSlug && $uni['slug'] !== $campusSlug) {
                    return [
                        'university_slug' => $uni['slug'],
                        'campus_slug' => $campus['slug'],
                    ];
                }
            }
        }

        return null;
    }

    /**
     * Compact list of campuses in a governorate for `/governorates/{id}`.
     *
     * @return list<array{slug: string, campus_slug: string, name_ar: string, campus_label_ar: string|null, sector: string, fee_tier: string, city_ar: string, url: string}>
     */
    public function forGovernorate(string $governorateId): array
    {
        $items = [];
        foreach ($this->all() as $uni) {
            foreach ($uni['campuses'] as $campus) {
                if ($campus['governorate_id'] !== $governorateId) {
                    continue;
                }
                $query = $uni['campuses_count'] > 1 ? '?campus='.$campus['slug'] : '';
                $items[] = [
                    'slug' => $uni['slug'],
                    'campus_slug' => $campus['slug'],
                    'name_ar' => $uni['name_ar'],
                    'campus_label_ar' => $uni['campuses_count'] > 1 ? $campus['campus_label_ar'] : null,
                    'sector' => $uni['sector'],
                    'fee_tier' => $uni['fee_tier'],
                    'city_ar' => $campus['city_ar'],
                    'url' => $uni['url'].$query,
                ];
            }
        }

        return $items;
    }

    /**
     * Summary for `/ministries/higher-education`.
     *
     * @return array{universities_count: int, campuses_count: int, public_count: int, private_count: int, higher_institutes_count: int, virtual_count: int, featured: list<array{slug: string, name_ar: string, sector: string, url: string}>}
     */
    public function forMinistryHigherEducation(): array
    {
        $all = $this->all();
        $campuses = 0;
        $public = 0;
        $private = 0;
        $institutes = 0;
        $virtual = 0;
        $featured = [];

        foreach ($all as $uni) {
            $campuses += $uni['campuses_count'];
            match ($uni['sector']) {
                'public' => $public++,
                'private' => $private++,
                'higher_institute' => $institutes++,
                'virtual' => $virtual++,
                default => null,
            };
            if (in_array($uni['sector'], ['public', 'higher_institute', 'virtual'], true)) {
                $featured[] = [
                    'slug' => $uni['slug'],
                    'name_ar' => $uni['name_ar'],
                    'sector' => $uni['sector'],
                    'url' => $uni['url'],
                ];
            }
        }

        return [
            'universities_count' => count($all),
            'campuses_count' => $campuses,
            'public_count' => $public,
            'private_count' => $private,
            'higher_institutes_count' => $institutes,
            'virtual_count' => $virtual,
            'featured' => $featured,
        ];
    }

    /**
     * Filtered public API list (`GET /api/v1/universities`).
     *
     * @param  array{sector?: ?string, governorate?: ?string, fee_tier?: ?string, q?: ?string}  $filters
     * @return list<array{id: int, slug: string, url: string, official_entity_id: string|null, sector: string, name_ar: string, name_en: string, short_name: string|null, aliases: list<string>, founded_year: int|null, website_url: string|null, logo_url: string|null, socials: array<string, string>, gov_web: array{slug: string, url: string, score: int|null, health_status: string}|null, jobs_portal_url: string|null, briefing_ar: string, briefing_en: string|null, highlights: list<string>, fee_tier: string, fees_summary_ar: string, fees_annual_range_syp: string|null, fees_annual_range_usd: string|null, fees_notes_ar: string|null, fees_academic_year: string|null, fees_source_url: string|null, languages: list<string>, admission_note_ar: string|null, data_status: string, governorate_ids: list<string>, campuses_count: int, campuses: list<array{id: int, slug: string, university_slug: string, is_primary: bool, campus_label_ar: string|null, campus_label_en: string|null, name_ar: string, name_en: string, governorate_id: string, governorate_ar: string, city_ar: string, city_en: string|null, lat: float, lng: float, google_maps_query_ar: string|null, address_ar: string|null, phones: list<string>, email: string|null, briefing_ar: string, highlights: list<string>, majors: list<array{name_ar: string, name_en: string, degree_ar: string, duration_years: int|null, note_ar: string|null}>, facilities: list<string>, fees_notes_ar: string|null, transit_url: string|null, transit_city_ar: string|null}>}>
     */
    public function forApiList(array $filters = []): array
    {
        $sector = $filters['sector'] ?? null;
        $governorate = $filters['governorate'] ?? null;
        $feeTier = $filters['fee_tier'] ?? null;
        $q = isset($filters['q']) ? ArabicSearch::fold((string) $filters['q']) : '';

        return array_values(array_filter($this->all(), function (array $uni) use ($sector, $governorate, $feeTier, $q): bool {
            if ($sector !== null && $sector !== '' && $uni['sector'] !== $sector) {
                return false;
            }
            if ($feeTier !== null && $feeTier !== '' && $uni['fee_tier'] !== $feeTier) {
                return false;
            }
            if ($governorate !== null && $governorate !== '' && ! in_array($governorate, $uni['governorate_ids'], true)) {
                return false;
            }
            if ($q !== '') {
                $haystackParts = [
                    $uni['name_ar'],
                    $uni['name_en'],
                    $uni['short_name'] ?? '',
                    ...$uni['aliases'],
                    $uni['briefing_ar'],
                ];
                foreach ($uni['campuses'] as $campus) {
                    $haystackParts[] = $campus['city_ar'];
                    $haystackParts[] = $campus['governorate_ar'];
                    foreach ($campus['majors'] as $major) {
                        $haystackParts[] = (string) ($major['name_ar'] ?? '');
                        $haystackParts[] = (string) ($major['name_en'] ?? '');
                    }
                }
                $haystack = ArabicSearch::fold(implode(' ', $haystackParts));
                if (! str_contains($haystack, $q)) {
                    return false;
                }
            }

            return true;
        }));
    }

    /**
     * Resolve a university target for `DirectorySuggestionService`.
     *
     * @return array{id: string, label: string}|null
     */
    public function resolveSuggestionTarget(string $slugOrId): ?array
    {
        foreach ($this->all() as $uni) {
            if ($uni['slug'] === $slugOrId || (string) $uni['id'] === $slugOrId) {
                return ['id' => $uni['slug'], 'label' => $uni['name_ar']];
            }
        }

        return null;
    }

    private function cleanLogo(?string $image): ?string
    {
        if ($image === null || trim($image) === '') {
            return null;
        }
        if (str_contains($image, 'placeholder.webp')) {
            return null;
        }

        return $image;
    }

    /** @return array<string, string> canonical_host => portal url */
    private function jobPortalsByHost(): array
    {
        $map = [];
        try {
            $portals = Facts::json('job-sources')['portals'] ?? [];
            foreach ($portals as $portal) {
                if (($portal['org_type'] ?? '') !== 'university') {
                    continue;
                }
                $url = (string) ($portal['url'] ?? '');
                $host = CanonicalHost::extract($url);
                if ($host !== '' && $url !== '') {
                    $map[$host] = $url;
                }
            }
        } catch (\Throwable) {
            // Non-critical cross-link.
        }

        return $map;
    }

    /** @return array<string, array{id: string, name_ar: string}> governorate_id => city */
    private function transitCitiesByGovernorate(): array
    {
        if (! Schema::hasTable('cities')) {
            return [];
        }

        $map = [];
        foreach (City::query()->get(['id', 'name_ar', 'name_en']) as $city) {
            $gov = Facts::governorateByAnyName((string) ($city->id ?: $city->name_ar ?: $city->name_en));
            if ($gov !== null) {
                $map[$gov['id']] = [
                    'id' => (string) $city->id,
                    'name_ar' => (string) ($city->name_ar ?: $city->name_en),
                ];
            }
        }

        return $map;
    }
}
