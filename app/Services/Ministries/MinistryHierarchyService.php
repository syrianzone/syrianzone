<?php

namespace App\Services\Ministries;

use App\Exceptions\GovtCvActionException;
use App\Models\GovtOfficial;
use App\Models\MinistrySubordinateBody;
use App\Models\OfficialEntity;
use App\Support\ArabicPersonName;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

/**
 * Domain service for reading and mutating ministry subordinate bodies (`ministry_subordinate_bodies`).
 */
class MinistryHierarchyService
{
    public function __construct(
        private readonly MinistryDirectoryService $directory,
    ) {}

    public function findBody(string $id): ?MinistrySubordinateBody
    {
        return MinistrySubordinateBody::find($id);
    }

    /**
     * @return Collection<int, MinistrySubordinateBody>
     */
    public function listBodies(string $ministrySlug, bool $includeInactive = false): Collection
    {
        return MinistrySubordinateBody::query()
            ->where('ministry_slug', $ministrySlug)
            ->when(! $includeInactive, fn ($q) => $q->active())
            ->with(['officialEntity', 'headOfficial'])
            ->orderBy('sort_order')
            ->orderBy('name_ar')
            ->get();
    }

    /**
     * Create or partially update a ministry subordinate body.
     *
     * @param  array<string, mixed>  $data
     * @return array{is_update: bool, body: MinistrySubordinateBody}
     */
    public function saveBody(array $data): array
    {
        $isUpdate = filled($data['body_id'] ?? null);
        $explicitSlug = array_key_exists('slug', $data) && filled($data['slug'])
            ? trim((string) $data['slug'])
            : null;

        $maxSlugRetries = $explicitSlug === null ? 5 : 1;
        $saved = null;
        $resolvedMinistrySlug = trim((string) ($data['ministry_slug'] ?? ''));

        for ($attempt = 1; $attempt <= $maxSlugRetries; $attempt++) {
            try {
                $saved = DB::transaction(function () use ($data, $isUpdate, $explicitSlug, &$resolvedMinistrySlug): MinistrySubordinateBody {
                    $existing = null;
                    if ($isUpdate) {
                        $existing = MinistrySubordinateBody::query()
                            ->whereKey((string) $data['body_id'])
                            ->lockForUpdate()
                            ->first();

                        if ($existing === null) {
                            throw new GovtCvActionException(GovtCvActionException::NOT_FOUND, sprintf(
                                'Not found: no ministry subordinate body exists with id "%s". Call list-ministry-hierarchy to find valid body ids.',
                                (string) $data['body_id'],
                            ));
                        }
                    }

                    $ministrySlug = trim((string) ($data['ministry_slug'] ?? $existing?->ministry_slug ?? ''));
                    $resolvedMinistrySlug = $ministrySlug;
                    if ($this->directory->findRaw($ministrySlug) === null) {
                        $sample = array_slice($this->directory->slugs(), 0, 8);
                        throw new GovtCvActionException(GovtCvActionException::NOT_FOUND, sprintf(
                            'Ministry "%s" was not found in ministries.json. Example valid slugs: %s.',
                            $ministrySlug,
                            implode(', ', $sample),
                        ));
                    }

                    $nameAr = array_key_exists('name_ar', $data) && $data['name_ar'] !== null
                        ? trim((string) $data['name_ar'])
                        : (string) ($existing?->name_ar ?? '');

                    if ($nameAr === '') {
                        throw GovtCvActionException::invalidAction('The arguments were rejected as invalid: name_ar is required.');
                    }

                    $nameEn = array_key_exists('name_en', $data)
                        ? ($data['name_en'] !== null && trim((string) $data['name_en']) !== '' ? trim((string) $data['name_en']) : null)
                        : $existing?->name_en;

                    $firstSeen = array_key_exists('first_seen_at', $data)
                        ? $data['first_seen_at']
                        : $existing?->first_seen_at?->format('Y-m-d');
                    $lastSeen = array_key_exists('last_seen_at', $data)
                        ? $data['last_seen_at']
                        : $existing?->last_seen_at?->format('Y-m-d');

                    if ($firstSeen !== null && $lastSeen !== null && $lastSeen < $firstSeen) {
                        throw GovtCvActionException::invalidAction('The arguments were rejected as invalid: last_seen_at must be on or after first_seen_at.');
                    }

                    if ($explicitSlug !== null) {
                        if ($this->slugExists($ministrySlug, $explicitSlug, $existing?->id)) {
                            throw new GovtCvActionException(GovtCvActionException::SLUG_TAKEN, sprintf(
                                'Slug "%s" is already used by another subordinate body under ministry "%s". Choose a different slug or omit slug to auto-generate one.',
                                $explicitSlug,
                                $ministrySlug,
                            ));
                        }
                        $slug = $explicitSlug;
                    } elseif ($existing !== null) {
                        $slug = $existing->slug;
                        if ($ministrySlug !== $existing->ministry_slug && $this->slugExists($ministrySlug, $slug, $existing->id)) {
                            $slug = $this->uniqueBodySlug($ministrySlug, $nameEn ?? $nameAr, $existing->id);
                        }
                    } else {
                        $slug = $this->uniqueBodySlug($ministrySlug, $nameEn ?? $nameAr);
                    }

                    $attributes = [
                        'ministry_slug' => $ministrySlug,
                        'slug' => $slug,
                        'name_ar' => $nameAr,
                        'name_en' => $nameEn,
                        'kind' => array_key_exists('kind', $data) && filled($data['kind'])
                            ? (string) $data['kind']
                            : ($existing?->kind ?? 'directorate'),
                        'description_ar' => array_key_exists('description_ar', $data) ? $data['description_ar'] : $existing?->description_ar,
                        'official_entity_id' => array_key_exists('official_entity_id', $data) ? $data['official_entity_id'] : $existing?->official_entity_id,
                        'head_official_id' => array_key_exists('head_official_id', $data) ? $data['head_official_id'] : $existing?->head_official_id,
                        'head_name_ar' => array_key_exists('head_name_ar', $data) ? $data['head_name_ar'] : $existing?->head_name_ar,
                        'head_title_ar' => array_key_exists('head_title_ar', $data) ? $data['head_title_ar'] : $existing?->head_title_ar,
                        'source_url' => array_key_exists('source_url', $data) ? $data['source_url'] : $existing?->source_url,
                        'first_seen_at' => $firstSeen,
                        'last_seen_at' => $lastSeen,
                        'sort_order' => array_key_exists('sort_order', $data) && $data['sort_order'] !== null
                            ? (int) $data['sort_order']
                            : ($existing ? (int) $existing->sort_order : 0),
                        'is_active' => array_key_exists('is_active', $data) && $data['is_active'] !== null
                            ? (bool) $data['is_active']
                            : ($existing ? (bool) $existing->is_active : true),
                    ];

                    if ($existing === null) {
                        return MinistrySubordinateBody::create($attributes);
                    }

                    $existing->update($attributes);

                    return $existing->fresh();
                }, 5);

                break;
            } catch (QueryException $e) {
                if (! $this->isSlugUniqueViolation($e)) {
                    throw $e;
                }

                if ($explicitSlug !== null) {
                    throw new GovtCvActionException(GovtCvActionException::SLUG_TAKEN, sprintf(
                        'Slug "%s" is already used by another subordinate body under ministry "%s". Choose a different slug or omit slug to auto-generate one.',
                        $explicitSlug,
                        $resolvedMinistrySlug,
                    ));
                }

                if ($attempt === $maxSlugRetries) {
                    throw $e;
                }
            }
        }

        return [
            'is_update' => $isUpdate,
            'body' => $saved,
        ];
    }

