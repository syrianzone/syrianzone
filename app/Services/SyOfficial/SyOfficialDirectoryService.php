<?php

namespace App\Services\SyOfficial;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Directories\DirectoryActionException;
use App\Models\GovtOfficial;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\SyrianSite;
use App\Services\Abroad\AbroadDirectory;
use App\Services\Directories\SquareWebpImageService;
use App\Services\GovWeb\GovWebAutoSync;
use App\Services\Phonebook\PhonebookCache;
use App\Services\Promises\SpeakerDirectory;
use App\Support\ArabicSearch;
use App\Support\Auth\Actor;
use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;

/**
 * The SyOfficial directory domain, transport-free.
 *
 * Extracted from SyOfficialAdminController so the dashboard and the agent MCP
 * surface run the same rules instead of two copies drifting. The rules that
 * must not be relaxed:
 *
 *  - Category ids and entity ids are caller-supplied slugs, unique per table.
 *  - An entity's order_column is scoped to its category, not the table.
 *  - Deleting a category cascades to its entities at the database level. That is
 *    destructive and silent, so callers are expected to warn about it.
 *  - Any write forgets both public read caches, which are cached for 600s.
 *
 * Validation lives in the callers (controller and tool), matching the places
 * precedent: the service takes scalars and arrays, never an HTTP Request.
 * Every write takes the Actor performing it and checks SyOfficialPolicy.
 */
class SyOfficialDirectoryService
{
    public const CATEGORIES_CACHE_KEY = 'syofficial:db_categories_v2';

    public const ENTITIES_CACHE_KEY = 'syofficial:db_entities_v4';

    public const IMAGE_DIR = 'syofficial/entities';

    public const PLACEHOLDER_IMAGE = 'images/governorates/placeholder.webp';

    public function __construct(
        private readonly SquareWebpImageService $images,
        private readonly SyOfficialPolicy $policy,
        private readonly ?SafeRemoteImageFetcher $remoteImages = null,
        private readonly ?GovWebAutoSync $govWebAutoSync = null,
    ) {}

    /**
     * Public cached active categories, shared by Web, JSON API and MCP. A
     * read never seeds: an empty table is an empty directory (the first rows
     * come from `datasets:seed-once` at deploy).
     *
     * @return Collection<int, OfficialCategory>
     */
    public static function publicCategories(): Collection
    {
        return Cache::remember(self::CATEGORIES_CACHE_KEY, 600, function () {
            return OfficialCategory::where('is_active', true)
                ->orderBy('order_column')
                ->get();
        });
    }

