<?php

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Recipes\RecipeActionException;
use App\Models\Recipe;
use App\Models\RecipeAnonymousAuthor;
use App\Models\RecipeCity;
use App\Models\RecipeTag;
use App\Services\Recipes\RecipeAiRules;
use App\Services\Recipes\RecipeAiService;
use App\Services\Recipes\RecipeBulkImportService;
use App\Services\Recipes\RecipeRules;
use App\Services\Recipes\RecipeSettingsService;
use App\Support\Ai\GeminiClient;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use App\Support\Security\SafeRemoteImageFetcher;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;

beforeEach(function () {
    Cache::flush();
    config([
        'services.gemini.api_key' => 'synthetic-gemini-key-for-tests',
        'services.gemini.model' => 'gemini-2.5-flash',
        'services.gemini.base_url' => 'https://generativelanguage.googleapis.com/v1beta',
        'services.gemini.budget_per_minute' => 15,
        'services.gemini.budget_per_day' => 300,
    ]);
});

it('authorizes AI operations using RecipePolicy::AI and refuses unauthorized users', function () {
    $unauthorized = agentUser();
    $service = app(RecipeAiService::class);

    expect(fn () => $service->models(Actor::fromRequest(request()->setUserResolver(fn () => $unauthorized))))
        ->toThrow(ActionNotAllowed::class);

    expect(fn () => $service->process(Actor::fromRequest(request()->setUserResolver(fn () => $unauthorized)), [
        'ingredients' => '2 كوب طحين',
    ]))->toThrow(ActionNotAllowed::class);

    expect(fn () => $service->bulkTag(Actor::fromRequest(request()->setUserResolver(fn () => $unauthorized)), [1]))
        ->toThrow(ActionNotAllowed::class);
});

it('sends x-goog-api-key header without URL query key and lists generateContent models', function () {
    $staff = capabilityUser([PermissionCatalogue::RECIPES_AI]);
    $actor = Actor::fromRequest(request()->setUserResolver(fn () => $staff));

    Http::fake([
        'https://generativelanguage.googleapis.com/v1beta/models' => Http::response([
            'models' => [
                [
                    'name' => 'models/gemini-2.5-flash',
                    'displayName' => 'Gemini 2.5 Flash',
                    'supportedGenerationMethods' => ['generateContent', 'countTokens'],
                ],
                [
                    'name' => 'models/embedding-001',
                    'displayName' => 'Embedding 001',
                    'supportedGenerationMethods' => ['embedContent'],
                ],
            ],
        ], 200),
    ]);

    $result = app(RecipeAiService::class)->models($actor);

    expect($result['configured'])->toBeTrue()
        ->and($result['active_model'])->toBe('gemini-2.5-flash')
        ->and($result['models'])->toBe([
            ['value' => 'gemini-2.5-flash', 'label' => 'Gemini 2.5 Flash'],
        ])
        ->and($result['budget'])->toMatchArray([
            'minute_used' => 0,
            'minute_limit' => 15,
            'day_used' => 0,
            'day_limit' => 300,
        ]);

    Http::assertSent(function (ClientRequest $request): bool {
        return $request->hasHeader('x-goog-api-key', 'synthetic-gemini-key-for-tests')
            && ! str_contains($request->url(), 'key=');
    });
});

