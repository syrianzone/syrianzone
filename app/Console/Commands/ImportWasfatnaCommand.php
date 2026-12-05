<?php

namespace App\Console\Commands;

use App\Models\MealPlan;
use App\Models\MealPlanEntry;
use App\Models\MealPlanPreset;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeIngredient;
use App\Models\RecipeIngredientItem;
use App\Models\RecipeList;
use App\Models\RecipeListItem;
use App\Models\RecipeReport;
use App\Models\RecipeRevision;
use App\Models\RecipeTag;
use App\Models\User;
use App\Models\WasfatnaUserMap;
use App\Services\Account\AccountDeletion;
use App\Services\AvatarService;
use App\Services\Recipes\RecipeImageService;
use App\Services\Recipes\RecipeMarkdownService;
use App\Services\Recipes\RecipeNormalizer;
use App\Services\Recipes\RecipeOfTheDay;
use App\Services\Recipes\RecipeSettingsService;
use Illuminate\Console\Command;
use Illuminate\Database\ConnectionInterface;
use Illuminate\Database\Schema\Builder as SchemaBuilder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/**
 * Idempotent importer for migrating Wasfatna (food.syrian.zone) data into
 * Syrian Zone's integrated recipes schema.
 *
 * Security invariants:
 * - Zero PII (emails, google_ids, API keys) is ever written to logs.
 * - Never auto-grants roles or permissions: every created user is `role = 'user'`, `permissions = null`.
 * - Never copies `gemini_api_key` into `site_settings`.
 */
class ImportWasfatnaCommand extends Command
{
    protected $signature = 'recipes:import-wasfatna
        {--connection= : Existing Laravel DB connection name for Wasfatna source}
        {--sqlite-file= : Path to SQLite file (for tests/rehearsal)}
        {--storage-path= : Path to Wasfatna storage/app/public directory}
        {--dry-run : Report planned actions without writing}
        {--skip-example-domains=1 : Skip zero-content @example.com accounts}
        {--anonymize-users : Replace emails/names and clear google_id for zero-PII rehearsal}
        {--show-moderators : Print former Wasfatna moderators/admins table to terminal}';

    protected $description = 'Idempotently import Wasfatna users, recipes, lists, meal plans, reports, and settings';

    /** @var array<string, string|null> */
    private const CITY_GOVERNORATE_MAP = [
        'daraa' => 'daraa',
        'damascus' => 'damascus',
        'aleppo' => 'aleppo',
        'homs' => 'homs',
        'hama' => 'hama',
        'latakia' => 'latakia',
        'tartous' => 'tartus',
        'deir-ez-zor' => 'deir-ez-zor',
        'raqqa' => 'raqqa',
        'idlib' => 'idlib',
        'hasakah' => 'hasakah',
        'suwayda' => 'sweida',
        'quneitra' => 'quneitra',
        'rif-dimashq' => 'rural-damascus',
        'palmyra' => 'homs',
        'manbij' => 'aleppo',
        'aafryny' => 'aleppo',
        'qamishli' => 'hasakah',
        'golan' => 'quneitra',
        'general' => null,
        'shamy' => null,
        'coastal' => null,
        'ghyr-sory' => null,
    ];

    /** @var array<string, string> */
    private const DIFFICULTY_ALIASES = [
        'سهلة كتير' => 'سهلة جداً',
        'سهل كتير' => 'سهلة جداً',
        'سهل جداً' => 'سهلة جداً',
        'سهل جدا' => 'سهلة جداً',
        'سهلة جدا' => 'سهلة جداً',
        'سهل' => 'سهلة',
        'متوسط' => 'متوسطة',
        'وسط' => 'متوسطة',
        'صعب' => 'صعبة',
        'صعبة كتير' => 'صعبة جداً',
        'صعب كتير' => 'صعبة جداً',
        'صعب جداً' => 'صعبة جداً',
        'صعب جدا' => 'صعبة جداً',
        'صعبة جدا' => 'صعبة جداً',
    ];

    /** @var array<string, array{source: int, imported: int, skipped: int}> */
    private array $summary = [];

    private int $usersSkippedDeletion = 0;

    public function handle(
        RecipeImageService $imageService,
        AvatarService $avatarService,
        RecipeSettingsService $settingsService,
    ): int {
        $connectionName = $this->resolveSourceConnection();
        if ($connectionName === null) {
            return self::FAILURE;
        }

        $src = DB::connection($connectionName);
        $srcSchema = Schema::connection($connectionName);

        $dryRun = (bool) $this->option('dry-run');
        $anonymize = (bool) $this->option('anonymize-users');
        $skipExample = filter_var($this->option('skip-example-domains'), FILTER_VALIDATE_BOOLEAN);
        $storagePath = is_string($this->option('storage-path')) && trim($this->option('storage-path')) !== ''
            ? rtrim(trim($this->option('storage-path')), '/')
            : null;

        if ((bool) $this->option('show-moderators')) {
            $this->renderModeratorsTable($src, $srcSchema);
        }

        $userMap = $this->importUsers($src, $srcSchema, $avatarService, $storagePath, $dryRun, $anonymize, $skipExample);
        $anonAuthorMap = $this->importAnonymousAuthors($src, $srcSchema, $dryRun);
        $cityMap = $this->importCities($src, $srcSchema, $imageService, $storagePath, $dryRun);
        $tagMap = $this->importTags($src, $srcSchema, $dryRun);
        $ingredientMap = $this->importIngredients($src, $srcSchema, $dryRun);
        $recipeMap = $this->importRecipes($src, $srcSchema, $userMap, $anonAuthorMap, $cityMap, $imageService, $storagePath, $dryRun);
        $this->importRecipeIngredients($src, $srcSchema, $recipeMap, $ingredientMap, $dryRun);
        $this->importRecipeTags($src, $srcSchema, $recipeMap, $tagMap, $dryRun);
        $this->importRecipeRevisions($src, $srcSchema, $recipeMap, $userMap, $dryRun);
        $listMap = $this->importLists($src, $srcSchema, $userMap, $imageService, $storagePath, $dryRun);
        $this->importListItems($src, $srcSchema, $listMap, $recipeMap, $dryRun);
        $presetMap = $this->importMealPlanPresets($src, $srcSchema, $dryRun);
        $mealPlanMap = $this->importMealPlans($src, $srcSchema, $userMap, $presetMap, $dryRun);
        $this->importMealPlanEntries($src, $srcSchema, $mealPlanMap, $recipeMap, $dryRun);
        $this->importReports($src, $srcSchema, $userMap, $recipeMap, $listMap, $dryRun);
        $this->importSettings($src, $srcSchema, $cityMap, $tagMap, $settingsService, $dryRun);

        if (! $dryRun) {
            RecipeMarkdownService::forgetCache();
            RecipeOfTheDay::forgetForDay();
        }

        $this->renderSummary($dryRun);

        return self::SUCCESS;
    }