    /**
     * Public cached active entities shaped by SyOfficialPresenter, merging
     * non-people OfficialEntity rows with published GovtOfficial projections
     * for active people categories (`ministers`, `governors`, `public_figures`).
     *
     * @return list<array{id: string, name: string, name_ar: string, description: string, description_ar: string, image: ?string, category: string, governorate_id: ?string, socials: array<string, string>}>
     */
    public static function publicEntities(SyOfficialPresenter $presenter): array
    {
        return Cache::remember(self::ENTITIES_CACHE_KEY, 600, function () use ($presenter) {
            $activePeopleCategories = OfficialCategory::query()
                ->where('is_active', true)
                ->whereIn('id', SpeakerDirectory::PEOPLE_CATEGORIES)
                ->pluck('id')
                ->map(static fn (mixed $id): string => (string) $id)
                ->all();

            $activePeopleCategorySet = array_flip($activePeopleCategories);

            $entities = OfficialEntity::with('category')
                ->where('is_active', true)
                ->whereHas('category', fn ($q) => $q->where('is_active', true))
                ->orderBy('order_column')
                ->get();

            /** @var array<string, array{id: string, name: string, name_ar: string, description: string, description_ar: string, image: ?string, category: string, governorate_id: ?string, socials: array<string, string>}> $projectedById */
            $projectedById = [];
            /** @var list<array{id: string, name: string, name_ar: string, description: string, description_ar: string, image: ?string, category: string, governorate_id: ?string, socials: array<string, string>}> $projectedList */
            $projectedList = [];

            if ($activePeopleCategories !== [] && Schema::hasTable('govt_officials')) {
                $officials = GovtOfficial::published()
                    ->with([
                        'currentTenures.institution',
                        'officialEntity',
                        'candidate',
                        'promiseSpeaker.candidate',
                        'promiseSpeaker.officialEntity',
                        'houseMember',
                    ])
                    ->where(function ($q) use ($activePeopleCategories): void {
                        $q->whereIn('syofficial_category_id', $activePeopleCategories)
                            ->orWhereNotNull('socials');
                    })
                    ->orderBy('display_name_ar')
                    ->orderBy('full_name_ar')
                    ->get();

                foreach ($officials as $official) {
                    $categoryId = self::resolveProjectedPeopleCategory($official, $activePeopleCategorySet);
                    if ($categoryId === null) {
                        continue;
                    }

                    $socials = $official->syOfficialSocials();
                    if ($socials === []) {
                        continue;
                    }

                    $item = $presenter->publicProjectedOfficial($official, $categoryId, $socials);
                    $projectedById[$item['id']] = $item;
                    $projectedList[] = $item;
                }
            }

            $out = [];
            $emittedProjectedIds = [];

            foreach ($entities as $entity) {
                $entityId = (string) $entity->id;
                $isPeopleCategory = in_array((string) $entity->category_id, SpeakerDirectory::PEOPLE_CATEGORIES, true);

                if ($isPeopleCategory && isset($projectedById[$entityId])) {
                    $out[] = $projectedById[$entityId];
                    $emittedProjectedIds[$entityId] = true;

                    continue;
                }

                $out[] = $presenter->publicEntity($entity);
            }

            foreach ($projectedList as $item) {
                if (! isset($emittedProjectedIds[$item['id']])) {
                    $out[] = $item;
                    $emittedProjectedIds[$item['id']] = true;
                }
            }

            return $out;
        });
    }

    /**
     * Resolve which active SyOfficial people category a published GovtOfficial
     * projects into, or null if the official does not belong in an active
     * people category.
     *
     * @param  array<string, int>  $activePeopleCategorySet
     */
    public static function resolveProjectedPeopleCategory(GovtOfficial $official, array $activePeopleCategorySet): ?string
    {
        $explicit = is_string($official->syofficial_category_id) ? trim($official->syofficial_category_id) : '';
        if ($explicit !== '') {
            return isset($activePeopleCategorySet[$explicit]) ? $explicit : null;
        }

        if (! is_array($official->socials) || $official->socials === []) {
            return null;
        }

        $inferred = match ($official->highest_tier) {
            'minister' => 'ministers',
            'governor' => 'governors',
            default => 'public_figures',
        };

        return isset($activePeopleCategorySet[$inferred]) ? $inferred : null;
    }

    /**
     * The public entities in one category (blank for all) that match a query
     * across the id, both names and both descriptions, folding Arabic spelling
     * variants. A blank query matches every entity.
     *
     * @return list<array{id: string, name: string, name_ar: string, description: string, description_ar: string, image: ?string, category: string, governorate_id: ?string, socials: array<string, string>}>
     */
    public static function searchPublicEntities(
        SyOfficialPresenter $presenter,
        string $categoryId,
        string $query,
        string $governorateId = '',
    ): array {
        $folded = ArabicSearch::fold($query);
        $matches = [];
        foreach (self::publicEntities($presenter) as $item) {
            if ($categoryId !== '' && $item['category'] !== $categoryId) {
                continue;
            }
            if ($governorateId !== '' && ($item['governorate_id'] ?? null) !== $governorateId) {
                continue;
            }
            if ($folded !== '' && ! str_contains(ArabicSearch::fold(implode(' ', [
                $item['id'], $item['name'], $item['name_ar'], $item['description'], $item['description_ar'],
            ])), $folded)) {
                continue;
            }
            $matches[] = $item;
        }

        return $matches;
    }

