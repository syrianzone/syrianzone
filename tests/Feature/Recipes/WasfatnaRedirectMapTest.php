<?php

use App\Models\Recipe;
use App\Models\RecipeList;
use App\Models\User;
use App\Models\WasfatnaUserMap;
use App\Support\Recipes\WasfatnaRedirectGenerator;
use Illuminate\Support\Facades\File;

describe('Wasfatna single-hop 301 redirect map', function (): void {
    it('resolves every Issue #270 and GSC food.syrian.zone URL class in one 301 hop without loops or root collapse', function (): void {
        $generator = app(WasfatnaRedirectGenerator::class);

        $cases = [
            // Root & catalog
            ['/', null, 'https://syrian.zone/recipes'],
            ['/recipes', null, 'https://syrian.zone/recipes'],
            ['/recipes/', null, 'https://syrian.zone/recipes'],
            ['/recipes', 'city=aleppo&tag=lunch', 'https://syrian.zone/recipes?city=aleppo&tag=lunch'],

            // Recipe content, markdown, and variations
            ['/recipes/kibbeh-halabiya-123', null, 'https://syrian.zone/recipes/kibbeh-halabiya-123'],
            ['/recipes/kibbeh-halabiya-123.md', null, 'https://syrian.zone/recipes/kibbeh-halabiya-123.md'],
            ['/recipes/kibbeh-halabiya-123/variations', null, 'https://syrian.zone/recipes/kibbeh-halabiya-123/variations'],

            // Cities
            ['/cities', null, 'https://syrian.zone/recipes/cities'],
            ['/cities/damascus', null, 'https://syrian.zone/recipes/cities/damascus'],
            ['/cities/aleppo', null, 'https://syrian.zone/recipes/cities/aleppo'],

            // Lists & meal plans
            ['/lists', null, 'https://syrian.zone/recipes/lists'],
            ['/lists/12', null, 'https://syrian.zone/recipes/lists/12'],
            ['/meal-plans/browse', null, 'https://syrian.zone/recipes/meal-plans'],
            ['/meal-plans/shared/tok-abc', null, 'https://syrian.zone/recipes/meal-plans/shared/tok-abc'],

            // Search, randomizer, static info & SEO endpoints
            ['/search', 'q=كبة', 'https://syrian.zone/recipes?q=كبة'],
            ['/search', null, 'https://syrian.zone/recipes'],
            ['/randomizer', null, 'https://syrian.zone/recipes/randomizer'],
            ['/about', null, 'https://syrian.zone/recipes/about'],
            ['/privacy', null, 'https://syrian.zone/privacy'],
            ['/terms', null, 'https://syrian.zone/terms'],
            ['/sitemap.xml', null, 'https://syrian.zone/sitemap.xml'],
            ['/llms.txt', null, 'https://syrian.zone/llms.txt'],
            ['/llms-full.txt', null, 'https://syrian.zone/recipes/llms-full.txt'],

            // Storage media -> Cloudflare R2
            ['/storage/recipes/sample-dish.webp', null, WasfatnaRedirectGenerator::DEFAULT_R2_BASE.'/recipes/sample-dish.webp'],
            ['/storage/recipes/nested/sample-dish.jpg', null, WasfatnaRedirectGenerator::DEFAULT_R2_BASE.'/recipes/nested/sample-dish.jpg'],

            // Account & auth routes
            ['/my/recipes', null, 'https://syrian.zone/dashboard?tab=contributions'],
            ['/my/reports', null, 'https://syrian.zone/dashboard?tab=contributions'],
            ['/my/lists', null, 'https://syrian.zone/dashboard?tab=saved'],
            ['/my/meal-plans', null, 'https://syrian.zone/dashboard?tab=saved'],
            ['/settings/profile', null, 'https://syrian.zone/dashboard?tab=account'],
            ['/login', null, 'https://syrian.zone/auth/google'],

            // Unmapped/private author fallback
            ['/users/999', null, 'https://syrian.zone/recipes'],
        ];

        $contentPaths = [
            '/recipes/kibbeh-halabiya-123',
            '/recipes/kibbeh-halabiya-123.md',
            '/recipes/kibbeh-halabiya-123/variations',
            '/cities/damascus',
            '/cities/aleppo',
            '/lists/12',
            '/meal-plans/shared/tok-abc',
            '/storage/recipes/sample-dish.webp',
        ];

        foreach ($cases as [$path, $query, $expectedLocation]) {
            $resolved = $generator->resolveRedirect($path, $query);

            expect($resolved['status'])->toBe(301)
                ->and($resolved['location'])->toBe($expectedLocation)
                ->and($resolved['location'])->not->toContain('food.syrian.zone');

            $parsedPath = parse_url($resolved['location'], PHP_URL_PATH);
            expect($parsedPath)->not->toBe('/')->not->toBeNull();

            if (in_array($path, $contentPaths, true)) {
                expect($parsedPath)->not->toBe('/recipes');
            }
        }
    });

    it('ships a committed Caddyfile.food.syrian.zone with every required matcher and zero PII', function (): void {
        $caddyPath = base_path('deploy/production/Caddyfile.food.syrian.zone');
        expect(File::exists($caddyPath))->toBeTrue();

        $caddy = File::get($caddyPath);

        // Zero hardcoded user IDs and zero email addresses in Git.
        expect($caddy)->toContain('import /opt/caddy/wasfatna-user-redirects.caddy')
            ->and(preg_match('/redir\s+\/users\/\d+/', $caddy))->toBe(0)
            ->and(preg_match('/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i', $caddy))->toBe(0);

        $requiredSnippets = [
            'food.syrian.zone',
            'redir / https://syrian.zone/recipes 301',
            '@recipes_root path /recipes',
            '^/recipes/([^/]+)\.md$',
            '^/recipes/([^/]+)/variations$',
            '^/recipes/([^/]+)$',
            'redir /cities https://syrian.zone/recipes/cities 301',
            '^/cities/([^/]+)$',
            'redir /lists https://syrian.zone/recipes/lists 301',
            '^/lists/([^/]+)$',
            'redir /meal-plans/browse https://syrian.zone/recipes/meal-plans 301',
            '^/meal-plans/shared/([^/]+)$',
            'redir @search_with_query https://syrian.zone/recipes?{query} 301',
            'redir /search https://syrian.zone/recipes 301',
            'redir /randomizer https://syrian.zone/recipes/randomizer 301',
            'redir /about https://syrian.zone/recipes/about 301',
            'redir /privacy https://syrian.zone/privacy 301',
            'redir /terms https://syrian.zone/terms 301',
            'redir /sitemap.xml https://syrian.zone/sitemap.xml 301',
            'redir /llms.txt https://syrian.zone/llms.txt 301',
            'redir /llms-full.txt https://syrian.zone/recipes/llms-full.txt 301',
            '^/storage/recipes/(.+)$',
            'redir /my/recipes* https://syrian.zone/dashboard?tab=contributions 301',
            'redir /my/reports* https://syrian.zone/dashboard?tab=contributions 301',
            'redir /my/lists* https://syrian.zone/dashboard?tab=saved 301',
            'redir /my/meal-plans* https://syrian.zone/dashboard?tab=saved 301',
            'redir /settings* https://syrian.zone/dashboard?tab=account 301',
            'redir /login https://syrian.zone/auth/google 301',
            'redir /users/* https://syrian.zone/recipes 301',
        ];

        foreach ($requiredSnippets as $snippet) {
            expect($caddy)->toContain($snippet);
        }

        // Specificity ordering: .md and /variations must match before generic ^/recipes/([^/]+)$,
        // and user redirects import must precede fallback /users/* and /lists/{id}.
        $posImport = strpos($caddy, 'import /opt/caddy/wasfatna-user-redirects.caddy');
        $posMd = strpos($caddy, '^/recipes/([^/]+)\.md$');
        $posVar = strpos($caddy, '^/recipes/([^/]+)/variations$');
        $posShow = strpos($caddy, '^/recipes/([^/]+)$');
        $posUsersFallback = strpos($caddy, 'redir /users/* https://syrian.zone/recipes 301');

        expect($posMd)->toBeLessThan($posShow)
            ->and($posVar)->toBeLessThan($posShow)
            ->and($posImport)->toBeLessThan($posUsersFallback);
    });

    it('renders user and remapped-list redirects while omitting soft-deleted, purged, anonymous-only, and non-author accounts', function (): void {
        $activeAuthor = User::factory()->create(['email' => 'active-author@example.test.invalid']);
        $softDeletedAuthor = User::factory()->create(['email' => 'deleted-author@example.test.invalid']);
        $purgedAuthor = User::factory()->create([
            'email' => 'purged-author@example.test.invalid',
            'purged_at' => now(),
        ]);
        $anonOnlyAuthor = User::factory()->create(['email' => 'anon-only@example.test.invalid']);
        $nonAuthor = User::factory()->create(['email' => 'non-author@example.test.invalid']);

        WasfatnaUserMap::create(['legacy_user_id' => 101, 'user_id' => $activeAuthor->id, 'matched_by' => 'email']);
        WasfatnaUserMap::create(['legacy_user_id' => 102, 'user_id' => $softDeletedAuthor->id, 'matched_by' => 'email']);
        WasfatnaUserMap::create(['legacy_user_id' => 103, 'user_id' => $purgedAuthor->id, 'matched_by' => 'email']);
        WasfatnaUserMap::create(['legacy_user_id' => 104, 'user_id' => $anonOnlyAuthor->id, 'matched_by' => 'email']);
        WasfatnaUserMap::create(['legacy_user_id' => 105, 'user_id' => $nonAuthor->id, 'matched_by' => 'email']);

        // Approved public non-anonymous recipe for activeAuthor.
        Recipe::create([
            'name' => 'وصفة عامة',
            'slug' => 'public-author-dish',
            'user_id' => $activeAuthor->id,
            'is_anonymous' => false,
            'steps' => [['name' => null, 'items' => ['خطوة']]],
            'status' => Recipe::STATUS_APPROVED,
            'approved_at' => now(),
        ]);

        // Soft-deleted author's approved recipe must NOT emit a redirect.
        Recipe::create([
            'name' => 'وصفة محذوف',
            'slug' => 'soft-deleted-author-dish',
            'user_id' => $softDeletedAuthor->id,
            'is_anonymous' => false,
            'steps' => [['name' => null, 'items' => ['خطوة']]],
            'status' => Recipe::STATUS_APPROVED,
            'approved_at' => now(),
        ]);
        $softDeletedAuthor->delete();

        // Purged author's approved recipe must NOT emit a redirect.
        Recipe::create([
            'name' => 'وصفة مطموس',
            'slug' => 'purged-author-dish',
            'user_id' => $purgedAuthor->id,
            'is_anonymous' => false,
            'steps' => [['name' => null, 'items' => ['خطوة']]],
            'status' => Recipe::STATUS_APPROVED,
            'approved_at' => now(),
        ]);

        // Anonymous-only recipe must NOT expose the underlying user_id.
        Recipe::create([
            'name' => 'وصفة مجهولة',
            'slug' => 'anon-only-dish',
            'user_id' => $anonOnlyAuthor->id,
            'is_anonymous' => true,
            'steps' => [['name' => null, 'items' => ['خطوة']]],
            'status' => Recipe::STATUS_APPROVED,
            'approved_at' => now(),
        ]);

        // Non-author only has a pending recipe -> must NOT emit a redirect.
        Recipe::create([
            'name' => 'وصفة معلقة',
            'slug' => 'pending-non-author-dish',
            'user_id' => $nonAuthor->id,
            'is_anonymous' => false,
            'steps' => [['name' => null, 'items' => ['خطوة']]],
            'status' => Recipe::STATUS_PENDING,
        ]);

        // Remapped public approved list (legacy_id != id) -> emitted.
        $remappedList = RecipeList::create([
            'user_id' => $activeAuthor->id,
            'name' => 'قائمة منقولة',
            'slug' => 'remapped-public-list',
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
            'legacy_id' => 880,
        ]);

        // Private remapped list -> omitted.
        RecipeList::create([
            'user_id' => $activeAuthor->id,
            'name' => 'قائمة خاصة',
            'slug' => 'private-remapped-list',
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
            'legacy_id' => 881,
        ]);

        // Public list whose legacy_id matches id -> omitted (handled by generic Caddy rule).
        $sameIdList = RecipeList::create([
            'user_id' => $activeAuthor->id,
            'name' => 'قائمة بنفس المعرف',
            'slug' => 'same-id-list',
            'is_public' => true,
            'status' => RecipeList::STATUS_APPROVED,
        ]);
        $sameIdList->update(['legacy_id' => $sameIdList->id]);

        $snippet = app(WasfatnaRedirectGenerator::class)->renderUserRedirectsSnippet();

        expect($snippet)
            ->toContain("redir /users/101 https://syrian.zone/recipes/authors/{$activeAuthor->id} 301")
            ->toContain("redir /lists/880 https://syrian.zone/recipes/lists/{$remappedList->id} 301")
            ->not->toContain('/users/102 ')
            ->not->toContain('/users/103 ')
            ->not->toContain('/users/104 ')
            ->not->toContain('/users/105 ')
            ->not->toContain('/lists/881 ')
            ->not->toContain("/lists/{$sameIdList->id} ");
    });
});