    private function resolveSourceConnection(): ?string
    {
        $sqliteFile = $this->option('sqlite-file');
        if (is_string($sqliteFile) && trim($sqliteFile) !== '') {
            $path = trim($sqliteFile);
            if (! is_file($path)) {
                $this->error("SQLite source file not found: {$path}");

                return null;
            }

            $conn = 'wasfatna_import_sqlite';
            config([
                "database.connections.{$conn}" => [
                    'driver' => 'sqlite',
                    'database' => $path,
                    'prefix' => '',
                    'foreign_key_constraints' => false,
                ],
            ]);
            DB::purge($conn);

            return $conn;
        }

        $connection = $this->option('connection');
        if (is_string($connection) && trim($connection) !== '') {
            $conn = trim($connection);
            if (! is_array(config("database.connections.{$conn}"))) {
                $this->error("Configured database connection not found: {$conn}");

                return null;
            }

            return $conn;
        }

        $this->error('Provide either --connection=<name> or --sqlite-file=<path>.');

        return null;
    }

    private function renderModeratorsTable(ConnectionInterface $src, SchemaBuilder $srcSchema): void
    {
        if (! $srcSchema->hasTable('users')) {
            return;
        }

        $hasRole = $srcSchema->hasColumn('users', 'role');
        $hasIsAdmin = $srcSchema->hasColumn('users', 'is_admin');
        $hasDisplayName = $srcSchema->hasColumn('users', 'display_name');

        if (! $hasRole && ! $hasIsAdmin) {
            return;
        }

        $query = $src->table('users')->orderBy('id');
        if ($hasRole && $hasIsAdmin) {
            $query->where(function ($q): void {
                $q->whereIn('role', ['admin', 'moderator', 'superadmin'])
                    ->orWhere('is_admin', true);
            });
        } elseif ($hasRole) {
            $query->whereIn('role', ['admin', 'moderator', 'superadmin']);
        } else {
            $query->where('is_admin', true);
        }

        $rows = [];
        foreach ($query->get() as $user) {
            $label = $hasDisplayName && is_string($user->display_name ?? null) && trim($user->display_name) !== ''
                ? trim($user->display_name)
                : trim((string) ($user->name ?? ''));
            $sourceRole = $hasRole ? (string) ($user->role ?? ($hasIsAdmin && ! empty($user->is_admin) ? 'admin' : 'user')) : 'admin';

            $rows[] = [
                (int) $user->id,
                $label,
                $sourceRole,
                'user (no auto-permissions)',
            ];
        }

        $this->newLine();
        $this->info('Former Wasfatna moderators/admins (imported strictly as standard users):');
        $this->table(['Legacy ID', 'Name', 'Wasfatna Role', 'Syrian Zone Role'], $rows);
    }

