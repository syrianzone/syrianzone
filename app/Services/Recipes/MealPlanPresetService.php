<?php

namespace App\Services\Recipes;

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\MealPlanPreset;
use App\Support\Auth\Actor;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Str;

/**
 * Transport-free reads and admin CRUD for meal plan presets (e.g. Ramadan).
 */
final class MealPlanPresetService
{
    public function __construct(
        private readonly RecipePolicy $recipePolicy,
    ) {}

    /**
     * @return Collection<int, MealPlanPreset>
     */
    public function active(): Collection
    {
        return MealPlanPreset::query()
            ->active()
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * @return Collection<int, MealPlanPreset>
     *
     * @throws ActionNotAllowed<403>
     */
    public function adminList(Actor $actor): Collection
    {
        if (! $actor->can(RecipePolicy::REVIEW) && ! $actor->can(RecipePolicy::EDIT)) {
            throw ActionNotAllowed::missing(RecipePolicy::EDIT);
        }

        return MealPlanPreset::query()
            ->withCount('mealPlans')
            ->orderByDesc('start_date')
            ->orderByDesc('id')
            ->get();
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function create(Actor $actor, array $data): MealPlanPreset
    {
        $this->recipePolicy->authorize($actor, RecipePolicy::EDIT);

        $start = CarbonImmutable::parse((string) $data['start_date'])->startOfDay();
        $end = CarbonImmutable::parse((string) $data['end_date'])->startOfDay();
        if ($end->lt($start)) {
            throw RecipeActionException::invalidInput('تاريخ النهاية يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.');
        }

        $type = (string) ($data['type'] ?? MealPlanPreset::TYPE_CUSTOM);
        if (! in_array($type, MealPlanPreset::TYPES, true)) {
            throw RecipeActionException::invalidInput('نوع القالب غير صالح.');
        }

        $name = trim((string) $data['name']);
        $slug = $this->nullableTrim($data['slug'] ?? null);
        if ($slug !== null) {
            $slug = strtolower($slug);
            if (MealPlanPreset::query()->where('slug', $slug)->exists()) {
                throw RecipeActionException::conflict('معرّف القالب مستخدم بالفعل.');
            }
        } else {
            $base = Str::slug($name);
            $slug = ($base !== '' ? $base : 'preset').'-'.Str::random(6);
        }

        return MealPlanPreset::create([
            'name' => $name,
            'slug' => $slug,
            'description' => $this->nullableTrim($data['description'] ?? null),
            'start_date' => $start->toDateString(),
            'end_date' => $end->toDateString(),
            'type' => $type,
            'is_active' => array_key_exists('is_active', $data) ? (bool) $data['is_active'] : true,
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     *
     * @throws ActionNotAllowed<403>
     * @throws RecipeActionException
     */
    public function update(Actor $actor, MealPlanPreset $preset, array $data): MealPlanPreset
    {
        $this->recipePolicy->authorize($actor, RecipePolicy::EDIT);

        $start = array_key_exists('start_date', $data) && $data['start_date'] !== null && $data['start_date'] !== ''
            ? CarbonImmutable::parse((string) $data['start_date'])->startOfDay()
            : $preset->start_date->toImmutable()->startOfDay();

        $end = array_key_exists('end_date', $data) && $data['end_date'] !== null && $data['end_date'] !== ''
            ? CarbonImmutable::parse((string) $data['end_date'])->startOfDay()
            : $preset->end_date->toImmutable()->startOfDay();

        if ($end->lt($start)) {
            throw RecipeActionException::invalidInput('تاريخ النهاية يجب أن يكون مساوياً أو لاحقاً لتاريخ البداية.');
        }

        $updates = [];
        if (array_key_exists('name', $data)) {
            $updates['name'] = trim((string) $data['name']);
        }
        if (array_key_exists('slug', $data)) {
            $slug = $this->nullableTrim($data['slug']);
            if ($slug !== null) {
                $slug = strtolower($slug);
                $exists = MealPlanPreset::query()
                    ->where('slug', $slug)
                    ->whereKeyNot($preset->id)
                    ->exists();
                if ($exists) {
                    throw RecipeActionException::conflict('معرّف القالب مستخدم بالفعل.');
                }
                $updates['slug'] = $slug;
            }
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
        if (array_key_exists('type', $data)) {
            $type = (string) $data['type'];
            if (! in_array($type, MealPlanPreset::TYPES, true)) {
                throw RecipeActionException::invalidInput('نوع القالب غير صالح.');
            }
            $updates['type'] = $type;
        }
        if (array_key_exists('is_active', $data) && $data['is_active'] !== null) {
            $updates['is_active'] = (bool) $data['is_active'];
        }

        if ($updates !== []) {
            $preset->update($updates);
        }

        return $preset->fresh() ?? $preset;
    }

    /**
     * @throws ActionNotAllowed<403>
     */
    public function delete(Actor $actor, MealPlanPreset $preset): void
    {
        if (! $actor->can(RecipePolicy::DELETE) && ! $actor->can(RecipePolicy::EDIT)) {
            throw ActionNotAllowed::missing(RecipePolicy::DELETE);
        }

        $preset->delete();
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
