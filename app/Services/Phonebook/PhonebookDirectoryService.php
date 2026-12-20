<?php

namespace App\Services\Phonebook;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Directories\DirectoryActionException;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Support\Auth\Actor;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The Phonebook directory domain, transport-free.
 *
 * Same shape as SyOfficialDirectoryService and GovAppService, and for the same
 * reason: the four directories share the rules (caller-supplied string ids,
 * `order_column` scoped per category, a cache to forget on every write, the
 * `{orders: [{id, order_column}]}` reorder payload the shared SortableList
 * posts), so the third copy belongs here rather than in its controller. The
 * cache keys stay in PhonebookCache.
 *
 * Validation lives in the caller, matching the other two: the service takes
 * scalars and arrays, never an HTTP Request.
 */
class PhonebookDirectoryService
{
    public function __construct(private readonly PhonebookPolicy $policy) {}

    /**
     * @return Collection<int, PhonebookCategory>
     */
    public function categories(): Collection
    {
        return PhonebookCategory::orderBy('order_column')->get();
    }

    /**
     * @return Collection<int, PhonebookEntry>
     */
    public function entries(): Collection
    {
        return PhonebookEntry::with('category')
            ->orderBy('order_column')
            ->get();
    }

    /**
     * @throws DirectoryActionException<404> notFound
     */
    public function findCategory(string $id): PhonebookCategory
    {
        $category = PhonebookCategory::find($id);

        if ($category === null) {
            throw DirectoryActionException::notFound($id, 'Category');
        }

        return $category;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     */
    public function findEntry(string $id): PhonebookEntry
    {
        $entry = PhonebookEntry::find($id);

        if ($entry === null) {
            throw DirectoryActionException::notFound($id, 'Entry');
        }

        return $entry;
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createCategory(Actor $actor, array $attributes): PhonebookCategory
    {
        $this->policy->authorize($actor, PhonebookPolicy::CREATE);

        $attributes['order_column'] = (int) (PhonebookCategory::max('order_column') ?? 0) + 1;
        $attributes['is_active'] = $attributes['is_active'] ?? true;

        $category = PhonebookCategory::create($attributes);

        $this->flushCache();

        return $category;
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function updateCategory(Actor $actor, string $id, array $attributes): PhonebookCategory
    {
        $category = $this->findCategory($id);
        $this->policy->authorizeChanges($actor, $category, $attributes);

        $category->update($attributes);

        $this->flushCache();

        return $category;
    }

    /**
     * How many entries a category holds: what deleting it would take along.
     *
     * @throws DirectoryActionException<404> notFound
     */
    public function categoryEntryCount(string $id): int
    {
        return $this->findCategory($id)->entries()->count();
    }

    /**
     * Hard delete. The entries in this category go with it via the foreign
     * key's ON DELETE CASCADE; returns how many went.
     *
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteCategory(Actor $actor, string $id): int
    {
        $category = $this->findCategory($id);
        $this->policy->authorize($actor, PhonebookPolicy::DELETE);

        $entries = $category->entries()->count();
        $category->delete();

        $this->flushCache();

        return $entries;
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function createEntry(Actor $actor, array $attributes): PhonebookEntry
    {
        $this->policy->authorize($actor, PhonebookPolicy::CREATE);

        if (empty($attributes['id'])) {
            // ULID keeps the prefix the seeder and client already use, and is
            // unique per millisecond, unlike time() + a three-digit random.
            $attributes['id'] = 'phone_'.Str::ulid();
        }

        $attributes = $this->normalizeOptionalText($attributes);

        $attributes['order_column'] = (int) (PhonebookEntry::where('category_id', $attributes['category_id'])->max('order_column') ?? 0) + 1;
        $attributes['is_active'] = $attributes['is_active'] ?? true;
        $attributes['is_whatsapp'] = $attributes['is_whatsapp'] ?? false;

        $entry = PhonebookEntry::create($attributes);

        $this->flushCache();

        return $entry;
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function updateEntry(Actor $actor, string $id, array $attributes): PhonebookEntry
    {
        $entry = $this->findEntry($id);
        $this->policy->authorizeChanges($actor, $entry, $attributes);

        $entry->update($this->normalizeOptionalText($attributes));

        $this->flushCache();

        return $entry;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function toggleCategoryActive(Actor $actor, string $id): PhonebookCategory
    {
        $category = $this->findCategory($id);
        $this->policy->authorize($actor, PhonebookPolicy::TOGGLE);

        $category->is_active = ! $category->is_active;
        $category->save();

        $this->flushCache();

        return $category;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function toggleEntryActive(Actor $actor, string $id): PhonebookEntry
    {
        $entry = $this->findEntry($id);
        $this->policy->authorize($actor, PhonebookPolicy::TOGGLE);

        $entry->is_active = ! $entry->is_active;
        $entry->save();

        $this->flushCache();

        return $entry;
    }

    /**
     * @throws DirectoryActionException<404> notFound
     * @throws ActionNotAllowed<403> missing
     */
    public function deleteEntry(Actor $actor, string $id): void
    {
        $entry = $this->findEntry($id);
        $this->policy->authorize($actor, PhonebookPolicy::DELETE);

        $entry->delete();

        $this->flushCache();
    }

    /**
     * @param  array<int, array{id: string, order_column: int}>  $orders
     * @return int Number of rows written.
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function reorderCategories(Actor $actor, array $orders): int
    {
        $this->policy->authorize($actor, PhonebookPolicy::REORDER);

        return $this->applyOrder(PhonebookCategory::class, $orders);
    }

    /**
     * @param  array<int, array{id: string, order_column: int}>  $orders
     *
     * @throws ActionNotAllowed<403> missing
     */
    public function reorderEntries(Actor $actor, array $orders): int
    {
        $this->policy->authorize($actor, PhonebookPolicy::REORDER);

        return $this->applyOrder(PhonebookEntry::class, $orders);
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
     * The form submits empty strings for the two optional columns; an empty
     * value is "not set", not an empty string in the table.
     *
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    protected function normalizeOptionalText(array $attributes): array
    {
        foreach (['source_url', 'name_en', 'governorate_id', 'official_entity_id'] as $field) {
            if (! array_key_exists($field, $attributes)) {
                continue;
            }

            $value = is_string($attributes[$field]) ? trim($attributes[$field]) : '';

            $attributes[$field] = $value === '' ? null : $value;
        }

        return $attributes;
    }

    protected function flushCache(): void
    {
        PhonebookCache::forget();
    }
}
