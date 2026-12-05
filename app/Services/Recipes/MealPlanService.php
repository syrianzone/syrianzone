<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Support\Auth\Actor;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Collection as SupportCollection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Transport-free domain operations for personal and shared meal plans.
 */
final class MealPlanService
{
    public const MAX_SPAN_DAYS = 90;

    public function __construct(
        private readonly MealPlanPolicy $planPolicy,
        private readonly RecipePolicy $recipePolicy,
    ) {}

    /**
     * @return Collection<int, MealPlan>
     *
     * @throws ActionNotAllowed<403>
     */
    public function userPlans(Actor $actor): Collection
    {
        $this->recipePolicy->authorizeContributor($actor);

        if ($actor->user === null) {
            throw ActionNotAllowed::missing(RecipePolicy::EDIT);
        }

        return MealPlan::query()
            ->where('user_id', $actor->user->id)
            ->with('preset')
            ->withCount([
                'entries',
                'entries as done_entries_count' => fn (Builder $query) => $query->where('is_done', true),
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * @param  array{q?: string|null, preset_id?: int|string|null}  $filters
     * @return LengthAwarePaginator<int, MealPlan>
     */
    public function publicPlans(array $filters = [], int $perPage = 12): LengthAwarePaginator
    {
        $query = MealPlan::query()
            ->where('is_public', true)
            ->with(['user', 'preset'])
            ->withCount([
                'entries',
                'entries as done_entries_count' => fn (Builder $sub) => $sub->where('is_done', true),
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id');

        $q = trim((string) ($filters['q'] ?? ''));
        if ($q !== '') {
            $like = '%'.addcslashes($q, '%_\\').'%';
            $query->where(function (Builder $sub) use ($like): void {
                $sub->where('name', 'like', $like)
                    ->orWhere('description', 'like', $like);
            });
        }

        if (! empty($filters['preset_id'])) {
            $query->where('preset_id', (int) $filters['preset_id']);
        }

        return $query->paginate(max(1, min(48, $perPage)));
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function showForOwner(Actor $actor, MealPlan $plan): MealPlan
    {
        $this->planPolicy->authorizeOwner($actor, $plan);

        return $plan->load([
            'user',
            'preset',
            'entries.recipe' => fn ($query) => $this->recipePolicy->constrainViewableRecipes($query, $actor),
        ])->loadCount([
            'entries',
            'entries as done_entries_count' => fn (Builder $query) => $query->where('is_done', true),
        ]);
    }

    public function findSharedByToken(string $token): ?MealPlan
    {
        $clean = trim($token);
        if ($clean === '') {
            return null;
        }

        return MealPlan::query()
            ->where('share_token', $clean)
            ->where('is_public', true)
            ->with([
                'user',
                'preset',
                'entries.recipe' => fn ($query) => $query->where('status', Recipe::STATUS_APPROVED),
            ])
            ->withCount([
                'entries',
                'entries as done_entries_count' => fn (Builder $query) => $query->where('is_done', true),
            ])
            ->first();
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function create(Actor $actor, array $data): MealPlan
    {
        $this->recipePolicy->authorizeContributor($actor);

        if ($actor->user === null) {
            throw ActionNotAllowed::missing(RecipePolicy::EDIT);
        }

        $preset = null;
        if (! empty($data['preset_id'])) {
            $preset = MealPlanPreset::query()->find((int) $data['preset_id']);
            if ($preset === null) {
                throw RecipeActionException::notFound('القالب المحدد غير موجود.');
            }
        }

        $startRaw = $data['start_date'] ?? null;
        $endRaw = $data['end_date'] ?? null;

        if (($startRaw === null || $startRaw === '') && $preset !== null) {
            $start = $preset->start_date->toImmutable()->startOfDay();
        } elseif ($startRaw !== null && $startRaw !== '') {
            $start = CarbonImmutable::parse((string) $startRaw)->startOfDay();
        } else {
            throw RecipeActionException::invalidInput('يرجى تحديد تاريخ البداية.');
        }

        if (($endRaw === null || $endRaw === '') && $preset !== null) {
            $end = $preset->end_date->toImmutable()->startOfDay();
        } elseif ($endRaw !== null && $endRaw !== '') {
            $end = CarbonImmutable::parse((string) $endRaw)->startOfDay();
        } else {
            throw RecipeActionException::invalidInput('يرجى تحديد تاريخ النهاية.');
        }

        $this->assertDateRange($start, $end);

        $plan = MealPlan::create([
            'user_id' => $actor->user->id,
            'name' => trim((string) $data['name']),
            'description' => $this->nullableTrim($data['description'] ?? null),
            'start_date' => $start->toDateString(),
            'end_date' => $end->toDateString(),
            'preset_id' => $preset?->id,
            'is_public' => (bool) ($data['is_public'] ?? false),
        ]);

        return ($plan->fresh(['user', 'preset']) ?? $plan)->loadCount([
            'entries',
            'entries as done_entries_count' => fn (Builder $query) => $query->where('is_done', true),
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException<409|422>
     */
    public function update(Actor $actor, MealPlan $plan, array $data): MealPlan
    {
        $this->planPolicy->authorizeOwner($actor, $plan);

        $start = array_key_exists('start_date', $data) && $data['start_date'] !== null && $data['start_date'] !== ''
            ? CarbonImmutable::parse((string) $data['start_date'])->startOfDay()
            : $plan->start_date->toImmutable()->startOfDay();

        $end = array_key_exists('end_date', $data) && $data['end_date'] !== null && $data['end_date'] !== ''
            ? CarbonImmutable::parse((string) $data['end_date'])->startOfDay()
            : $plan->end_date->toImmutable()->startOfDay();

        $this->assertDateRange($start, $end);

        $updates = [];
        if (array_key_exists('name', $data)) {
            $updates['name'] = trim((string) $data['name']);
        }
        if (array_key_exists('description', $data)) {
            $updates['description'] = $this->nullableTrim($data['description']);
        }
        if (array_key_exists('start_date', $data)) {
            $updates['start_date'] = $start->toDateString();
        }
        if (array_key_exists('end_date', $data)) {
            $updates['end_date'] = $end->toDateString();
        }
        if (array_key_exists('is_public', $data)) {
            $updates['is_public'] = (bool) $data['is_public'];
        }

        $rangeChanged = $start->toDateString() !== $plan->start_date->toDateString()
            || $end->toDateString() !== $plan->end_date->toDateString();
        $pruneOutOfRange = ! empty($data['prune_out_of_range']);

        DB::transaction(function () use ($plan, $updates, $rangeChanged, $pruneOutOfRange, $start, $end): void {
            if ($rangeChanged) {
                $outOfRangeQuery = MealPlanEntry::query()
                    ->where('meal_plan_id', $plan->id)
                    ->where(function (Builder $query) use ($start, $end): void {
                        $query->whereDate('date', '<', $start->toDateString())
                            ->orWhereDate('date', '>', $end->toDateString());
                    });

                $outOfRangeCount = (clone $outOfRangeQuery)->count();
                if ($outOfRangeCount > 0) {
                    if (! $pruneOutOfRange) {
                        throw RecipeActionException::conflict(sprintf(
                            'توجد %d وجبات محفوظة خارج النطاق الزمني الجديد. احذفها أو انقلها أولاً، أو فعّل خيار حذف الوجبات خارج النطاق.',
                            $outOfRangeCount,
                        ));
                    }

                    $outOfRangeQuery->delete();
                }
            }

            if ($updates !== []) {
                $plan->update($updates);
            }
        });

        return ($plan->fresh(['user', 'preset']) ?? $plan)->loadCount([
            'entries',
            'entries as done_entries_count' => fn (Builder $query) => $query->where('is_done', true),
        ]);
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function delete(Actor $actor, MealPlan $plan): void
    {
        $this->planPolicy->authorizeOwner($actor, $plan);

        $plan->delete();
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function togglePublic(Actor $actor, MealPlan $plan): MealPlan
    {
        $this->planPolicy->authorizeOwner($actor, $plan);

        $nextPublic = ! $plan->is_public;
        $plan->update([
            'is_public' => $nextPublic,
            'share_token' => $plan->share_token ?: Str::random(32),
        ]);

        return ($plan->fresh(['user', 'preset']) ?? $plan)->loadCount([
            'entries',
            'entries as done_entries_count' => fn (Builder $query) => $query->where('is_done', true),
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function addEntry(Actor $actor, MealPlan $plan, array $data): MealPlanEntry
    {
        $this->planPolicy->authorizeOwner($actor, $plan);

        $date = CarbonImmutable::parse((string) $data['date'])->startOfDay();
        $this->assertEntryDateInPlan($plan, $date);

        $recipeId = isset($data['recipe_id']) && $data['recipe_id'] !== null && $data['recipe_id'] !== ''
            ? (int) $data['recipe_id']
            : null;
        $customTitle = $this->nullableTrim($data['custom_title'] ?? null);

        if ($recipeId !== null) {
            $recipe = Recipe::query()->find($recipeId);
            if ($recipe === null || ! $this->recipePolicy->canView($actor, $recipe)) {
                throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
            }
        }

        if ($recipeId === null && $customTitle === null) {
            throw RecipeActionException::invalidInput('يرجى اختيار وصفة أو إدخال عنوان مخصص.');
        }

        $mealType = isset($data['meal_type']) && is_string($data['meal_type']) && $data['meal_type'] !== ''
            ? $data['meal_type']
            : MealPlanEntry::MEAL_MAIN;

        if (! in_array($mealType, MealPlanEntry::MEAL_TYPES, true)) {
            throw RecipeActionException::invalidInput('نوع الوجبة غير صالح.');
        }

        $sortOrder = array_key_exists('sort_order', $data) && $data['sort_order'] !== null
            ? (int) $data['sort_order']
            : ((int) MealPlanEntry::query()
                ->where('meal_plan_id', $plan->id)
                ->whereDate('date', $date->toDateString())
                ->max('sort_order')) + 1;

        $entry = MealPlanEntry::create([
            'meal_plan_id' => $plan->id,
            'date' => $date->toDateString(),
            'recipe_id' => $recipeId,
            'custom_title' => $customTitle,
            'notes' => $this->nullableTrim($data['notes'] ?? null),
            'meal_type' => $mealType,
            'is_done' => false,
            'sort_order' => $sortOrder,
        ]);

        return $entry->fresh('recipe') ?? $entry;
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function updateEntry(Actor $actor, MealPlan $plan, MealPlanEntry $entry, array $data): MealPlanEntry
    {
        $this->planPolicy->authorizeOwner($actor, $plan);
        $this->assertEntryBelongsToPlan($plan, $entry);

        $updates = [];

        if (array_key_exists('date', $data)) {
            $date = CarbonImmutable::parse((string) $data['date'])->startOfDay();
            $this->assertEntryDateInPlan($plan, $date);
            $updates['date'] = $date->toDateString();
        }

        if (array_key_exists('recipe_id', $data)) {
            $recipeId = $data['recipe_id'] !== null && $data['recipe_id'] !== '' ? (int) $data['recipe_id'] : null;
            if ($recipeId !== null && $recipeId !== (int) $entry->recipe_id) {
                $recipe = Recipe::query()->find($recipeId);
                if ($recipe === null || ! $this->recipePolicy->canView($actor, $recipe)) {
                    throw RecipeActionException::notFound('الوصفة المطلوبة غير موجودة.');
                }
            }
            $updates['recipe_id'] = $recipeId;
        }

        if (array_key_exists('custom_title', $data)) {
            $updates['custom_title'] = $this->nullableTrim($data['custom_title']);
        }

        $nextRecipeId = array_key_exists('recipe_id', $updates) ? $updates['recipe_id'] : $entry->recipe_id;
        $nextCustomTitle = array_key_exists('custom_title', $updates) ? $updates['custom_title'] : $entry->custom_title;
        if ($nextRecipeId === null && ($nextCustomTitle === null || trim((string) $nextCustomTitle) === '')) {
            throw RecipeActionException::invalidInput('يرجى اختيار وصفة أو إدخال عنوان مخصص.');
        }

        if (array_key_exists('notes', $data)) {
            $updates['notes'] = $this->nullableTrim($data['notes']);
        }

        if (array_key_exists('meal_type', $data) && $data['meal_type'] !== null) {
            $mealType = (string) $data['meal_type'];
            if (! in_array($mealType, MealPlanEntry::MEAL_TYPES, true)) {
                throw RecipeActionException::invalidInput('نوع الوجبة غير صالح.');
            }
            $updates['meal_type'] = $mealType;
        }

        if (array_key_exists('is_done', $data) && $data['is_done'] !== null) {
            $updates['is_done'] = (bool) $data['is_done'];
        }

        if (array_key_exists('sort_order', $data) && $data['sort_order'] !== null) {
            $updates['sort_order'] = (int) $data['sort_order'];
        }

        if ($updates !== []) {
            $entry->update($updates);
        }

        return $entry->fresh([
            'recipe' => fn ($query) => $this->recipePolicy->constrainViewableRecipes($query, $actor),
        ]) ?? $entry;
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function toggleEntryDone(Actor $actor, MealPlan $plan, MealPlanEntry $entry): MealPlanEntry
    {
        $this->planPolicy->authorizeOwner($actor, $plan);
        $this->assertEntryBelongsToPlan($plan, $entry);

        $entry->update(['is_done' => ! $entry->is_done]);

        return $entry->fresh([
            'recipe' => fn ($query) => $this->recipePolicy->constrainViewableRecipes($query, $actor),
        ]) ?? $entry;
    }

    /**
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function removeEntry(Actor $actor, MealPlan $plan, MealPlanEntry $entry): void
    {
        $this->planPolicy->authorizeOwner($actor, $plan);
        $this->assertEntryBelongsToPlan($plan, $entry);

        $entry->delete();
    }

    /**
     * @param  array{meal_type?: string|null, city_slug?: string|null, tag_ids?: list<int|string>|null, overwrite_existing?: bool|null}  $options
     * @return array{added: int, entries: SupportCollection<int, MealPlanEntry>}
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function randomFill(Actor $actor, MealPlan $plan, array $options = []): array
    {
        $this->planPolicy->authorizeOwner($actor, $plan);

        $mealType = isset($options['meal_type']) && is_string($options['meal_type']) && $options['meal_type'] !== ''
            ? $options['meal_type']
            : MealPlanEntry::MEAL_MAIN;

        if (! in_array($mealType, MealPlanEntry::MEAL_TYPES, true)) {
            throw RecipeActionException::invalidInput('نوع الوجبة غير صالح.');
        }

        $citySlug = trim((string) ($options['city_slug'] ?? ''));
        $tagIds = isset($options['tag_ids']) && is_array($options['tag_ids'])
            ? array_values(array_unique(array_map('intval', array_filter($options['tag_ids'], 'is_numeric'))))
            : [];
        $overwriteExisting = (bool) ($options['overwrite_existing'] ?? false);

        $poolQuery = Recipe::query()->approved();
        if ($citySlug !== '') {
            $poolQuery->whereHas('city', fn (Builder $query) => $query->where('slug', $citySlug));
        }
        if ($tagIds !== []) {
            $poolQuery->whereHas('tags', fn (Builder $query) => $query->whereIn('recipe_tags.id', $tagIds));
        }

        $pool = $poolQuery->inRandomOrder()->get();

        if ($pool->isEmpty()) {
            return [
                'added' => 0,
                'entries' => collect(),
            ];
        }

        $existingByDate = MealPlanEntry::query()
            ->where('meal_plan_id', $plan->id)
            ->where('meal_type', $mealType)
            ->get()
            ->groupBy(fn (MealPlanEntry $entry): string => $entry->date->toDateString());

        /** @var SupportCollection<int, MealPlanEntry> $addedEntries */
        $addedEntries = collect();
        $poolItems = $pool->shuffle()->values();
        $poolIndex = 0;
        $poolCount = $poolItems->count();

        DB::transaction(function () use (
            $plan,
            $mealType,
            $overwriteExisting,
            $existingByDate,
            &$poolItems,
            &$poolIndex,
            $poolCount,
            $addedEntries,
        ): void {
            $end = $plan->end_date->toImmutable()->startOfDay();
            for ($day = $plan->start_date->toImmutable()->startOfDay(); $day->lte($end); $day = $day->addDay()) {
                $dateStr = $day->toDateString();
                $hasExisting = $existingByDate->has($dateStr) && $existingByDate->get($dateStr)->isNotEmpty();

                if ($hasExisting && ! $overwriteExisting) {
                    continue;
                }

                if ($hasExisting && $overwriteExisting) {
                    MealPlanEntry::query()
                        ->where('meal_plan_id', $plan->id)
                        ->whereDate('date', $dateStr)
                        ->where('meal_type', $mealType)
                        ->delete();
                }

                if ($poolIndex > 0 && $poolIndex % $poolCount === 0) {
                    $poolItems = $poolItems->shuffle()->values();
                }

                /** @var Recipe $recipe */
                $recipe = $poolItems->get($poolIndex % $poolCount);
                $poolIndex++;

                $nextOrder = ((int) MealPlanEntry::query()
                    ->where('meal_plan_id', $plan->id)
                    ->whereDate('date', $dateStr)
                    ->max('sort_order')) + 1;

                $entry = MealPlanEntry::create([
                    'meal_plan_id' => $plan->id,
                    'date' => $dateStr,
                    'recipe_id' => $recipe->id,
                    'meal_type' => $mealType,
                    'is_done' => false,
                    'sort_order' => $nextOrder,
                ]);

                $addedEntries->push($entry->load('recipe'));
            }
        });

        return [
            'added' => $addedEntries->count(),
            'entries' => $addedEntries,
        ];
    }

    /**
     * @throws RecipeActionException
     */
    private function assertDateRange(CarbonImmutable $start, CarbonImmutable $end): void
    {
        if ($end->lt($start)) {
            throw RecipeActionException::invalidInput('تاريخ النهاية يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.');
        }

        $days = (int) $start->diffInDays($end) + 1;
        if ($days > self::MAX_SPAN_DAYS) {
            throw RecipeActionException::invalidInput('الحد الأقصى لمدة خطة الوجبات هو 90 يوماً.');
        }
    }

    /**
     * @throws RecipeActionException
     */
    private function assertEntryDateInPlan(MealPlan $plan, CarbonImmutable $date): void
    {
        $start = $plan->start_date->toImmutable()->startOfDay();
        $end = $plan->end_date->toImmutable()->startOfDay();

        if ($date->lt($start) || $date->gt($end)) {
            throw RecipeActionException::invalidInput('التاريخ المختار خارج نطاق خطة الوجبات.');
        }
    }

    /**
     * @throws RecipeActionException
     */
    private function assertEntryBelongsToPlan(MealPlan $plan, MealPlanEntry $entry): void
    {
        if ((int) $entry->meal_plan_id !== (int) $plan->id) {
            throw RecipeActionException::notFound('عنصر خطة الوجبات غير موجود ضمن هذه الخطة.');
        }
    }

    private function nullableTrim(mixed $value): ?string
    {
        if (! is_string($value)) {
            return null;
        }

        $trimmed = trim($value);

        return $trimmed === '' ? null : $trimmed;
    }
}