    /**
     * The active categories as the public API presents them.
     *
     * @return list<array{id: string, label_ar: string, label_en: string, order_column: int}>
     */
    public static function publicCategoryItems(): array
    {
        $out = [];
        foreach (self::publicCategories() as $cat) {
            $out[] = [
                'id' => (string) $cat->id,
                'label_ar' => (string) $cat->label_ar,
                'label_en' => (string) $cat->label_en,
                'order_column' => (int) $cat->order_column,
            ];
        }

        return $out;
    }

    /**
     * Active non-people official entities formatted as lightweight picker options
     * for admin forms (`/admin/sites`, `/admin/abroad`, etc.).
     *
     * @return list<array{id: string, name_ar: string, name: string, category_id: string, socials?: array<string, string>}>
     */
    public static function organizationOptions(bool $withSocials = false): array
    {
        if (! Schema::hasTable('official_entities')) {
            return [];
        }

        $columns = $withSocials
            ? ['id', 'name_ar', 'name', 'category_id', 'socials']
            : ['id', 'name_ar', 'name', 'category_id'];

        return OfficialEntity::query()
            ->where('is_active', true)
            ->whereNotIn('category_id', SpeakerDirectory::PEOPLE_CATEGORIES)
            ->orderBy('name_ar')
            ->orderBy('id')
            ->get($columns)
            ->map(static function (OfficialEntity $entity) use ($withSocials): array {
                $row = [
                    'id' => (string) $entity->id,
                    'name_ar' => (string) $entity->name_ar,
                    'name' => (string) $entity->name,
                    'category_id' => (string) $entity->category_id,
                ];

                if ($withSocials) {
                    $row['socials'] = is_array($entity->socials) ? $entity->socials : [];
                }

                return $row;
            })
            ->values()
            ->all();
    }

    /**
     * @return Collection<int, OfficialCategory>
     */
    public function categories()
    {
        return OfficialCategory::orderBy('order_column')->get();
    }

    /**
     * @return Collection<int, OfficialEntity>
     */
    public function entities()
    {
        return OfficialEntity::with('category')->orderBy('order_column')->get();
    }