it('processes raw recipe text, strips markdown fences, and filters suggested tags against DB', function () {
    $staff = capabilityUser([PermissionCatalogue::RECIPES_AI]);
    $actor = Actor::fromRequest(request()->setUserResolver(fn () => $staff));

    $lunchTag = RecipeTag::create(['name' => 'غداء', 'slug' => 'lunch']);
    RecipeTag::create(['name' => 'حلويات', 'slug' => 'desserts']);

    $jsonPayload = json_encode([
        'ingredient_groups' => [
            [
                'name' => 'المكونات الرئيسية',
                'items' => [
                    ['name' => 'طحين', 'amount' => '٢', 'unit' => 'كوب', 'descriptor' => 'منخول'],
                ],
            ],
        ],
        'step_groups' => [
            [
                'name' => 'التحضير',
                'items' => ['اخلط المكونات جيداً'],
            ],
        ],
        'suggested_tags' => ['غداء', 'وسم غير موجود'],
    ], JSON_UNESCAPED_UNICODE);

    Http::fake([
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent' => Http::response([
            'candidates' => [
                [
                    'content' => [
                        'parts' => [
                            ['text' => "```json\n{$jsonPayload}\n```"],
                        ],
                    ],
                ],
            ],
        ], 200),
    ]);

    $result = app(RecipeAiService::class)->process($actor, [
        'ingredients' => '٢ كوب طحين منخول',
        'steps' => 'اخلط المكونات جيداً',
        'locale' => 'ar',
    ]);

    expect($result['ingredient_groups'])->toBe([
        [
            'name' => 'المكونات الرئيسية',
            'items' => [
                ['name' => 'طحين', 'amount' => '2', 'unit' => 'كوب', 'descriptor' => 'منخول'],
            ],
        ],
    ])->and($result['step_groups'])->toBe([
        [
            'name' => 'التحضير',
            'items' => ['اخلط المكونات جيداً'],
        ],
    ])->and($result['suggested_tags'])->toBe([
        ['id' => (int) $lunchTag->id, 'name' => 'غداء', 'slug' => 'lunch'],
    ]);

    Http::assertSent(function (ClientRequest $request): bool {
        return $request->hasHeader('x-goog-api-key', 'synthetic-gemini-key-for-tests')
            && ! str_contains($request->url(), '?key=');
    });
});

it('rejects process() when both ingredients and steps are empty', function () {
    $staff = capabilityUser([PermissionCatalogue::RECIPES_AI]);
    $actor = Actor::fromRequest(request()->setUserResolver(fn () => $staff));

    try {
        app(RecipeAiService::class)->process($actor, ['ingredients' => '   ', 'steps' => '']);
        $this->fail('Expected RecipeActionException');
    } catch (RecipeActionException $e) {
        expect($e->kind)->toBe(RecipeActionException::INVALID_INPUT)
            ->and($e->httpStatus())->toBe(422);
    }
});

it('batches bulkTag() into a single Gemini prompt and syncs valid tags only', function () {
    $staff = capabilityUser([PermissionCatalogue::RECIPES_AI]);
    $actor = Actor::fromRequest(request()->setUserResolver(fn () => $staff));

    $tagA = RecipeTag::create(['name' => 'غداء', 'slug' => 'lunch']);
    $tagB = RecipeTag::create(['name' => 'شامي', 'slug' => 'shami']);

    $r1 = Recipe::create([
        'name' => 'كبة مقلية',
        'slug' => 'kibbeh-1',
        'steps' => [['name' => null, 'items' => ['اقلِ الكبة']]],
        'status' => Recipe::STATUS_APPROVED,
    ]);
    $r2 = Recipe::create([
        'name' => 'تبولة',
        'slug' => 'tabbouleh-2',
        'steps' => [['name' => null, 'items' => ['افرم البقدونس']]],
        'status' => Recipe::STATUS_APPROVED,
    ]);

    Http::fake([
        'https://generativelanguage.googleapis.com/v1beta/models/*:generateContent' => Http::response([
            'candidates' => [[
                'content' => ['parts' => [[
                    'text' => json_encode([
                        'results' => [
                            ['id' => $r1->id, 'tags' => ['غداء', 'شامي', 'غير معروف']],
                            ['id' => $r2->id, 'tags' => ['شامي']],
                        ],
                    ], JSON_UNESCAPED_UNICODE),
                ]]],
            ]],
        ], 200),
    ]);

    app(RecipeSettingsService::class)->update(['gemini_model' => 'gemini-2.5-pro']);

    $summary = app(RecipeAiService::class)->bulkTag($actor, [$r1->id, $r2->id]);

    expect($summary)->toBe([
        'total' => 2,
        'updated' => 2,
        'errors' => [],
    ]);

    expect($r1->fresh()->tags->pluck('id')->all())->toEqualCanonicalizing([$tagA->id, $tagB->id])
        ->and($r2->fresh()->tags->pluck('id')->all())->toBe([$tagB->id]);

    Http::assertSentCount(1);
    Http::assertSent(fn (ClientRequest $request): bool => str_contains($request->url(), 'models/gemini-2.5-pro:generateContent'));
});

