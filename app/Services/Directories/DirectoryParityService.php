<?php

namespace App\Services\Directories;

use App\Models\AbroadResource;
use App\Models\Candidate;
use App\Models\GovApp;
use App\Models\GovtOfficial;
use App\Models\GovWebSite;
use App\Models\OfficialEntity;
use App\Models\PhonebookEntry;
use App\Models\PromiseSpeaker;
use App\Models\SyrianSite;
use App\Services\Promises\SpeakerDirectory;
use App\Services\Sites\SyrianSitesDirectory;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use App\Support\CanonicalHost;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Support\Facades\Schema;

/**
 * Cross-section canonical host lookup and read-only parity/drift audit across
 * SyOfficial, GovApps, Syrian Sites, GovWeb Observatory, Syrians Abroad, and
 * Phonebook directories.
 */
final class DirectoryParityService
{
    /** @var list<string> */
    public const ALL_MODULES = [
        'official_entities',
        'gov_apps',
        'syrian_sites',
        'gov_web_sites',
        'abroad_resources',
        'phonebook_entries',
        'govt_officials',
        'promise_speakers',
        'candidates',
    ];

    /** @var list<string> */
    private const ABROAD_SYRIAN_OFFICIAL_KINDS = [
        'syrian_gov',
        'mission',
        'syrian_mission',
    ];

    public function __construct(
        private readonly SyrianSitesDirectory $sitesDirectory,
    ) {}

    /**
     * Resolve the directory modules an actor is authorized to inspect.
     *
     * `syrian_sites` is strictly superadmin-only (and bounded by `civic.sites`
     * on MCP tokens); every other module requires at least one capability in
     * that module.
     *
     * @return list<string>
     */
    public function allowedModulesFor(Actor $actor): array
    {
        $allowed = [];

        if ($this->actorHasAny($actor, PermissionCatalogue::forModule('syofficial'))) {
            $allowed[] = 'official_entities';
        }

        if ($this->actorHasAny($actor, PermissionCatalogue::forModule('govapps'))) {
            $allowed[] = 'gov_apps';
        }

        if ($actor->isSuperAdmin(PermissionCatalogue::CIVIC_SITES)) {
            $allowed[] = 'syrian_sites';
        }

        if ($this->actorHasAny($actor, PermissionCatalogue::forModule('govweb'))) {
            $allowed[] = 'gov_web_sites';
        }

        if ($this->actorHasAny($actor, PermissionCatalogue::forModule('abroad'))) {
            $allowed[] = 'abroad_resources';
        }

        if ($this->actorHasAny($actor, PermissionCatalogue::forModule('phonebook'))) {
            $allowed[] = 'phonebook_entries';
        }

        if ($this->actorHasAny($actor, PermissionCatalogue::forModule('govtcvs'))) {
            $allowed[] = 'govt_officials';
        }

        if ($this->actorHasAny($actor, PermissionCatalogue::forModule('promises'))) {
            $allowed[] = 'promise_speakers';
        }

        if ($this->actorHasAny($actor, PermissionCatalogue::forModule('polls'))) {
            $allowed[] = 'candidates';
        }

        return $allowed;
    }