    /**
     * Permanently delete a subordinate body and return its serialized snapshot.
     *
     * @return array{
     *     id: string,
     *     ministry_slug: string,
     *     slug: string,
     *     name_ar: string,
     *     name_en: string|null,
     *     kind: string,
     *     description_ar: string|null,
     *     official_entity_id: string|null,
     *     syofficial_url: string|null,
     *     website: string|null,
     *     head_official_id: string|null,
     *     head_name_ar: string|null,
     *     head_title_ar: string|null,
     *     head_govtcvs_slug: string|null,
     *     head_govtcvs_url: string|null,
     *     source_url: string|null,
     *     first_seen_at: string|null,
     *     last_seen_at: string|null,
     *     sort_order: int,
     *     is_active: bool
     * }
     */
    public function deleteBody(string $bodyId): array
    {
        return DB::transaction(function () use ($bodyId): array {
            $body = MinistrySubordinateBody::query()
                ->whereKey($bodyId)
                ->lockForUpdate()
                ->first();

            if ($body === null) {
                throw new GovtCvActionException(GovtCvActionException::NOT_FOUND, sprintf(
                    'Not found: no ministry subordinate body exists with id "%s". Call list-ministry-hierarchy to find valid body ids.',
                    $bodyId,
                ));
            }

            $snapshot = $this->serializeBody($body);
            $deleted = $body->delete();

            if (! $deleted) {
                throw new GovtCvActionException(GovtCvActionException::NOT_FOUND, sprintf(
                    'Not found: no ministry subordinate body exists with id "%s". Call list-ministry-hierarchy to find valid body ids.',
                    $bodyId,
                ));
            }

            return $snapshot;
        }, 5);
    }

