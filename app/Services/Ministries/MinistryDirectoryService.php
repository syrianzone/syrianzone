<?php

namespace App\Services\Ministries;

use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\GovWebSite;
use App\Models\MinistrySubordinateBody;
use App\Models\OfficialEntity;
use App\Models\Promise;
use App\Services\GovtCvs\GovtCvVocabulary;
use App\Support\ArabicSearch;
use App\Support\Facts;
use App\Support\JsonMap;
use Illuminate\Support\Collection;

/**
 * Enriches the canonical ministries & sovereign bodies dataset
 * (`resources/data/government/ministries.json`) with live read-only data from
 * GovtOfficial (portraits, bios, CV links), OfficialEntity (official accounts &
 * websites), GovApp (published ministry apps), and Promise (minister promises).
 */
class MinistryDirectoryService
{
    /** The `eras` id in ministries.json for each recorded government phase. */
    private const ERA_BY_PHASE = [
        'caretaker_2024' => 'al_bashir',
        'transitional_2025' => 'transitional_2025',
        'reshuffle_2026' => 'current_2026',
    ];

    /**
     * All raw entries from `resources/data/government/ministries.json`.
     *
     * @return list<array<string, mixed>>
     */
    public function allRaw(): array
    {
        return Facts::ministries()['ministries'];
    }

    /**
     * @return list<string>
     */
    public function slugs(): array
    {
        return array_values(array_map(
            fn (array $m): string => (string) $m['slug'],
            $this->allRaw(),
        ));
    }

    /**
     * @return array<string, mixed>|null
     */
    public function findRaw(string $slug): ?array
    {
        foreach ($this->allRaw() as $entry) {
            if (($entry['slug'] ?? null) === $slug) {
                return $entry;
            }
        }

        return null;
    }

    /**
     * Full Inertia payload for `/ministries`, also the public API's `data`.
     * The shape is the documented contract (see DocumentedArrayShapeExtension).
     *
     * @return array{meta: array{updated_at: string, source_name_ar: string, source_url: string, source_json_url: string}, eras: list<array{id: string, label_ar: string, short_label_ar: string, period_ar: string, start_date: string, end_date: string|null, summary_ar: string, source_url: string}>, restructurings: list<array{id: string, date: string, kind: string, title_ar: string, summary_ar: string, decree?: string, from_slugs: list<string>, to_slugs: list<string>, source_url: string, from_ministries: list<array{slug: string, name_ar: string, status: string, kind: string}>, to_ministries: list<array{slug: string, name_ar: string, status: string, kind: string}>}>, all_ministries: list<array{slug: string, kind: string, name_ar: string, name_en: string, status: string, sort_order: int, official_entity_id: string|null, entity_image: string|null, entity_description_ar: string|null, predecessors: list<array{slug: string, name_ar: string, status: string, kind: string}>, successors: list<array{slug: string, name_ar: string, status: string, kind: string}>, lineage_summary_ar: string|null, jard_url: string, current_holder: array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}|null, holders: list<array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}>, deputies: list<array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}>}>, stats: array{current_ministries: int, historical_ministries: int, sovereign_bodies: int, eras_count: int}}
     */
    public function indexPayload(): array
    {
        $facts = Facts::ministries();
        $rawList = $facts['ministries'];
        $officialsBySlug = $this->loadOfficialsFor($rawList);
        $entitiesById = $this->loadEntitiesFor($rawList);
        $liveHeadTenuresByEntityId = $this->loadCurrentHeadTenuresFor($rawList);
        $bySlug = $this->indexBySlug($rawList);

        $enriched = array_map(
            fn (array $entry): array => $this->enrichSummary($entry, $officialsBySlug, $entitiesById, $bySlug, $liveHeadTenuresByEntityId),
            $rawList,
        );

        $currentCabinet = array_values(array_filter(
            $enriched,
            fn (array $m): bool => $m['kind'] === 'ministry' && $m['status'] === 'current',
        ));
        $historicalMinistries = array_values(array_filter(
            $enriched,
            fn (array $m): bool => $m['kind'] === 'ministry' && $m['status'] !== 'current',
        ));
        $sovereignBodies = array_values(array_filter(
            $enriched,
            fn (array $m): bool => $m['kind'] === 'sovereign',
        ));

        return [
            'meta' => $facts['meta'],
            'eras' => $facts['eras'],
            'restructurings' => array_map(function (array $r) use ($bySlug): array {
                return $r + [
                    'from_ministries' => $this->resolveSlugRefs($r['from_slugs'] ?? [], $bySlug),
                    'to_ministries' => $this->resolveSlugRefs($r['to_slugs'] ?? [], $bySlug),
                ];
            }, $facts['restructurings']),
            // One copy of every entry: the page splits it into the current
            // cabinet, historical ministries and sovereign bodies itself.
            'all_ministries' => $enriched,
            'stats' => [
                'current_ministries' => count($currentCabinet),
                'historical_ministries' => count($historicalMinistries),
                'sovereign_bodies' => count($sovereignBodies),
                'eras_count' => count($facts['eras']),
            ],
        ];
    }

    /**
     * The index payload with `all_ministries` narrowed for the public API:
     * by kind, by status, and by an Arabic-folded search over the slug, the
     * names and the current minister's name. The other sections stay whole.
     *
     * @return array{meta: array{updated_at: string, source_name_ar: string, source_url: string, source_json_url: string}, eras: list<array{id: string, label_ar: string, short_label_ar: string, period_ar: string, start_date: string, end_date: string|null, summary_ar: string, source_url: string}>, restructurings: list<array{id: string, date: string, kind: string, title_ar: string, summary_ar: string, decree?: string, from_slugs: list<string>, to_slugs: list<string>, source_url: string, from_ministries: list<array{slug: string, name_ar: string, status: string, kind: string}>, to_ministries: list<array{slug: string, name_ar: string, status: string, kind: string}>}>, all_ministries: list<array{slug: string, kind: string, name_ar: string, name_en: string, status: string, sort_order: int, official_entity_id: string|null, entity_image: string|null, entity_description_ar: string|null, predecessors: list<array{slug: string, name_ar: string, status: string, kind: string}>, successors: list<array{slug: string, name_ar: string, status: string, kind: string}>, lineage_summary_ar: string|null, jard_url: string, current_holder: array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}|null, holders: list<array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}>, deputies: list<array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}>}>, stats: array{current_ministries: int, historical_ministries: int, sovereign_bodies: int, eras_count: int}}
     */
    public function filteredIndexPayload(string $kind = '', string $status = '', string $query = ''): array
    {
        $index = $this->indexPayload();
        $folded = ArabicSearch::fold($query);

        $index['all_ministries'] = array_values(array_filter(
            $index['all_ministries'],
            function (array $m) use ($kind, $status, $folded): bool {
                if ($kind !== '' && $m['kind'] !== $kind) {
                    return false;
                }
                if ($status !== '' && $m['status'] !== $status) {
                    return false;
                }
                if ($folded === '') {
                    return true;
                }

                return str_contains(ArabicSearch::fold(implode(' ', [
                    $m['slug'],
                    $m['name_ar'],
                    $m['name_en'],
                    $m['current_holder']['name'] ?? '',
                ])), $folded);
            },
        ));

        return $index;
    }