    /**
     * Look up a URL or bare host across authorized directory tables by canonical host.
     *
     * @param  list<string>|null  $allowedModules  Null = all modules (CLI/system); pass `allowedModulesFor($actor)` for user/agent callers.
     * @return array{
     *     host: string,
     *     found: bool,
     *     total_matches: int,
     *     official_entities: list<array{
     *         id: string,
     *         name_ar: string,
     *         name: string,
     *         category_id: string,
     *         url: string,
     *         is_active: bool
     *     }>,
     *     gov_apps: list<array{
     *         id: string,
     *         name_ar: string,
     *         name: string,
     *         official_entity_id: string|null,
     *         url: string,
     *         is_active: bool
     *     }>,
     *     syrian_sites: list<array{
     *         id: int,
     *         slug: string,
     *         name: string,
     *         category: string|null,
     *         url: string,
     *         official_entity_id: string|null,
     *         track_in_gov_web: bool,
     *         is_active: bool
     *     }>,
     *     gov_web_sites: list<array{
     *         id: string,
     *         slug: string,
     *         name_ar: string,
     *         category: string,
     *         url: string,
     *         official_entity_id: string|null,
     *         gov_app_id: string|null,
     *         syrian_site_id: int|null,
     *         latest_score: int|null,
     *         latest_health_status: string,
     *         is_active: bool
     *     }>,
     *     abroad_resources: list<array{
     *         id: int,
     *         slug: string,
     *         name_ar: string,
     *         kind: string,
     *         url: string,
     *         official_entity_id: string|null,
     *         is_active: bool
     *     }>,
     *     phonebook_entries: list<array{
     *         id: string,
     *         name_ar: string,
     *         number: string,
     *         source_url: string|null,
     *         governorate_id: string|null,
     *         official_entity_id: string|null,
     *         is_active: bool
     *     }>
     * }
     */
    public function lookupByHost(string $urlOrHost, ?array $allowedModules = null): array
    {
        $host = CanonicalHost::extract($urlOrHost);

        if ($host === '') {
            return [
                'host' => '',
                'found' => false,
                'total_matches' => 0,
                'official_entities' => [],
                'gov_apps' => [],
                'syrian_sites' => [],
                'gov_web_sites' => [],
                'abroad_resources' => [],
                'phonebook_entries' => [],
            ];
        }

        $allowed = $this->normalizeAllowedModules($allowedModules);

        $officialEntities = [];
        if (isset($allowed['official_entities']) && Schema::hasTable('official_entities')) {
            $entities = OfficialEntity::query()
                ->orderBy('order_column')
                ->orderBy('id')
                ->get(['id', 'name_ar', 'name', 'category_id', 'socials', 'is_active']);

            foreach ($entities as $entity) {
                $rawUrl = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
                if (! is_string($rawUrl) || CanonicalHost::extract($rawUrl) !== $host) {
                    continue;
                }

                $officialEntities[] = [
                    'id' => (string) $entity->id,
                    'name_ar' => (string) $entity->name_ar,
                    'name' => (string) $entity->name,
                    'category_id' => (string) $entity->category_id,
                    'url' => CanonicalHost::normalizeHttpUrl($rawUrl) ?? trim($rawUrl),
                    'is_active' => (bool) $entity->is_active,
                ];
            }
        }

        $govApps = [];
        if (isset($allowed['gov_apps']) && Schema::hasTable('gov_apps')) {
            $apps = GovApp::query()
                ->orderBy('order_column')
                ->orderBy('id')
                ->get(['id', 'name_ar', 'name', 'official_entity_id', 'links', 'is_active']);

            foreach ($apps as $app) {
                $rawUrl = is_array($app->links) ? ($app->links['official'] ?? null) : null;
                if (! is_string($rawUrl) || CanonicalHost::extract($rawUrl) !== $host) {
                    continue;
                }

                $govApps[] = [
                    'id' => (string) $app->id,
                    'name_ar' => (string) $app->name_ar,
                    'name' => (string) $app->name,
                    'official_entity_id' => $app->official_entity_id !== null ? (string) $app->official_entity_id : null,
                    'url' => CanonicalHost::normalizeHttpUrl($rawUrl) ?? trim($rawUrl),
                    'is_active' => (bool) $app->is_active,
                ];
            }
        }

        $syrianSites = [];
        if (isset($allowed['syrian_sites']) && Schema::hasTable('syrian_sites')) {
            $sites = SyrianSite::query()
                ->ordered()
                ->get(['id', 'slug', 'name', 'category', 'url', 'canonical_host', 'official_entity_id', 'track_in_gov_web', 'is_active']);

            foreach ($sites as $site) {
                $storedHost = is_string($site->canonical_host) ? strtolower(trim($site->canonical_host)) : '';
                $extractedHost = CanonicalHost::extract($site->url);

                if ($storedHost !== $host && $extractedHost !== $host) {
                    continue;
                }

                $syrianSites[] = [
                    'id' => (int) $site->id,
                    'slug' => (string) $site->slug,
                    'name' => (string) $site->name,
                    'category' => $site->category !== null ? (string) $site->category : null,
                    'url' => (string) $site->url,
                    'official_entity_id' => $site->official_entity_id !== null ? (string) $site->official_entity_id : null,
                    'track_in_gov_web' => (bool) $site->track_in_gov_web,
                    'is_active' => (bool) $site->is_active,
                ];
            }
        }

        $govWebSites = [];
        if (isset($allowed['gov_web_sites']) && Schema::hasTable('gov_web_sites')) {
            $tracked = GovWebSite::query()
                ->where('canonical_host', $host)
                ->orderBy('slug')
                ->get([
                    'id',
                    'slug',
                    'name_ar',
                    'category',
                    'url',
                    'official_entity_id',
                    'gov_app_id',
                    'syrian_site_id',
                    'latest_score',
                    'latest_health_status',
                    'is_active',
                ]);

            foreach ($tracked as $row) {
                $govWebSites[] = [
                    'id' => (string) $row->id,
                    'slug' => (string) $row->slug,
                    'name_ar' => (string) $row->name_ar,
                    'category' => (string) $row->category,
                    'url' => (string) $row->url,
                    'official_entity_id' => $row->official_entity_id !== null ? (string) $row->official_entity_id : null,
                    'gov_app_id' => $row->gov_app_id !== null ? (string) $row->gov_app_id : null,
                    'syrian_site_id' => $row->syrian_site_id !== null ? (int) $row->syrian_site_id : null,
                    'latest_score' => $row->latest_score !== null ? (int) $row->latest_score : null,
                    'latest_health_status' => (string) ($row->latest_health_status ?: 'unchecked'),
                    'is_active' => (bool) $row->is_active,
                ];
            }
        }

        $abroadResources = [];
        if (isset($allowed['abroad_resources']) && Schema::hasTable('abroad_resources')) {
            $resources = AbroadResource::query()
                ->ordered()
                ->get(['id', 'slug', 'name_ar', 'kind', 'url', 'official_entity_id', 'is_active']);

            foreach ($resources as $resource) {
                if (CanonicalHost::extract($resource->url) !== $host) {
                    continue;
                }

                $abroadResources[] = [
                    'id' => (int) $resource->id,
                    'slug' => (string) $resource->slug,
                    'name_ar' => (string) $resource->name_ar,
                    'kind' => (string) $resource->kind,
                    'url' => (string) $resource->url,
                    'official_entity_id' => $resource->official_entity_id !== null ? (string) $resource->official_entity_id : null,
                    'is_active' => (bool) $resource->is_active,
                ];
            }
        }

        $phonebookEntries = [];
        if (isset($allowed['phonebook_entries']) && Schema::hasTable('phonebook_entries')) {
            $entries = PhonebookEntry::query()
                ->whereNotNull('source_url')
                ->where('source_url', '!=', '')
                ->orderBy('order_column')
                ->orderBy('id')
                ->get(['id', 'name_ar', 'number', 'source_url', 'governorate_id', 'official_entity_id', 'is_active']);

            foreach ($entries as $entry) {
                if (CanonicalHost::extract($entry->source_url) !== $host) {
                    continue;
                }

                $phonebookEntries[] = [
                    'id' => (string) $entry->id,
                    'name_ar' => (string) $entry->name_ar,
                    'number' => (string) $entry->number,
                    'source_url' => $entry->source_url !== null ? (string) $entry->source_url : null,
                    'governorate_id' => $entry->governorate_id !== null ? (string) $entry->governorate_id : null,
                    'official_entity_id' => $entry->official_entity_id !== null ? (string) $entry->official_entity_id : null,
                    'is_active' => (bool) $entry->is_active,
                ];
            }
        }

        $totalMatches = count($officialEntities)
            + count($govApps)
            + count($syrianSites)
            + count($govWebSites)
            + count($abroadResources)
            + count($phonebookEntries);

        return [
            'host' => $host,
            'found' => $totalMatches > 0,
            'total_matches' => $totalMatches,
            'official_entities' => $officialEntities,
            'gov_apps' => $govApps,
            'syrian_sites' => $syrianSites,
            'gov_web_sites' => $govWebSites,
            'abroad_resources' => $abroadResources,
            'phonebook_entries' => $phonebookEntries,
        ];
    }