    /**
     * @return array<int, int> legacy_user_id => new user_id
     */
    private function importUsers(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        AvatarService $avatarService,
        ?string $storagePath,
        bool $dryRun,
        bool $anonymize,
        bool $skipExample,
    ): array {
        $this->summary['users'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('users')) {
            return [];
        }

        $recipeCounts = $this->countByUser($src, $srcSchema, 'recipes');
        $listTable = $this->firstExistingTable($srcSchema, ['lists', 'recipe_lists']);
        $listCounts = $listTable !== null ? $this->countByUser($src, $srcSchema, $listTable) : [];
        $planCounts = $this->countByUser($src, $srcSchema, 'meal_plans');

        $userMap = [];
        $rows = $src->table('users')->orderBy('id')->get();
        $this->summary['users']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $email = mb_strtolower(trim((string) ($row->email ?? '')));
            $srcGoogleId = isset($row->google_id) && is_string($row->google_id) && trim($row->google_id) !== ''
                ? trim($row->google_id)
                : null;
            $ownsRecipes = ($recipeCounts[$legacyId] ?? 0) > 0;
            $hasAnyContent = $ownsRecipes
                || ($listCounts[$legacyId] ?? 0) > 0
                || ($planCounts[$legacyId] ?? 0) > 0;

            if ($skipExample && ! $hasAnyContent && str_ends_with($email, '@example.com')) {
                $this->summary['users']['skipped']++;

                continue;
            }

            $deletionRequested = ! empty($row->deletion_requested);
            if ($deletionRequested && ! $hasAnyContent) {
                $this->usersSkippedDeletion++;
                $this->summary['users']['skipped']++;

                continue;
            }

            $existingMap = WasfatnaUserMap::where('legacy_user_id', $legacyId)->first();
            if ($existingMap) {
                $mappedUser = User::withTrashed()->find($existingMap->user_id);
                if ($mappedUser) {
                    if (! $anonymize && $mappedUser->google_id === null && $srcGoogleId !== null) {
                        $googleTaken = User::withTrashed()
                            ->where('google_id', $srcGoogleId)
                            ->where('id', '!=', $mappedUser->id)
                            ->exists();

                        if (! $googleTaken && ! $dryRun) {
                            $mappedUser->google_id = $srcGoogleId;
                            $mappedUser->save();
                        }
                    }

                    $userMap[$legacyId] = (int) $mappedUser->id;
                    $this->summary['users']['imported']++;

                    continue;
                }
            }

            if ($anonymize) {
                $syntheticEmail = "wasfatna-user-{$legacyId}@rehearsal.test.invalid";
                $existingSynthetic = User::withTrashed()->where('email', $syntheticEmail)->first();

                if ($existingSynthetic) {
                    if (! $dryRun) {
                        WasfatnaUserMap::updateOrCreate(
                            ['legacy_user_id' => $legacyId],
                            ['user_id' => $existingSynthetic->id, 'matched_by' => 'anonymized'],
                        );
                    }
                    $userMap[$legacyId] = (int) $existingSynthetic->id;
                    $this->summary['users']['imported']++;

                    continue;
                }

                if ($dryRun) {
                    $userMap[$legacyId] = -$legacyId;
                    $this->summary['users']['imported']++;

                    continue;
                }

                $user = new User;
                $user->forceFill([
                    'name' => "مستخدم وصفاتنا {$legacyId}",
                    'email' => $syntheticEmail,
                    'email_verified_at' => $row->email_verified_at ?? now(),
                    'google_id' => null,
                    'avatar_url' => null,
                    'password' => Hash::make(Str::random(40)),
                    'role' => 'user',
                    'permissions' => null,
                ]);
                if ($deletionRequested) {
                    $user->deleted_by = AccountDeletion::BY_SELF;
                    $user->deleted_at = $row->deletion_requested_at ?? now();
                }
                $user->save();

                WasfatnaUserMap::updateOrCreate(
                    ['legacy_user_id' => $legacyId],
                    ['user_id' => $user->id, 'matched_by' => 'anonymized'],
                );

                $userMap[$legacyId] = (int) $user->id;
                $this->summary['users']['imported']++;

                continue;
            }

            $matched = null;
            $matchedBy = null;

            if ($srcGoogleId !== null) {
                $matched = User::withTrashed()->where('google_id', $srcGoogleId)->first();
                if ($matched) {
                    $matchedBy = 'google_id';
                }
            }

            if (! $matched && $email !== '' && ($srcGoogleId !== null || ! empty($row->email_verified_at))) {
                $matched = User::withTrashed()->whereRaw('LOWER(email) = ?', [$email])->first();
                if ($matched) {
                    $matchedBy = 'email';
                }
            }

            if ($matched) {
                if ($srcGoogleId !== null && $matched->google_id !== null && $matched->google_id !== $srcGoogleId) {
                    $this->summary['users']['skipped']++;

                    continue;
                }

                if ($matched->google_id === null && $srcGoogleId !== null) {
                    $googleTaken = User::withTrashed()
                        ->where('google_id', $srcGoogleId)
                        ->where('id', '!=', $matched->id)
                        ->exists();

                    if ($googleTaken) {
                        $this->summary['users']['skipped']++;

                        continue;
                    }

                    if (! $dryRun) {
                        $matched->google_id = $srcGoogleId;
                        $matched->save();
                    }
                }

                if (! $dryRun) {
                    WasfatnaUserMap::updateOrCreate(
                        ['legacy_user_id' => $legacyId],
                        ['user_id' => $matched->id, 'matched_by' => (string) $matchedBy],
                    );
                }

                $userMap[$legacyId] = (int) $matched->id;
                $this->summary['users']['imported']++;

                continue;
            }

            // Refuse creating a duplicate email when an unverified non-Google
            // source account collides with an existing Syrian Zone user.
            if ($email !== '' && User::withTrashed()->whereRaw('LOWER(email) = ?', [$email])->exists()) {
                $this->summary['users']['skipped']++;

                continue;
            }

            if ($dryRun) {
                $userMap[$legacyId] = -$legacyId;
                $this->summary['users']['imported']++;

                continue;
            }

            $displayName = isset($row->display_name) && is_string($row->display_name) && trim($row->display_name) !== ''
                ? trim($row->display_name)
                : null;
            $rawName = isset($row->name) && is_string($row->name) && trim($row->name) !== ''
                ? trim($row->name)
                : null;

            $srcAvatar = $row->avatar_url ?? ($row->avatar ?? null);
            $remoteAvatar = is_string($srcAvatar) && (str_starts_with(trim($srcAvatar), 'https://') || str_starts_with(trim($srcAvatar), 'http://'))
                ? trim($srcAvatar)
                : null;

            $user = new User;
            $user->forceFill([
                'name' => $displayName ?? $rawName ?? "مستخدم {$legacyId}",
                'email' => $email !== '' ? $email : "wasfatna-user-{$legacyId}@missing.test.invalid",
                'email_verified_at' => $row->email_verified_at ?? now(),
                'google_id' => $srcGoogleId,
                'avatar_url' => $remoteAvatar,
                'password' => Hash::make(Str::random(40)),
                'role' => 'user',
                'permissions' => null,
            ]);

            if ($deletionRequested) {
                $user->deleted_by = AccountDeletion::BY_SELF;
                $user->deleted_at = $row->deletion_requested_at ?? now();
            }

            $user->save();

            if ($remoteAvatar === null && is_string($srcAvatar) && trim($srcAvatar) !== '' && $storagePath !== null) {
                $this->migrateLocalAvatar($user, trim($srcAvatar), $storagePath, $avatarService);
            }

            WasfatnaUserMap::updateOrCreate(
                ['legacy_user_id' => $legacyId],
                ['user_id' => $user->id, 'matched_by' => 'created'],
            );

            $userMap[$legacyId] = (int) $user->id;
            $this->summary['users']['imported']++;
        }