    /**
     * List all ministries and sovereign bodies from ministries.json for admin selectors.
     *
     * @return list<array{slug: string, name_ar: string, name_en: string, kind: string, status: string, subordinate_bodies_count: int}>
     */
    public function ministryOptions(): array
    {
        $counts = MinistrySubordinateBody::query()
            ->selectRaw('ministry_slug, count(*) as total')
            ->groupBy('ministry_slug')
            ->pluck('total', 'ministry_slug');

        $options = [];
        foreach ($this->directory->slugs() as $slug) {
            $raw = $this->directory->findRaw($slug);
            if ($raw === null) {
                continue;
            }
            $options[] = [
                'slug' => (string) $raw['slug'],
                'name_ar' => (string) $raw['name_ar'],
                'name_en' => (string) ($raw['name_en'] ?? ''),
                'kind' => (string) ($raw['kind'] ?? 'ministry'),
                'status' => (string) ($raw['status'] ?? 'current'),
                'subordinate_bodies_count' => (int) ($counts[$slug] ?? 0),
            ];
        }

        return $options;
    }

    /**
     * Return full admin hierarchy data for one ministry or sovereign body.
     *
     * @return array{
     *     ministry: array{slug: string, name_ar: string, name_en: string, kind: string, status: string},
     *     leadership_tiers: list<array{tier: string, tier_label_ar: string, members: list<array<string, string|int|bool|null>>}>,
     *     subordinate_bodies: list<array{
     *         id: string,
     *         ministry_slug: string,
     *         slug: string,
     *         name_ar: string,
     *         name_en: string|null,
     *         kind: string,
     *         description_ar: string|null,
     *         official_entity_id: string|null,
     *         syofficial_url: string|null,
     *         website: string|null,
     *         head_official_id: string|null,
     *         head_name_ar: string|null,
     *         head_title_ar: string|null,
     *         head_govtcvs_slug: string|null,
     *         head_govtcvs_url: string|null,
     *         source_url: string|null,
     *         first_seen_at: string|null,
     *         last_seen_at: string|null,
     *         sort_order: int,
     *         is_active: bool
     *     }>,
     *     stats: array{leadership_count: int, subordinate_bodies_count: int, active_subordinate_bodies_count: int}
     * }|null
     */
    public function adminHierarchy(string $ministrySlug, bool $includeInactive = true): ?array
    {
        $raw = $this->directory->findRaw($ministrySlug);
        if ($raw === null) {
            return null;
        }

        $hierarchy = $this->directory->hierarchyFor($ministrySlug) ?? [
            'leadership_tiers' => [],
            'subordinate_bodies' => [],
            'stats' => ['leadership_count' => 0, 'subordinate_bodies_count' => 0],
        ];

        $bodies = $this->listBodies($ministrySlug, $includeInactive);
        $serializedBodies = $bodies
            ->map(fn (MinistrySubordinateBody $body): array => $this->serializeBody($body))
            ->values()
            ->all();

        $activeCount = $bodies->where('is_active', true)->count();

        return [
            'ministry' => [
                'slug' => (string) $raw['slug'],
                'name_ar' => (string) $raw['name_ar'],
                'name_en' => (string) ($raw['name_en'] ?? ''),
                'kind' => (string) ($raw['kind'] ?? 'ministry'),
                'status' => (string) ($raw['status'] ?? 'current'),
            ],
            'leadership_tiers' => $hierarchy['leadership_tiers'],
            'subordinate_bodies' => $serializedBodies,
            'stats' => [
                'leadership_count' => (int) ($hierarchy['stats']['leadership_count'] ?? 0),
                'subordinate_bodies_count' => count($serializedBodies),
                'active_subordinate_bodies_count' => $activeCount,
            ],
        ];
    }

