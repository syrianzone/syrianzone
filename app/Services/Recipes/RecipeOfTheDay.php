<?php

namespace App\Services\Recipes;

use App\Exceptions\UpstreamUnavailable;
use App\Models\Recipe;
use Illuminate\Support\Facades\Cache;

/**
 * The recipe of the day, picked deterministically from local approved recipes
 * and cached until midnight so every visitor sees the same recipe all day.
 */
class RecipeOfTheDay
{
    private const CACHE_PREFIX = 'recipe-of-the-day:v3:';

    /**
     * @return array{id: int|null, name: string, url: string, image_url: string|null, city: string|null, time_needed: list<array{label: string, value: string}>, difficulty: string|null, tags: list<string>}
     *
     * @throws UpstreamUnavailable when there are no approved recipes in the database (never cached)
     */
    public function forDay(string $day): array
    {
        $key = self::cacheKey($day);
        $cached = Cache::get($key);
        if (is_array($cached)) {
            return $cached;
        }

        $recipe = $this->pickForDay($day);

        if ($recipe === null) {
            throw new UpstreamUnavailable('recipes');
        }

        Cache::put($key, $recipe, now()->endOfDay());

        return $recipe;
    }

    public static function forgetForDay(?string $day = null): void
    {
        $targetDay = $day ?? now()->format('Y-m-d');
        Cache::forget(self::cacheKey($targetDay));
    }

    private static function cacheKey(string $day): string
    {
        return self::CACHE_PREFIX.$day;
    }

    /**
     * Deterministic for a given date: the same day always yields the same recipe
     * for every visitor, and it changes at midnight.
     *
     * @return array{id: int|null, name: string, url: string, image_url: string|null, city: string|null, time_needed: list<array{label: string, value: string}>, difficulty: string|null, tags: list<string>}|null
     */
    private function pickForDay(string $day): ?array
    {
        $ids = Recipe::approved()->orderBy('id')->pluck('id')->values();
        $count = $ids->count();

        if ($count === 0) {
            return null;
        }

        $index = (int) (crc32("recipe-of-the-day:{$day}") % $count);
        $recipe = Recipe::approved()
            ->with(['city', 'tags'])
            ->find($ids->get($index));

        if (! $recipe) {
            return null;
        }

        $city = ($recipe->city && $recipe->city->slug !== 'general' && $recipe->city->name !== 'غير محدد')
            ? $recipe->city->name
            : null;

        return [
            'id' => (int) $recipe->id,
            'name' => $recipe->name,
            'url' => $recipe->publicPath(),
            'image_url' => $recipe->image_url,
            'city' => $city,
            'time_needed' => RecipeNormalizer::timeNeeded($recipe->time_needed),
            'difficulty' => $recipe->difficulty,
            'tags' => $recipe->tags->pluck('name')->values()->all(),
        ];
    }
}