    /**
     * Full Inertia payload for `/ministries/{slug}`, or null when slug does
     * not exist. Also the public API's `data`, so the shape is the contract.
     *
     * @return array{meta: array{updated_at: string, source_name_ar: string, source_url: string, source_json_url: string}, eras: list<array{id: string, label_ar: string, short_label_ar: string, period_ar: string, start_date: string, end_date: string|null, summary_ar: string, source_url: string}>, ministry: array{slug: string, kind: string, name_ar: string, name_en: string, status: string, sort_order: int, official_entity_id: string|null, entity_image: string|null, entity_description_ar: string|null, predecessors: list<array{slug: string, name_ar: string, status: string, kind: string}>, successors: list<array{slug: string, name_ar: string, status: string, kind: string}>, lineage_summary_ar: string|null, jard_url: string, current_holder: array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}|null, holders: list<array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}>, deputies: list<array{name: string, title: string, era: string, start_date: string|null, end_date: string|null, is_current: bool, decree: string|null, notes: string|null, source_url: string, source_label: string, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, bio_summary_ar: string|null, office_status: string|null, cv_completeness: string|null}>, lineage_events: list<array{date: string, kind: string, label_ar: string, decree?: string, related_slugs: list<string>, source_url: string, related_ministries: list<array{slug: string, name_ar: string, status: string, kind: string}>}>}, hierarchy: array{leadership_tiers: list<array{tier: string, tier_label_ar: string, members: list<array{name_ar: string, role_title_ar: string, tier: string, tier_label_ar: string, is_acting: bool, started_at: string|null, first_seen_at: string|null, last_seen_at: string|null, mentions_count: int, decree: string|null, source_url: string|null, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, institution_name_ar: string|null}>}>, subordinate_bodies: list<array{id: string, slug: string, name_ar: string, name_en: string|null, kind: string, description_ar: string|null, official_entity_id: string|null, syofficial_url: string|null, website: string|null, head_name_ar: string|null, head_title_ar: string|null, head_govtcvs_slug: string|null, head_govtcvs_url: string|null, head_portrait_url: string|null, source_url: string|null, first_seen_at: string|null, last_seen_at: string|null}>, stats: array{leadership_count: int, subordinate_bodies_count: int}}, official_accounts: array{primary: array{id: string, name_ar: string, name_en: string, description_ar: string|null, image: string|null, socials: array<string, string>, syofficial_url: string}|null, affiliated: list<array{id: string, name_ar: string, name_en: string, description_ar: string|null, image: string|null, socials: array<string, string>, syofficial_url: string}>}, gov_web: array{slug: string, url: string, score: int|null, automated_score: int|null, health_status: string, checked_at: string|null, gov_web_url: string}|null, gov_apps: list<array{id: string, name_ar: string, description_ar: string|null, icon: string|null, has_guide: bool, url: string, website: string|null}>, promises: list<array{id: string, number: int, title: string, status: string, display_state: string, statement_date: string|null, deadline_date: string|null, speaker_name: string, speaker_slug: string|null, is_current_minister: bool, url: string}>, sources: list<array{label_ar: string, url: string}>, siblings: list<array{slug: string, name_ar: string, status: string, kind: string}>}|null
     */
    public function showPayload(string $slug): ?array
    {
        $facts = Facts::ministries();
        $rawList = $facts['ministries'];
        $raw = $this->findRaw($slug);
        if ($raw === null) {
            return null;
        }

        $officialsBySlug = $this->loadOfficialsFor([$raw]);
        $entitiesById = $this->loadEntitiesFor([$raw]);
        $liveHeadTenuresByEntityId = $this->loadCurrentHeadTenuresFor([$raw]);
        foreach ($liveHeadTenuresByEntityId as $liveTenure) {
            if ($liveTenure->official instanceof GovtOfficial) {
                $officialsBySlug[$liveTenure->official->slug] ??= $liveTenure->official;
            }
        }
        $bySlug = $this->indexBySlug($rawList);

        $ministry = $this->enrichSummary($raw, $officialsBySlug, $entitiesById, $bySlug, $liveHeadTenuresByEntityId);
        $ministry['lineage_events'] = array_map(function (array $ev) use ($bySlug): array {
            return $ev + [
                'related_ministries' => $this->resolveSlugRefs($ev['related_slugs'] ?? [], $bySlug),
            ];
        }, $raw['lineage_events'] ?? []);

        $entityIds = array_values(array_unique(array_filter([
            $raw['official_entity_id'] ?? null,
            ...($raw['related_entity_ids'] ?? []),
        ])));

        $hierarchy = $this->buildHierarchy($slug, $raw, $entityIds, $officialsBySlug);
        $officialAccounts = $this->buildOfficialAccounts($raw, $entitiesById);
        $govWeb = $this->loadGovWebSummary($slug, isset($raw['official_entity_id']) ? (string) $raw['official_entity_id'] : null);
        $govApps = $this->loadRelatedGovApps($entityIds);
        $promises = $this->loadRelatedPromises($ministry['holders'], $officialsBySlug);
        $sources = $this->collectSources($raw, $facts['meta']);

        // Sibling quick navigation: current ministries (or sovereign bodies if this is sovereign)
        $siblings = array_values(array_map(
            fn (array $m): array => [
                'slug' => $m['slug'],
                'name_ar' => $m['name_ar'],
                'status' => $m['status'],
                'kind' => $m['kind'],
            ],
            array_filter(
                $rawList,
                fn (array $m): bool => $m['slug'] !== $slug
                    && $m['kind'] === $raw['kind']
                    && $m['status'] === 'current',
            ),
        ));

        return [
            'meta' => $facts['meta'],
            'eras' => $facts['eras'],
            'ministry' => $ministry,
            'hierarchy' => $hierarchy,
            'official_accounts' => $officialAccounts,
            'gov_web' => $govWeb,
            'gov_apps' => $govApps,
            'promises' => $promises,
            'sources' => $sources,
            'siblings' => $siblings,
        ];
    }

