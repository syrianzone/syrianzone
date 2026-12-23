<?php

namespace App\Services\GovWeb;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Directories\DirectoryActionException;
use App\Models\GovApp;
use App\Models\GovWebAudit;
use App\Models\GovWebSite;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use App\Support\CanonicalHost;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\QueryException;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Core domain service for the Government Website Observatory (`/gov-web`):
 * directory sync, site management, audit recording, manual check overrides,
 * and public Inertia / JSON API payloads.
 */
final class GovWebService
{
    public function __construct(
        private readonly GovWebCatalog $catalog,
        private readonly GovWebPresenter $presenter,
        private readonly ?GovWebAutoSync $autoSync = null,
    ) {}

    /**
     * List tracked sites for admin / MCP inspection with optional filters.
     *
     * @return Collection<int, GovWebSite>
     */
    public function listSites(
        ?string $category = null,
        ?string $healthStatus = null,
        ?bool $isActive = null,
        ?string $q = null,
    ): Collection {
        $query = GovWebSite::query()
            ->with('latestAudit')
            ->bestScoreFirst()
            ->orderBy('name_ar');

        if ($category !== null && $category !== '') {
            $query->where('category', $category);
        }

        if ($healthStatus !== null && $healthStatus !== '') {
            $query->where('latest_health_status', $healthStatus);
        }

        if ($isActive !== null) {
            $query->where('is_active', $isActive);
        }

        $rows = $query->get();

        $needle = trim((string) $q);
        if ($needle !== '') {
            $folded = ArabicSearch::fold($needle);
            $rows = $rows->filter(static function (GovWebSite $site) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', array_filter([
                    $site->slug,
                    $site->name_ar,
                    $site->name_en,
                    $site->canonical_host,
                    $site->url,
                    $site->ministry_slug,
                ])));

                return str_contains($haystack, $folded);
            })->values();
        }

        return $rows;
    }

    public function findBySlugOrId(string $identifier): ?GovWebSite
    {
        $key = trim($identifier);
        if ($key === '') {
            return null;
        }

        return GovWebSite::query()
            ->with('latestAudit')
            ->where('slug', $key)
            ->orWhere('id', $key)
            ->first();
    }

    /**
     * Create or update a tracked government website.
     *
     * When updating an existing site — especially one linked to an upstream
     * directory (`official_entity_id`, `gov_app_id`, or `syrian_site_id`) —
     * callers may pass only the fields they want to change (such as `notes_ar`,
     * `is_active`, or `ministry_slug`); omitted fields and upstream links are
     * preserved intact.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed
     * @throws DirectoryActionException
     */
    public function upsertSite(Actor $actor, ?GovWebSite $site, array $data): GovWebSite
    {
        $this->authorize($actor, PermissionCatalogue::GOVWEB_EDIT);

        $slugInput = trim((string) ($data['slug'] ?? ''));
        $explicitSlug = $slugInput !== '';
        $target = $site ?? ($explicitSlug ? GovWebSite::query()->where('slug', strtolower($slugInput))->first() : null);

        if ($target !== null) {
            return $this->updateLockedSite($target, $site !== null, $data, $slugInput);
        }

        $url = array_key_exists('url', $data) && is_string($data['url']) && trim($data['url']) !== ''
            ? trim($data['url'])
            : '';
        $host = self::extractCanonicalHost($url);
        if ($host === '') {
            throw DirectoryActionException::idRequired('GovWebSite');
        }

        if ($explicitSlug) {
            $baseSlug = strtolower($slugInput);
        } else {
            $seed = trim((string) ($data['name_en'] ?? '')) ?: str_replace('.', '-', $host);
            $baseSlug = strtolower(rtrim(substr(Str::slug($seed), 0, 140), '-'));
        }

        if ($baseSlug === '') {
            throw DirectoryActionException::idRequired('GovWebSite');
        }

        $nameAr = array_key_exists('name_ar', $data) && trim((string) $data['name_ar']) !== ''
            ? trim((string) $data['name_ar'])
            : '';

        if ($nameAr === '') {
            throw DirectoryActionException::idRequired('GovWebSite');
        }

        $nameEn = array_key_exists('name_en', $data)
            ? (trim((string) $data['name_en']) !== '' ? trim((string) $data['name_en']) : null)
            : null;

        $category = array_key_exists('category', $data) && trim((string) $data['category']) !== ''
            ? (string) $data['category']
            : 'other';

        $officialEntityId = array_key_exists('official_entity_id', $data)
            ? (trim((string) $data['official_entity_id']) !== '' ? trim((string) $data['official_entity_id']) : null)
            : null;

        $govAppId = array_key_exists('gov_app_id', $data)
            ? (trim((string) $data['gov_app_id']) !== '' ? trim((string) $data['gov_app_id']) : null)
            : null;

        $syrianSiteId = array_key_exists('syrian_site_id', $data)
            ? ($data['syrian_site_id'] !== null && $data['syrian_site_id'] !== '' ? (int) $data['syrian_site_id'] : null)
            : null;

        $ministrySlug = array_key_exists('ministry_slug', $data)
            ? (trim((string) $data['ministry_slug']) !== '' ? strtolower(trim((string) $data['ministry_slug'])) : null)
            : null;

        $attributes = [
            'name_ar' => $nameAr,
            'name_en' => $nameEn,
            'url' => $url,
            'canonical_host' => $host,
            'category' => $category,
            'official_entity_id' => $officialEntityId,
            'gov_app_id' => $govAppId,
            'syrian_site_id' => $syrianSiteId,
            'ministry_slug' => $ministrySlug,
            'is_gov_sy' => self::isGovSyHost($host),
            'is_active' => array_key_exists('is_active', $data) ? (bool) $data['is_active'] : true,
            'notes_ar' => array_key_exists('notes_ar', $data)
                ? (trim((string) $data['notes_ar']) !== '' ? trim((string) $data['notes_ar']) : null)
                : null,
            'latest_health_status' => 'unchecked',
        ];

        $created = $this->createSiteWithSlug($baseSlug, $explicitSlug, $attributes);

        return $created->fresh(['latestAudit']) ?? $created;
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function createSiteWithSlug(string $baseSlug, bool $explicitSlug, array $attributes): GovWebSite
    {
        if ($explicitSlug) {
            return GovWebSite::create(['slug' => $baseSlug] + $attributes);
        }

        $maxAttempts = 5;
        for ($attempt = 1; $attempt <= $maxAttempts; $attempt++) {
            $slug = $this->allocateUniqueSlug($baseSlug);
            try {
                return DB::transaction(static fn (): GovWebSite => GovWebSite::create(['slug' => $slug] + $attributes));
            } catch (QueryException $e) {
                if (! $this->isUniqueConstraintViolation($e) || $attempt === $maxAttempts) {
                    throw $e;
                }
            }
        }

        throw new \RuntimeException('Failed to allocate a unique GovWebSite slug after retries.');
    }

    private function allocateUniqueSlug(string $base): string
    {
        $slug = $base;
        $counter = 2;
        while (GovWebSite::query()->where('slug', $slug)->exists()) {
            $slug = substr($base, 0, 130).'-'.$counter;
            $counter++;
        }

        return $slug;
    }

    private function isUniqueConstraintViolation(QueryException $e): bool
    {
        if ($e instanceof UniqueConstraintViolationException) {
            return true;
        }

        $sqlState = (string) ($e->errorInfo[0] ?? $e->getCode());
        $message = strtolower($e->getMessage());

        return in_array($sqlState, ['23000', '23505'], true)
            || str_contains($message, 'unique constraint')
            || str_contains($message, 'duplicate entry');
    }

    /**
     * Resolve all omitted-field fallbacks against the row locked inside the
     * transaction so a partial edit (e.g. notes-only) never reverts a concurrent
     * URL, name, visibility, or link update.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws DirectoryActionException
     */
    private function updateLockedSite(GovWebSite $target, bool $explicitSiteArg, array $data, string $slugInput): GovWebSite
    {
        return DB::transaction(function () use ($target, $explicitSiteArg, $data, $slugInput): GovWebSite {
            /** @var GovWebSite $locked */
            $locked = GovWebSite::query()->whereKey($target->id)->lockForUpdate()->firstOrFail();

            $url = array_key_exists('url', $data) && is_string($data['url']) && trim($data['url']) !== ''
                ? trim($data['url'])
                : (string) $locked->url;
            $host = self::extractCanonicalHost($url);
            if ($host === '') {
                throw DirectoryActionException::idRequired('GovWebSite');
            }

            $slug = strtolower($slugInput !== '' ? $slugInput : (string) $locked->slug);
            if ($slug === '') {
                throw DirectoryActionException::idRequired('GovWebSite');
            }

            if ($explicitSiteArg && $locked->slug !== $slug) {
                $conflict = GovWebSite::query()
                    ->where('slug', $slug)
                    ->where('id', '!=', $locked->id)
                    ->exists();
                if ($conflict) {
                    throw DirectoryActionException::idTaken($slug, 'GovWebSite');
                }
            }

            $nameAr = array_key_exists('name_ar', $data) && trim((string) $data['name_ar']) !== ''
                ? trim((string) $data['name_ar'])
                : (string) $locked->name_ar;

            if ($nameAr === '') {
                throw DirectoryActionException::idRequired('GovWebSite');
            }

            $nameEn = array_key_exists('name_en', $data)
                ? (trim((string) $data['name_en']) !== '' ? trim((string) $data['name_en']) : null)
                : $locked->name_en;

            $category = array_key_exists('category', $data) && trim((string) $data['category']) !== ''
                ? (string) $data['category']
                : (string) ($locked->category ?: 'other');

            $officialEntityId = array_key_exists('official_entity_id', $data)
                ? (trim((string) $data['official_entity_id']) !== '' ? trim((string) $data['official_entity_id']) : null)
                : $locked->official_entity_id;

            $govAppId = array_key_exists('gov_app_id', $data)
                ? (trim((string) $data['gov_app_id']) !== '' ? trim((string) $data['gov_app_id']) : null)
                : $locked->gov_app_id;

            $syrianSiteId = array_key_exists('syrian_site_id', $data)
                ? ($data['syrian_site_id'] !== null && $data['syrian_site_id'] !== '' ? (int) $data['syrian_site_id'] : null)
                : $locked->syrian_site_id;

            $ministrySlug = array_key_exists('ministry_slug', $data)
                ? (trim((string) $data['ministry_slug']) !== '' ? strtolower(trim((string) $data['ministry_slug'])) : null)
                : $locked->ministry_slug;

            $isActive = array_key_exists('is_active', $data)
                ? (bool) $data['is_active']
                : (bool) $locked->is_active;

            $notesAr = array_key_exists('notes_ar', $data)
                ? (trim((string) $data['notes_ar']) !== '' ? trim((string) $data['notes_ar']) : null)
                : $locked->notes_ar;

            $urlChanged = $locked->url !== $url;

            $locked->fill([
                'slug' => $slug,
                'name_ar' => $nameAr,
                'name_en' => $nameEn,
                'url' => $url,
                'canonical_host' => $host,
                'category' => $category,
                'official_entity_id' => $officialEntityId,
                'gov_app_id' => $govAppId,
                'syrian_site_id' => $syrianSiteId,
                'ministry_slug' => $ministrySlug,
                'is_gov_sy' => self::isGovSyHost($host),
                'is_active' => $isActive,
                'notes_ar' => $notesAr,
            ]);

            if ($urlChanged) {
                $this->resetLatestSnapshot($locked);
            }
            $locked->save();

            return $locked->fresh(['latestAudit']) ?? $locked;
        });
    }

    /**
     * Sync tracked websites from active OfficialEntity (`socials['website']`),
     * GovApp (`links['official']`), and tracked / `.gov.sy` SyrianSite rows
     * without overwriting manual checks or audit history.
     *
     * @return array{created: int, updated: int, skipped: int, total: int}
     *
     * @throws ActionNotAllowed
     */
    public function syncFromDirectories(Actor $actor): array
    {
        $this->authorize($actor, PermissionCatalogue::GOVWEB_SCAN);

        $sync = $this->autoSync ?? app(GovWebAutoSync::class);
        $ministryByEntityId = $sync->ministrySlugMap();

        $counts = [
            'created' => 0,
            'updated' => 0,
            'skipped' => 0,
        ];

        $entities = OfficialEntity::query()
            ->with('category')
            ->where('is_active', true)
            ->orderBy('order_column')
            ->get();

        foreach ($entities as $entity) {
            $outcome = $sync->syncOfficialEntityWithOutcome($entity, $ministryByEntityId);
            $counts[$outcome]++;
        }

        $apps = GovApp::query()
            ->where('is_active', true)
            ->orderBy('order_column')
            ->get();

        foreach ($apps as $app) {
            $outcome = $sync->syncGovAppWithOutcome($app, $ministryByEntityId);
            $counts[$outcome]++;
        }

        // Also include verified `.gov.sy` or explicitly tracked portals listed in the
        // Syrian Sites directory that are not already tracked through OfficialEntity or GovApp.
        $syrianSites = SyrianSite::query()
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        // Pick one deterministic SyrianSite per canonical host before writing so
        // two entries sharing a host never overwrite each other and reset snapshots.
        // Also reconcile hosts that currently have an active curated GovWeb row
        // so rows superseded by a reactivated OfficialEntity/GovApp are deactivated.
        $seenSyrianHosts = [];

        foreach ($syrianSites as $site) {
            $url = CanonicalHost::normalizeHttpUrl((string) $site->url);
            if ($url === null) {
                continue;
            }

            $host = CanonicalHost::extract($url);
            if ($host === '' || (! (bool) $site->track_in_gov_web && ! CanonicalHost::isGovSyHost($host))) {
                continue;
            }

            if (isset($seenSyrianHosts[$host])) {
                $counts['skipped']++;

                continue;
            }
            $seenSyrianHosts[$host] = true;
        }

        $activeCuratedHosts = GovWebSite::query()
            ->where('is_active', true)
            ->whereNotNull('syrian_site_id')
            ->pluck('canonical_host')
            ->all();

        foreach ($activeCuratedHosts as $activeHost) {
            $normalizedHost = strtolower(trim((string) $activeHost));
            if ($normalizedHost !== '' && ! isset($seenSyrianHosts[$normalizedHost])) {
                $seenSyrianHosts[$normalizedHost] = true;
            }
        }

        foreach (array_keys($seenSyrianHosts) as $host) {
            $outcome = $sync->withSourceLock('gov_web:host:'.$host, function () use ($sync, $host, $ministryByEntityId): string {
                return DB::transaction(function () use ($sync, $host, $ministryByEntityId): string {
                    $winner = $sync->winningSyrianSiteForHost($host);
                    if ($winner === null) {
                        $staleRows = GovWebSite::query()
                            ->where('canonical_host', $host)
                            ->whereNotNull('syrian_site_id')
                            ->where('is_active', true)
                            ->lockForUpdate()
                            ->get();

                        if ($staleRows->isEmpty()) {
                            return 'skipped';
                        }

                        foreach ($staleRows as $staleRow) {
                            $sync->deactivateSyrianSite((int) $staleRow->syrian_site_id, detach: false, promoteRunnerUp: false);
                        }

                        return 'updated';
                    }

                    return $sync->syncSyrianSiteWithOutcome($winner, $ministryByEntityId);
                }, 5);
            });
            $counts[$outcome]++;
        }

        return [
            'created' => $counts['created'],
            'updated' => $counts['updated'],
            'skipped' => $counts['skipped'],
            'total' => GovWebSite::query()->count(),
        ];
    }

    /**
     * Record a scan snapshot and atomically update the site's `latest_*` columns.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed
     */
    public function recordAudit(Actor $actor, GovWebSite $site, array $data): GovWebAudit
    {
        /** @var GovWebAudit $audit */
        $audit = $this->persistAudit($actor, $site, $data, null);

        return $audit;
    }

    /**
     * Record a scan snapshot only if the site's current URL still matches the
     * URL that was scanned. Returns null when the target changed while a scan
     * was in flight so evidence for an old URL is never attached to its replacement.
     *
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed
     */
    public function recordAuditIfUrlMatches(Actor $actor, GovWebSite $site, array $data, string $expectedUrl): ?GovWebAudit
    {
        return $this->persistAudit($actor, $site, $data, $expectedUrl);
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed
     */
    private function persistAudit(Actor $actor, GovWebSite $site, array $data, ?string $expectedUrl): ?GovWebAudit
    {
        $this->authorize($actor, PermissionCatalogue::GOVWEB_SCAN);

        $checkedAt = isset($data['checked_at']) && $data['checked_at'] !== null
            ? Carbon::parse((string) $data['checked_at'])
            : now();

        $runMonth = isset($data['run_month']) && is_string($data['run_month']) && trim($data['run_month']) !== ''
            ? trim($data['run_month'])
            : $checkedAt->format('Y-m');

        $ruleResults = [];
        foreach (is_array($data['rule_results'] ?? null) ? $data['rule_results'] : [] as $item) {
            if (! is_array($item) || ! isset($item['rule_id'], $item['status'])) {
                continue;
            }
            $row = [
                'rule_id' => (string) $item['rule_id'],
                'status' => (string) $item['status'],
            ];
            if (array_key_exists('detail', $item) && $item['detail'] !== null) {
                $row['detail'] = (string) $item['detail'];
            }
            if (array_key_exists('value', $item)) {
                $row['value'] = $item['value'];
            }
            $ruleResults[] = $row;
        }

        $soft404Flags = array_values(array_map(
            'strval',
            is_array($data['soft_404_flags'] ?? null) ? $data['soft_404_flags'] : [],
        ));

        return DB::transaction(function () use (
            $site,
            $data,
            $checkedAt,
            $runMonth,
            $ruleResults,
            $soft404Flags,
            $expectedUrl,
        ): ?GovWebAudit {
            /** @var GovWebSite|null $locked */
            $locked = GovWebSite::query()->whereKey($site->id)->lockForUpdate()->first();
            if ($locked === null) {
                if ($expectedUrl !== null) {
                    return null;
                }
                $locked = GovWebSite::query()->whereKey($site->id)->firstOrFail();
            }

            if ($expectedUrl !== null && $locked->url !== $expectedUrl) {
                return null;
            }

            $manualChecks = self::activeManualChecks($locked);

            if ($ruleResults !== []) {
                $computed = $this->catalog->computeScores($ruleResults, $manualChecks);
                $overallScore = $computed['overall_score'];
                $automatedScore = $computed['automated_score'];
                $axisScores = $computed['axis_scores'];
            } else {
                $automatedScore = max(0, min(100, (int) ($data['automated_score'] ?? $data['overall_score'] ?? 0)));
                $overallScore = max(0, min(100, (int) ($data['overall_score'] ?? $automatedScore)));
                $rawAxis = is_array($data['axis_scores'] ?? null) ? $data['axis_scores'] : [];
                $axisScores = [
                    'identity_domain' => max(0, min(100, (int) ($rawAxis['identity_domain'] ?? 0))),
                    'security_tls' => max(0, min(100, (int) ($rawAxis['security_tls'] ?? 0))),
                    'design_accessibility' => max(0, min(100, (int) ($rawAxis['design_accessibility'] ?? 0))),
                    'content_services' => max(0, min(100, (int) ($rawAxis['content_services'] ?? 0))),
                ];
            }

            $audit = GovWebAudit::create([
                'site_id' => $locked->id,
                'run_month' => $runMonth,
                'checked_at' => $checkedAt,
                'vantage' => (string) ($data['vantage'] ?? 'external'),
                'health_status' => (string) $data['health_status'],
                'http_status' => isset($data['http_status']) ? (int) $data['http_status'] : null,
                'final_url' => isset($data['final_url']) && trim((string) $data['final_url']) !== '' ? trim((string) $data['final_url']) : null,
                'response_time_ms' => isset($data['response_time_ms']) ? (int) $data['response_time_ms'] : null,
                'tls_valid' => array_key_exists('tls_valid', $data) && $data['tls_valid'] !== null ? (bool) $data['tls_valid'] : null,
                'tls_expires_at' => isset($data['tls_expires_at']) && trim((string) $data['tls_expires_at']) !== '' ? trim((string) $data['tls_expires_at']) : null,
                'overall_score' => $overallScore,
                'automated_score' => $automatedScore,
                'axis_scores' => $axisScores,
                'rule_results' => $ruleResults,
                'axe_violations_count' => isset($data['axe_violations_count']) ? (int) $data['axe_violations_count'] : null,
                'axe_summary' => is_array($data['axe_summary'] ?? null) ? $data['axe_summary'] : null,
                'soft_404_flags' => $soft404Flags !== [] ? $soft404Flags : null,
                'scanner_version' => trim((string) ($data['scanner_version'] ?? '1.0.0')) ?: '1.0.0',
                'notes_ar' => isset($data['notes_ar']) && trim((string) $data['notes_ar']) !== '' ? trim((string) $data['notes_ar']) : null,
            ]);

            if ($locked->latest_checked_at === null || $checkedAt->greaterThanOrEqualTo($locked->latest_checked_at)) {
                $locked->forceFill([
                    'latest_audit_id' => $audit->id,
                    'latest_score' => $audit->openedSite() ? $audit->overall_score : null,
                    'latest_automated_score' => $audit->openedSite() ? $audit->automated_score : null,
                    'latest_health_status' => $audit->health_status,
                    'latest_http_status' => $audit->http_status,
                    'latest_response_time_ms' => $audit->response_time_ms,
                    'latest_checked_at' => $audit->checked_at,
                ])->save();
            }

            return $audit;
        });
    }

    /**
     * Manual checks that apply to the site's current URL, ignoring any check
     * recorded against a different `verified_url`. Legacy entries without
     * `verified_url` remain active until the site's URL changes.
     *
     * @return array<string, array{status?: string, note_ar?: string|null, verified_at?: string|null, verified_url?: string|null}>
     */
    public static function activeManualChecks(GovWebSite $site): array
    {
        $raw = is_array($site->manual_checks) ? $site->manual_checks : [];
        $currentUrl = (string) $site->url;
        $active = [];

        foreach ($raw as $ruleId => $entry) {
            if (! is_array($entry)) {
                continue;
            }

            if (
                isset($entry['verified_url'])
                && is_string($entry['verified_url'])
                && $entry['verified_url'] !== ''
                && $entry['verified_url'] !== $currentUrl
            ) {
                continue;
            }

            $active[(string) $ruleId] = $entry;
        }

        return $active;
    }

    /**
     * Invalidate cached latest-audit fields and current manual checks when a tracked
     * site's target URL changes so health/TLS and manual verification evidence from a
     * previous website is never shown for its replacement (`gov_web_audits` history
     * rows remain preserved).
     */
    private function resetLatestSnapshot(GovWebSite $site): void
    {
        $site->forceFill([
            'manual_checks' => null,
            'latest_audit_id' => null,
            'latest_score' => null,
            'latest_automated_score' => null,
            'latest_health_status' => 'unchecked',
            'latest_http_status' => null,
            'latest_response_time_ms' => null,
            'latest_checked_at' => null,
        ]);
    }

    /**
     * Merge human-verified manual compliance checks onto a site and recompute
     * the latest audit's overall & axis scores when an audit with rule results exists.
     *
     * When `$expectedUrl` is supplied, the locked site's current normalized URL must
     * match it; otherwise a `DirectoryActionException::URL_MISMATCH` (HTTP 409) is
     * thrown so verification for an old URL is never stamped onto a replacement URL.
     *
     * @param  list<array{rule_id: string, status: string, note_ar?: string|null}>  $checks
     *
     * @throws ActionNotAllowed
     * @throws DirectoryActionException
     */
    public function updateManualChecks(Actor $actor, GovWebSite $site, array $checks, ?string $expectedUrl = null): GovWebSite
    {
        $this->authorize($actor, PermissionCatalogue::GOVWEB_EDIT);

        $nowIso = now()->toIso8601String();
        $validatedUpdates = [];

        foreach ($checks as $check) {
            $ruleId = trim((string) ($check['rule_id'] ?? ''));
            if ($this->catalog->ruleById($ruleId) === null) {
                throw DirectoryActionException::notFound($ruleId, 'GovWebRule');
            }

            $note = isset($check['note_ar']) && trim((string) $check['note_ar']) !== ''
                ? trim((string) $check['note_ar'])
                : null;

            $validatedUpdates[$ruleId] = [
                'status' => (string) $check['status'],
                'note_ar' => $note,
                'verified_at' => $nowIso,
            ];
        }

        $trimmedExpectedUrl = $expectedUrl !== null && trim($expectedUrl) !== ''
            ? trim($expectedUrl)
            : null;

        return DB::transaction(function () use ($site, $validatedUpdates, $trimmedExpectedUrl): GovWebSite {
            /** @var GovWebSite $locked */
            $locked = GovWebSite::query()->whereKey($site->id)->lockForUpdate()->firstOrFail();
            $currentUrl = (string) $locked->url;

            if ($trimmedExpectedUrl !== null) {
                $expectedComparable = self::normalizedComparableUrl($trimmedExpectedUrl);
                $currentComparable = self::normalizedComparableUrl($currentUrl);
                if (
                    $expectedComparable === null
                    || $currentComparable === null
                    || $expectedComparable !== $currentComparable
                ) {
                    throw DirectoryActionException::urlMismatch($trimmedExpectedUrl, $currentUrl);
                }
            }

            $stampedUpdates = [];
            foreach ($validatedUpdates as $ruleId => $entry) {
                $stampedUpdates[$ruleId] = $entry + ['verified_url' => $currentUrl];
            }

            $merged = array_merge(
                self::activeManualChecks($locked),
                $stampedUpdates,
            );
            $locked->manual_checks = $merged;

            $latestAudit = $locked->latestAudit()->first();
            $ruleResults = $latestAudit !== null && is_array($latestAudit->rule_results)
                ? $latestAudit->rule_results
                : [];

            // Only recompute overall & axis scores when rule_results exist; otherwise
            // preserve precomputed imported scores rather than zeroing out axes.
            if ($latestAudit !== null && $ruleResults !== []) {
                $computed = $this->catalog->computeScores($ruleResults, $merged);

                $latestAudit->forceFill([
                    'overall_score' => $computed['overall_score'],
                    'axis_scores' => $computed['axis_scores'],
                ])->save();

                $locked->latest_score = $latestAudit->openedSite() ? $computed['overall_score'] : null;
            }

            $locked->save();

            return $locked->fresh(['latestAudit']) ?? $locked;
        });
    }

    /**
     * Full payload for `/gov-web` Inertia page and `GET /api/v1/gov-web`.
     *
     * @return array{
     *     guide: array{title_ar: string, issuer_ar: string, version: string, total_clauses_in_official_guide: int, official_url: string, pdf_url: string},
     *     axes: list<array{key: string, label_ar: string, weight: int}>,
     *     summary: array{
     *         total_sites: int,
     *         gov_sy_total: int,
     *         audited_sites: int,
     *         up_count: int,
     *         degraded_count: int,
     *         geo_blocked_count: int,
     *         soft_404_count: int,
     *         down_count: int,
     *         unchecked_count: int,
     *         average_score: int|null,
     *         ministries_average_score: int|null,
     *         median_response_time_ms: int|null,
     *         last_checked_at: string|null
     *     },
     *     axis_averages: array{identity_domain: int|null, security_tls: int|null, design_accessibility: int|null, content_services: int|null},
     *     category_breakdown: list<array{category: string, count: int, audited_count: int, average_score: int|null}>,
     *     sites: list<array{
     *         id: string,
     *         slug: string,
     *         name_ar: string,
     *         name_en: string|null,
     *         url: string,
     *         canonical_host: string,
     *         category: string,
     *         official_entity_id: string|null,
     *         gov_app_id: string|null,
     *         syrian_site_id: int|null,
     *         source_type: 'official_entity'|'gov_app'|'syrian_site'|'manual',
     *         ministry_slug: string|null,
     *         is_gov_sy: bool,
     *         is_active: bool,
     *         latest_audit_id: string|null,
     *         latest_score: int|null,
     *         latest_automated_score: int|null,
     *         latest_health_status: string,
     *         latest_http_status: int|null,
     *         latest_response_time_ms: int|null,
     *         latest_checked_at: string|null,
     *         latest_axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *         manual_checks_count: int,
     *         notes_ar: string|null,
     *         ministry_context: array{slug: string, name_ar: string, status: string, kind: string, is_defunct: bool, lineage_summary_ar: string|null, successors: list<array{slug: string, name_ar: string, url: string}>}|null
     *     }>,
     *     rules: list<array{id: string, clause: string, axis: string, check_mode: string, weight: int, title_ar: string, description_ar: string, fix_hint_ar: string}>
     * }
     */
    public function indexPayload(string $category = '', string $health = '', string $query = ''): array
    {
        $allActive = GovWebSite::query()
            ->with('latestAudit')
            ->where('is_active', true)
            ->bestScoreFirst()
            ->orderBy('name_ar')
            ->get();

        $summary = $this->computeSummary($allActive);
        $axisAverages = $this->computeAxisAverages($allActive);
        $categoryBreakdown = $this->computeCategoryBreakdown($allActive);

        $filtered = $allActive;
        if ($category !== '') {
            $filtered = $filtered->where('category', $category)->values();
        }
        if ($health !== '') {
            $filtered = $filtered->where('latest_health_status', $health)->values();
        }
        $folded = ArabicSearch::fold($query);
        if ($folded !== '') {
            $filtered = $filtered->filter(static function (GovWebSite $site) use ($folded): bool {
                $haystack = ArabicSearch::fold(implode(' ', array_filter([
                    $site->slug,
                    $site->name_ar,
                    $site->name_en,
                    $site->canonical_host,
                    $site->url,
                    $site->ministry_slug,
                ])));

                return str_contains($haystack, $folded);
            })->values();
        }

        return [
            'guide' => $this->catalog->guide(),
            'axes' => $this->catalog->axes(),
            'summary' => $summary,
            'axis_averages' => $axisAverages,
            'category_breakdown' => $categoryBreakdown,
            'sites' => $filtered->map(fn (GovWebSite $s): array => $this->presenter->site($s))->values()->all(),
            'rules' => $this->catalog->rules(),
        ];
    }

    /**
     * Full payload for `/gov-web/{slug}` Inertia page and `GET /api/v1/gov-web/{slug}`.
     *
     * @return array{
     *     guide: array{title_ar: string, issuer_ar: string, version: string, total_clauses_in_official_guide: int, official_url: string, pdf_url: string},
     *     axes: list<array{key: string, label_ar: string, weight: int}>,
     *     site: array{
     *         id: string,
     *         slug: string,
     *         name_ar: string,
     *         name_en: string|null,
     *         url: string,
     *         canonical_host: string,
     *         category: string,
     *         official_entity_id: string|null,
     *         gov_app_id: string|null,
     *         syrian_site_id: int|null,
     *         source_type: 'official_entity'|'gov_app'|'syrian_site'|'manual',
     *         ministry_slug: string|null,
     *         is_gov_sy: bool,
     *         is_active: bool,
     *         latest_audit_id: string|null,
     *         latest_score: int|null,
     *         latest_automated_score: int|null,
     *         latest_health_status: string,
     *         latest_http_status: int|null,
     *         latest_response_time_ms: int|null,
     *         latest_checked_at: string|null,
     *         latest_axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *         manual_checks_count: int,
     *         notes_ar: string|null,
     *         ministry_context: array{slug: string, name_ar: string, status: string, kind: string, is_defunct: bool, lineage_summary_ar: string|null, successors: list<array{slug: string, name_ar: string, url: string}>}|null
     *     },
     *     latest_audit: array{
     *         id: string,
     *         site_id: string,
     *         run_month: string,
     *         checked_at: string,
     *         vantage: string,
     *         health_status: string,
     *         http_status: int|null,
     *         final_url: string|null,
     *         response_time_ms: int|null,
     *         tls_valid: bool|null,
     *         tls_expires_at: string|null,
     *         overall_score: int|null,
     *         automated_score: int|null,
     *         axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *         rule_results: list<array{rule_id: string, status: string, detail: string|null, value: string|int|float|bool|null}>,
     *         axe_violations_count: int|null,
     *         axe_summary: array{critical: int, serious: int, moderate: int, minor: int, top_rules: list<array{id: string, impact: string, nodes: int, help: string}>}|null,
     *         soft_404_flags: list<string>,
     *         scanner_version: string,
     *         notes_ar: string|null
     *     }|null,
     *     rule_breakdown: list<array{
     *         id: string,
     *         clause: string,
     *         axis: string,
     *         check_mode: string,
     *         weight: int,
     *         title_ar: string,
     *         description_ar: string,
     *         fix_hint_ar: string,
     *         status: string,
     *         source: string,
     *         detail: string|null,
     *         value: string|int|float|bool|null,
     *         manual_note_ar: string|null,
     *         manual_verified_at: string|null
     *     }>,
     *     history: list<array{
     *         id: string,
     *         run_month: string,
     *         checked_at: string,
     *         vantage: string,
     *         health_status: string,
     *         http_status: int|null,
     *         response_time_ms: int|null,
     *         overall_score: int|null,
     *         automated_score: int|null,
     *         axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null
     *     }>,
     *     related_links: array{
     *         ministry_url: string|null,
     *         syofficial_url: string|null,
     *         gov_app_url: string|null
     *     }
     * }|null
     */
    public function showPayload(string $slug): ?array
    {
        $site = GovWebSite::query()
            ->with('latestAudit')
            ->where('slug', $slug)
            ->where('is_active', true)
            ->first();

        if ($site === null) {
            return null;
        }

        $latestAudit = $site->latestAudit;
        $history = $site->audits()
            ->limit(12)
            ->get()
            ->map(fn (GovWebAudit $a): array => $this->presenter->historyEntry($a))
            ->values()
            ->all();

        return [
            'guide' => $this->catalog->guide(),
            'axes' => $this->catalog->axes(),
            'site' => $this->presenter->site($site),
            'latest_audit' => $latestAudit !== null ? $this->presenter->audit($latestAudit) : null,
            'rule_breakdown' => $this->presenter->ruleBreakdown($site, $latestAudit, $this->catalog),
            'history' => $history,
            'related_links' => [
                'ministry_url' => $site->ministry_slug !== null ? "/ministries/{$site->ministry_slug}" : null,
                'syofficial_url' => $site->official_entity_id !== null ? '/syofficial' : null,
                'gov_app_url' => $site->gov_app_id !== null ? "/govapps/{$site->gov_app_id}" : null,
            ],
        ];
    }

    /**
     * Admin site detail payload (includes inactive sites, manual checks, latest audit, rule breakdown, and history).
     *
     * @return array{
     *     site: array{
     *         id: string,
     *         slug: string,
     *         name_ar: string,
     *         name_en: string|null,
     *         url: string,
     *         canonical_host: string,
     *         category: string,
     *         official_entity_id: string|null,
     *         gov_app_id: string|null,
     *         syrian_site_id: int|null,
     *         source_type: 'official_entity'|'gov_app'|'syrian_site'|'manual',
     *         ministry_slug: string|null,
     *         is_gov_sy: bool,
     *         is_active: bool,
     *         latest_audit_id: string|null,
     *         latest_score: int|null,
     *         latest_automated_score: int|null,
     *         latest_health_status: string,
     *         latest_http_status: int|null,
     *         latest_response_time_ms: int|null,
     *         latest_checked_at: string|null,
     *         latest_axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *         manual_checks_count: int,
     *         notes_ar: string|null,
     *         ministry_context: array{
     *             slug: string,
     *             name_ar: string,
     *             status: string,
     *             kind: string,
     *             is_defunct: bool,
     *             lineage_summary_ar: string|null,
     *             successors: list<array{slug: string, name_ar: string, url: string}>
     *         }|null
     *     },
     *     manual_checks: array<string, array{status: string, note_ar: string|null, verified_at: string|null, verified_by_id: int|null}>,
     *     latest_audit: array{
     *         id: string,
     *         site_id: string,
     *         run_month: string,
     *         checked_at: string,
     *         vantage: string,
     *         health_status: string,
     *         http_status: int|null,
     *         final_url: string|null,
     *         response_time_ms: int|null,
     *         tls_valid: bool|null,
     *         tls_expires_at: string|null,
     *         overall_score: int|null,
     *         automated_score: int|null,
     *         axis_scores: array{identity_domain: int, security_tls: int, design_accessibility: int, content_services: int}|null,
     *         rule_results: list<array{rule_id: string, status: string, detail: string|null, value: string|int|float|bool|null}>,
     *         axe_violations_count: int|null,
     *         axe_summary: array{critical: int, serious: int, moderate: int, minor: int, top_rules: list<array{id: string, impact: string, nodes: int, help: string}>}|null,
     *         soft_404_flags: list<string>,
     *         scanner_version: string,
     *         notes_ar: string|null
     *     }|null,
     *     rule_breakdown: list<array{
     *         rule_id: string,
     *         clause: string,
     *         axis: string,
     *         check_mode: string,
     *         weight: int,
     *         title_ar: string,
     *         description_ar: string,
     *         fix_hint_ar: string,
     *         status: string,
     *         source: string,
     *         detail: string|null,
     *         value: string|int|float|bool|null,
     *         verified_at: string|null
     *     }>,
     *     history: list<array{
     *         id: string,
     *         run_month: string,
     *         checked_at: string,
     *         health_status: string,
     *         http_status: int|null,
     *         overall_score: int|null,
     *         automated_score: int|null,
     *         response_time_ms: int|null,
     *         tls_valid: bool|null
     *     }>
     * }|null
     */
    public function adminSiteDetail(string $identifier): ?array
    {
        $site = $this->findBySlugOrId($identifier);
        if ($site === null) {
            return null;
        }

        $site->loadMissing('latestAudit');
        $latestAudit = $site->latestAudit;
        $history = $site->audits()
            ->limit(12)
            ->get()
            ->map(fn (GovWebAudit $a): array => $this->presenter->historyEntry($a))
            ->values()
            ->all();

        $manualChecks = [];
        foreach (self::activeManualChecks($site) as $ruleId => $entry) {
            $manualChecks[(string) $ruleId] = [
                'status' => (string) ($entry['status'] ?? 'na'),
                'note_ar' => isset($entry['note_ar']) && $entry['note_ar'] !== '' ? (string) $entry['note_ar'] : null,
                'verified_at' => isset($entry['verified_at']) ? (string) $entry['verified_at'] : null,
                'verified_by_id' => isset($entry['verified_by_id']) ? (int) $entry['verified_by_id'] : null,
            ];
        }

        return [
            'site' => $this->presenter->site($site),
            'manual_checks' => $manualChecks,
            'latest_audit' => $latestAudit !== null ? $this->presenter->audit($latestAudit) : null,
            'rule_breakdown' => $this->presenter->ruleBreakdown($site, $latestAudit, $this->catalog),
            'history' => $history,
        ];
    }

    /**
     * Catalog-only payload for `GET /api/v1/gov-web/rules`.
     *
     * @return array{
     *     guide: array{title_ar: string, issuer_ar: string, version: string, total_clauses_in_official_guide: int, official_url: string, pdf_url: string},
     *     axes: list<array{key: string, label_ar: string, weight: int}>,
     *     rules: list<array{id: string, clause: string, axis: string, check_mode: string, weight: int, title_ar: string, description_ar: string, fix_hint_ar: string}>
     * }
     */
    public function rulesPayload(): array
    {
        return [
            'guide' => $this->catalog->guide(),
            'axes' => $this->catalog->axes(),
            'rules' => $this->catalog->rules(),
        ];
    }

    public static function extractCanonicalHost(string $url): string
    {
        return CanonicalHost::extract($url);
    }

    public static function isGovSyHost(string $host): bool
    {
        return CanonicalHost::isGovSyHost($host);
    }

    private static function normalizedComparableUrl(?string $raw): ?string
    {
        $url = CanonicalHost::normalizeHttpUrl($raw);
        if ($url === null) {
            return null;
        }

        $scheme = strtolower((string) parse_url($url, PHP_URL_SCHEME));
        $host = CanonicalHost::extract($url);
        if ($scheme === '' || $host === '') {
            return null;
        }

        $port = parse_url($url, PHP_URL_PORT);
        $path = parse_url($url, PHP_URL_PATH);
        $normalizedPath = is_string($path) && $path !== '' ? $path : '/';
        if (! str_starts_with($normalizedPath, '/')) {
            $normalizedPath = '/'.$normalizedPath;
        }
        $query = parse_url($url, PHP_URL_QUERY);
        $trimmedQuery = is_string($query) ? trim($query) : '';

        return $scheme.'://'.$host
            .(is_int($port) ? ':'.$port : '')
            .$normalizedPath
            .($trimmedQuery !== '' ? '?'.$trimmedQuery : '');
    }

    /**
     * @param  Collection<int, GovWebSite>  $sites
     * @return array{
     *     total_sites: int,
     *     gov_sy_total: int,
     *     audited_sites: int,
     *     up_count: int,
     *     degraded_count: int,
     *     geo_blocked_count: int,
     *     soft_404_count: int,
     *     down_count: int,
     *     unchecked_count: int,
     *     average_score: int|null,
     *     ministries_average_score: int|null,
     *     median_response_time_ms: int|null,
     *     last_checked_at: string|null
     * }
     */
    private function computeSummary(Collection $sites): array
    {
        $scored = $sites->filter(static fn (GovWebSite $s): bool => $s->latest_score !== null);
        $ministriesScored = $scored->filter(static fn (GovWebSite $s): bool => $s->category === 'ministry');
        $unchecked = $sites->where('latest_health_status', 'unchecked')->count();

        $responseTimes = $sites
            ->pluck('latest_response_time_ms')
            ->filter(static fn ($v): bool => is_int($v) && $v > 0)
            ->sort()
            ->values();

        $medianMs = null;
        $rtCount = $responseTimes->count();
        if ($rtCount > 0) {
            $mid = intdiv($rtCount, 2);
            $medianMs = $rtCount % 2 === 1
                ? (int) $responseTimes[$mid]
                : (int) round(($responseTimes[$mid - 1] + $responseTimes[$mid]) / 2);
        }

        /** @var Carbon|null $lastChecked */
        $lastChecked = $sites->pluck('latest_checked_at')->filter()->max();

        return [
            'total_sites' => $sites->count(),
            'gov_sy_total' => $sites->where('is_gov_sy', true)->count(),
            'audited_sites' => $sites->count() - $unchecked,
            'up_count' => $sites->where('latest_health_status', 'up')->count(),
            'degraded_count' => $sites->where('latest_health_status', 'degraded')->count(),
            'geo_blocked_count' => $sites->where('latest_health_status', 'geo_blocked')->count(),
            'soft_404_count' => $sites->where('latest_health_status', 'soft_404')->count(),
            'down_count' => $sites->where('latest_health_status', 'down')->count(),
            'unchecked_count' => $unchecked,
            'average_score' => $scored->isNotEmpty() ? (int) round((float) $scored->avg('latest_score')) : null,
            'ministries_average_score' => $ministriesScored->isNotEmpty()
                ? (int) round((float) $ministriesScored->avg('latest_score'))
                : null,
            'median_response_time_ms' => $medianMs,
            'last_checked_at' => $lastChecked?->toIso8601String(),
        ];
    }

    /**
     * @param  Collection<int, GovWebSite>  $sites
     * @return array{identity_domain: int|null, security_tls: int|null, design_accessibility: int|null, content_services: int|null}
     */
    private function computeAxisAverages(Collection $sites): array
    {
        $totals = [
            'identity_domain' => [0, 0],
            'security_tls' => [0, 0],
            'design_accessibility' => [0, 0],
            'content_services' => [0, 0],
        ];

        foreach ($sites as $site) {
            $audit = $site->latestAudit;
            if ($audit === null || ! $audit->openedSite() || ! is_array($audit->axis_scores)) {
                continue;
            }
            foreach (array_keys($totals) as $key) {
                if (isset($audit->axis_scores[$key]) && is_numeric($audit->axis_scores[$key])) {
                    $totals[$key][0] += (int) $audit->axis_scores[$key];
                    $totals[$key][1] += 1;
                }
            }
        }

        return [
            'identity_domain' => $totals['identity_domain'][1] > 0 ? (int) round($totals['identity_domain'][0] / $totals['identity_domain'][1]) : null,
            'security_tls' => $totals['security_tls'][1] > 0 ? (int) round($totals['security_tls'][0] / $totals['security_tls'][1]) : null,
            'design_accessibility' => $totals['design_accessibility'][1] > 0 ? (int) round($totals['design_accessibility'][0] / $totals['design_accessibility'][1]) : null,
            'content_services' => $totals['content_services'][1] > 0 ? (int) round($totals['content_services'][0] / $totals['content_services'][1]) : null,
        ];
    }

    /**
     * @param  Collection<int, GovWebSite>  $sites
     * @return list<array{category: string, count: int, audited_count: int, average_score: int|null}>
     */
    private function computeCategoryBreakdown(Collection $sites): array
    {
        $out = [];
        foreach (GovWebRules::CATEGORIES as $cat) {
            $group = $sites->where('category', $cat);
            if ($group->isEmpty()) {
                continue;
            }
            $scored = $group->filter(static fn (GovWebSite $s): bool => $s->latest_score !== null);
            $out[] = [
                'category' => $cat,
                'count' => $group->count(),
                'audited_count' => $group->where('latest_health_status', '!=', 'unchecked')->count(),
                'average_score' => $scored->isNotEmpty() ? (int) round((float) $scored->avg('latest_score')) : null,
            ];
        }

        return $out;
    }

    /**
     * @throws ActionNotAllowed
     */
    private function authorize(Actor $actor, string $capability): void
    {
        if (! $actor->can($capability)) {
            throw ActionNotAllowed::missing($capability);
        }
    }

    /**
     * Map active `official_entity_id` => compact `/gov-web` health & score badge summary.
     *
     * @return array<string, array{slug: string, score: int|null, health_status: string, checked_at: string|null}>
     */
    public function summariesByEntityId(): array
    {
        try {
            $sites = GovWebSite::query()
                ->where('is_active', true)
                ->whereNotNull('official_entity_id')
                ->get(['slug', 'official_entity_id', 'latest_score', 'latest_health_status', 'latest_checked_at']);
        } catch (\Throwable) {
            return [];
        }

        $map = [];
        foreach ($sites as $site) {
            $entityId = (string) $site->official_entity_id;
            if ($entityId === '' || isset($map[$entityId])) {
                continue;
            }
            $map[$entityId] = [
                'slug' => (string) $site->slug,
                'score' => $site->latest_score !== null ? (int) $site->latest_score : null,
                'health_status' => (string) $site->latest_health_status,
                'checked_at' => $site->latest_checked_at?->toIso8601String(),
            ];
        }

        return $map;
    }
}
