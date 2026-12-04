<?php

use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeList;
use App\Models\RecipeReport;
use App\Models\RecipeRevision;
use App\Models\RecipeTag;
use App\Models\User;
use App\Models\WasfatnaUserMap;
use App\Services\Account\AccountDeletion;
use App\Services\Recipes\RecipeSettingsService;
use App\Support\Recipes\WasfatnaRedirectGenerator;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Storage;

/**
 * Create a self-contained synthetic SQLite Wasfatna dump in a temp directory
 * using strictly `*.test.invalid` fixture identities.
 */
function buildSyntheticWasfatnaSqlite(string $sqlitePath): void
{
    $pdo = new PDO('sqlite:'.$sqlitePath);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    $pdo->exec(<<<'SQL'
        CREATE TABLE users (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            display_name TEXT NULL,
            email TEXT NOT NULL,
            email_verified_at TEXT NULL,
            password TEXT NOT NULL,
            google_id TEXT NULL,
            avatar TEXT NULL,
            role TEXT DEFAULT 'user',
            deletion_requested INTEGER DEFAULT 0,
            deletion_requested_at TEXT NULL,
            created_at TEXT NULL,
            updated_at TEXT NULL
        );
        CREATE TABLE anonymous_authors (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            bio TEXT NULL,
            created_at TEXT NULL,
            updated_at TEXT NULL
        );
        CREATE TABLE cities (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            slug TEXT NOT NULL,
            description TEXT NULL,
            image_path TEXT NULL,
            created_at TEXT NULL,
            updated_at TEXT NULL
        );
        CREATE TABLE tags (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            slug TEXT NOT NULL,
            created_at TEXT NULL,
            updated_at TEXT NULL
        );
        CREATE TABLE ingredients (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            normalized_name TEXT NULL,
            created_at TEXT NULL,
            updated_at TEXT NULL
        );
        CREATE TABLE recipes (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT NULL,
            slug TEXT NOT NULL,
            image_path TEXT NULL,
            time_needed TEXT NULL,
            servings TEXT NULL,
            city_id INTEGER NULL,
            user_id INTEGER NULL,
            anonymous_author_id INTEGER NULL,
            is_anonymous INTEGER DEFAULT 0,
            steps TEXT NOT NULL,
            difficulty TEXT DEFAULT 'متوسطة',
            status TEXT DEFAULT 'approved',
            rejection_reason TEXT NULL,
            approved_by INTEGER NULL,
            approved_at TEXT NULL,
            needs_reapproval INTEGER DEFAULT 0,
            created_at TEXT NULL,
            updated_at TEXT NULL
        );
        CREATE TABLE recipe_ingredients (
            id INTEGER PRIMARY KEY,
            recipe_id INTEGER NOT NULL,
            ingredient_id INTEGER NOT NULL,
            amount TEXT NULL,
            unit TEXT NULL,
            ingredient_descriptor TEXT NULL,
            "group" TEXT NULL,
            sort_order INTEGER DEFAULT 0
        );
        CREATE TABLE recipe_tags (
            recipe_id INTEGER NOT NULL,
            tag_id INTEGER NOT NULL
        );
        CREATE TABLE recipe_revisions (
            id INTEGER PRIMARY KEY,
            recipe_id INTEGER NOT NULL,
            user_id INTEGER NULL,
            content TEXT NOT NULL,
            change_summary TEXT NULL,
            created_at TEXT NULL,
            updated_at TEXT NULL
        );
        CREATE TABLE lists (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            slug TEXT NULL,
            description TEXT NULL,
            cover_image TEXT NULL,
            is_default INTEGER DEFAULT 0,
            is_public INTEGER DEFAULT 0,
            status TEXT DEFAULT 'draft',
            created_at TEXT NULL,
            updated_at TEXT NULL
        );
        CREATE TABLE list_items (
            id INTEGER PRIMARY KEY,
            list_id INTEGER NOT NULL,
            recipe_id INTEGER NOT NULL,
            sort_order INTEGER DEFAULT 0
        );
        CREATE TABLE meal_plan_presets (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            slug TEXT NOT NULL,
            description TEXT NULL,
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            type TEXT DEFAULT 'ramadan',
            is_active INTEGER DEFAULT 1
        );
        CREATE TABLE meal_plans (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            slug TEXT NOT NULL,
            description TEXT NULL,
            start_date TEXT NOT NULL,
            end_date TEXT NOT NULL,
            preset_id INTEGER NULL,
            is_public INTEGER DEFAULT 0,
            share_token TEXT NULL
        );
        CREATE TABLE meal_plan_entries (
            id INTEGER PRIMARY KEY,
            meal_plan_id INTEGER NOT NULL,
            date TEXT NOT NULL,
            recipe_id INTEGER NULL,
            custom_title TEXT NULL,
            notes TEXT NULL,
            meal_type TEXT DEFAULT 'main',
            is_done INTEGER DEFAULT 0,
            sort_order INTEGER DEFAULT 0
        );
        CREATE TABLE reports (
            id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL,
            reportable_type TEXT NOT NULL,
            reportable_id INTEGER NOT NULL,
            type TEXT NOT NULL,
            message TEXT NOT NULL,
            status TEXT DEFAULT 'pending',
            admin_note TEXT NULL,
            admin_reply TEXT NULL
        );
        CREATE TABLE settings (
            key TEXT PRIMARY KEY,
            value TEXT NULL
        );
    SQL);

    // 1. Existing SZ user matched by google_id even with email_verified_at = NULL
    $pdo->exec("INSERT INTO users (id, name, display_name, email, email_verified_at, password, google_id, avatar, role, deletion_requested) VALUES
        (1, 'Wasfatna Name', 'Wasfatna Display', 'chef1-alt@chef.test.invalid', NULL, 'x', 'g-synth-101', 'https://lh3.test.invalid/a1.png', 'moderator', 0),
        (2, 'SZ Existing No Google', NULL, 'existing-sz@chef.test.invalid', '2026-01-01 00:00:00', 'x', 'g-synth-202', NULL, 'admin', 0),
        (3, 'Conflicting User', NULL, 'conflict@chef.test.invalid', '2026-01-01 00:00:00', 'x', 'g-synth-wrong', NULL, 'user', 0),
        (4, 'Zero Deletion', NULL, 'del0@chef.test.invalid', '2026-01-01 00:00:00', 'x', NULL, NULL, 'user', 1),
        (5, 'Deletion With Recipe', 'طاهٍ محذوف', 'del1@chef.test.invalid', '2026-01-01 00:00:00', 'x', NULL, NULL, 'user', 1),
        (6, 'Seeded Example', NULL, 'unused@example.com', '2026-01-01 00:00:00', 'x', NULL, NULL, 'user', 0),
        (7, 'Non Author User', 'مستخدم بدون وصفات عامة', 'nonauthor@chef.test.invalid', '2026-01-01 00:00:00', 'x', NULL, 'avatars/chef7.png', 'user', 0)
    ");

    $pdo->exec("INSERT INTO anonymous_authors (id, name, bio) VALUES (1, 'مطبخ الجدة', 'تراثية')");

    $pdo->exec("INSERT INTO cities (id, name, slug) VALUES
        (1, 'طرطوس', 'tartous'),
        (2, 'السويداء', 'suwayda'),
        (3, 'ريف دمشق', 'rif-dimashq'),
        (4, 'عام', 'general')
    ");

    $pdo->exec("INSERT INTO tags (id, name, slug) VALUES
        (1, 'غداء', 'lunch'),
        (2, 'حلويات', 'desserts')
    ");

    $pdo->exec("INSERT INTO ingredients (id, name, normalized_name) VALUES
        (1, 'برغل ناعم', 'برغل ناعم'),
        (2, 'سميد', 'سميد')
    ");

    // Recipes covering all 3 steps shapes and 3 time_needed shapes + legacy image
    $stepsA = json_encode(['اغسل البرغل', 'اعجن المكونات'], JSON_UNESCAPED_UNICODE);
    $stepsB = json_encode(['التحضير' => ['جهّز الحشوة'], 'الخبز' => ['اخبز بالفرن']], JSON_UNESCAPED_UNICODE);
    $stepsC = json_encode([['name' => 'العجينة', 'items' => ['اخلط السميد']]], JSON_UNESCAPED_UNICODE);

    $timeA = null;
    $timeB = json_encode(['raw' => '٢٥ دقيقة'], JSON_UNESCAPED_UNICODE);
    $timeC = json_encode(['التحضير' => '١٥ دقيقة', 'الطبخ' => 'ساعة'], JSON_UNESCAPED_UNICODE);

    $stmt = $pdo->prepare('INSERT INTO recipes (id, name, description, slug, image_path, time_needed, servings, city_id, user_id, anonymous_author_id, is_anonymous, steps, difficulty, status, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $stmt->execute([1, 'كبة طرطوسية', 'وصفة كبة تقليدية', 'kubbeh-tartous', 'recipes/kubbeh.png', $timeB, '٤ حصص', 1, 1, null, 0, $stepsA, 'متوسطة', 'approved', 2, '2026-01-10 12:00:00']);
    $stmt->execute([2, 'معمول سويداوي', 'وصفة معمول', 'mamoul-sweida', null, $timeC, '10', 2, 5, null, 0, $stepsB, 'صعبة', 'approved', 1, '2026-01-11 12:00:00']);
    $stmt->execute([3, 'هريسة ريفية', 'وصفة تراثية', 'harissa-rif', null, $timeA, '6', 3, null, 1, 1, $stepsC, 'سهلة', 'approved', 1, '2026-01-12 12:00:00']);
    // Draft-only recipe for user 7 (not public approved, so user 7 must NOT get an author redirect)
    $stmt->execute([4, 'مسودة خاصة', null, 'private-draft-7', null, null, null, 4, 7, null, 0, $stepsA, 'متوسطة', 'draft', null, null]);

    $pdo->exec("INSERT INTO recipe_ingredients (id, recipe_id, ingredient_id, amount, unit, ingredient_descriptor, \"group\", sort_order) VALUES
        (1, 1, 1, '٢', 'كوب', 'مغسول', 'الأساس', 0),
        (2, 3, 2, '٣', 'كوب', NULL, NULL, 0)
    ");

    $pdo->exec('INSERT INTO recipe_tags (recipe_id, tag_id) VALUES (1, 1), (2, 2)');

    $revContent = json_encode(['name' => 'كبة طرطوسية المعدلة'], JSON_UNESCAPED_UNICODE);
    $pdo->prepare('INSERT INTO recipe_revisions (id, recipe_id, user_id, content, change_summary) VALUES (?, ?, ?, ?, ?)')
        ->execute([1, 1, 1, $revContent, 'تحسين النص']);

    $pdo->exec("INSERT INTO lists (id, user_id, name, slug, is_default, is_public, status) VALUES
        (1, 1, 'المفضلة', 'favorites-1', 1, 0, 'draft'),
        (2, 2, 'أطباق رمضان', 'ramadan-2', 0, 1, 'approved')
    ");
    $pdo->exec('INSERT INTO list_items (id, list_id, recipe_id, sort_order) VALUES (1, 1, 1, 0), (2, 2, 1, 1)');

    $pdo->exec("INSERT INTO meal_plan_presets (id, name, slug, start_date, end_date, type, is_active) VALUES
        (1, 'رمضان 2026', 'ramadan-2026', '2026-02-18', '2026-03-19', 'ramadan', 1)
    ");
    $pdo->exec("INSERT INTO meal_plans (id, user_id, name, slug, start_date, end_date, preset_id, is_public, share_token) VALUES
        (1, 1, 'خطتي الرمضانية', 'my-ramadan-plan', '2026-02-18', '2026-03-19', 1, 1, 'synthetic-share-token-123')
    ");
    $pdo->exec("INSERT INTO meal_plan_entries (id, meal_plan_id, date, recipe_id, custom_title, meal_type, is_done, sort_order) VALUES
        (1, 1, '2026-02-18', 1, NULL, 'iftar', 1, 0)
    ");

    $pdo->exec("INSERT INTO reports (id, user_id, reportable_type, reportable_id, type, message, status) VALUES
        (1, 1, 'App\\Models\\Recipe', 1, 'content_issue', 'ملاحظة على المقدار', 'pending'),
        (2, 2, 'App\\Models\\RecipeList', 2, 'feedback', 'قائمة ممتازة', 'fixed')
    ");

    $pdo->exec("INSERT INTO settings (key, value) VALUES
        ('default_city_id', '1'),
        ('gemini_model', '\"gemini-2.5-pro\"'),
        ('randomizer_tags', '[1, 2]'),
        ('gemini_api_key', 'secret-must-never-be-copied-to-db')
    ");
}

it('imports Wasfatna data idempotently, respects merge/security rules, and exports public author redirects', function () {
    Cache::flush();
    Storage::fake('public');
    config(['filesystems.media_disk' => 'public']);

    $tmpDir = sys_get_temp_dir().'/wasfatna_test_'.uniqid();
    File::ensureDirectoryExists($tmpDir.'/storage/recipes');
    File::ensureDirectoryExists($tmpDir.'/storage/avatars');
    $sqlitePath = $tmpDir.'/wasfatna.sqlite';
    buildSyntheticWasfatnaSqlite($sqlitePath);

    // Put a real 8x8 PNG in legacy storage
    $gd = imagecreatetruecolor(8, 8);
    ob_start();
    imagepng($gd);
    $pngBytes = (string) ob_get_clean();
    imagedestroy($gd);
    File::put($tmpDir.'/storage/recipes/kubbeh.png', $pngBytes);
    File::put($tmpDir.'/storage/avatars/chef7.png', $pngBytes);

    try {
        // Pre-seed Syrian Zone users to verify merge, backfill, no-clobber, and conflict guards
        $szUser1 = User::factory()->create([
            'name' => 'Syrian Zone Real Name',
            'email' => 'sz1@chef.test.invalid',
            'google_id' => 'g-synth-101',
            'avatar_url' => 'https://cdn.test.invalid/sz-avatar.webp',
            'role' => 'user',
            'permissions' => null,
            'is_banned' => false,
            'settings' => ['theme' => 'nili'],
        ]);

        // Pre-existing SZ user with matching email and google_id = null -> should backfill google_id without clobbering profile
        $szUser2 = User::factory()->create([
            'name' => 'SZ Preserved User',
            'email' => 'existing-sz@chef.test.invalid',
            'google_id' => null,
            'avatar_url' => 'https://cdn.test.invalid/preserved.webp',
            'role' => 'user',
            'permissions' => ['places.review'],
        ]);

        // Pre-existing default list for user 1 to verify we don't create a duplicate is_default=true list
        RecipeList::create([
            'user_id' => $szUser1->id,
            'name' => 'مفضلتي',
            'is_default' => true,
            'is_public' => false,
            'status' => RecipeList::STATUS_DRAFT,
        ]);

        // Pre-existing SZ user with a DIFFERENT non-null google_id -> conflict must be skipped
        $szConflictUser = User::factory()->create([
            'name' => 'SZ Conflict Owner',
            'email' => 'conflict@chef.test.invalid',
            'google_id' => 'g-synth-original-sz',
            'role' => 'user',
        ]);

        // Dry-run first: should write zero recipes/maps
        $this->artisan('recipes:import-wasfatna', [
            '--sqlite-file' => $sqlitePath,
            '--storage-path' => $tmpDir.'/storage',
            '--dry-run' => true,
        ])->assertSuccessful();

        expect(Recipe::count())->toBe(0)
            ->and(WasfatnaUserMap::count())->toBe(0);

        // Real import run #1
        $this->artisan('recipes:import-wasfatna', [
            '--sqlite-file' => $sqlitePath,
            '--storage-path' => $tmpDir.'/storage',
            '--show-moderators' => true,
        ])->assertSuccessful();

        // Snapshot counts after run #1
        $countsAfterRun1 = [
            'users' => User::withTrashed()->count(),
            'maps' => WasfatnaUserMap::count(),
            'anon' => RecipeAnonymousAuthor::count(),
            'cities' => RecipeCity::count(),
            'tags' => RecipeTag::count(),
            'ingredients' => RecipeIngredient::count(),
            'recipes' => Recipe::count(),
            'lists' => RecipeList::count(),
            'presets' => MealPlanPreset::count(),
            'plans' => MealPlan::count(),
            'entries' => MealPlanEntry::count(),
            'revisions' => RecipeRevision::count(),
            'reports' => RecipeReport::count(),
        ];

        // Real import run #2 (idempotency check)
        $this->artisan('recipes:import-wasfatna', [
            '--sqlite-file' => $sqlitePath,
            '--storage-path' => $tmpDir.'/storage',
        ])->assertSuccessful();

        $countsAfterRun2 = [
            'users' => User::withTrashed()->count(),
            'maps' => WasfatnaUserMap::count(),
            'anon' => RecipeAnonymousAuthor::count(),
            'cities' => RecipeCity::count(),
            'tags' => RecipeTag::count(),
            'ingredients' => RecipeIngredient::count(),
            'recipes' => Recipe::count(),
            'lists' => RecipeList::count(),
            'presets' => MealPlanPreset::count(),
            'plans' => MealPlan::count(),
            'entries' => MealPlanEntry::count(),
            'revisions' => RecipeRevision::count(),
            'reports' => RecipeReport::count(),
        ];

        expect($countsAfterRun2)->toBe($countsAfterRun1);

        // Verify exact user rules:
        // - szUser1 matched via google_id despite email_verified_at=NULL and profile NOT clobbered
        // - szUser1/szUser2 never auto-granted permissions despite moderator/admin roles in Wasfatna
        $szUser1->refresh();
        expect($szUser1->name)->toBe('Syrian Zone Real Name')
            ->and($szUser1->avatar_url)->toBe('https://cdn.test.invalid/sz-avatar.webp')
            ->and($szUser1->role)->toBe('user')
            ->and($szUser1->permissions)->toBeNull()
            ->and($szUser1->settings)->toBe(['theme' => 'nili']);

        $szUser2->refresh();
        expect($szUser2->google_id)->toBe('g-synth-202')
            ->and($szUser2->name)->toBe('SZ Preserved User')
            ->and($szUser2->role)->toBe('user')
            ->and($szUser2->permissions)->toBe(['places.review']); // preserved existing SZ permission, no recipes.* added

        // Conflicting google_id untouched and not mapped
        $szConflictUser->refresh();
        expect($szConflictUser->google_id)->toBe('g-synth-original-sz')
            ->and(WasfatnaUserMap::where('legacy_user_id', 3)->exists())->toBeFalse();

        // Zero-content deletion_requested (id=4) skipped; zero-content @example.com (id=6) skipped
        expect(User::withTrashed()->where('email', 'del0@chef.test.invalid')->exists())->toBeFalse()
            ->and(User::withTrashed()->where('email', 'unused@example.com')->exists())->toBeFalse();

        // deletion_requested with recipe (id=5) soft-deleted with deleted_by='self'
        $deletedOwner = User::withTrashed()->where('email', 'del1@chef.test.invalid')->firstOrFail();
        expect($deletedOwner->trashed())->toBeTrue()
            ->and($deletedOwner->deleted_by)->toBe(AccountDeletion::BY_SELF)
            ->and($deletedOwner->role)->toBe('user')
            ->and($deletedOwner->permissions)->toBeNull();

        // Non-author (id=7) got standard role='user', permissions=null, and migrated local avatar
        $nonAuthor = User::withTrashed()->where('email', 'nonauthor@chef.test.invalid')->firstOrFail();
        expect($nonAuthor->role)->toBe('user')
            ->and($nonAuthor->permissions)->toBeNull()
            ->and($nonAuthor->avatar_url)->toStartWith('/storage/avatars/');

        // Default list was NOT duplicated for szUser1
        expect(RecipeList::where('user_id', $szUser1->id)->where('is_default', true)->count())->toBe(1);

        // City governorate mappings
        expect(RecipeCity::where('slug', 'tartous')->value('governorate_id'))->toBe('tartus')
            ->and(RecipeCity::where('slug', 'suwayda')->value('governorate_id'))->toBe('sweida')
            ->and(RecipeCity::where('slug', 'rif-dimashq')->value('governorate_id'))->toBe('rural-damascus')
            ->and(RecipeCity::where('slug', 'general')->value('governorate_id'))->toBeNull();

        // Recipe normalization + verbatim slugs + legacy image preserved on disk
        $r1 = Recipe::where('slug', 'kubbeh-tartous')->firstOrFail();
        $r2 = Recipe::where('slug', 'mamoul-sweida')->firstOrFail();
        $r3 = Recipe::where('slug', 'harissa-rif')->firstOrFail();

        expect($r1->steps)->toBe([['name' => null, 'items' => ['اغسل البرغل', 'اعجن المكونات']]])
            ->and($r1->time_needed)->toBe([['label' => 'الوقت الكلي', 'value' => '25 دقيقة']])
            ->and($r1->servings)->toBe('4 حصص')
            ->and($r1->image_path)->toBe('recipes/kubbeh.png')
            ->and($r1->user_id)->toBe($szUser1->id)
            ->and($r2->steps)->toBe([
                ['name' => 'التحضير', 'items' => ['جهّز الحشوة']],
                ['name' => 'الخبز', 'items' => ['اخبز بالفرن']],
            ])
            ->and($r2->time_needed)->toBe([
                ['label' => 'التحضير', 'value' => '15 دقيقة'],
                ['label' => 'الطبخ', 'value' => 'ساعة'],
            ])
            ->and($r3->steps)->toBe([['name' => 'العجينة', 'items' => ['اخلط السميد']]])
            ->and($r3->time_needed)->toBe([]);

        Storage::disk('public')->assertExists('recipes/kubbeh.png');

        // Meal plan preserved slug & share_token verbatim
        $plan = MealPlan::where('slug', 'my-ramadan-plan')->firstOrFail();
        expect($plan->share_token)->toBe('synthetic-share-token-123');

        // Reports normalized reportable_type
        expect(RecipeReport::where('reportable_type', RecipeReport::TARGET_RECIPE)->count())->toBe(1)
            ->and(RecipeReport::where('reportable_type', RecipeReport::TARGET_LIST)->count())->toBe(1);

        // Settings imported cleanly WITHOUT gemini_api_key
        $settings = app(RecipeSettingsService::class)->get();
        $tartousCity = RecipeCity::where('slug', 'tartous')->firstOrFail();
        $lunchTag = RecipeTag::where('slug', 'lunch')->firstOrFail();
        $dessertTag = RecipeTag::where('slug', 'desserts')->firstOrFail();

        expect($settings['default_city_id'])->toBe($tartousCity->id)
            ->and($settings['gemini_model'])->toBe('gemini-2.5-pro')
            ->and($settings['randomizer_tag_ids'])->toEqualCanonicalizing([$lunchTag->id, $dessertTag->id])
            ->and($settings)->not->toHaveKey('gemini_api_key');

        // Redirect generator emits ONLY public approved non-anonymous recipe authors (legacy 1 & 5, NOT 2, 7)
        $generator = app(WasfatnaRedirectGenerator::class);
        $snippet = $generator->renderUserRedirectsSnippet();

        expect($snippet)->toContain("redir /users/1 https://syrian.zone/recipes/authors/{$szUser1->id} 301")
            ->and($snippet)->toContain("redir /users/5 https://syrian.zone/recipes/authors/{$deletedOwner->id} 301")
            ->and($snippet)->not->toContain('/users/2 ')
            ->and($snippet)->not->toContain('/users/7 ');

        // Export command writes file cleanly
        $redirectsFile = $tmpDir.'/wasfatna-user-redirects.caddy';
        $this->artisan('recipes:export-redirects', ['--output' => $redirectsFile])
            ->assertSuccessful();
        expect(File::get($redirectsFile))->toBe($snippet);
    } finally {
        File::deleteDirectory($tmpDir);
    }
});

it('supports --anonymize-users for zero-PII local rehearsal without matching real accounts', function () {
    $tmpDir = sys_get_temp_dir().'/wasfatna_anon_'.uniqid();
    File::ensureDirectoryExists($tmpDir);
    $sqlitePath = $tmpDir.'/wasfatna.sqlite';
    buildSyntheticWasfatnaSqlite($sqlitePath);

    try {
        $realUser = User::factory()->create([
            'name' => 'Real SZ User',
            'email' => 'existing-sz@chef.test.invalid',
            'google_id' => 'g-synth-101',
        ]);

        $this->artisan('recipes:import-wasfatna', [
            '--sqlite-file' => $sqlitePath,
            '--anonymize-users' => true,
        ])->assertSuccessful();

        $realUser->refresh();
        expect(WasfatnaUserMap::where('user_id', $realUser->id)->exists())->toBeFalse()
            ->and(User::withTrashed()->where('email', 'wasfatna-user-1@rehearsal.test.invalid')->exists())->toBeTrue();

        $anonUser = User::withTrashed()->where('email', 'wasfatna-user-1@rehearsal.test.invalid')->firstOrFail();
        expect($anonUser->google_id)->toBeNull()
            ->and($anonUser->avatar_url)->toBeNull();
    } finally {
        File::deleteDirectory($tmpDir);
    }
});

it('resolves every legacy food.syrian.zone path in a single 301 hop', function () {
    $generator = app(WasfatnaRedirectGenerator::class);

    $cases = [
        ['/', null, 'https://syrian.zone/recipes'],
        ['/recipes', null, 'https://syrian.zone/recipes'],
        ['/recipes', 'city=damascus&tag=lunch', 'https://syrian.zone/recipes?city=damascus&tag=lunch'],
        ['/recipes/kubbeh.md', null, 'https://syrian.zone/recipes/kubbeh.md'],
        ['/recipes/kubbeh/variations', null, 'https://syrian.zone/recipes/kubbeh/variations'],
        ['/recipes/kubbeh', null, 'https://syrian.zone/recipes/kubbeh'],
        ['/cities', null, 'https://syrian.zone/recipes/cities'],
        ['/cities/damascus', null, 'https://syrian.zone/recipes/cities/damascus'],
        ['/lists', null, 'https://syrian.zone/recipes/lists'],
        ['/lists/42', null, 'https://syrian.zone/recipes/lists/42'],
        ['/meal-plans/browse', null, 'https://syrian.zone/recipes/meal-plans'],
        ['/meal-plans/shared/tok-123', null, 'https://syrian.zone/recipes/meal-plans/shared/tok-123'],
        ['/search', 'q=kibbeh', 'https://syrian.zone/recipes?q=kibbeh'],
        ['/randomizer', null, 'https://syrian.zone/recipes/randomizer'],
        ['/about', null, 'https://syrian.zone/recipes/about'],
        ['/privacy', null, 'https://syrian.zone/privacy'],
        ['/terms', null, 'https://syrian.zone/terms'],
        ['/sitemap.xml', null, 'https://syrian.zone/sitemap.xml'],
        ['/llms.txt', null, 'https://syrian.zone/llms.txt'],
        ['/llms-full.txt', null, 'https://syrian.zone/recipes/llms-full.txt'],
        ['/storage/recipes/kubbeh.png', null, 'https://pub-1d51b625c56e4fd085c58a79672e1b15.r2.dev/recipes/kubbeh.png'],
        ['/my/recipes', null, 'https://syrian.zone/dashboard?tab=contributions'],
        ['/my/reports/1', null, 'https://syrian.zone/dashboard?tab=contributions'],
        ['/my/lists', null, 'https://syrian.zone/dashboard?tab=saved'],
        ['/my/meal-plans/5', null, 'https://syrian.zone/dashboard?tab=saved'],
        ['/settings/profile', null, 'https://syrian.zone/dashboard?tab=account'],
        ['/login', null, 'https://syrian.zone/login'],
        ['/users/999', null, 'https://syrian.zone/recipes'],
    ];

    foreach ($cases as [$path, $query, $expectedLocation]) {
        expect($generator->resolveRedirect($path, $query))->toBe([
            'status' => 301,
            'location' => $expectedLocation,
        ]);
    }
});