    /**
     * Live leadership tiers (non-minister current tenures merged with current static
     * deputies) and active subordinate bodies for a single ministry slug.
     *
     * @return array{leadership_tiers: list<array{tier: string, tier_label_ar: string, members: list<array{name_ar: string, role_title_ar: string, tier: string, tier_label_ar: string, is_acting: bool, started_at: string|null, first_seen_at: string|null, last_seen_at: string|null, mentions_count: int, decree: string|null, source_url: string|null, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, institution_name_ar: string|null}>}>, subordinate_bodies: list<array{id: string, slug: string, name_ar: string, name_en: string|null, kind: string, description_ar: string|null, official_entity_id: string|null, syofficial_url: string|null, website: string|null, head_name_ar: string|null, head_title_ar: string|null, head_govtcvs_slug: string|null, head_govtcvs_url: string|null, head_portrait_url: string|null, source_url: string|null, first_seen_at: string|null, last_seen_at: string|null}>, stats: array{leadership_count: int, subordinate_bodies_count: int}}|null
     */
    public function hierarchyFor(string $slug): ?array
    {
        $raw = $this->findRaw($slug);
        if ($raw === null) {
            return null;
        }

        $entityIds = array_values(array_unique(array_filter([
            $raw['official_entity_id'] ?? null,
            ...($raw['related_entity_ids'] ?? []),
        ])));
        $officialsBySlug = $this->loadOfficialsFor([$raw]);

        return $this->buildHierarchy($slug, $raw, $entityIds, $officialsBySlug);
    }

    /**
     * Resolve enriched SEO context for a single ministry slug (used by MinistryPreview).
     *
     * @return array<string, mixed>|null
     */
    public function seoContext(string $slug): ?array
    {
        $raw = $this->findRaw($slug);
        if ($raw === null) {
            return null;
        }

        $officialsBySlug = $this->loadOfficialsFor([$raw]);
        $entitiesById = $this->loadEntitiesFor([$raw]);
        $liveHeadTenuresByEntityId = $this->loadCurrentHeadTenuresFor([$raw]);
        $bySlug = $this->indexBySlug($this->allRaw());

        $summary = $this->enrichSummary($raw, $officialsBySlug, $entitiesById, $bySlug, $liveHeadTenuresByEntityId);
        $primaryEntity = isset($raw['official_entity_id']) ? ($entitiesById[$raw['official_entity_id']] ?? null) : null;

        $website = null;
        $sameAs = [];
        if ($primaryEntity instanceof OfficialEntity && is_array($primaryEntity->socials)) {
            foreach ($primaryEntity->socials as $platform => $url) {
                if (! is_string($url)) {
                    continue;
                }
                $trimmed = trim($url);
                if (! (str_starts_with($trimmed, 'https://') || str_starts_with($trimmed, 'http://'))
                    || filter_var($trimmed, FILTER_VALIDATE_URL) === false) {
                    continue;
                }
                if ($platform === 'website' && $website === null) {
                    $website = $trimmed;
                }
                $sameAs[] = $trimmed;
            }
        }

        return [
            'ministry' => $summary,
            'website' => $website,
            'same_as' => array_values(array_unique($sameAs)),
        ];
    }

    /**
     * Ministry/sovereign-body pages associated with a given GovtOfficial (for cross-links on `/govtcvs/{slug}`).
     *
     * @return list<array{slug: string, href: string, name_ar: string, kind: string, status: string, is_current: bool, role_title: string}>
     */
    public function ministryLinksForOfficial(GovtOfficial $official): array
    {
        $links = [];
        $seen = [];

        foreach ($this->allRaw() as $entry) {
            foreach (array_merge($entry['holders'] ?? [], $entry['deputies'] ?? []) as $holder) {
                if (($holder['govtcvs_slug'] ?? null) !== $official->slug) {
                    continue;
                }
                $slug = (string) $entry['slug'];
                if (isset($seen[$slug])) {
                    // Prefer current status if the same official held the ministry across eras
                    if (! empty($holder['is_current'])) {
                        $links[$seen[$slug]]['is_current'] = true;
                    }

                    continue;
                }
                $seen[$slug] = count($links);
                $links[] = [
                    'slug' => $slug,
                    'href' => '/ministries/'.$slug,
                    'name_ar' => (string) $entry['name_ar'],
                    'kind' => (string) $entry['kind'],
                    'status' => (string) $entry['status'],
                    'is_current' => (bool) ($holder['is_current'] ?? false),
                    'role_title' => (string) ($holder['title'] ?? ''),
                ];
            }
        }

        usort($links, fn (array $a, array $b): int => ($b['is_current'] <=> $a['is_current']));

        return $links;
    }

    /**
     * Map of `/ministries` and `/ministries/{slug}` => list of portrait URLs rendered on those pages
     * (used by ImageSitemapBuilder).
     *
     * @return array<string, list<string>>
     */
    public function portraitsByPath(): array
    {
        $rawList = $this->allRaw();
        $officialsBySlug = $this->loadOfficialsFor($rawList);

        $byPath = [];
        $hubImages = [];

        foreach ($rawList as $entry) {
            $slug = (string) $entry['slug'];
            $pageImages = [];

            foreach (array_merge($entry['holders'] ?? [], $entry['deputies'] ?? []) as $holder) {
                $cvSlug = $holder['govtcvs_slug'] ?? null;
                if (! is_string($cvSlug) || $cvSlug === '') {
                    continue;
                }
                $official = $officialsBySlug[$cvSlug] ?? null;
                if (! $official instanceof GovtOfficial) {
                    continue;
                }
                $portrait = $official->resolvedPortrait();
                if (is_string($portrait) && trim($portrait) !== '') {
                    $pageImages[] = $portrait;
                    if (! empty($holder['is_current']) && $entry['status'] === 'current') {
                        $hubImages[] = $portrait;
                    }
                }
            }

            $unique = array_values(array_unique($pageImages));
            if ($unique !== []) {
                $byPath['/ministries/'.$slug] = $unique;
            }
        }

        $uniqueHub = array_values(array_unique($hubImages));
        if ($uniqueHub !== []) {
            $byPath['/ministries'] = $uniqueHub;
        }

        return $byPath;
    }