    /**
     * Serialize a subordinate body record for structured MCP tool and admin API responses.
     *
     * @return array{
     *     id: string,
     *     ministry_slug: string,
     *     slug: string,
     *     name_ar: string,
     *     name_en: string|null,
     *     kind: string,
     *     description_ar: string|null,
     *     official_entity_id: string|null,
     *     syofficial_url: string|null,
     *     website: string|null,
     *     head_official_id: string|null,
     *     head_name_ar: string|null,
     *     head_title_ar: string|null,
     *     head_govtcvs_slug: string|null,
     *     head_govtcvs_url: string|null,
     *     source_url: string|null,
     *     first_seen_at: string|null,
     *     last_seen_at: string|null,
     *     sort_order: int,
     *     is_active: bool
     * }
     */
    public function serializeBody(MinistrySubordinateBody $body): array
    {
        $body->loadMissing(['officialEntity', 'headOfficial']);

        $entity = $body->officialEntity;
        $syofficialUrl = null;
        $website = null;

        if ($entity instanceof OfficialEntity) {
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

        $head = $body->headOfficial instanceof GovtOfficial ? $body->headOfficial : null;

        return [
            'id' => $body->id,
            'ministry_slug' => $body->ministry_slug,
            'slug' => $body->slug,
            'name_ar' => $body->name_ar,
            'name_en' => $body->name_en,
            'kind' => $body->kind,
            'description_ar' => $body->description_ar,
            'official_entity_id' => $body->official_entity_id,
            'syofficial_url' => $syofficialUrl,
            'website' => $website,
            'head_official_id' => $body->head_official_id,
            'head_name_ar' => $head
                ? (string) ($head->display_name_ar ?: $head->full_name_ar)
                : $body->head_name_ar,
            'head_title_ar' => $body->head_title_ar,
            'head_govtcvs_slug' => $head?->slug,
            'head_govtcvs_url' => $head ? '/govtcvs/'.$head->slug : null,
            'source_url' => $body->source_url,
            'first_seen_at' => $body->first_seen_at?->format('Y-m-d'),
            'last_seen_at' => $body->last_seen_at?->format('Y-m-d'),
            'sort_order' => (int) $body->sort_order,
            'is_active' => (bool) $body->is_active,
        ];
    }

    private function slugExists(string $ministrySlug, string $slug, ?string $ignoreId = null): bool
    {
        return MinistrySubordinateBody::query()
            ->where('ministry_slug', $ministrySlug)
            ->where('slug', $slug)
            ->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))
            ->exists();
    }

    private function uniqueBodySlug(string $ministrySlug, string $seedText, ?string $ignoreId = null): string
    {
        $base = trim(ArabicPersonName::slug($seedText, 'body'), '-');
        if ($base === '') {
            $base = 'body';
        }

        $slug = $base;
        $counter = 2;

        while ($this->slugExists($ministrySlug, $slug, $ignoreId)) {
            $suffix = '-'.$counter++;
            $prefix = rtrim(substr($base, 0, max(1, 160 - strlen($suffix))), '-');
            $slug = ($prefix !== '' ? $prefix : 'body').$suffix;
        }

        return $slug;
    }

    private function isSlugUniqueViolation(QueryException $e): bool
    {
        $sqlState = (string) ($e->errorInfo[0] ?? $e->getCode());
        $driverCode = (int) ($e->errorInfo[1] ?? 0);
        $message = strtolower($e->getMessage());

        $isUniqueError = $sqlState === '23000'
            || $sqlState === '23505'
            || $driverCode === 1062
            || $driverCode === 19
            || str_contains($message, 'unique constraint failed')
            || str_contains($message, 'duplicate entry');

        if (! $isUniqueError) {
            return false;
        }

        return str_contains($message, 'ministry_subordinate_bodies')
            || str_contains($message, 'ministry_slug')
            || str_contains($message, 'slug');
    }
}