    /**
     * @throws DirectoryActionException<404> notFound
     */
    public function findCategory(string $id): OfficialCategory
    {
        $category = OfficialCategory::find($id);

        if ($category === null) {
            throw DirectoryActionException::notFound($id, 'Category');
        }

        return $category;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     */
    public function findEntity(string $id): OfficialEntity
    {
        $entity = OfficialEntity::with('category')->find($id);

        if ($entity === null) {
            throw DirectoryActionException::notFound($id, 'Entity');
        }

        return $entity;
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws DirectoryActionException<422> idRequired, idTaken
     * @throws ActionNotAllowed<403> missing
     */
    public function createCategory(Actor $actor, array $attributes): OfficialCategory
    {
        $this->policy->authorize($actor, SyOfficialPolicy::CREATE);

        $this->assertIdFree(OfficialCategory::class, $attributes['id'] ?? null);

        $attributes['order_column'] = (int) (OfficialCategory::max('order_column') ?? 0) + 1;
        $attributes['is_active'] = $attributes['is_active'] ?? true;

        $category = OfficialCategory::create($attributes);

        $this->flushCache();

        return $category;
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function updateCategory(Actor $actor, string $id, array $attributes): OfficialCategory
    {
        $visibilityChanged = false;
        $category = DB::transaction(function () use ($actor, $id, $attributes, &$visibilityChanged): OfficialCategory {
            /** @var OfficialCategory|null $locked */
            $locked = OfficialCategory::query()->whereKey($id)->lockForUpdate()->first();
            if ($locked === null) {
                throw DirectoryActionException::notFound($id, 'Category');
            }

            $this->policy->authorizeChanges($actor, $locked, $attributes);

            $wasActive = (bool) $locked->is_active;
            $locked->update($attributes);
            $visibilityChanged = (bool) $locked->is_active !== $wasActive;

            return $locked;
        });

        try {
            if ($visibilityChanged || array_key_exists('is_active', $attributes)) {
                $this->govWebSync()->syncOfficialCategory($category);
            }
        } finally {
            $this->flushCache();
        }

        return $category;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function setCategoryActive(Actor $actor, string $id, bool $isActive): OfficialCategory
    {
        $category = DB::transaction(function () use ($actor, $id, $isActive): OfficialCategory {
            /** @var OfficialCategory|null $locked */
            $locked = OfficialCategory::query()->whereKey($id)->lockForUpdate()->first();
            if ($locked === null) {
                throw DirectoryActionException::notFound($id, 'Category');
            }

            $this->policy->authorize($actor, SyOfficialPolicy::TOGGLE);

            $locked->update(['is_active' => $isActive]);

            return $locked;
        });

        try {
            $this->govWebSync()->syncOfficialCategory($category);
        } finally {
            $this->flushCache();
        }

        return $category;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function toggleCategoryActive(Actor $actor, string $id): OfficialCategory
    {
        $category = DB::transaction(function () use ($actor, $id): OfficialCategory {
            /** @var OfficialCategory|null $locked */
            $locked = OfficialCategory::query()->whereKey($id)->lockForUpdate()->first();
            if ($locked === null) {
                throw DirectoryActionException::notFound($id, 'Category');
            }

            $this->policy->authorize($actor, SyOfficialPolicy::TOGGLE);

            $locked->update(['is_active' => ! (bool) $locked->is_active]);

            return $locked;
        });

        try {
            $this->govWebSync()->syncOfficialCategory($category);
        } finally {
            $this->flushCache();
        }

        return $category;
    }

    /**
     * How many entities a category holds: what deleting it would take along.
     *
     * @throws DirectoryActionException<404> notFound
     */
    public function categoryEntityCount(string $id): int
    {
        $this->findCategory($id);

        return OfficialEntity::where('category_id', $id)->count();
    }

    /**
     * Hard delete. The entities in this category go with it via the foreign
     * key's ON DELETE CASCADE, so report the count before calling.
     *
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteCategory(Actor $actor, string $id): int
    {
        $this->findCategory($id);
        $this->policy->authorize($actor, SyOfficialPolicy::DELETE);

        $initialLockKeys = OfficialEntity::query()
            ->where('category_id', $id)
            ->orderBy('id')
            ->pluck('id')
            ->map(static fn ($entityId): string => 'official_entity:'.(string) $entityId)
            ->all();

        $committed = false;

        try {
            $entityCount = $this->govWebSync()->withSourceLocks($initialLockKeys, function () use ($actor, $id, &$committed): int {
                $deletedCount = DB::transaction(function () use ($actor, $id): int {
                    /** @var OfficialCategory|null $lockedCategory */
                    $lockedCategory = OfficialCategory::query()->whereKey($id)->lockForUpdate()->first();
                    if ($lockedCategory === null) {
                        throw DirectoryActionException::notFound($id, 'Category');
                    }

                    $this->policy->authorize($actor, SyOfficialPolicy::DELETE);

                    $entityIds = OfficialEntity::query()
                        ->where('category_id', $id)
                        ->orderBy('id')
                        ->lockForUpdate()
                        ->pluck('id')
                        ->map(static fn ($entityId): string => (string) $entityId)
                        ->all();

                    $lockKeys = array_map(
                        static fn (string $entityId): string => 'official_entity:'.$entityId,
                        $entityIds,
                    );

                    return $this->govWebSync()->withSourceLocks($lockKeys, function () use ($lockedCategory, $entityIds): int {
                        $lockedCategory->delete();

                        foreach ($entityIds as $entityId) {
                            $this->govWebSync()->deactivateOfficialEntity($entityId, detach: true);
                        }

                        return count($entityIds);
                    });
                });
                $committed = true;

                return $deletedCount;
            });
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $entityCount;
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @param  array<string, string>  $socials  Platform key => URL.
     *
     * @throws DirectoryActionException<404> categoryNotFound
     * @throws DirectoryActionException<422> idRequired, idTaken, socialsNotKeyed
     * @throws ActionNotAllowed<403> missing
     */
    public function createEntity(Actor $actor, array $attributes, array $socials = [], ?UploadedFile $image = null): OfficialEntity
    {
        $this->policy->authorize($actor, SyOfficialPolicy::CREATE);

        $this->assertIdFree(OfficialEntity::class, $attributes['id'] ?? null);

        $categoryId = (string) $attributes['category_id'];
        if (in_array($categoryId, SpeakerDirectory::PEOPLE_CATEGORIES, true)) {
            throw ValidationException::withMessages([
                'category_id' => 'تتم إدارة حسابات المسؤولين والشخصيات العامة من قسم السير الذاتية (/admin/govtcvs) وتظهر تلقائياً في الحسابات الرسمية.',
            ]);
        }

        $this->assertCategoryExists($categoryId);

        $entity = new OfficialEntity;
        $entity->id = $attributes['id'];
        $entity->category_id = $categoryId;
        $entity->governorate_id = isset($attributes['governorate_id']) && trim((string) $attributes['governorate_id']) !== ''
            ? trim((string) $attributes['governorate_id'])
            : null;
        $entity->name = $attributes['name'];
        $entity->name_ar = $attributes['name_ar'];
        $entity->description = $attributes['description'] ?? null;
        $entity->description_ar = $attributes['description_ar'] ?? null;
        $entity->socials = $this->filterSocialMap($socials);
        $entity->is_active = $attributes['is_active'] ?? true;
        $entity->order_column = (int) (OfficialEntity::where('category_id', $categoryId)->max('order_column') ?? 0) + 1;
        $storedImage = null;
        if ($image !== null) {
            $storedImage = $this->images->storeSquareWebp($image, self::IMAGE_DIR, $entity->id);
            $entity->image = $storedImage;
        } elseif (! empty($attributes['image_url']) && self::isHttpUrl($attributes['image_url'])) {
            $storedImage = $this->storeImageFromUrl((string) $attributes['image_url'], $entity->id);
            $entity->image = $storedImage ?? self::PLACEHOLDER_IMAGE;
        } else {
            $entity->image = self::PLACEHOLDER_IMAGE;
        }

        $committed = false;

        try {
            $this->govWebSync()->withSourceLock('official_entity:'.$entity->id, function () use ($entity, &$committed): void {
                DB::transaction(function () use ($entity): void {
                    $entity->save();
                    $entity->load('category');
                    $this->govWebSync()->syncOfficialEntity($entity);
                });
                $committed = true;
            });
        } catch (\Throwable $e) {
            if (! $committed && $storedImage !== null) {
                $this->cleanupStoredImage($storedImage);
            }

            throw $e;
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $entity;
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @param  array<string, string>|null  $socials  Null leaves the existing map alone.
     *
     * @throws DirectoryActionException<404> categoryNotFound, notFound
     * @throws DirectoryActionException<422> socialsNotKeyed
     * @throws ActionNotAllowed<403> missing
     */
    public function updateEntity(Actor $actor, string $id, array $attributes, ?array $socials = null, ?UploadedFile $image = null): OfficialEntity
    {
        $existing = $this->findEntity($id);
        $previousImage = $existing->image;

        // The edit form also carries the visibility switch: changing it needs
        // TOGGLE as well, sending it unchanged needs nothing more than EDIT.
        $this->policy->authorize($actor, SyOfficialPolicy::EDIT);
        if (array_key_exists('is_active', $attributes) && (bool) $attributes['is_active'] !== (bool) $existing->is_active) {
            $this->policy->authorize($actor, SyOfficialPolicy::TOGGLE);
        }

        if (array_key_exists('category_id', $attributes)) {
            $nextCategoryId = (string) $attributes['category_id'];
            if (
                $existing->category_id !== $nextCategoryId
                && in_array($nextCategoryId, SpeakerDirectory::PEOPLE_CATEGORIES, true)
            ) {
                throw ValidationException::withMessages([
                    'category_id' => 'تتم إدارة حسابات المسؤولين والشخصيات العامة من قسم السير الذاتية (/admin/govtcvs) وتظهر تلقائياً في الحسابات الرسمية.',
                ]);
            }
        }

        if (in_array((string) $existing->category_id, SpeakerDirectory::PEOPLE_CATEGORIES, true) && Schema::hasTable('govt_officials')) {
            $linkedOfficial = GovtOfficial::query()
                ->where('official_entity_id', $existing->id)
                ->first(['id', 'slug']);

            if ($linkedOfficial !== null) {
                throw ValidationException::withMessages([
                    'category_id' => sprintf(
                        'هذا الحساب مرتبط بملف المسؤول في قسم السير الذاتية (/admin/govtcvs — govtcvs/%s). يرجى تعديله من قسم السير الذاتية.',
                        $linkedOfficial->slug,
                    ),
                ]);
            }
        }

        if (array_key_exists('category_id', $attributes)) {
            $this->assertCategoryExists($attributes['category_id']);
        }

        $filteredSocials = $socials !== null ? $this->filterSocialMap($socials) : null;

        $storedImage = null;
        if ($image !== null) {
            // The previous file is intentionally left in place: the column only
            // ever points at the current one, and other rows may share nothing
            // but an R2 lifecycle policy should own the orphan.
            $storedImage = $this->images->storeSquareWebp($image, self::IMAGE_DIR, $existing->id);
        } elseif (! empty($attributes['image_url']) && self::isHttpUrl($attributes['image_url'])) {
            $storedImage = $this->storeImageFromUrl((string) $attributes['image_url'], $existing->id);
        }

        $committed = false;

        try {
            $entity = $this->govWebSync()->withSourceLock('official_entity:'.$id, function () use ($actor, $id, $attributes, $filteredSocials, $storedImage, &$committed): OfficialEntity {
                $updated = DB::transaction(function () use ($actor, $id, $attributes, $filteredSocials, $storedImage): OfficialEntity {
                    /** @var OfficialEntity|null $locked */
                    $locked = OfficialEntity::query()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'Entity');
                    }

                    if (array_key_exists('is_active', $attributes) && (bool) $attributes['is_active'] !== (bool) $locked->is_active) {
                        $this->policy->authorize($actor, SyOfficialPolicy::TOGGLE);
                    }

                    if (array_key_exists('category_id', $attributes)) {
                        $nextCategoryId = (string) $attributes['category_id'];
                        if (
                            $locked->category_id !== $nextCategoryId
                            && in_array($nextCategoryId, SpeakerDirectory::PEOPLE_CATEGORIES, true)
                        ) {
                            throw ValidationException::withMessages([
                                'category_id' => 'تتم إدارة حسابات المسؤولين والشخصيات العامة من قسم السير الذاتية (/admin/govtcvs) وتظهر تلقائياً في الحسابات الرسمية.',
                            ]);
                        }
                    }

                    if (in_array((string) $locked->category_id, SpeakerDirectory::PEOPLE_CATEGORIES, true) && Schema::hasTable('govt_officials')) {
                        $linkedOfficial = GovtOfficial::query()
                            ->where('official_entity_id', $locked->id)
                            ->first(['id', 'slug']);

                        if ($linkedOfficial !== null) {
                            throw ValidationException::withMessages([
                                'category_id' => sprintf(
                                    'هذا الحساب مرتبط بملف المسؤول في قسم السير الذاتية (/admin/govtcvs — govtcvs/%s). يرجى تعديله من قسم السير الذاتية.',
                                    $linkedOfficial->slug,
                                ),
                            ]);
                        }
                    }

                    if (array_key_exists('category_id', $attributes)) {
                        $this->assertCategoryExists($attributes['category_id']);
                        if ($locked->category_id !== $attributes['category_id']) {
                            $locked->category_id = $attributes['category_id'];
                            $locked->order_column = (int) (OfficialEntity::where('category_id', $attributes['category_id'])->max('order_column') ?? 0) + 1;
                        }
                    }

                    if (array_key_exists('governorate_id', $attributes)) {
                        $rawGov = $attributes['governorate_id'];
                        $locked->governorate_id = is_string($rawGov) && trim($rawGov) !== '' ? trim($rawGov) : null;
                    }

                    $locked->name = $attributes['name'] ?? $locked->name;
                    $locked->name_ar = $attributes['name_ar'] ?? $locked->name_ar;

                    if (array_key_exists('is_active', $attributes)) {
                        $locked->is_active = (bool) $attributes['is_active'];
                    }

                    if (array_key_exists('description', $attributes)) {
                        $locked->description = $attributes['description'];
                    }
                    if (array_key_exists('description_ar', $attributes)) {
                        $locked->description_ar = $attributes['description_ar'];
                    }
                    if ($filteredSocials !== null) {
                        $locked->socials = $filteredSocials;
                    }
                    if ($storedImage !== null) {
                        $locked->image = $storedImage;
                    }

                    $locked->save();
                    $locked->load('category');
                    $this->govWebSync()->syncOfficialEntity($locked);

                    return $locked;
                });
                $committed = true;

                return $updated;
            });
        } catch (\Throwable $e) {
            if (! $committed && $storedImage !== null && $storedImage !== $previousImage) {
                $this->cleanupStoredImage($storedImage);
            }

            throw $e;
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $entity;
    }

    private function cleanupStoredImage(string $url): void
    {
        try {
            $this->images->deleteStoredUrl($url, self::IMAGE_DIR);
        } catch (\Throwable) {
            // Best-effort cleanup; never mask the original transaction error.
        }
    }

    private function storeImageFromUrl(string $url, string $entityId): ?string
    {
        $fetcher = $this->remoteImages ?? app(SafeRemoteImageFetcher::class);
        $bytes = $fetcher->fetch($url);

        if ($bytes === null) {
            return null;
        }

        return $this->images->storeSquareWebpFromBytes($bytes, self::IMAGE_DIR, $entityId);
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function setEntityActive(Actor $actor, string $id, bool $isActive): OfficialEntity
    {
        $committed = false;

        try {
            $entity = $this->govWebSync()->withSourceLock('official_entity:'.$id, function () use ($actor, $id, $isActive, &$committed): OfficialEntity {
                $updated = DB::transaction(function () use ($actor, $id, $isActive): OfficialEntity {
                    /** @var OfficialEntity|null $locked */
                    $locked = OfficialEntity::query()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'Entity');
                    }

                    $this->policy->authorize($actor, SyOfficialPolicy::TOGGLE);

                    $locked->is_active = $isActive;
                    $locked->save();
                    $locked->load('category');
                    $this->govWebSync()->syncOfficialEntity($locked);

                    return $locked;
                });
                $committed = true;

                return $updated;
            });
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $entity;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function toggleEntityActive(Actor $actor, string $id): OfficialEntity
    {
        $committed = false;

        try {
            $entity = $this->govWebSync()->withSourceLock('official_entity:'.$id, function () use ($actor, $id, &$committed): OfficialEntity {
                $updated = DB::transaction(function () use ($actor, $id): OfficialEntity {
                    /** @var OfficialEntity|null $locked */
                    $locked = OfficialEntity::query()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'Entity');
                    }

                    $this->policy->authorize($actor, SyOfficialPolicy::TOGGLE);

                    $locked->is_active = ! (bool) $locked->is_active;
                    $locked->save();
                    $locked->load('category');
                    $this->govWebSync()->syncOfficialEntity($locked);

                    return $locked;
                });
                $committed = true;

                return $updated;
            });
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }

        return $entity;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteEntity(Actor $actor, string $id): void
    {
        $committed = false;

        try {
            $this->govWebSync()->withSourceLock('official_entity:'.$id, function () use ($actor, $id, &$committed): void {
                DB::transaction(function () use ($actor, $id): void {
                    /** @var OfficialEntity|null $locked */
                    $locked = OfficialEntity::query()->whereKey($id)->lockForUpdate()->first();
                    if ($locked === null) {
                        throw DirectoryActionException::notFound($id, 'Entity');
                    }

                    $this->policy->authorize($actor, SyOfficialPolicy::DELETE);

                    $locked->delete();
                    $this->govWebSync()->deactivateOfficialEntity($id, detach: true);
                });
                $committed = true;
            });
        } finally {
            if ($committed) {
                $this->flushCache();
            }
        }
    }

    /**
     * Apply a caller-supplied ordering. ids are validated to exist, matching the
     * dashboard's rule; the caller is trusted for the ordinal values themselves.
     *
     * @param  array<int, array{id: string, order_column: int}>  $orders
     * @return int Number of rows written.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function reorderCategories(Actor $actor, array $orders): int
    {
        $this->policy->authorize($actor, SyOfficialPolicy::REORDER);

        return $this->applyOrder(OfficialCategory::class, $orders);
    }

    /**
     * @param  array<int, array{id: string, order_column: int}>  $orders
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function reorderEntities(Actor $actor, array $orders): int
    {
        $this->policy->authorize($actor, SyOfficialPolicy::REORDER);

        return $this->applyOrder(OfficialEntity::class, $orders);
    }

    /**
     * @param  array<int, array{id: string, order_column: int}>  $orders
     */
    protected function applyOrder(string $model, array $orders): int
    {
        $written = DB::transaction(function () use ($model, $orders) {
            $count = 0;

            foreach ($orders as $item) {
                $count += $model::where('id', $item['id'])->update([
                    'order_column' => (int) $item['order_column'],
                ]);
            }

            return $count;
        });

        $this->flushCache();

        return $written;
    }

    /**
     * The backstop for a URL that reaches a column: callers validate, but an
     * empty string, a bare "http://" or a `javascript:` URL must never be
     * stored.
     */
    private static function isHttpUrl(mixed $url): bool
    {
        if (! is_string($url)) {
            return false;
        }

        $url = trim($url);

        return $url !== ''
            && (str_starts_with($url, 'http://') || str_starts_with($url, 'https://'));
    }

    /**
     * The filter for `official_entities.socials`, which is an object keyed by
     * platform (`{"facebook": "https://…"}`) — the readers resolve the icon and
     * the label from that key, so the keys are the data, not decoration. Empty
     * values and non-http links drop out; the platform keys stay.
     *
     * A list is refused rather than stored: it cannot say which platform each
     * link belongs to, and the next edit of that entity (whose form reads the
     * map by key) would submit an empty map and lose every link.
     *
     * This is deliberately *not* the list helper GovAppService keeps for
     * `gov_apps.links`, where a list is the right shape: copying that one here
     * is what flattened the column in the first place.
     *
     * @param  array<array-key, mixed>  $socials
     * @return array<string, string>
     */
    protected function filterSocialMap(array $socials): array
    {
        if ($socials !== [] && array_is_list($socials)) {
            throw DirectoryActionException::socialsNotKeyed();
        }

        $filtered = [];

        foreach ($socials as $platform => $url) {
            if (! is_string($platform) || $platform === '' || ! self::isHttpUrl($url)) {
                continue;
            }

            $filtered[$platform] = trim((string) $url);
        }

        return $filtered;
    }

    /**
     * @param  class-string  $model
     */
    protected function assertIdFree(string $model, ?string $id): void
    {
        if ($id === null || trim($id) === '') {
            throw DirectoryActionException::idRequired();
        }

        if ($model::where('id', $id)->exists()) {
            throw DirectoryActionException::idTaken($id);
        }
    }

    protected function assertCategoryExists(string $categoryId): void
    {
        if (! OfficialCategory::where('id', $categoryId)->exists()) {
            throw DirectoryActionException::categoryNotFound($categoryId);
        }
    }

    protected function govWebSync(): GovWebAutoSync
    {
        return $this->govWebAutoSync ?? app(GovWebAutoSync::class);
    }

    protected function flushCache(): void
    {
        Cache::forget(self::CATEGORIES_CACHE_KEY);
        Cache::forget(self::ENTITIES_CACHE_KEY);
        Cache::forget(SyrianSite::CACHE_KEY);
        Cache::forget(AbroadDirectory::CACHE_KEY);
        PhonebookCache::forget();
    }
}
