<?php

namespace App\Support\Recipes;

use App\Models\Recipe;
use App\Models\RecipeList;
use App\Models\WasfatnaUserMap;

/**
 * Deterministic single-hop 301 redirect resolver and Caddy user-author map
 * generator for decommissioning `food.syrian.zone` into `syrian.zone/recipes`.
 */
final class WasfatnaRedirectGenerator
{
    public const DEFAULT_R2_BASE = 'https://pub-1d51b625c56e4fd085c58a79672e1b15.r2.dev';

    public const TARGET_HOST = 'https://syrian.zone';

    /**
     * Resolve a legacy `food.syrian.zone` path + optional query string to its
     * canonical single-hop 301 destination on `syrian.zone` (or R2 for images).
     *
     * @return array{status: int, location: string}
     */
    public function resolveRedirect(string $path, ?string $query = null, ?string $r2Base = null): array
    {
        $normalizedPath = '/'.ltrim(trim($path), '/');
        if ($normalizedPath !== '/') {
            $normalizedPath = rtrim($normalizedPath, '/');
        }

        $cleanQuery = ltrim(trim((string) $query), '?');
        $qs = $cleanQuery !== '' ? '?'.$cleanQuery : '';
        $r2 = rtrim($r2Base ?? self::DEFAULT_R2_BASE, '/');

        if ($normalizedPath === '/') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes'];
        }

        if ($normalizedPath === '/recipes') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes'.$qs];
        }

        if (preg_match('#^/recipes/([^/]+)\.md$#', $normalizedPath, $m) === 1) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/'.$m[1].'.md'];
        }

        if (preg_match('#^/recipes/([^/]+)/variations$#', $normalizedPath, $m) === 1) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/'.$m[1].'/variations'];
        }

        if (preg_match('#^/recipes/([^/]+)$#', $normalizedPath, $m) === 1) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/'.$m[1]];
        }

        if ($normalizedPath === '/cities') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/cities'];
        }

        if (preg_match('#^/cities/([^/]+)$#', $normalizedPath, $m) === 1) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/cities/'.$m[1]];
        }

        if ($normalizedPath === '/lists') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/lists'];
        }

        if (preg_match('#^/lists/([^/]+)$#', $normalizedPath, $m) === 1) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/lists/'.$m[1]];
        }

        if ($normalizedPath === '/meal-plans/browse') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/meal-plans'];
        }

        if (preg_match('#^/meal-plans/shared/([^/]+)$#', $normalizedPath, $m) === 1) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/meal-plans/shared/'.$m[1]];
        }

        if ($normalizedPath === '/search') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes'.$qs];
        }

        if ($normalizedPath === '/randomizer') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/randomizer'];
        }

        if ($normalizedPath === '/about') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/about'];
        }

        if ($normalizedPath === '/privacy') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/privacy'];
        }

        if ($normalizedPath === '/terms') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/terms'];
        }

        if ($normalizedPath === '/sitemap.xml') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/sitemap.xml'];
        }

        if ($normalizedPath === '/llms.txt') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/llms.txt'];
        }

        if ($normalizedPath === '/llms-full.txt') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes/llms-full.txt'];
        }

        if (preg_match('#^/storage/recipes/(.+)$#', $normalizedPath, $m) === 1) {
            return ['status' => 301, 'location' => $r2.'/recipes/'.$m[1]];
        }

        if (str_starts_with($normalizedPath, '/my/recipes') || str_starts_with($normalizedPath, '/my/reports')) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/dashboard?tab=contributions'];
        }

        if (str_starts_with($normalizedPath, '/my/lists') || str_starts_with($normalizedPath, '/my/meal-plans')) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/dashboard?tab=saved'];
        }

        if (str_starts_with($normalizedPath, '/settings')) {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/dashboard?tab=account'];
        }

        if ($normalizedPath === '/login') {
            return ['status' => 301, 'location' => self::TARGET_HOST.'/auth/google'];
        }

        return ['status' => 301, 'location' => self::TARGET_HOST.'/recipes'];
    }

    /**
     * Render Caddy `redir` rules strictly for active, non-deleted legacy
     * Wasfatna users who own at least one approved, public, non-anonymous
     * recipe, plus public approved lists whose legacy ID changed on import.
     * Private/deleted accounts are intentionally omitted so they fall back to
     * `https://syrian.zone/recipes` instead of leaking IDs or landing on 404.
     */
    public function renderUserRedirectsSnippet(): string
    {
        $authorUserIds = Recipe::query()
            ->where('status', Recipe::STATUS_APPROVED)
            ->where('is_anonymous', false)
            ->whereNotNull('user_id')
            ->whereHas('user', fn ($query) => $query->whereNull('deleted_at')->whereNull('purged_at'))
            ->distinct()
            ->pluck('user_id');

        $maps = WasfatnaUserMap::query()
            ->whereIn('user_id', $authorUserIds)
            ->orderBy('legacy_user_id')
            ->get(['legacy_user_id', 'user_id']);

        $lines = [
            '# Auto-generated by php artisan recipes:export-redirects (public recipe authors & remapped public lists only)',
        ];

        foreach ($maps as $map) {
            $lines[] = sprintf(
                'redir /users/%d %s/recipes/authors/%d 301',
                (int) $map->legacy_user_id,
                self::TARGET_HOST,
                (int) $map->user_id,
            );
        }

        $remappedLists = RecipeList::query()
            ->publicVisible()
            ->whereNotNull('legacy_id')
            ->whereColumn('legacy_id', '!=', 'id')
            ->orderBy('legacy_id')
            ->get(['id', 'legacy_id']);

        foreach ($remappedLists as $list) {
            $lines[] = sprintf(
                'redir /lists/%d %s/recipes/lists/%d 301',
                (int) $list->legacy_id,
                self::TARGET_HOST,
                (int) $list->id,
            );
        }

        return implode("\n", $lines)."\n";
    }
}
