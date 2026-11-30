<?php

namespace App\Services\Recipes;

use App\Exceptions\UpstreamUnavailable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

/**
 * The recipe of the day, picked from the recipes app's public list and cached
 * until midnight: every visitor sees the same recipe all day.
 */
class RecipeOfTheDay
{
    private const PATH = '/api/recipes';

    /**
     * @return array{id: int|null, name: string, url: string, image_url: string|null, city: string|null, time_needed: list<array{label: string, value: string}>, difficulty: string|null, tags: list<string>}
     *
     * @throws UpstreamUnavailable when the recipes app fails or answers no
     *                             usable recipe (never cached)
     */
    public function forDay(string $day): array
    {
        $key = "recipe-of-the-day:v2:{$day}";
        $cached = Cache::get($key);
        if (is_array($cached)) {
            return $cached;
        }

        try {
            $recipe = $this->pickForDay($day);
        } catch (\Throwable $e) {
            throw new UpstreamUnavailable('recipes', previous: $e);
        }

        if ($recipe === null) {
            throw new UpstreamUnavailable('recipes');
        }

        Cache::put($key, $recipe, now()->endOfDay());

        return $recipe;
    }

    /**
     * Deterministic for a given date: the same day always yields the same recipe
     * for every visitor, and it changes at midnight. crc32 over the date string is
     * enough here, we want a stable spread and not a secret.
     *
     * Costs one upstream call on most days and two when the seed lands off page 1.
     * That is a per-day cost, not per request: everything after the first hit of
     * the day is served from cache. Widening the pool from 12 to all ~90 recipes
     * is worth one extra call a day.
     *
     * @return array{id: int|null, name: string, url: string, image_url: string|null, city: string|null, time_needed: list<array{label: string, value: string}>, difficulty: string|null, tags: list<string>}|null
     */
    private function pickForDay(string $day): ?array
    {
        $first = $this->fetchPage(1);
        if ($first === null) {
            return null;
        }

        $lastPage = (int) data_get($first, 'pagination.last_page', 1);
        $lastPage = max(1, $lastPage);

        $page = (int) (crc32("recipe-page:{$day}") % $lastPage) + 1;

        $body = $page === 1 ? $first : $this->fetchPage($page);
        if ($body === null) {
            return null;
        }

        $recipes = data_get($body, 'recipes');
        if (! is_array($recipes) || $recipes === []) {
            // a page that went empty under us (upstream shrank between the two calls)
            $recipes = data_get($first, 'recipes');
        }

        if (! is_array($recipes) || $recipes === []) {
            return null;
        }

        $recipes = array_values($recipes);
        $index = (int) (crc32("recipe-index:{$day}") % count($recipes));

        return $this->normalize($recipes[$index]);
    }

    private function fetchPage(int $page): ?array
    {
        $base = rtrim((string) config('services.recipes.url'), '/');

        $response = Http::timeout(6)->acceptJson()->get($base.self::PATH, ['page' => $page]);

        if (! $response->successful()) {
            return null;
        }

        $body = $response->json();

        return is_array($body) ? $body : null;
    }

    /**
     * @return array{id: int|null, name: string, url: string, image_url: string|null, city: string|null, time_needed: list<array{label: string, value: string}>, difficulty: string|null, tags: list<string>}|null
     */
    private function normalize(mixed $raw): ?array
    {
        if (! is_array($raw)) {
            return null;
        }

        $slug = data_get($raw, 'slug');
        $name = data_get($raw, 'name');
        if (! is_string($slug) || $slug === '' || ! is_string($name) || $name === '') {
            return null;
        }

        $base = rtrim((string) config('services.recipes.url'), '/');

        $city = data_get($raw, 'city');
        // upstream stores an unset city as the literal "غير محدد"; the widget should
        // show nothing rather than repeat that back at the reader
        if (! is_string($city) || $city === '' || $city === 'غير محدد') {
            $city = null;
        }

        return [
            'id' => is_numeric(data_get($raw, 'id')) ? (int) data_get($raw, 'id') : null,
            'name' => $name,
            // verified against the live app: /recipes/{slug} renders Recipes/Show and
            // self-references as the canonical url, an unknown slug 404s
            'url' => "{$base}/recipes/{$slug}",
            'image_url' => $this->absoluteImage(data_get($raw, 'image_url'), $base),
            'city' => $city,
            'time_needed' => $this->flattenTimes(data_get($raw, 'time_needed')),
            'difficulty' => is_string($difficulty = data_get($raw, 'difficulty')) ? $difficulty : null,
            'tags' => $this->flattenTags(data_get($raw, 'tags')),
        ];
    }

    private function absoluteImage(mixed $url, string $base): ?string
    {
        if (! is_string($url) || $url === '') {
            return null;
        }

        if (str_starts_with($url, 'http://') || str_starts_with($url, 'https://')) {
            return $url;
        }

        return $base.'/'.ltrim($url, '/');
    }

    /**
     * Upstream sends `time_needed` as either null or a label => duration map, both
     * in Arabic. Flattened to a list so the widget renders it without caring.
     *
     * @return list<array{label: string, value: string}>
     */
    private function flattenTimes(mixed $times): array
    {
        if (! is_array($times)) {
            return [];
        }

        $out = [];
        foreach ($times as $label => $value) {
            if (! is_scalar($value)) {
                continue;
            }
            $out[] = ['label' => trim((string) $label), 'value' => trim((string) $value)];
        }

        return $out;
    }

    /** @return list<string> */
    private function flattenTags(mixed $tags): array
    {
        if (! is_array($tags)) {
            return [];
        }

        $out = [];
        foreach ($tags as $tag) {
            $name = is_array($tag) ? ($tag['name'] ?? null) : $tag;
            if (is_string($name) && $name !== '') {
                $out[] = $name;
            }
        }

        return $out;
    }
}