it('enforces GeminiBudget exhaustion with 429 and missing API key with 502', function () {
    $staff = capabilityUser([PermissionCatalogue::RECIPES_AI]);
    $actor = Actor::fromRequest(request()->setUserResolver(fn () => $staff));
    $service = app(RecipeAiService::class);

    // Exhaust 1-per-minute budget
    config(['services.gemini.budget_per_minute' => 1]);
    Http::fake([
        'https://generativelanguage.googleapis.com/*' => Http::response([
            'candidates' => [[
                'content' => ['parts' => [['text' => '{"ingredient_groups":[],"step_groups":[],"suggested_tags":[]}']]],
            ]],
        ], 200),
    ]);

    $service->process($actor, ['ingredients' => 'ملح']);

    try {
        $service->process($actor, ['ingredients' => 'سكر']);
        $this->fail('Expected budget exhaustion exception');
    } catch (RecipeActionException $e) {
        expect($e->kind)->toBe(RecipeActionException::AI_BUDGET_EXCEEDED)
            ->and($e->httpStatus())->toBe(429);
    }

    // Missing API key -> 502 AI_UNAVAILABLE
    config(['services.gemini.api_key' => '']);

    try {
        $service->process($actor, ['ingredients' => 'ملح']);
        $this->fail('Expected missing key exception');
    } catch (RecipeActionException $e) {
        expect($e->kind)->toBe(RecipeActionException::AI_UNAVAILABLE)
            ->and($e->httpStatus())->toBe(502);
    }
});

it('imports bulk JSON recipes using SafeRemoteImageFetcher, city/difficulty aliases, and refuses unauthorized users', function () {
    Storage::fake('public');
    config(['filesystems.media_disk' => 'public']);

    $unauthorized = agentUser();
    $unauthActor = Actor::fromRequest(request()->setUserResolver(fn () => $unauthorized));

    expect(fn () => app(RecipeBulkImportService::class)->import($unauthActor, []))
        ->toThrow(ActionNotAllowed::class);

    $damascus = RecipeCity::create(['name' => 'دمشق', 'slug' => 'damascus', 'governorate_id' => 'damascus']);
    $tag = RecipeTag::create(['name' => 'فطور', 'slug' => 'breakfast']);

    // Valid 8x8 PNG binary generated via GD
    $gd = imagecreatetruecolor(8, 8);
    ob_start();
    imagepng($gd);
    $pngBytes = (string) ob_get_clean();
    imagedestroy($gd);

    $fakeFetcher = new class($pngBytes) extends SafeRemoteImageFetcher
    {
        public array $requestedUrls = [];

        public function __construct(private readonly string $pngBytes) {}

        public function fetch(string $url): ?string
        {
            $this->requestedUrls[] = $url;

            if (str_contains($url, 'broken.test.invalid')) {
                return null;
            }

            return $this->pngBytes;
        }
    };

    app()->instance(SafeRemoteImageFetcher::class, $fakeFetcher);

    $importer = capabilityUser([PermissionCatalogue::RECIPES_IMPORT]);
    $actor = Actor::fromRequest(request()->setUserResolver(fn () => $importer));

    $result = app(RecipeBulkImportService::class)->import($actor, [
        [
            'name' => 'فتة حمص شامية',
            'description' => 'وصفة تقليدية للفطور',
            'author' => 'طاهٍ تجريبي',
            'image_link' => 'https://drive.google.com/file/d/synthetic-file-id/view?usp=sharing',
            'time_needed' => ['raw' => '٢٠ دقيقة'],
            'servings' => '٤ أشخاص',
            'city' => 'شامية',
            'difficulty' => 'سهلة كتير',
            'ingredients' => [
                ['name' => 'حمص مسلوق', 'amount' => '٢', 'unit' => 'كوب'],
            ],
            'steps' => ['اخلط الحمص مع الطحينة واللبن'],
            'tags' => ['فطور'],
        ],
        [
            'name' => 'وصفة بلا صورة صالحة',
            'image_link' => 'https://broken.test.invalid/img.png',
            'city' => 'غير موجودة',
            'difficulty' => 'صعبة كتير',
            'steps' => ['التحضير' => ['خطوة أولى']],
        ],
    ]);

    expect($result)->toBe([
        'total' => 2,
        'success' => 2,
        'failed' => 0,
        'errors' => [],
    ]);

    expect($fakeFetcher->requestedUrls)->toBe([
        'https://drive.google.com/uc?export=download&id=synthetic-file-id',
        'https://broken.test.invalid/img.png',
    ]);

    $fatteh = Recipe::where('name', 'فتة حمص شامية')->firstOrFail();
    expect($fatteh->status)->toBe(Recipe::STATUS_APPROVED)
        ->and($fatteh->recipe_city_id)->toBe($damascus->id)
        ->and($fatteh->difficulty)->toBe('سهلة جداً')
        ->and($fatteh->servings)->toBe('4 أشخاص')
        ->and($fatteh->time_needed)->toBe([['label' => 'الوقت الكلي', 'value' => '20 دقيقة']])
        ->and($fatteh->is_anonymous)->toBeTrue()
        ->and($fatteh->anonymousAuthor)->toBeInstanceOf(RecipeAnonymousAuthor::class)
        ->and($fatteh->image_path)->not->toBeNull()
        ->and($fatteh->image_thumb_path)->not->toBeNull()
        ->and($fatteh->tags->pluck('id')->all())->toBe([$tag->id])
        ->and($fatteh->ingredients)->toHaveCount(1);

    Storage::disk('public')->assertExists($fatteh->image_path);
    Storage::disk('public')->assertExists($fatteh->image_thumb_path);

    $noImageRecipe = Recipe::where('name', 'وصفة بلا صورة صالحة')->firstOrFail();
    expect($noImageRecipe->image_path)->toBeNull()
        ->and($noImageRecipe->difficulty)->toBe('صعبة جداً')
        ->and($noImageRecipe->steps)->toBe([['name' => 'التحضير', 'items' => ['خطوة أولى']]]);
});