        return $userMap;
    }

    /**
     * @return array<int, int>
     */
    private function importAnonymousAuthors(ConnectionInterface $src, SchemaBuilder $srcSchema, bool $dryRun): array
    {
        $this->summary['anonymous_authors'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('anonymous_authors')) {
            return [];
        }

        $map = [];
        $rows = $src->table('anonymous_authors')->orderBy('id')->get();
        $this->summary['anonymous_authors']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $name = trim((string) ($row->name ?? ''));
            if ($name === '') {
                $this->summary['anonymous_authors']['skipped']++;

                continue;
            }

            $existing = RecipeAnonymousAuthor::where('legacy_id', $legacyId)->first()
                ?? RecipeAnonymousAuthor::where('name', $name)->first();

            if ($dryRun) {
                $map[$legacyId] = $existing ? (int) $existing->id : -$legacyId;
                $this->summary['anonymous_authors']['imported']++;

                continue;
            }

            if ($existing) {
                $existing->update([
                    'name' => $name,
                    'bio' => $row->bio ?? $existing->bio,
                    'legacy_id' => $existing->legacy_id ?? $legacyId,
                ]);
                $map[$legacyId] = (int) $existing->id;
            } else {
                $created = RecipeAnonymousAuthor::create([
                    'name' => $name,
                    'bio' => $row->bio ?? null,
                    'legacy_id' => $legacyId,
                ]);
                $map[$legacyId] = (int) $created->id;
            }

            $this->summary['anonymous_authors']['imported']++;
        }

        return $map;
    }

    /**
     * @return array<int, int>
     */
    private function importCities(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        RecipeImageService $imageService,
        ?string $storagePath,
        bool $dryRun,
    ): array {
        $this->summary['cities'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('cities')) {
            return [];
        }

        $map = [];
        $rows = $src->table('cities')->orderBy('id')->get();
        $this->summary['cities']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $name = trim((string) ($row->name ?? ''));
            $slug = trim((string) ($row->slug ?? ''));
            if ($name === '' || $slug === '') {
                $this->summary['cities']['skipped']++;

                continue;
            }

            $governorateId = array_key_exists($slug, self::CITY_GOVERNORATE_MAP)
                ? self::CITY_GOVERNORATE_MAP[$slug]
                : null;

            $existing = RecipeCity::where('legacy_id', $legacyId)->first()
                ?? RecipeCity::where('slug', $slug)->first()
                ?? RecipeCity::where('name', $name)->first();

            if ($dryRun) {
                $map[$legacyId] = $existing ? (int) $existing->id : -$legacyId;
                $this->summary['cities']['imported']++;

                continue;
            }

            $imagePath = $existing?->image_path;
            $srcImage = isset($row->image_path) && is_string($row->image_path) ? trim($row->image_path) : '';
            if ($srcImage !== '' && $storagePath !== null) {
                $stored = $this->tryMigrateLegacyImage($srcImage, $storagePath, $imageService);
                if ($stored !== null) {
                    $imagePath = $stored['image_path'];
                }
            }

            if ($existing) {
                $existing->update([
                    'name' => $name,
                    'slug' => $slug,
                    'governorate_id' => $governorateId,
                    'description' => $row->description ?? $existing->description,
                    'image_path' => $imagePath,
                    'legacy_id' => $existing->legacy_id ?? $legacyId,
                ]);
                $map[$legacyId] = (int) $existing->id;
            } else {
                $created = RecipeCity::create([
                    'name' => $name,
                    'slug' => $slug,
                    'governorate_id' => $governorateId,
                    'description' => $row->description ?? null,
                    'image_path' => $imagePath,
                    'legacy_id' => $legacyId,
                ]);
                $map[$legacyId] = (int) $created->id;
            }

            $this->summary['cities']['imported']++;
        }

        return $map;
    }

    /**
     * @return array<int, int>
     */
    private function importTags(ConnectionInterface $src, SchemaBuilder $srcSchema, bool $dryRun): array
    {
        $this->summary['tags'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('tags')) {
            return [];
        }

        $map = [];
        $rows = $src->table('tags')->orderBy('id')->get();
        $this->summary['tags']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $name = trim((string) ($row->name ?? ''));
            $slug = trim((string) ($row->slug ?? ''));
            if ($name === '' || $slug === '') {
                $this->summary['tags']['skipped']++;

                continue;
            }

            $existing = RecipeTag::where('legacy_id', $legacyId)->first()
                ?? RecipeTag::where('slug', $slug)->first()
                ?? RecipeTag::where('name', $name)->first();

            if ($dryRun) {
                $map[$legacyId] = $existing ? (int) $existing->id : -$legacyId;
                $this->summary['tags']['imported']++;

                continue;
            }

            if ($existing) {
                $existing->update([
                    'name' => $name,
                    'slug' => $slug,
                    'legacy_id' => $existing->legacy_id ?? $legacyId,
                ]);
                $map[$legacyId] = (int) $existing->id;
            } else {
                $created = RecipeTag::create([
                    'name' => $name,
                    'slug' => $slug,
                    'legacy_id' => $legacyId,
                ]);
                $map[$legacyId] = (int) $created->id;
            }

            $this->summary['tags']['imported']++;
        }

        return $map;
    }

    /**
     * @return array<int, int>
     */
    private function importIngredients(ConnectionInterface $src, SchemaBuilder $srcSchema, bool $dryRun): array
    {
        $this->summary['ingredients'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('ingredients')) {
            return [];
        }

        $map = [];
        $rows = $src->table('ingredients')->orderBy('id')->get();
        $this->summary['ingredients']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $name = trim((string) ($row->name ?? ''));
            if ($name === '') {
                $this->summary['ingredients']['skipped']++;

                continue;
            }

            $normalized = RecipeIngredient::normalize($name);

            $existing = RecipeIngredient::where('legacy_id', $legacyId)->first()
                ?? RecipeIngredient::where('normalized_name', $normalized)->first()
                ?? RecipeIngredient::where('name', $name)->first();

            if ($dryRun) {
                $map[$legacyId] = $existing ? (int) $existing->id : -$legacyId;
                $this->summary['ingredients']['imported']++;

                continue;
            }

            if ($existing) {
                if ($existing->legacy_id === null) {
                    $existing->legacy_id = $legacyId;
                    $existing->save();
                }
                $map[$legacyId] = (int) $existing->id;
            } else {
                $created = RecipeIngredient::create([
                    'name' => $name,
                    'normalized_name' => $normalized,
                    'legacy_id' => $legacyId,
                ]);
                $map[$legacyId] = (int) $created->id;
            }

            $this->summary['ingredients']['imported']++;
        }

        return $map;
    }

    /**
     * @param  array<int, int>  $userMap
     * @param  array<int, int>  $anonAuthorMap
     * @param  array<int, int>  $cityMap
     * @return array<int, int>
     */
    private function importRecipes(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $userMap,
        array $anonAuthorMap,
        array $cityMap,
        RecipeImageService $imageService,
        ?string $storagePath,
        bool $dryRun,
    ): array {
        $this->summary['recipes'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('recipes')) {
            return [];
        }

        $map = [];
        $rows = $src->table('recipes')->orderBy('id')->get();
        $this->summary['recipes']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $name = trim((string) ($row->name ?? ''));
            $slug = trim((string) ($row->slug ?? ''));
            if ($name === '' || $slug === '') {
                $this->summary['recipes']['skipped']++;

                continue;
            }

            $existing = Recipe::where('legacy_id', $legacyId)->first();

            if ($existing === null && Recipe::where('slug', $slug)->exists()) {
                $this->warn("Skipped legacy recipe #{$legacyId}: slug '{$slug}' already belongs to an unrelated recipe.");
                $this->summary['recipes']['skipped']++;

                continue;
            }

            if ($dryRun) {
                $map[$legacyId] = $existing ? (int) $existing->id : -$legacyId;
                $this->summary['recipes']['imported']++;

                continue;
            }

            $imagePath = $existing?->image_path;
            $imageThumbPath = $existing?->image_thumb_path;
            $legacyImagePath = isset($row->image_path) && is_string($row->image_path) && trim($row->image_path) !== ''
                ? ltrim(str_replace('\\', '/', trim($row->image_path)), '/')
                : null;

            if ($legacyImagePath !== null && $storagePath !== null) {
                $stored = $this->tryMigrateLegacyImage($legacyImagePath, $storagePath, $imageService);
                if ($stored !== null) {
                    $imagePath = $stored['image_path'];
                    $imageThumbPath = $stored['image_thumb_path'];
                }
            }

            $servings = isset($row->servings) && is_scalar($row->servings)
                ? trim(RecipeNormalizer::westernDigits((string) $row->servings))
                : null;
            if ($servings === '') {
                $servings = null;
            }

            $description = isset($row->description) && is_string($row->description)
                ? trim($row->description)
                : null;
            if ($description === '') {
                $description = null;
            } elseif ($description !== null) {
                $description = mb_substr($description, 0, 280);
            }

            $attributes = [
                'name' => $name,
                'description' => $description,
                'slug' => $slug,
                'image_path' => $imagePath,
                'image_thumb_path' => $imageThumbPath,
                'legacy_image_path' => $legacyImagePath,
                'time_needed' => RecipeNormalizer::timeNeeded($this->decodeJson($row->time_needed ?? null)),
                'servings' => $servings,
                'recipe_city_id' => isset($row->city_id) && $row->city_id !== null ? ($cityMap[(int) $row->city_id] ?? null) : null,
                'user_id' => isset($row->user_id) && $row->user_id !== null ? ($userMap[(int) $row->user_id] ?? null) : null,
                'anonymous_author_id' => isset($row->anonymous_author_id) && $row->anonymous_author_id !== null
                    ? ($anonAuthorMap[(int) $row->anonymous_author_id] ?? null)
                    : null,
                'is_anonymous' => (bool) ($row->is_anonymous ?? false),
                'steps' => RecipeNormalizer::steps($this->decodeJson($row->steps ?? null)),
                'difficulty' => $this->normalizeDifficulty($row->difficulty ?? null),
                'status' => in_array((string) ($row->status ?? ''), Recipe::STATUSES, true)
                    ? (string) $row->status
                    : Recipe::STATUS_DRAFT,
                'rejection_reason' => $row->rejection_reason ?? null,
                'approved_by' => isset($row->approved_by) && $row->approved_by !== null
                    ? ($userMap[(int) $row->approved_by] ?? null)
                    : null,
                'approved_at' => $row->approved_at ?? null,
                'needs_reapproval' => (bool) ($row->needs_reapproval ?? false),
                'legacy_id' => $legacyId,
            ];

            if ($existing) {
                $existing->update($attributes);
                $recipe = $existing;
            } else {
                $recipe = new Recipe($attributes);
                if (! empty($row->created_at)) {
                    $recipe->created_at = $row->created_at;
                }
                if (! empty($row->updated_at)) {
                    $recipe->updated_at = $row->updated_at;
                }
                $recipe->save();
            }

            $map[$legacyId] = (int) $recipe->id;
            $this->summary['recipes']['imported']++;
        }

        return $map;
    }

    /**
     * @param  array<int, int>  $recipeMap
     * @param  array<int, int>  $ingredientMap
     */
    private function importRecipeIngredients(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $recipeMap,
        array $ingredientMap,
        bool $dryRun,
    ): void {
        $table = $this->firstExistingTable($srcSchema, ['recipe_ingredients', 'recipe_ingredient_items']);
        $this->summary['recipe_ingredients'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if ($table === null) {
            return;
        }

        $rows = $src->table($table)->orderBy('recipe_id')->orderBy('sort_order')->get();
        $this->summary['recipe_ingredients']['source'] = $rows->count();

        $grouped = [];
        foreach ($rows as $row) {
            $newRecipeId = $recipeMap[(int) $row->recipe_id] ?? null;
            $newIngredientId = $ingredientMap[(int) $row->ingredient_id] ?? null;

            if ($newRecipeId === null || $newIngredientId === null) {
                $this->summary['recipe_ingredients']['skipped']++;

                continue;
            }

            $grouped[$newRecipeId][] = [
                'ingredient_id' => $newIngredientId,
                'amount' => isset($row->amount) && is_scalar($row->amount) && trim((string) $row->amount) !== ''
                    ? RecipeNormalizer::westernDigits(trim((string) $row->amount))
                    : null,
                'unit' => isset($row->unit) && is_scalar($row->unit) && trim((string) $row->unit) !== ''
                    ? trim((string) $row->unit)
                    : null,
                'ingredient_descriptor' => isset($row->ingredient_descriptor) && is_scalar($row->ingredient_descriptor) && trim((string) $row->ingredient_descriptor) !== ''
                    ? trim((string) $row->ingredient_descriptor)
                    : (isset($row->descriptor) && is_scalar($row->descriptor) && trim((string) $row->descriptor) !== ''
                        ? trim((string) $row->descriptor)
                        : null),
                'group' => isset($row->group) && is_scalar($row->group) && trim((string) $row->group) !== ''
                    ? trim((string) $row->group)
                    : null,
                'sort_order' => (int) ($row->sort_order ?? 0),
            ];
        }

        foreach ($grouped as $newRecipeId => $items) {
            if (! $dryRun) {
                RecipeIngredientItem::where('recipe_id', $newRecipeId)->delete();
                foreach ($items as $item) {
                    RecipeIngredientItem::create(array_merge($item, ['recipe_id' => $newRecipeId]));
                }
            }
            $this->summary['recipe_ingredients']['imported'] += count($items);
        }
    }

    /**
     * @param  array<int, int>  $recipeMap
     * @param  array<int, int>  $tagMap
     */
    private function importRecipeTags(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $recipeMap,
        array $tagMap,
        bool $dryRun,
    ): void {
        $table = $this->firstExistingTable($srcSchema, ['recipe_tags', 'recipe_tag_assignments']);
        $this->summary['recipe_tags'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if ($table === null) {
            return;
        }

        $tagCol = $srcSchema->hasColumn($table, 'tag_id') ? 'tag_id' : 'recipe_tag_id';
        $rows = $src->table($table)->get();
        $this->summary['recipe_tags']['source'] = $rows->count();

        $byRecipe = [];
        foreach ($rows as $row) {
            $newRecipeId = $recipeMap[(int) $row->recipe_id] ?? null;
            $newTagId = $tagMap[(int) ($row->{$tagCol} ?? 0)] ?? null;
            if ($newRecipeId === null || $newTagId === null) {
                $this->summary['recipe_tags']['skipped']++;

                continue;
            }
            $byRecipe[$newRecipeId][$newTagId] = true;
        }

        foreach ($byRecipe as $newRecipeId => $tagIdsMap) {
            $tagIds = array_keys($tagIdsMap);
            if (! $dryRun) {
                $recipe = Recipe::find($newRecipeId);
                if ($recipe) {
                    $recipe->tags()->sync($tagIds);
                }
            }
            $this->summary['recipe_tags']['imported'] += count($tagIds);
        }
    }

    /**
     * @param  array<int, int>  $recipeMap
     * @param  array<int, int>  $userMap
     */
    private function importRecipeRevisions(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $recipeMap,
        array $userMap,
        bool $dryRun,
    ): void {
        $this->summary['recipe_revisions'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('recipe_revisions')) {
            return;
        }

        $rows = $src->table('recipe_revisions')->orderBy('id')->get();
        $this->summary['recipe_revisions']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $newRecipeId = $recipeMap[(int) $row->recipe_id] ?? null;
            if ($newRecipeId === null) {
                $this->summary['recipe_revisions']['skipped']++;

                continue;
            }

            if (! $dryRun) {
                $content = $this->decodeJson($row->content ?? null);
                RecipeRevision::updateOrCreate(
                    ['legacy_id' => $legacyId],
                    [
                        'recipe_id' => $newRecipeId,
                        'user_id' => isset($row->user_id) && $row->user_id !== null ? ($userMap[(int) $row->user_id] ?? null) : null,
                        'content' => is_array($content) ? $content : [],
                        'change_summary' => $row->change_summary ?? null,
                    ],
                );
            }

            $this->summary['recipe_revisions']['imported']++;
        }
    }

    /**
     * @param  array<int, int>  $userMap
     * @return array<int, int>
     */
    private function importLists(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $userMap,
        RecipeImageService $imageService,
        ?string $storagePath,
        bool $dryRun,
    ): array {
        $table = $this->firstExistingTable($srcSchema, ['lists', 'recipe_lists']);
        $this->summary['lists'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if ($table === null) {
            return [];
        }

        $map = [];
        $rows = $src->table($table)->orderBy('id')->get();
        $this->summary['lists']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $newUserId = isset($row->user_id) ? ($userMap[(int) $row->user_id] ?? null) : null;
            if ($newUserId === null) {
                $this->summary['lists']['skipped']++;

                continue;
            }

            $isDefault = (bool) ($row->is_default ?? false);
            $existing = $dryRun
                ? null
                : (RecipeList::where('legacy_id', $legacyId)->first()
                    ?? ($isDefault
                        ? RecipeList::where('user_id', $newUserId)->where('is_default', true)->first()
                        : null));

            if ($dryRun) {
                $map[$legacyId] = -$legacyId;
                $this->summary['lists']['imported']++;

                continue;
            }

            $coverImage = $existing?->cover_image;
            $srcCover = isset($row->cover_image) && is_string($row->cover_image) ? trim($row->cover_image) : '';
            if ($srcCover !== '') {
                if (str_starts_with($srcCover, 'https://') || str_starts_with($srcCover, 'http://')) {
                    $coverImage = $srcCover;
                } elseif ($storagePath !== null) {
                    $stored = $this->tryMigrateLegacyImage($srcCover, $storagePath, $imageService);
                    if ($stored !== null) {
                        $coverImage = $stored['image_path'];
                    }
                }
            }

            $attributes = [
                'user_id' => $newUserId,
                'name' => trim((string) ($row->name ?? 'قائمتي')),
                'slug' => $row->slug ?? null,
                'description' => $row->description ?? null,
                'cover_image' => $coverImage,
                'is_default' => $isDefault,
                'is_public' => (bool) ($row->is_public ?? false),
                'status' => in_array((string) ($row->status ?? ''), RecipeList::STATUSES, true)
                    ? (string) $row->status
                    : RecipeList::STATUS_DRAFT,
                'legacy_id' => $legacyId,
            ];

            if ($existing) {
                $existing->update($attributes);
                $list = $existing;
            } else {
                $list = RecipeList::create($attributes);
            }

            $map[$legacyId] = (int) $list->id;
            $this->summary['lists']['imported']++;
        }

        return $map;
    }

    /**
     * @param  array<int, int>  $listMap
     * @param  array<int, int>  $recipeMap
     */
    private function importListItems(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $listMap,
        array $recipeMap,
        bool $dryRun,
    ): void {
        $table = $this->firstExistingTable($srcSchema, ['list_items', 'recipe_list_items']);
        $this->summary['list_items'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if ($table === null) {
            return;
        }

        $listCol = $srcSchema->hasColumn($table, 'list_id') ? 'list_id' : 'recipe_list_id';
        $rows = $src->table($table)->orderBy('id')->get();
        $this->summary['list_items']['source'] = $rows->count();

        foreach ($rows as $row) {
            $newListId = $listMap[(int) ($row->{$listCol} ?? 0)] ?? null;
            $newRecipeId = $recipeMap[(int) $row->recipe_id] ?? null;

            if ($newListId === null || $newRecipeId === null) {
                $this->summary['list_items']['skipped']++;

                continue;
            }

            if (! $dryRun) {
                RecipeListItem::updateOrCreate(
                    [
                        'recipe_list_id' => $newListId,
                        'recipe_id' => $newRecipeId,
                    ],
                    [
                        'sort_order' => (int) ($row->sort_order ?? 0),
                    ],
                );
            }

            $this->summary['list_items']['imported']++;
        }
    }

    /**
     * @return array<int, int>
     */
    private function importMealPlanPresets(ConnectionInterface $src, SchemaBuilder $srcSchema, bool $dryRun): array
    {
        $this->summary['meal_plan_presets'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('meal_plan_presets')) {
            return [];
        }

        $map = [];
        $rows = $src->table('meal_plan_presets')->orderBy('id')->get();
        $this->summary['meal_plan_presets']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $slug = trim((string) ($row->slug ?? ''));
            $name = trim((string) ($row->name ?? ''));
            if ($name === '' || $slug === '') {
                $this->summary['meal_plan_presets']['skipped']++;

                continue;
            }

            $existing = MealPlanPreset::where('legacy_id', $legacyId)->first()
                ?? MealPlanPreset::where('slug', $slug)->first();

            if ($dryRun) {
                $map[$legacyId] = $existing ? (int) $existing->id : -$legacyId;
                $this->summary['meal_plan_presets']['imported']++;

                continue;
            }

            $attributes = [
                'name' => $name,
                'slug' => $slug,
                'description' => $row->description ?? null,
                'start_date' => $row->start_date,
                'end_date' => $row->end_date,
                'type' => in_array((string) ($row->type ?? ''), MealPlanPreset::TYPES, true)
                    ? (string) $row->type
                    : MealPlanPreset::TYPE_RAMADAN,
                'is_active' => (bool) ($row->is_active ?? true),
                'legacy_id' => $legacyId,
            ];

            if ($existing) {
                $existing->update($attributes);
                $preset = $existing;
            } else {
                $preset = MealPlanPreset::create($attributes);
            }

            $map[$legacyId] = (int) $preset->id;
            $this->summary['meal_plan_presets']['imported']++;
        }

        return $map;
    }

    /**
     * @param  array<int, int>  $userMap
     * @param  array<int, int>  $presetMap
     * @return array<int, int>
     */
    private function importMealPlans(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $userMap,
        array $presetMap,
        bool $dryRun,
    ): array {
        $this->summary['meal_plans'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('meal_plans')) {
            return [];
        }

        $map = [];
        $rows = $src->table('meal_plans')->orderBy('id')->get();
        $this->summary['meal_plans']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $newUserId = isset($row->user_id) ? ($userMap[(int) $row->user_id] ?? null) : null;
            $slug = trim((string) ($row->slug ?? ''));
            $name = trim((string) ($row->name ?? ''));
            if ($newUserId === null || $name === '' || $slug === '') {
                $this->summary['meal_plans']['skipped']++;

                continue;
            }

            $existing = MealPlan::where('legacy_id', $legacyId)->first();
            $shareToken = isset($row->share_token) && is_string($row->share_token) && trim($row->share_token) !== ''
                ? trim($row->share_token)
                : null;

            if ($existing === null && (
                MealPlan::where('slug', $slug)->exists()
                || ($shareToken !== null && MealPlan::where('share_token', $shareToken)->exists())
            )) {
                $this->warn("Skipped legacy meal plan #{$legacyId}: slug '{$slug}' or share token already belongs to an unrelated meal plan.");
                $this->summary['meal_plans']['skipped']++;

                continue;
            }

            if ($dryRun) {
                $map[$legacyId] = $existing ? (int) $existing->id : -$legacyId;
                $this->summary['meal_plans']['imported']++;

                continue;
            }

            $attributes = [
                'user_id' => $newUserId,
                'name' => $name,
                'slug' => $slug,
                'description' => $row->description ?? null,
                'start_date' => $row->start_date,
                'end_date' => $row->end_date,
                'preset_id' => isset($row->preset_id) && $row->preset_id !== null
                    ? ($presetMap[(int) $row->preset_id] ?? null)
                    : null,
                'is_public' => (bool) ($row->is_public ?? false),
                'share_token' => $shareToken,
                'legacy_id' => $legacyId,
            ];

            if ($existing) {
                $existing->update($attributes);
                $plan = $existing;
            } else {
                $plan = MealPlan::create($attributes);
            }

            $map[$legacyId] = (int) $plan->id;
            $this->summary['meal_plans']['imported']++;
        }

        return $map;
    }

    /**
     * @param  array<int, int>  $mealPlanMap
     * @param  array<int, int>  $recipeMap
     */
    private function importMealPlanEntries(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $mealPlanMap,
        array $recipeMap,
        bool $dryRun,
    ): void {
        $this->summary['meal_plan_entries'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('meal_plan_entries')) {
            return;
        }

        $rows = $src->table('meal_plan_entries')->orderBy('id')->get();
        $this->summary['meal_plan_entries']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $newMealPlanId = $mealPlanMap[(int) $row->meal_plan_id] ?? null;
            if ($newMealPlanId === null) {
                $this->summary['meal_plan_entries']['skipped']++;

                continue;
            }

            $newRecipeId = isset($row->recipe_id) && $row->recipe_id !== null
                ? ($recipeMap[(int) $row->recipe_id] ?? null)
                : null;

            if (! $dryRun) {
                MealPlanEntry::updateOrCreate(
                    ['legacy_id' => $legacyId],
                    [
                        'meal_plan_id' => $newMealPlanId,
                        'date' => $row->date,
                        'recipe_id' => $newRecipeId,
                        'custom_title' => $row->custom_title ?? null,
                        'notes' => $row->notes ?? null,
                        'meal_type' => in_array((string) ($row->meal_type ?? ''), MealPlanEntry::MEAL_TYPES, true)
                            ? (string) $row->meal_type
                            : MealPlanEntry::MEAL_MAIN,
                        'is_done' => (bool) ($row->is_done ?? false),
                        'sort_order' => (int) ($row->sort_order ?? 0),
                    ],
                );
            }

            $this->summary['meal_plan_entries']['imported']++;
        }
    }

    /**
     * @param  array<int, int>  $userMap
     * @param  array<int, int>  $recipeMap
     * @param  array<int, int>  $listMap
     */
    private function importReports(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $userMap,
        array $recipeMap,
        array $listMap,
        bool $dryRun,
    ): void {
        $table = $this->firstExistingTable($srcSchema, ['reports', 'recipe_reports']);
        $this->summary['reports'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if ($table === null) {
            return;
        }

        $rows = $src->table($table)->orderBy('id')->get();
        $this->summary['reports']['source'] = $rows->count();

        foreach ($rows as $row) {
            $legacyId = (int) $row->id;
            $newUserId = isset($row->user_id) ? ($userMap[(int) $row->user_id] ?? null) : null;
            if ($newUserId === null) {
                $this->summary['reports']['skipped']++;

                continue;
            }

            $rawType = (string) ($row->reportable_type ?? '');
            $legacyTargetId = (int) ($row->reportable_id ?? 0);

            $normalizedType = match ($rawType) {
                'App\\Models\\Recipe', 'recipe' => RecipeReport::TARGET_RECIPE,
                'App\\Models\\RecipeList', 'App\\Models\\List', 'recipe_list' => RecipeReport::TARGET_LIST,
                default => null,
            };

            $newTargetId = match ($normalizedType) {
                RecipeReport::TARGET_RECIPE => $recipeMap[$legacyTargetId] ?? null,
                RecipeReport::TARGET_LIST => $listMap[$legacyTargetId] ?? null,
                default => null,
            };

            if ($normalizedType === null || $newTargetId === null) {
                $this->summary['reports']['skipped']++;

                continue;
            }

            if (! $dryRun) {
                RecipeReport::updateOrCreate(
                    ['legacy_id' => $legacyId],
                    [
                        'user_id' => $newUserId,
                        'reportable_type' => $normalizedType,
                        'reportable_id' => $newTargetId,
                        'type' => in_array((string) ($row->type ?? ''), RecipeReport::TYPES, true)
                            ? (string) $row->type
                            : RecipeReport::TYPE_CONTENT_ISSUE,
                        'message' => (string) ($row->message ?? ''),
                        'status' => in_array((string) ($row->status ?? ''), RecipeReport::STATUSES, true)
                            ? (string) $row->status
                            : RecipeReport::STATUS_PENDING,
                        'admin_note' => $row->admin_note ?? null,
                        'admin_reply' => $row->admin_reply ?? null,
                    ],
                );
            }

            $this->summary['reports']['imported']++;
        }
    }

    /**
     * @param  array<int, int>  $cityMap
     * @param  array<int, int>  $tagMap
     */
    private function importSettings(
        ConnectionInterface $src,
        SchemaBuilder $srcSchema,
        array $cityMap,
        array $tagMap,
        RecipeSettingsService $settingsService,
        bool $dryRun,
    ): void {
        $this->summary['settings'] = ['source' => 0, 'imported' => 0, 'skipped' => 0];
        if (! $srcSchema->hasTable('settings')) {
            return;
        }

        $rows = $src->table('settings')->get();
        $this->summary['settings']['source'] = $rows->count();

        $changes = [];
        foreach ($rows as $row) {
            $key = trim((string) ($row->key ?? ''));
            $rawValue = $row->value ?? null;

            // Never persist secret credentials in the database.
            if ($key === 'gemini_api_key') {
                $this->summary['settings']['skipped']++;

                continue;
            }

            if ($key === 'default_city_id') {
                $decoded = $this->decodeScalarOrJson($rawValue);
                $changes['default_city_id'] = is_numeric($decoded) ? ($cityMap[(int) $decoded] ?? null) : null;
                $this->summary['settings']['imported']++;

                continue;
            }

            if ($key === 'gemini_model') {
                $decoded = $this->decodeScalarOrJson($rawValue);
                if (is_string($decoded) && trim($decoded) !== '') {
                    $changes['gemini_model'] = trim($decoded);
                    $this->summary['settings']['imported']++;
                } else {
                    $this->summary['settings']['skipped']++;
                }

                continue;
            }

            if ($key === 'randomizer_tags' || $key === 'randomizer_tag_ids') {
                $decoded = $this->decodeJson($rawValue);
                if (! is_array($decoded) && is_string($rawValue) && trim($rawValue) !== '') {
                    $decoded = array_map('trim', explode(',', $rawValue));
                }

                $mappedTags = [];
                if (is_array($decoded)) {
                    foreach ($decoded as $oldTagId) {
                        if (is_numeric($oldTagId) && isset($tagMap[(int) $oldTagId])) {
                            $mappedTags[] = $tagMap[(int) $oldTagId];
                        }
                    }
                }

                $changes['randomizer_tag_ids'] = array_values(array_unique($mappedTags));
                $this->summary['settings']['imported']++;

                continue;
            }

            $this->summary['settings']['skipped']++;
        }

        if (! $dryRun && $changes !== []) {
            $settingsService->update($changes);
        }
    }

    /**
     * @return array<int, int>
     */
    private function countByUser(ConnectionInterface $src, SchemaBuilder $srcSchema, string $table): array
    {
        if (! $srcSchema->hasTable($table) || ! $srcSchema->hasColumn($table, 'user_id')) {
            return [];
        }

        $counts = [];
        $rows = $src->table($table)
            ->selectRaw('user_id, COUNT(*) as cnt')
            ->whereNotNull('user_id')
            ->groupBy('user_id')
            ->get();

        foreach ($rows as $row) {
            $counts[(int) $row->user_id] = (int) $row->cnt;
        }

        return $counts;
    }

    /**
     * @param  list<string>  $candidates
     */
    private function firstExistingTable(SchemaBuilder $srcSchema, array $candidates): ?string
    {
        foreach ($candidates as $table) {
            if ($srcSchema->hasTable($table)) {
                return $table;
            }
        }

        return null;
    }

    private function migrateLocalAvatar(User $user, string $relativeAvatar, string $storagePath, AvatarService $avatarService): void
    {
        $realRoot = realpath($storagePath);
        if ($realRoot === false) {
            return;
        }

        $clean = ltrim(str_replace('\\', '/', $relativeAvatar), '/');
        $clean = preg_replace('#^storage/#', '', $clean) ?: $clean;
        if (str_contains($clean, '..')) {
            return;
        }

        $candidates = [
            $storagePath.'/'.$clean,
            $storagePath.'/avatars/'.basename($clean),
        ];

        foreach ($candidates as $candidate) {
            $realCandidate = realpath($candidate);
            if ($realCandidate !== false && str_starts_with($realCandidate, $realRoot.DIRECTORY_SEPARATOR) && is_file($realCandidate)) {
                try {
                    $uploaded = new UploadedFile($realCandidate, basename($realCandidate), null, null, true);
                    $avatarService->update($user, $uploaded);
                } catch (\Throwable) {
                    // Skip invalid or unreadable avatar without halting user import.
                }

                return;
            }
        }
    }

    /**
     * @return array{image_path: string, image_thumb_path: string}|null
     */
    private function tryMigrateLegacyImage(string $relativePath, string $storagePath, RecipeImageService $imageService): ?array
    {
        $realRoot = realpath($storagePath);
        if ($realRoot === false) {
            return null;
        }

        $clean = ltrim(str_replace('\\', '/', $relativePath), '/');
        $clean = preg_replace('#^storage/#', '', $clean) ?: $clean;
        if (str_contains($clean, '..')) {
            return null;
        }

        $filename = basename($clean);
        if ($filename === '') {
            return null;
        }

        $candidates = [
            $storagePath.'/'.$clean,
            $storagePath.'/recipes/'.$filename,
        ];

        foreach ($candidates as $candidate) {
            $realCandidate = realpath($candidate);
            if ($realCandidate !== false && str_starts_with($realCandidate, $realRoot.DIRECTORY_SEPARATOR) && is_file($realCandidate)) {
                try {
                    return $imageService->storeLegacyFile($realCandidate, $filename);
                } catch (\Throwable) {
                    return null;
                }
            }
        }

        return null;
    }

    private function normalizeDifficulty(mixed $raw): string
    {
        if (! is_string($raw) || trim($raw) === '') {
            return 'متوسطة';
        }

        $clean = trim($raw);
        if (in_array($clean, Recipe::DIFFICULTIES, true)) {
            return $clean;
        }

        return self::DIFFICULTY_ALIASES[$clean] ?? 'متوسطة';
    }

    private function decodeJson(mixed $raw): mixed
    {
        if (is_array($raw)) {
            return $raw;
        }

        if (! is_string($raw) || trim($raw) === '') {
            return null;
        }

        $decoded = json_decode($raw, true);

        return json_last_error() === JSON_ERROR_NONE ? $decoded : null;
    }

    private function decodeScalarOrJson(mixed $raw): mixed
    {
        if (! is_string($raw)) {
            return $raw;
        }

        $trimmed = trim($raw);
        if ($trimmed === '') {
            return null;
        }

        $decoded = json_decode($trimmed, true);

        return json_last_error() === JSON_ERROR_NONE ? $decoded : $trimmed;
    }

    private function renderSummary(bool $dryRun): void
    {
        $rows = [];
        foreach ($this->summary as $entity => $counts) {
            $rows[] = [
                $entity,
                $counts['source'],
                $counts['imported'],
                $counts['skipped'],
            ];
        }

        $this->newLine();
        $this->info($dryRun ? 'Wasfatna dry-run reconciliation summary:' : 'Wasfatna import reconciliation summary:');
        $this->table(['Entity', 'Source', 'Imported/Updated', 'Skipped'], $rows);
        $this->line("users_skipped_deletion: {$this->usersSkippedDeletion}");
    }
}