    /**
     * Compute a read-only parity and drift report across authorized linked directories.
     *
     * @param  list<string>|null  $allowedModules  Null = all modules (CLI/system); pass `allowedModulesFor($actor)` for user/agent callers.
     * @return array{
     *     summary: array{
     *         duplicate_syrian_site_hosts: int,
     *         missing_gov_web_from_official: int,
     *         missing_gov_web_from_govapps: int,
     *         missing_gov_web_from_tracked_sites: int,
     *         unlinked_abroad_syrian_gov: int,
     *         orphaned_gov_web_links: int,
     *         legacy_syofficial_people_entities: int,
     *         unlinked_promise_speakers: int,
     *         unlinked_candidates: int
     *     },
     *     duplicate_syrian_site_hosts: list<array{
     *         syrian_site_id: int,
     *         slug: string,
     *         name: string,
     *         url: string,
     *         canonical_host: string,
     *         matched_source: 'official_entity'|'gov_app',
     *         matched_source_id: string,
     *         matched_name: string,
     *         matched_url: string
     *     }>,
     *     missing_gov_web_from_official: list<array{
     *         official_entity_id: string,
     *         name_ar: string,
     *         category_id: string,
     *         url: string,
     *         canonical_host: string
     *     }>,
     *     missing_gov_web_from_govapps: list<array{
     *         gov_app_id: string,
     *         name_ar: string,
     *         official_entity_id: string|null,
     *         url: string,
     *         canonical_host: string
     *     }>,
     *     missing_gov_web_from_tracked_sites: list<array{
     *         syrian_site_id: int,
     *         slug: string,
     *         name: string,
     *         url: string,
     *         canonical_host: string,
     *         track_in_gov_web: bool,
     *         is_gov_sy: bool
     *     }>,
     *     unlinked_abroad_syrian_gov: list<array{
     *         abroad_resource_id: int,
     *         slug: string,
     *         name_ar: string,
     *         kind: string,
     *         url: string,
     *         canonical_host: string,
     *         suggested_official_entity_id: string|null
     *     }>,
     *     orphaned_gov_web_links: list<array{
     *         gov_web_site_id: string,
     *         slug: string,
     *         name_ar: string,
     *         url: string,
     *         link_type: 'official_entity'|'gov_app'|'syrian_site',
     *         linked_id: string,
     *         reason: 'missing'|'inactive'
     *     }>,
     *     legacy_syofficial_people_entities: list<array{
     *         official_entity_id: string,
     *         name_ar: string,
     *         category_id: string,
     *         has_linked_official: bool,
     *         linked_govt_official_id: string|null,
     *         linked_govt_official_slug: string|null
     *     }>,
     *     unlinked_promise_speakers: list<array{
     *         promise_speaker_id: string,
     *         name: string,
     *         suggested_govt_official_id: string,
     *         suggested_govt_official_slug: string,
     *         suggested_govt_official_name_ar: string
     *     }>,
     *     unlinked_candidates: list<array{
     *         candidate_id: string,
     *         poll_id: string,
     *         name: string,
     *         suggested_govt_official_id: string,
     *         suggested_govt_official_slug: string,
     *         suggested_govt_official_name_ar: string
     *     }>
     * }
     */
    public function auditParity(?array $allowedModules = null): array
    {
        $allowed = $this->normalizeAllowedModules($allowedModules);
        $allowOfficial = isset($allowed['official_entities']);
        $allowGovApps = isset($allowed['gov_apps']);
        $allowSyrianSites = isset($allowed['syrian_sites']);
        $allowGovWeb = isset($allowed['gov_web_sites']);
        $allowAbroad = isset($allowed['abroad_resources']);
        $allowGovtOfficials = isset($allowed['govt_officials']);
        $allowPromiseSpeakers = isset($allowed['promise_speakers']);
        $allowCandidates = isset($allowed['candidates']);

        $hasOfficialEntities = $allowOfficial && Schema::hasTable('official_entities') && Schema::hasTable('official_categories');
        $hasGovApps = $allowGovApps && Schema::hasTable('gov_apps');
        $hasSyrianSites = $allowSyrianSites && Schema::hasTable('syrian_sites');
        $hasGovWebSites = $allowGovWeb && Schema::hasTable('gov_web_sites');
        $hasAbroadResources = $allowAbroad && Schema::hasTable('abroad_resources');

        // Active GovWeb coverage sets
        /** @var array<string, true> $activeGovWebHosts */
        $activeGovWebHosts = [];
        /** @var array<string, true> $activeGovWebEntityIds */
        $activeGovWebEntityIds = [];
        /** @var array<string, true> $activeGovWebAppIds */
        $activeGovWebAppIds = [];
        /** @var array<int, true> $activeGovWebSiteIds */
        $activeGovWebSiteIds = [];

        $activeGovWebRows = $hasGovWebSites
            ? GovWebSite::query()
                ->where('is_active', true)
                ->orderBy('slug')
                ->get([
                    'id',
                    'slug',
                    'name_ar',
                    'url',
                    'canonical_host',
                    'category',
                    'official_entity_id',
                    'gov_app_id',
                    'syrian_site_id',
                ])
            : collect();

        foreach ($activeGovWebRows as $row) {
            $host = strtolower(trim((string) $row->canonical_host));
            if ($host !== '') {
                $activeGovWebHosts[$host] = true;
            }
            if (
                $row->official_entity_id !== null
                && $row->official_entity_id !== ''
                && $row->syrian_site_id === null
                && ($row->category !== 'govapp' || $row->gov_app_id === null)
            ) {
                $activeGovWebEntityIds[(string) $row->official_entity_id] = true;
            }
            if ($row->gov_app_id !== null && $row->gov_app_id !== '') {
                $activeGovWebAppIds[(string) $row->gov_app_id] = true;
            }
            if ($row->syrian_site_id !== null) {
                $activeGovWebSiteIds[(int) $row->syrian_site_id] = true;
            }
        }

        // 1. Duplicate SyrianSite hosts vs projected OfficialEntity / GovApp root hosts
        $duplicateSyrianSiteHosts = [];
        if ($hasSyrianSites) {
            $projectedHosts = array_filter(
                $this->sitesDirectory->authoritativeProjectedHosts(),
                static fn (array $match): bool => $match['source'] === 'official_entity' ? $allowOfficial : $allowGovApps,
            );

            if ($projectedHosts !== []) {
                foreach (SyrianSite::active()->ordered()->get(['id', 'slug', 'name', 'url', 'canonical_host']) as $site) {
                    $host = $site->canonical_host ?: CanonicalHost::extract($site->url);
                    if ($host === '' || ! isset($projectedHosts[$host])) {
                        continue;
                    }

                    $match = $projectedHosts[$host];
                    if (! SyrianSitesDirectory::isDuplicateOfProjected($site->url, $match['url'])) {
                        continue;
                    }

                    $duplicateSyrianSiteHosts[] = [
                        'syrian_site_id' => (int) $site->id,
                        'slug' => (string) $site->slug,
                        'name' => (string) $site->name,
                        'url' => (string) $site->url,
                        'canonical_host' => $host,
                        'matched_source' => $match['source'],
                        'matched_source_id' => $match['source_id'],
                        'matched_name' => $match['name'],
                        'matched_url' => $match['url'],
                    ];
                }
            }
        }

        // 2. Missing GovWeb rows for active non-people OfficialEntity websites
        $missingGovWebFromOfficial = [];
        /** @var array<string, string> $activeEntityIdByHost */
        $activeEntityIdByHost = [];

        if ($hasOfficialEntities) {
            $activeEntities = OfficialEntity::query()
                ->where('is_active', true)
                ->whereHas('category', fn ($q) => $q->where('is_active', true))
                ->orderBy('order_column')
                ->orderBy('id')
                ->get(['id', 'name', 'name_ar', 'category_id', 'socials']);

            foreach ($activeEntities as $entity) {
                $rawUrl = is_array($entity->socials) ? ($entity->socials['website'] ?? null) : null;
                $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                if ($url === null) {
                    continue;
                }

                $host = CanonicalHost::extract($url);
                if ($host === '') {
                    continue;
                }

                $activeEntityIdByHost[$host] ??= (string) $entity->id;

                if (in_array((string) $entity->category_id, SpeakerDirectory::PEOPLE_CATEGORIES, true)) {
                    continue;
                }

                if (
                    $hasGovWebSites
                    && ! isset($activeGovWebEntityIds[(string) $entity->id])
                    && ! isset($activeGovWebHosts[$host])
                ) {
                    $missingGovWebFromOfficial[] = [
                        'official_entity_id' => (string) $entity->id,
                        'name_ar' => trim((string) ($entity->name_ar ?: $entity->name)),
                        'category_id' => (string) $entity->category_id,
                        'url' => $url,
                        'canonical_host' => $host,
                    ];
                }
            }
        }

        // 3. Missing GovWeb rows for active GovApp official URLs
        $missingGovWebFromGovApps = [];
        if ($hasGovApps && $hasGovWebSites) {
            $activeApps = GovApp::query()
                ->where('is_active', true)
                ->orderBy('order_column')
                ->orderBy('id')
                ->get(['id', 'name', 'name_ar', 'official_entity_id', 'links']);

            foreach ($activeApps as $app) {
                $rawUrl = is_array($app->links) ? ($app->links['official'] ?? null) : null;
                $url = is_string($rawUrl) ? CanonicalHost::normalizeHttpUrl($rawUrl) : null;
                if ($url === null) {
                    continue;
                }

                $host = CanonicalHost::extract($url);
                if ($host === '') {
                    continue;
                }

                if (! isset($activeGovWebAppIds[(string) $app->id]) && ! isset($activeGovWebHosts[$host])) {
                    $missingGovWebFromGovApps[] = [
                        'gov_app_id' => (string) $app->id,
                        'name_ar' => trim((string) ($app->name_ar ?: $app->name)),
                        'official_entity_id' => $app->official_entity_id !== null ? (string) $app->official_entity_id : null,
                        'url' => $url,
                        'canonical_host' => $host,
                    ];
                }
            }
        }

        // 4. Missing GovWeb rows for active SyrianSite with track_in_gov_web=true or .gov.sy host
        $missingGovWebFromTrackedSites = [];
        if ($hasSyrianSites && $hasGovWebSites) {
            $activeSites = SyrianSite::active()
                ->ordered()
                ->get(['id', 'slug', 'name', 'url', 'canonical_host', 'track_in_gov_web']);

            foreach ($activeSites as $site) {
                $url = CanonicalHost::normalizeHttpUrl((string) $site->url);
                if ($url === null) {
                    continue;
                }

                $host = CanonicalHost::extract($url);
                if ($host === '') {
                    continue;
                }

                $isGovSy = CanonicalHost::isGovSyHost($host);
                if (! (bool) $site->track_in_gov_web && ! $isGovSy) {
                    continue;
                }

                if (! isset($activeGovWebSiteIds[(int) $site->id]) && ! isset($activeGovWebHosts[$host])) {
                    $missingGovWebFromTrackedSites[] = [
                        'syrian_site_id' => (int) $site->id,
                        'slug' => (string) $site->slug,
                        'name' => (string) $site->name,
                        'url' => $url,
                        'canonical_host' => $host,
                        'track_in_gov_web' => (bool) $site->track_in_gov_web,
                        'is_gov_sy' => $isGovSy,
                    ];
                }
            }
        }

        // 5. Unlinked AbroadResource rows representing Syrian government / missions or matching an OfficialEntity host
        $unlinkedAbroadSyrianGov = [];
        if ($hasAbroadResources) {
            $unlinkedResources = AbroadResource::active()
                ->ordered()
                ->where(fn ($q) => $q->whereNull('official_entity_id')->orWhere('official_entity_id', ''))
                ->get(['id', 'slug', 'name_ar', 'kind', 'url']);

            foreach ($unlinkedResources as $resource) {
                $host = CanonicalHost::extract($resource->url);
                $suggestedEntityId = $host !== '' ? ($activeEntityIdByHost[$host] ?? null) : null;
                $isSyrianOfficialKind = in_array((string) $resource->kind, self::ABROAD_SYRIAN_OFFICIAL_KINDS, true);

                if (! $isSyrianOfficialKind && $suggestedEntityId === null) {
                    continue;
                }

                $unlinkedAbroadSyrianGov[] = [
                    'abroad_resource_id' => (int) $resource->id,
                    'slug' => (string) $resource->slug,
                    'name_ar' => (string) $resource->name_ar,
                    'kind' => (string) $resource->kind,
                    'url' => (string) $resource->url,
                    'canonical_host' => $host,
                    'suggested_official_entity_id' => $suggestedEntityId,
                ];
            }
        }

        // 6. Orphaned GovWebSite links (missing or inactive OfficialEntity / GovApp / SyrianSite)
        $orphanedGovWebLinks = [];
        if ($hasGovWebSites && $activeGovWebRows->isNotEmpty()) {
            /** @var array<string, bool> $entityStates */
            $entityStates = [];
            if ($hasOfficialEntities) {
                $allEntities = OfficialEntity::query()
                    ->with('category:id,is_active')
                    ->get(['id', 'category_id', 'is_active']);

                foreach ($allEntities as $entity) {
                    $categoryActive = $entity->category === null || (bool) $entity->category->is_active;
                    $entityStates[(string) $entity->id] = (bool) $entity->is_active && $categoryActive;
                }
            }

            /** @var array<string, bool> $appStates */
            $appStates = [];
            if ($hasGovApps) {
                foreach (GovApp::withTrashed()->get(['id', 'is_active', 'deleted_at']) as $app) {
                    $appStates[(string) $app->id] = (bool) $app->is_active && ! $app->trashed();
                }
            }

            /** @var array<int, bool> $siteStates */
            $siteStates = [];
            if ($hasSyrianSites) {
                foreach (SyrianSite::query()->get(['id', 'is_active']) as $site) {
                    $siteStates[(int) $site->id] = (bool) $site->is_active;
                }
            }

            foreach ($activeGovWebRows as $row) {
                if ($row->official_entity_id !== null && $row->official_entity_id !== '' && $hasOfficialEntities) {
                    $entityId = (string) $row->official_entity_id;
                    if (! array_key_exists($entityId, $entityStates)) {
                        $orphanedGovWebLinks[] = [
                            'gov_web_site_id' => (string) $row->id,
                            'slug' => (string) $row->slug,
                            'name_ar' => (string) $row->name_ar,
                            'url' => (string) $row->url,
                            'link_type' => 'official_entity',
                            'linked_id' => $entityId,
                            'reason' => 'missing',
                        ];
                    } elseif (! $entityStates[$entityId]) {
                        $orphanedGovWebLinks[] = [
                            'gov_web_site_id' => (string) $row->id,
                            'slug' => (string) $row->slug,
                            'name_ar' => (string) $row->name_ar,
                            'url' => (string) $row->url,
                            'link_type' => 'official_entity',
                            'linked_id' => $entityId,
                            'reason' => 'inactive',
                        ];
                    }
                }

                if ($row->gov_app_id !== null && $row->gov_app_id !== '' && $hasGovApps) {
                    $appId = (string) $row->gov_app_id;
                    if (! array_key_exists($appId, $appStates)) {
                        $orphanedGovWebLinks[] = [
                            'gov_web_site_id' => (string) $row->id,
                            'slug' => (string) $row->slug,
                            'name_ar' => (string) $row->name_ar,
                            'url' => (string) $row->url,
                            'link_type' => 'gov_app',
                            'linked_id' => $appId,
                            'reason' => 'missing',
                        ];
                    } elseif (! $appStates[$appId]) {
                        $orphanedGovWebLinks[] = [
                            'gov_web_site_id' => (string) $row->id,
                            'slug' => (string) $row->slug,
                            'name_ar' => (string) $row->name_ar,
                            'url' => (string) $row->url,
                            'link_type' => 'gov_app',
                            'linked_id' => $appId,
                            'reason' => 'inactive',
                        ];
                    }
                }

                if ($row->syrian_site_id !== null && $hasSyrianSites) {
                    $siteId = (int) $row->syrian_site_id;
                    if (! array_key_exists($siteId, $siteStates)) {
                        $orphanedGovWebLinks[] = [
                            'gov_web_site_id' => (string) $row->id,
                            'slug' => (string) $row->slug,
                            'name_ar' => (string) $row->name_ar,
                            'url' => (string) $row->url,
                            'link_type' => 'syrian_site',
                            'linked_id' => (string) $siteId,
                            'reason' => 'missing',
                        ];
                    } elseif (! $siteStates[$siteId]) {
                        $orphanedGovWebLinks[] = [
                            'gov_web_site_id' => (string) $row->id,
                            'slug' => (string) $row->slug,
                            'name_ar' => (string) $row->name_ar,
                            'url' => (string) $row->url,
                            'link_type' => 'syrian_site',
                            'linked_id' => (string) $siteId,
                            'reason' => 'inactive',
                        ];
                    }
                }
            }
        }

        // 7. Legacy active SyOfficial people entities (should be managed in /govtcvs)
        $hasGovtOfficials = $allowGovtOfficials && Schema::hasTable('govt_officials');
        $hasPromiseSpeakers = $allowPromiseSpeakers && Schema::hasTable('promise_speakers');
        $hasCandidates = $allowCandidates && Schema::hasTable('candidates');

        $legacySyOfficialPeopleEntities = [];
        if ($hasOfficialEntities) {
            $peopleEntities = OfficialEntity::query()
                ->where('is_active', true)
                ->whereIn('category_id', SpeakerDirectory::PEOPLE_CATEGORIES)
                ->orderBy('category_id')
                ->orderBy('order_column')
                ->orderBy('id')
                ->get(['id', 'name', 'name_ar', 'category_id']);

            $linkedByEntityId = $hasGovtOfficials && $peopleEntities->isNotEmpty()
                ? GovtOfficial::query()
                    ->whereIn('official_entity_id', $peopleEntities->pluck('id')->all())
                    ->get(['id', 'slug', 'official_entity_id'])
                    ->keyBy('official_entity_id')
                : collect();

            foreach ($peopleEntities as $entity) {
                $linkedOfficial = $linkedByEntityId->get($entity->id);
                $legacySyOfficialPeopleEntities[] = [
                    'official_entity_id' => (string) $entity->id,
                    'name_ar' => trim((string) ($entity->name_ar ?: $entity->name)),
                    'category_id' => (string) $entity->category_id,
                    'has_linked_official' => $linkedOfficial !== null,
                    'linked_govt_official_id' => $linkedOfficial ? (string) $linkedOfficial->id : null,
                    'linked_govt_official_slug' => $linkedOfficial ? (string) $linkedOfficial->slug : null,
                ];
            }
        }

        // Index published GovtOfficials by folded Arabic name for unlinked speaker/candidate detection
        /** @var array<string, GovtOfficial> $publishedOfficialByFold */
        $publishedOfficialByFold = [];
        if ($hasGovtOfficials && ($hasPromiseSpeakers || $hasCandidates)) {
            $publishedOfficials = GovtOfficial::published()
                ->orderBy('display_name_ar')
                ->orderBy('id')
                ->get(['id', 'slug', 'full_name_ar', 'display_name_ar']);

            foreach ($publishedOfficials as $official) {
                foreach ([$official->display_name_ar, $official->full_name_ar] as $rawName) {
                    $folded = ArabicSearch::fold((string) ($rawName ?? ''));
                    if ($folded !== '' && ! isset($publishedOfficialByFold[$folded])) {
                        $publishedOfficialByFold[$folded] = $official;
                    }
                    $normalized = SpeakerDirectory::normalizeName((string) ($rawName ?? ''));
                    if ($normalized !== '' && ! isset($publishedOfficialByFold[$normalized])) {
                        $publishedOfficialByFold[$normalized] = $official;
                    }
                }
            }
        }

        // 8. Approved PromiseSpeakers with govt_official_id = null matching a published GovtOfficial
        $unlinkedPromiseSpeakers = [];
        if ($hasPromiseSpeakers && $publishedOfficialByFold !== []) {
            $speakers = PromiseSpeaker::query()
                ->approved()
                ->whereNull('govt_official_id')
                ->orderBy('name')
                ->orderBy('id')
                ->get(['id', 'name']);

            foreach ($speakers as $speaker) {
                $folded = ArabicSearch::fold((string) $speaker->name);
                $normalized = SpeakerDirectory::normalizeName((string) $speaker->name);
                $match = ($folded !== '' ? ($publishedOfficialByFold[$folded] ?? null) : null)
                    ?? ($normalized !== '' ? ($publishedOfficialByFold[$normalized] ?? null) : null);

                if ($match === null) {
                    continue;
                }

                $unlinkedPromiseSpeakers[] = [
                    'promise_speaker_id' => (string) $speaker->id,
                    'name' => (string) $speaker->name,
                    'suggested_govt_official_id' => (string) $match->id,
                    'suggested_govt_official_slug' => (string) $match->slug,
                    'suggested_govt_official_name_ar' => (string) ($match->display_name_ar ?: $match->full_name_ar),
                ];
            }
        }

        // 9. Active Candidates with govt_official_id = null matching a published GovtOfficial
        $unlinkedCandidates = [];
        if ($hasCandidates && $publishedOfficialByFold !== []) {
            $candidates = Candidate::query()
                ->where('status', 'active')
                ->whereNull('govt_official_id')
                ->orderBy('name')
                ->orderBy('id')
                ->get(['id', 'poll_id', 'name']);

            foreach ($candidates as $candidate) {
                $folded = ArabicSearch::fold((string) $candidate->name);
                $normalized = SpeakerDirectory::normalizeName((string) $candidate->name);
                $match = ($folded !== '' ? ($publishedOfficialByFold[$folded] ?? null) : null)
                    ?? ($normalized !== '' ? ($publishedOfficialByFold[$normalized] ?? null) : null);

                if ($match === null) {
                    continue;
                }

                $unlinkedCandidates[] = [
                    'candidate_id' => (string) $candidate->id,
                    'poll_id' => (string) $candidate->poll_id,
                    'name' => (string) $candidate->name,
                    'suggested_govt_official_id' => (string) $match->id,
                    'suggested_govt_official_slug' => (string) $match->slug,
                    'suggested_govt_official_name_ar' => (string) ($match->display_name_ar ?: $match->full_name_ar),
                ];
            }
        }

        return [
            'summary' => [
                'duplicate_syrian_site_hosts' => count($duplicateSyrianSiteHosts),
                'missing_gov_web_from_official' => count($missingGovWebFromOfficial),
                'missing_gov_web_from_govapps' => count($missingGovWebFromGovApps),
                'missing_gov_web_from_tracked_sites' => count($missingGovWebFromTrackedSites),
                'unlinked_abroad_syrian_gov' => count($unlinkedAbroadSyrianGov),
                'orphaned_gov_web_links' => count($orphanedGovWebLinks),
                'legacy_syofficial_people_entities' => count($legacySyOfficialPeopleEntities),
                'unlinked_promise_speakers' => count($unlinkedPromiseSpeakers),
                'unlinked_candidates' => count($unlinkedCandidates),
            ],
            'duplicate_syrian_site_hosts' => $duplicateSyrianSiteHosts,
            'missing_gov_web_from_official' => $missingGovWebFromOfficial,
            'missing_gov_web_from_govapps' => $missingGovWebFromGovApps,
            'missing_gov_web_from_tracked_sites' => $missingGovWebFromTrackedSites,
            'unlinked_abroad_syrian_gov' => $unlinkedAbroadSyrianGov,
            'orphaned_gov_web_links' => $orphanedGovWebLinks,
            'legacy_syofficial_people_entities' => $legacySyOfficialPeopleEntities,
            'unlinked_promise_speakers' => $unlinkedPromiseSpeakers,
            'unlinked_candidates' => $unlinkedCandidates,
        ];
    }

    /**
     * @param  list<string>|null  $allowedModules
     * @return array<string, true>
     */
    private function normalizeAllowedModules(?array $allowedModules): array
    {
        if ($allowedModules === null) {
            return array_fill_keys(self::ALL_MODULES, true);
        }

        $known = array_fill_keys(self::ALL_MODULES, true);
        $filtered = [];
        foreach ($allowedModules as $module) {
            if (is_string($module) && isset($known[$module])) {
                $filtered[$module] = true;
            }
        }

        return $filtered;
    }

    /**
     * @param  array<int, string>  $capabilities
     */
    private function actorHasAny(Actor $actor, array $capabilities): bool
    {
        foreach ($capabilities as $capability) {
            if ($actor->can($capability)) {
                return true;
            }
        }

        return false;
    }
}