it('maps upstream HTTP 429 to AI_QUOTA_EXCEEDED and exposes RecipeAiRules validation', function () {
    $staff = capabilityUser([PermissionCatalogue::RECIPES_AI]);
    $actor = Actor::fromRequest(request()->setUserResolver(fn () => $staff));

    Http::fake([
        'https://generativelanguage.googleapis.com/*' => Http::response(['error' => ['code' => 429]], 429),
    ]);

    try {
        app(RecipeAiService::class)->process($actor, ['ingredients' => 'ملح']);
        $this->fail('Expected quota exceeded exception');
    } catch (RecipeActionException $e) {
        expect($e->kind)->toBe(RecipeActionException::AI_QUOTA_EXCEEDED)
            ->and($e->httpStatus())->toBe(429);
    }

    expect(Validator::make(['locale' => 'fr'], RecipeAiRules::process())->fails())->toBeTrue()
        ->and(Validator::make(['ids' => []], RecipeAiRules::bulkTag())->fails())->toBeTrue()
        ->and(Validator::make(['recipes' => [['name' => 'كبة']]], RecipeAiRules::bulkImport())->passes())->toBeTrue();
});

it('enforces a strict allowlist on Gemini model identifiers across client, settings service, and validation rules', function () {
    expect(GeminiClient::normalizeModelName('gemini-2.5-flash'))->toBe('gemini-2.5-flash')
        ->and(GeminiClient::normalizeModelName('models/gemini-2.5-pro'))->toBe('gemini-2.5-pro');

    $invalid = [
        '../foo?bar=1',
        'models/../secret',
        'gemini-2.5-flash:generateContent?key=x',
        'gemini 2.5 flash',
        'models/models/gemini-2.5-flash',
        str_repeat('a', 101),
    ];

    foreach ($invalid as $badModel) {
        expect(fn () => GeminiClient::normalizeModelName($badModel))
            ->toThrow(\InvalidArgumentException::class);

        expect(fn () => app(RecipeSettingsService::class)->update(['gemini_model' => $badModel]))
            ->toThrow(\InvalidArgumentException::class);

        expect(Validator::make(['gemini_model' => $badModel], RecipeRules::adminSettings())->fails())
            ->toBeTrue("Expected RecipeRules::adminSettings() to reject {$badModel}");
    }

    expect(Validator::make(['gemini_model' => 'gemini-2.5-flash'], RecipeRules::adminSettings())->passes())->toBeTrue()
        ->and(Validator::make(['gemini_model' => 'models/gemini-2.5-pro'], RecipeRules::adminSettings())->passes())->toBeTrue();

    $updated = app(RecipeSettingsService::class)->update(['gemini_model' => 'models/gemini-2.5-pro']);
    expect($updated['gemini_model'])->toBe('gemini-2.5-pro');
});