    /**
     * @param  list<array<string, mixed>>  $entries
     * @return array<string, GovtOfficial>
     */
    private function loadOfficialsFor(array $entries): array
    {
        $slugs = [];
        foreach ($entries as $entry) {
            foreach (array_merge($entry['holders'] ?? [], $entry['deputies'] ?? []) as $holder) {
                if (! empty($holder['govtcvs_slug'])) {
                    $slugs[] = (string) $holder['govtcvs_slug'];
                }
            }
        }

        $slugs = array_values(array_unique($slugs));
        if ($slugs === []) {
            return [];
        }

        try {
            return GovtOfficial::published()
                ->whereIn('slug', $slugs)
                ->with([
                    'officialEntity',
                    'candidate',
                    'promiseSpeaker.candidate',
                    'promiseSpeaker.officialEntity',
                ])
                ->get()
                ->keyBy('slug')
                ->all();
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * Load live current minister tenures for active ministries keyed by primary
     * `official_entity_id`. Sovereign bodies keep the head in ministries.json: the
     * Presidency records several people in one institution, so the newest is not its head.
     *
     * @param  list<array<string, mixed>>  $entries
     * @return array<string, GovtTenure>
     */
    private function loadCurrentHeadTenuresFor(array $entries): array
    {
        $primaryEntityIds = [];
        foreach ($entries as $entry) {
            if (($entry['status'] ?? null) !== 'current' || ($entry['kind'] ?? null) !== 'ministry') {
                continue;
            }
            if (! empty($entry['official_entity_id'])) {
                $primaryEntityIds[] = (string) $entry['official_entity_id'];
            }
        }

        $primaryEntityIds = array_values(array_unique($primaryEntityIds));
        if ($primaryEntityIds === []) {
            return [];
        }

        try {
            /** @var Collection<int, GovtTenure> $tenures */
            $tenures = GovtTenure::query()
                ->where('status', 'current')
                ->where('tier', 'minister')
                ->whereIn('institution_id', $primaryEntityIds)
                ->whereHas('official', fn ($q) => $q->published())
                ->with([
                    'official.officialEntity',
                    'official.candidate',
                    'official.promiseSpeaker.candidate',
                    'official.promiseSpeaker.officialEntity',
                    'evidenceLinks',
                ])
                ->orderBy('is_acting')
                ->orderByDesc('started_at')
                ->orderBy('id')
                ->get();

            $byInstitution = [];
            foreach ($tenures as $tenure) {
                $instId = (string) $tenure->institution_id;
                if ($instId !== '' && ! isset($byInstitution[$instId])) {
                    $byInstitution[$instId] = $tenure;
                }
            }

            return $byInstitution;
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * @param  list<array<string, mixed>>  $entries
     * @return array<string, OfficialEntity>
     */
    private function loadEntitiesFor(array $entries): array
    {
        $ids = [];
        foreach ($entries as $entry) {
            if (! empty($entry['official_entity_id'])) {
                $ids[] = (string) $entry['official_entity_id'];
            }
            foreach ($entry['related_entity_ids'] ?? [] as $relId) {
                if (is_string($relId) && $relId !== '') {
                    $ids[] = $relId;
                }
            }
        }

        $ids = array_values(array_unique($ids));
        if ($ids === []) {
            return [];
        }

        try {
            return OfficialEntity::query()
                ->where('is_active', true)
                ->whereIn('id', $ids)
                ->get()
                ->keyBy('id')
                ->all();
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * @param  list<array<string, mixed>>  $entries
     * @return array<string, array<string, mixed>>
     */
    private function indexBySlug(array $entries): array
    {
        $map = [];
        foreach ($entries as $entry) {
            $map[(string) $entry['slug']] = $entry;
        }

        return $map;
    }

    /**
     * @param  array<string, mixed>  $raw
     * @param  array<string, GovtOfficial>  $officialsBySlug
     * @param  array<string, OfficialEntity>  $entitiesById
     * @param  array<string, array<string, mixed>>  $bySlug
     * @param  array<string, GovtTenure>  $liveHeadTenuresByEntityId
     * @return array<string, mixed>
     */
    private function enrichSummary(
        array $raw,
        array $officialsBySlug,
        array $entitiesById,
        array $bySlug,
        array $liveHeadTenuresByEntityId = [],
    ): array {
        $holders = array_map(
            fn (array $h): array => $this->enrichHolder($h, $officialsBySlug),
            $raw['holders'] ?? [],
        );
        $deputies = array_map(
            fn (array $d): array => $this->enrichHolder($d, $officialsBySlug),
            $raw['deputies'] ?? [],
        );

        $currentHolder = null;
        foreach ($holders as $holder) {
            if ($holder['is_current']) {
                $currentHolder = $holder;
                break;
            }
        }

        $primaryEntityId = isset($raw['official_entity_id']) ? (string) $raw['official_entity_id'] : '';
        if (
            ($raw['status'] ?? null) === 'current'
            && $primaryEntityId !== ''
            && isset($liveHeadTenuresByEntityId[$primaryEntityId])
        ) {
            $liveTenure = $liveHeadTenuresByEntityId[$primaryEntityId];
            $liveOfficial = $liveTenure->official;

            if ($liveOfficial instanceof GovtOfficial) {
                $matchedIndex = $this->findMatchingHolderIndex($holders, $liveOfficial);
                $matchedStatic = $matchedIndex !== null ? $holders[$matchedIndex] : null;
                $liveHolder = $this->holderFromLiveTenure($liveTenure, $liveOfficial, $raw, $matchedStatic);

                foreach ($holders as $idx => $h) {
                    if ($idx !== $matchedIndex && ! empty($h['is_current'])) {
                        $holders[$idx]['is_current'] = false;
                        $holders[$idx]['end_date'] ??= $this->recordedEndDate($h, $primaryEntityId);
                    }
                }

                if ($matchedIndex !== null) {
                    $holders[$matchedIndex] = $liveHolder;
                } else {
                    array_unshift($holders, $liveHolder);
                }

                $currentHolder = $liveHolder;
            }
        }

        $primaryEntity = $primaryEntityId !== '' ? ($entitiesById[$primaryEntityId] ?? null) : null;

        return [
            'slug' => $raw['slug'],
            'kind' => $raw['kind'],
            'name_ar' => $raw['name_ar'],
            'name_en' => $raw['name_en'] ?? '',
            'status' => $raw['status'],
            'sort_order' => $raw['sort_order'] ?? 999,
            'official_entity_id' => $raw['official_entity_id'] ?? null,
            'entity_image' => $primaryEntity?->image,
            'entity_description_ar' => $primaryEntity?->description_ar,
            'predecessors' => $this->resolveSlugRefs($raw['predecessors'] ?? [], $bySlug),
            'successors' => $this->resolveSlugRefs($raw['successors'] ?? [], $bySlug),
            'lineage_summary_ar' => $raw['lineage_summary_ar'] ?? null,
            'jard_url' => $raw['jard_url'] ?? 'https://jard.chat/government',
            'current_holder' => $currentHolder,
            'holders' => $holders,
            'deputies' => $deputies,
        ];
    }

    /**
     * When a replaced minister left, or null unless their latest term here is
     * recorded as ended on an exact day after this one began.
     *
     * @param  array<string, mixed>  $holder
     */
    private function recordedEndDate(array $holder, string $institutionId): ?string
    {
        if (empty($holder['govtcvs_slug'])) {
            return null;
        }

        $lastTerm = GovtTenure::query()
            ->where('tier', 'minister')
            ->where('institution_id', $institutionId)
            ->whereHas('official', fn ($q) => $q->where('slug', $holder['govtcvs_slug']))
            ->orderByDesc('started_at')
            ->first();

        if ($lastTerm?->status !== 'ended' || $lastTerm->end_date_precision !== 'exact') {
            return null;
        }

        $endDate = $lastTerm->ended_at?->format('Y-m-d');

        return $endDate > $holder['start_date'] ? $endDate : null;
    }

    /**
     * Build a ministry holder item from a live current GovtTenure + GovtOfficial,
     * preserving the exact holder payload contract.
     *
     * @param  array<string, mixed>  $raw
     * @param  array<string, mixed>|null  $matchedStatic
     * @return array<string, mixed>
     */
    private function holderFromLiveTenure(
        GovtTenure $tenure,
        GovtOfficial $official,
        array $raw,
        ?array $matchedStatic,
    ): array {
        $sourceUrl = null;
        $sourceLabel = null;
        foreach ($tenure->evidenceLinks as $link) {
            if (is_string($link->source_url) && trim($link->source_url) !== '') {
                $sourceUrl = trim($link->source_url);
                $sourceLabel = filled($link->source_channel_ar)
                    ? trim((string) $link->source_channel_ar)
                    : (filled($link->source_title_ar) ? trim((string) $link->source_title_ar) : null);
                break;
            }
        }

        $fallbackUrl = (string) ($matchedStatic['source_url'] ?? ($raw['jard_url'] ?? 'https://jard.chat/government'));
        $fallbackLabel = (string) ($matchedStatic['source_label'] ?? 'السير الذاتية للمسؤولين');

        return [
            'name' => (string) ($official->display_name_ar ?: $official->full_name_ar),
            'title' => (string) ($tenure->role_title_ar ?: ($matchedStatic['title'] ?? '')),
            'era' => self::ERA_BY_PHASE[(string) $tenure->government_phase] ?? (string) ($matchedStatic['era'] ?? ''),
            'start_date' => $tenure->started_at?->format('Y-m-d') ?? ($matchedStatic['start_date'] ?? null),
            'end_date' => null,
            'is_current' => true,
            'decree' => $tenure->start_decree_ref ?: ($matchedStatic['decree'] ?? null),
            'notes' => $tenure->notes_ar ?: ($matchedStatic['notes'] ?? null),
            'source_url' => $sourceUrl ?? $fallbackUrl,
            'source_label' => $sourceLabel ?? $fallbackLabel,
            'govtcvs_slug' => $official->slug,
            'govtcvs_url' => '/govtcvs/'.$official->slug,
            'portrait_url' => $official->resolvedPortrait(),
            'bio_summary_ar' => $official->bio_summary_ar,
            'office_status' => $official->office_status,
            'cv_completeness' => $official->cv_completeness,
        ];
    }

    /**
     * Find an existing holder index matching the given GovtOfficial by slug or
     * folded Arabic name so live DB tenures replace static entries without duplicates.
     *
     * @param  list<array<string, mixed>>  $holders
     */
    private function findMatchingHolderIndex(array $holders, GovtOfficial $official): ?int
    {
        $foldedDisplay = ArabicSearch::fold((string) ($official->display_name_ar ?: $official->full_name_ar));
        $foldedFull = ArabicSearch::fold((string) $official->full_name_ar);

        foreach ($holders as $index => $holder) {
            if (($holder['govtcvs_slug'] ?? null) === $official->slug) {
                return $index;
            }

            $foldedHolder = ArabicSearch::fold((string) ($holder['name'] ?? ''));
            if (
                $foldedHolder !== ''
                && ($foldedHolder === $foldedDisplay || $foldedHolder === $foldedFull)
            ) {
                return $index;
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $holder
     * @param  array<string, GovtOfficial>  $officialsBySlug
     * @return array<string, mixed>
     */
    private function enrichHolder(array $holder, array $officialsBySlug): array
    {
        $cvSlug = $holder['govtcvs_slug'] ?? null;
        $official = (is_string($cvSlug) && $cvSlug !== '') ? ($officialsBySlug[$cvSlug] ?? null) : null;

        return [
            'name' => (string) $holder['name'],
            'title' => (string) $holder['title'],
            'era' => (string) ($holder['era'] ?? 'transitional_2025'),
            'start_date' => $holder['start_date'] ?? null,
            'end_date' => $holder['end_date'] ?? null,
            'is_current' => (bool) ($holder['is_current'] ?? false),
            'decree' => $holder['decree'] ?? null,
            'notes' => $holder['notes'] ?? null,
            'source_url' => (string) ($holder['source_url'] ?? 'https://jard.chat/government'),
            'source_label' => (string) ($holder['source_label'] ?? 'جَرد'),
            'govtcvs_slug' => $official ? $official->slug : null,
            'govtcvs_url' => $official ? '/govtcvs/'.$official->slug : null,
            'portrait_url' => $official?->resolvedPortrait(),
            'bio_summary_ar' => $official?->bio_summary_ar,
            'office_status' => $official?->office_status,
            'cv_completeness' => $official?->cv_completeness,
        ];
    }

    /**
     * @param  list<string>  $slugs
     * @param  array<string, array<string, mixed>>  $bySlug
     * @return list<array{slug: string, name_ar: string, status: string, kind: string}>
     */
    private function resolveSlugRefs(array $slugs, array $bySlug): array
    {
        $out = [];
        foreach ($slugs as $ref) {
            if (! isset($bySlug[$ref])) {
                continue;
            }
            $m = $bySlug[$ref];
            $out[] = [
                'slug' => (string) $m['slug'],
                'name_ar' => (string) $m['name_ar'],
                'status' => (string) $m['status'],
                'kind' => (string) $m['kind'],
            ];
        }

        return $out;
    }

    /**
     * Build live leadership tiers (non-minister current tenures merged with
     * current static deputies, preferring DB tenure records on collision) and
     * active subordinate bodies for a ministry.
     *
     * @param  array<string, mixed>  $raw
     * @param  list<string>  $entityIds
     * @param  array<string, GovtOfficial>  $officialsBySlug
     * @return array{leadership_tiers: list<array{tier: string, tier_label_ar: string, members: list<array{name_ar: string, role_title_ar: string, tier: string, tier_label_ar: string, is_acting: bool, started_at: string|null, first_seen_at: string|null, last_seen_at: string|null, mentions_count: int, decree: string|null, source_url: string|null, govtcvs_slug: string|null, govtcvs_url: string|null, portrait_url: string|null, institution_name_ar: string|null}>}>, subordinate_bodies: list<array{id: string, slug: string, name_ar: string, name_en: string|null, kind: string, description_ar: string|null, official_entity_id: string|null, syofficial_url: string|null, website: string|null, head_name_ar: string|null, head_title_ar: string|null, head_govtcvs_slug: string|null, head_govtcvs_url: string|null, head_portrait_url: string|null, source_url: string|null, first_seen_at: string|null, last_seen_at: string|null}>, stats: array{leadership_count: int, subordinate_bodies_count: int}}
     */
    private function buildHierarchy(
        string $slug,
        array $raw,
        array $entityIds,
        array $officialsBySlug,
    ): array {
        $byTier = [];
        $seenDeputySlugs = [];
        $seenDeputyNames = [];
        $isCurrentMinistry = ($raw['status'] ?? 'current') === 'current';

        if ($isCurrentMinistry && $entityIds !== []) {
            try {
                /** @var Collection<int, GovtTenure> $tenures */
                $tenures = GovtTenure::query()
                    ->where('status', 'current')
                    ->whereIn('institution_id', $entityIds)
                    ->where('tier', '!=', 'minister')
                    ->where('tier', '!=', 'presidency')
                    ->whereHas('official', fn ($q) => $q->published())
                    ->with([
                        'official.officialEntity',
                        'official.candidate',
                        'official.promiseSpeaker.candidate',
                        'official.promiseSpeaker.officialEntity',
                        'evidenceLinks',
                    ])
                    ->get();

                foreach ($tenures as $tenure) {
                    $official = $tenure->official;
                    if (! $official instanceof GovtOfficial) {
                        continue;
                    }

                    $nameAr = (string) ($official->display_name_ar ?: $official->full_name_ar);
                    $tier = (string) $tenure->tier;
                    $tierLabel = (string) (GovtCvVocabulary::label('tiers', $tier) ?? $tier);

                    $sourceUrl = null;
                    foreach ($tenure->evidenceLinks as $link) {
                        if (is_string($link->source_url) && trim($link->source_url) !== '') {
                            $sourceUrl = trim($link->source_url);
                            break;
                        }
                    }

                    $byTier[$tier][] = [
                        'name_ar' => $nameAr,
                        'role_title_ar' => (string) $tenure->role_title_ar,
                        'tier' => $tier,
                        'tier_label_ar' => $tierLabel,
                        'is_acting' => (bool) $tenure->is_acting,
                        'started_at' => $tenure->started_at?->format('Y-m-d'),
                        'first_seen_at' => $tenure->first_operational_seen_at?->format('Y-m-d'),
                        'last_seen_at' => $tenure->last_operational_seen_at?->format('Y-m-d'),
                        'mentions_count' => (int) ($tenure->operational_mentions_count ?? 0),
                        'decree' => $tenure->start_decree_ref,
                        'source_url' => $sourceUrl,
                        'govtcvs_slug' => $official->slug,
                        'govtcvs_url' => '/govtcvs/'.$official->slug,
                        'portrait_url' => $official->resolvedPortrait(),
                        'institution_name_ar' => $tenure->institution_name_ar,
                    ];

                    if ($tier === 'deputy_minister') {
                        if ($official->slug !== '') {
                            $seenDeputySlugs[$official->slug] = true;
                        }
                        $foldedDisplay = ArabicSearch::fold($nameAr);
                        if ($foldedDisplay !== '') {
                            $seenDeputyNames[$foldedDisplay] = true;
                        }
                        $foldedFull = ArabicSearch::fold((string) $official->full_name_ar);
                        if ($foldedFull !== '') {
                            $seenDeputyNames[$foldedFull] = true;
                        }
                    }
                }
            } catch (\Throwable) {
                // Keep hierarchy resilient if govt_tenures table is unavailable.
            }
        }

        // Merge current static deputies from ministries.json, deduplicating against live DB tenures.
        foreach ($raw['deputies'] ?? [] as $deputy) {
            if (! ($deputy['is_current'] ?? false)) {
                continue;
            }

            $rawCvSlug = is_string($deputy['govtcvs_slug'] ?? null) && trim($deputy['govtcvs_slug']) !== ''
                ? trim($deputy['govtcvs_slug'])
                : null;
            $nameAr = (string) ($deputy['name'] ?? '');
            $foldedName = ArabicSearch::fold($nameAr);

            if ($rawCvSlug !== null && isset($seenDeputySlugs[$rawCvSlug])) {
                continue;
            }
            if ($foldedName !== '' && isset($seenDeputyNames[$foldedName])) {
                continue;
            }

            $official = $rawCvSlug !== null ? ($officialsBySlug[$rawCvSlug] ?? null) : null;
            $tier = 'deputy_minister';
            $tierLabel = (string) (GovtCvVocabulary::label('tiers', $tier) ?? 'معاون وزير');
            $sourceUrl = is_string($deputy['source_url'] ?? null) && trim($deputy['source_url']) !== ''
                ? trim($deputy['source_url'])
                : null;

            $byTier[$tier][] = [
                'name_ar' => $nameAr,
                'role_title_ar' => (string) ($deputy['title'] ?? ''),
                'tier' => $tier,
                'tier_label_ar' => $tierLabel,
                'is_acting' => false,
                'started_at' => $deputy['start_date'] ?? null,
                'first_seen_at' => null,
                'last_seen_at' => null,
                'mentions_count' => 0,
                'decree' => $deputy['decree'] ?? null,
                'source_url' => $sourceUrl,
                'govtcvs_slug' => $official ? $official->slug : null,
                'govtcvs_url' => $official ? '/govtcvs/'.$official->slug : null,
                'portrait_url' => $official?->resolvedPortrait(),
                'institution_name_ar' => null,
            ];

            if ($rawCvSlug !== null) {
                $seenDeputySlugs[$rawCvSlug] = true;
            }
            if ($foldedName !== '') {
                $seenDeputyNames[$foldedName] = true;
            }
        }

        // Order tiers by GovtCvVocabulary::tierRank() ascending.
        $tierKeys = array_keys($byTier);
        usort($tierKeys, function (string $a, string $b): int {
            $cmp = GovtCvVocabulary::tierRank($a) <=> GovtCvVocabulary::tierRank($b);

            return $cmp !== 0 ? $cmp : strcmp($a, $b);
        });

        $leadershipTiers = [];
        $leadershipCount = 0;

        foreach ($tierKeys as $tier) {
            $members = $byTier[$tier];
            usort($members, function (array $a, array $b): int {
                $cmp = $b['mentions_count'] <=> $a['mentions_count'];

                return $cmp !== 0 ? $cmp : strcmp($a['name_ar'], $b['name_ar']);
            });

            $leadershipCount += count($members);
            $leadershipTiers[] = [
                'tier' => $tier,
                'tier_label_ar' => (string) (GovtCvVocabulary::label('tiers', $tier) ?? $tier),
                'members' => array_values($members),
            ];
        }

        $subordinateBodies = $this->loadSubordinateBodies($slug);

        return [
            'leadership_tiers' => $leadershipTiers,
            'subordinate_bodies' => $subordinateBodies,
            'stats' => [
                'leadership_count' => $leadershipCount,
                'subordinate_bodies_count' => count($subordinateBodies),
            ],
        ];
    }

    /**
     * @return list<array{id: string, slug: string, name_ar: string, name_en: string|null, kind: string, description_ar: string|null, official_entity_id: string|null, syofficial_url: string|null, website: string|null, head_name_ar: string|null, head_title_ar: string|null, head_govtcvs_slug: string|null, head_govtcvs_url: string|null, head_portrait_url: string|null, source_url: string|null, first_seen_at: string|null, last_seen_at: string|null}>
     */
    private function loadSubordinateBodies(string $slug): array
    {
        try {
            /** @var Collection<int, MinistrySubordinateBody> $rows */
            $rows = MinistrySubordinateBody::query()
                ->active()
                ->where('ministry_slug', $slug)
                ->with([
                    'officialEntity',
                    'headOfficial.officialEntity',
                    'headOfficial.candidate',
                    'headOfficial.promiseSpeaker.candidate',
                    'headOfficial.promiseSpeaker.officialEntity',
                ])
                ->orderBy('sort_order')
                ->orderBy('name_ar')
                ->get();

            return $rows->map(function (MinistrySubordinateBody $body): array {
                $entity = $body->officialEntity;
                $syofficialUrl = null;
                $website = null;

                if ($entity instanceof OfficialEntity && (bool) $entity->is_active) {
                    $syofficialUrl = '/syofficial?q='.urlencode((string) ($entity->name_ar ?: $entity->name));
                    $rawWebsite = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
                    if (is_string($rawWebsite)) {
                        $trimmed = trim($rawWebsite);
                        if ((str_starts_with($trimmed, 'https://') || str_starts_with($trimmed, 'http://'))
                            && filter_var($trimmed, FILTER_VALIDATE_URL) !== false) {
                            $website = $trimmed;
                        }
                    }
                }

                $publishedHead = ($body->headOfficial instanceof GovtOfficial && $body->headOfficial->publish_status === 'published')
                    ? $body->headOfficial
                    : null;

                return [
                    'id' => $body->id,
                    'slug' => $body->slug,
                    'name_ar' => $body->name_ar,
                    'name_en' => $body->name_en,
                    'kind' => $body->kind,
                    'description_ar' => $body->description_ar,
                    'official_entity_id' => $body->official_entity_id,
                    'syofficial_url' => $syofficialUrl,
                    'website' => $website,
                    'head_name_ar' => $publishedHead
                        ? (string) ($publishedHead->display_name_ar ?: $publishedHead->full_name_ar)
                        : $body->head_name_ar,
                    'head_title_ar' => $body->head_title_ar,
                    'head_govtcvs_slug' => $publishedHead?->slug,
                    'head_govtcvs_url' => $publishedHead ? '/govtcvs/'.$publishedHead->slug : null,
                    'head_portrait_url' => $publishedHead?->resolvedPortrait(),
                    'source_url' => $body->source_url,
                    'first_seen_at' => $body->first_seen_at?->format('Y-m-d'),
                    'last_seen_at' => $body->last_seen_at?->format('Y-m-d'),
                ];
            })->values()->all();
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * @param  array<string, mixed>  $raw
     * @param  array<string, OfficialEntity>  $entitiesById
     * @return array{primary: ?array<string, mixed>, affiliated: list<array<string, mixed>>}
     */
    private function buildOfficialAccounts(array $raw, array $entitiesById): array
    {
        $serialize = function (OfficialEntity $entity): array {
            $socials = [];
            if (is_array($entity->socials)) {
                foreach ($entity->socials as $k => $v) {
                    if (is_string($v) && trim($v) !== '') {
                        $socials[$k] = trim($v);
                    }
                }
            }

            return [
                'id' => $entity->id,
                'name_ar' => $entity->name_ar ?: $entity->name,
                'name_en' => $entity->name,
                'description_ar' => $entity->description_ar,
                'image' => $entity->image,
                'socials' => JsonMap::of($socials),
                'syofficial_url' => '/syofficial?q='.urlencode((string) ($entity->name_ar ?: $entity->name)),
            ];
        };

        $primaryId = $raw['official_entity_id'] ?? null;
        $primary = (is_string($primaryId) && isset($entitiesById[$primaryId]))
            ? $serialize($entitiesById[$primaryId])
            : null;

        $affiliated = [];
        foreach ($raw['related_entity_ids'] ?? [] as $relId) {
            if (is_string($relId) && $relId !== $primaryId && isset($entitiesById[$relId])) {
                $affiliated[] = $serialize($entitiesById[$relId]);
            }
        }

        return [
            'primary' => $primary,
            'affiliated' => $affiliated,
        ];
    }

    /**
     * @param  list<string>  $entityIds
     * @return list<array<string, mixed>>
     */
    private function loadRelatedGovApps(array $entityIds): array
    {
        if ($entityIds === []) {
            return [];
        }

        try {
            return GovApp::query()
                ->where('is_active', true)
                ->whereIn('official_entity_id', $entityIds)
                ->orderBy('order_column')
                ->get()
                ->map(fn (GovApp $app): array => [
                    'id' => $app->id,
                    'name_ar' => $app->name_ar ?: $app->name,
                    'description_ar' => $app->description_ar ?: $app->description,
                    'icon' => $app->icon,
                    'has_guide' => $app->hasRichGuide(),
                    'url' => $app->hasRichGuide() ? '/govapps/'.$app->id : '/govapps',
                    'website' => is_array($app->links) ? ($app->links['website'] ?? null) : null,
                ])
                ->values()
                ->all();
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * Published promises made by ministers/leaders of this ministry.
     *
     * @param  list<array<string, mixed>>  $holders
     * @param  array<string, GovtOfficial>  $officialsBySlug
     * @return list<array<string, mixed>>
     */
    private function loadRelatedPromises(array $holders, array $officialsBySlug): array
    {
        $speakerMeta = [];
        foreach ($holders as $holder) {
            $cvSlug = $holder['govtcvs_slug'] ?? null;
            if (! is_string($cvSlug) || ! isset($officialsBySlug[$cvSlug])) {
                continue;
            }
            $official = $officialsBySlug[$cvSlug];
            if (! $official->promise_speaker_id) {
                continue;
            }
            $speakerMeta[$official->promise_speaker_id] = [
                'name' => $official->display_name_ar ?: $official->full_name_ar,
                'slug' => $official->slug,
                'is_current' => (bool) ($holder['is_current'] ?? false),
            ];
        }

        if ($speakerMeta === []) {
            return [];
        }

        $speakerIds = array_keys($speakerMeta);

        try {
            $today = Promise::today();
            /** @var Collection<int, Promise> $rows */
            $rows = Promise::published()
                ->with(['speaker', 'coSpeakerRows'])
                ->where(function ($q) use ($speakerIds) {
                    $q->whereIn('speaker_id', $speakerIds)
                        ->orWhereHas('coSpeakerRows', fn ($cq) => $cq->whereIn('speaker_id', $speakerIds));
                })
                ->orderByDesc('statement_date')
                ->orderByDesc('number')
                ->limit(12)
                ->get();

            return $rows->map(function (Promise $p) use ($today, $speakerMeta): array {
                $state = $p->displayState($today);
                $matchedSpeaker = $speakerMeta[$p->speaker_id] ?? null;
                if ($matchedSpeaker === null) {
                    foreach ($p->coSpeakerRows as $row) {
                        if (isset($speakerMeta[$row->speaker_id])) {
                            $matchedSpeaker = $speakerMeta[$row->speaker_id];
                            break;
                        }
                    }
                }

                return [
                    'id' => $p->id,
                    'number' => $p->number,
                    'title' => $p->title,
                    'status' => $p->status,
                    'display_state' => $state,
                    'statement_date' => $p->statement_date?->format('Y-m-d'),
                    'deadline_date' => $p->deadline_date?->format('Y-m-d'),
                    'speaker_name' => $matchedSpeaker['name'] ?? ($p->speaker?->name ?? ''),
                    'speaker_slug' => $matchedSpeaker['slug'] ?? null,
                    'is_current_minister' => (bool) ($matchedSpeaker['is_current'] ?? false),
                    'url' => '/promises/'.$p->number,
                ];
            })->values()->all();
        } catch (\Throwable) {
            return [];
        }
    }

    /**
     * Deduplicated reference sources for a ministry page.
     *
     * @param  array<string, mixed>  $raw
     * @param  array<string, mixed>  $meta
     * @return list<array{label_ar: string, url: string}>
     */
    private function collectSources(array $raw, array $meta): array
    {
        $byUrl = [];

        $add = function (?string $url, string $label) use (&$byUrl): void {
            if (! is_string($url) || trim($url) === '') {
                return;
            }
            $clean = trim($url);
            if (! isset($byUrl[$clean])) {
                $byUrl[$clean] = ['label_ar' => $label, 'url' => $clean];
            }
        };

        $add($raw['jard_url'] ?? null, 'جَرد — '.$raw['name_ar']);
        $add($meta['source_url'] ?? null, (string) ($meta['source_name_ar'] ?? 'جَرد — هيكلية الحكومة السورية'));

        foreach (array_merge($raw['holders'] ?? [], $raw['deputies'] ?? []) as $holder) {
            $url = $holder['source_url'] ?? null;
            $label = ! empty($holder['decree'])
                ? $holder['decree'].' — '.$holder['name']
                : ($holder['source_label'] ?? ('مصدر سجل '.$holder['name']));
            $add(is_string($url) ? $url : null, (string) $label);
        }

        foreach ($raw['lineage_events'] ?? [] as $ev) {
            $add(
                is_string($ev['source_url'] ?? null) ? $ev['source_url'] : null,
                (string) ($ev['decree'] ?? $ev['label_ar'] ?? 'مصدر التعديل الهيكلي'),
            );
        }

        return array_values($byUrl);
    }

    /**
     * Latest Government Website Observatory (`/gov-web`) summary for this ministry, if tracked.
     *
     * @return array{slug: string, url: string, score: int|null, automated_score: int|null, health_status: string, checked_at: string|null, gov_web_url: string}|null
     */
    private function loadGovWebSummary(string $slug, ?string $officialEntityId): ?array
    {
        try {
            $site = GovWebSite::query()
                ->where('is_active', true)
                ->where(function ($query) use ($slug, $officialEntityId): void {
                    $query->where('ministry_slug', $slug);
                    if (is_string($officialEntityId) && $officialEntityId !== '') {
                        $query->orWhere('official_entity_id', $officialEntityId);
                    }
                })
                ->orderByRaw('CASE WHEN ministry_slug = ? THEN 0 ELSE 1 END', [$slug])
                ->orderByRaw("CASE WHEN category != 'govapp' THEN 0 ELSE 1 END")
                ->orderByRaw('CASE WHEN gov_app_id IS NULL THEN 0 ELSE 1 END')
                ->first();
        } catch (\Throwable) {
            return null;
        }

        if (! $site instanceof GovWebSite) {
            return null;
        }

        return [
            'slug' => (string) $site->slug,
            'url' => (string) $site->url,
            'score' => $site->latest_score !== null ? (int) $site->latest_score : null,
            'automated_score' => $site->latest_automated_score !== null ? (int) $site->latest_automated_score : null,
            'health_status' => (string) $site->latest_health_status,
            'checked_at' => $site->latest_checked_at?->toIso8601String(),
            'gov_web_url' => '/gov-web/'.$site->slug,
        ];
    }
}
