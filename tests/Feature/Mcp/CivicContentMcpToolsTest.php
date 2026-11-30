<?php

use App\Exceptions\ActionNotAllowed;
use App\Mcp\Tools\Crossings\CreateCrossingTool;
use App\Mcp\Tools\Crossings\DeleteCrossingTool;
use App\Mcp\Tools\Crossings\ListCrossingsAdminTool;
use App\Mcp\Tools\Crossings\UpdateCrossingTool;
use App\Mcp\Tools\GovApps\GetGovAppTool;
use App\Mcp\Tools\GovApps\ListGovAppsTool;
use App\Mcp\Tools\House\CreateHouseMemberTool;
use App\Mcp\Tools\House\DeleteHouseMemberTool;
use App\Mcp\Tools\House\ListHouseMembersAdminTool;
use App\Mcp\Tools\House\UpdateHouseMemberTool;
use App\Mcp\Tools\Phonebook\CreatePhonebookCategoryTool;
use App\Mcp\Tools\Phonebook\DeletePhonebookCategoryTool;
use App\Mcp\Tools\Phonebook\TogglePhonebookCategoryTool;
use App\Mcp\Tools\Phonebook\UpdatePhonebookCategoryTool;
use App\Mcp\Tools\Sites\CreateSyrianSiteTool;
use App\Mcp\Tools\Sites\DeleteSyrianSiteTool;
use App\Mcp\Tools\Sites\ListSyrianSitesAdminTool;
use App\Mcp\Tools\Sites\UpdateSyrianSiteTool;
use App\Models\Crossing;
use App\Models\GovApp;
use App\Models\HouseMember2026;
use App\Models\McpToolCall;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\SyrianSite;
use App\Models\User;
use App\Services\ExternalData\ExternalSheetCache;
use App\Services\Phonebook\PhonebookCache;
use App\Support\Agents\AgentContext;
use App\Support\Agents\TokenIssuer;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\JsonSchema\JsonSchemaTypeFactory;
use Illuminate\Support\Facades\Cache;

beforeEach(function () {
    config()->set('mcp.enabled', true);
});

/*
|--------------------------------------------------------------------------
| GovApps rich guide MCP tools
|--------------------------------------------------------------------------
*/

it('declares and returns rich guide fields in list-gov-apps', function () {
    $category = OfficialCategory::factory()->create(['id' => 'ministries']);
    $ministry = OfficialEntity::factory()->inCategory($category)->create([
        'id' => 'min-interior',
        'name' => 'Ministry of Interior',
        'name_ar' => 'وزارة الداخلية',
    ]);

    GovApp::factory()->create([
        'id' => 'civic-guide',
        'name' => 'Civil Affairs',
        'name_ar' => 'الشؤون المدنية',
        'official_entity_id' => $ministry->id,
        'overview_ar' => 'دليل شامل لتطبيق الشؤون المدنية الرسمي.',
        'features' => ['حجز مواعيد', 'التحقق عبر الباركود', 'تقديم طلبات الحج'],
        'requirements' => ['رقم هاتف سوري'],
        'faqs' => [['q' => 'هل التطبيق مجاني؟', 'a' => 'نعم.']],
        'verified_at' => '2026-11-21',
        'is_active' => true,
    ]);

    $schema = app(ListGovAppsTool::class)->outputSchema(new JsonSchemaTypeFactory);
    $itemProps = $schema['apps']->toArray()['items']['properties'] ?? [];

    expect(array_keys($itemProps))->toContain(
        'official_entity_id',
        'overview_ar',
        'features',
        'requirements',
        'faqs',
        'verified_at',
        'has_rich_guide',
    );

    agentToken(capabilityUser(['govapps.edit']), ['govapps.edit']);

    $payload = toolPayload(callTool(ListGovAppsTool::class));

    expect($payload['count'])->toBe(1)
        ->and($payload['apps'][0]['official_entity_id'])->toBe('min-interior')
        ->and($payload['apps'][0]['overview_ar'])->toBe('دليل شامل لتطبيق الشؤون المدنية الرسمي.')
        ->and($payload['apps'][0]['features'])->toBe(['حجز مواعيد', 'التحقق عبر الباركود', 'تقديم طلبات الحج'])
        ->and($payload['apps'][0]['requirements'])->toBe(['رقم هاتف سوري'])
        ->and($payload['apps'][0]['faqs'])->toBe([['q' => 'هل التطبيق مجاني؟', 'a' => 'نعم.']])
        ->and($payload['apps'][0]['verified_at'])->toBe('2026-11-21')
        ->and($payload['apps'][0]['has_rich_guide'])->toBeTrue();
});

it('fetches a full gov app rich guide and admin metadata via get-gov-app and enforces permissions', function () {
    $category = OfficialCategory::factory()->create(['id' => 'ministries']);
    $ministry = OfficialEntity::factory()->inCategory($category)->create([
        'id' => 'min-foreign',
        'name' => 'Ministry of Foreign Affairs',
        'name_ar' => 'وزارة الخارجية',
    ]);

    GovApp::factory()->create([
        'id' => 'mofa-app',
        'name' => 'MOFA Syria',
        'name_ar' => 'تطبيق الخارجية',
        'official_entity_id' => $ministry->id,
        'overview_ar' => 'تطبيق الخدمات القنصلية الرسمية.',
        'features' => ['حجز مواعيد', 'تصديق وثائق', 'متابعة المعاملات'],
        'requirements' => ['بريد إلكتروني'],
        'faqs' => [['q' => 'هل يعمل للمغتربين؟', 'a' => 'نعم.']],
        'verified_at' => '2026-11-20',
        'links' => [
            'android' => 'https://play.google.com/store/apps/details?id=sy.mofa.app',
            'apple' => 'https://apps.apple.com/us/app/mofa-sy/id6755138946',
            'official' => 'https://www.mofaex.gov.sy',
        ],
        'order_column' => 4,
        'is_active' => false,
    ]);

    // Unauthorized token is denied
    agentToken(capabilityUser(['places.review']), ['places.review']);
    expect(toolText(callTool(GetGovAppTool::class, ['id' => 'mofa-app'])))->toContain('Permission denied');

    // Any govapps.* capability is allowed (e.g. govapps.delete)
    $govUser = capabilityUser(['govapps.delete']);
    agentToken($govUser, ['govapps.delete']);

    $payload = toolPayload(callTool(GetGovAppTool::class, ['id' => 'mofa-app']));

    expect($payload['app']['id'])->toBe('mofa-app')
        ->and($payload['app']['official_entity_id'])->toBe('min-foreign')
        ->and($payload['app']['publisher']['id'])->toBe('min-foreign')
        ->and($payload['app']['overview_ar'])->toBe('تطبيق الخدمات القنصلية الرسمية.')
        ->and($payload['app']['features'])->toHaveCount(3)
        ->and($payload['app']['requirements'])->toBe(['بريد إلكتروني'])
        ->and($payload['app']['faqs'])->toHaveCount(1)
        ->and($payload['app']['verified_at'])->toBe('2026-11-20')
        ->and($payload['app']['has_rich_guide'])->toBeTrue()
        ->and($payload['app']['store_identifiers']['android_package'])->toBe('sy.mofa.app')
        ->and($payload['app']['store_identifiers']['apple_id'])->toBe('id6755138946')
        ->and($payload['app']['order_column'])->toBe(4)
        ->and($payload['app']['is_active'])->toBeFalse();

    // Missing id returns helpful error
    expect(toolText(callTool(GetGovAppTool::class, ['id' => 'does-not-exist'])))
        ->toContain('list-gov-apps');

    // Advertised via tools/list for govapps tokens
    $plain = app(TokenIssuer::class)->issue($govUser, 'gov-read', ['govapps.delete'])['token']->plainTextToken;
    expect(mcpToolNames($plain))->toContain('list-gov-apps', 'get-gov-app');
});

/*
|--------------------------------------------------------------------------
| Phonebook category write MCP tools
|--------------------------------------------------------------------------
*/

it('creates, updates, toggles, and deletes phonebook categories with cache flush and capability isolation', function () {
    $staff = moduleStaff('phonebook');

    // Unauthorized non-phonebook token is refused
    agentToken(capabilityUser(['govapps.edit']), ['govapps.edit']);
    expect(toolText(callTool(CreatePhonebookCategoryTool::class, [
        'id' => 'utilities',
        'label_ar' => 'الخدمات والمرافق',
        'label_en' => 'Utilities',
    ])))->toContain('Permission denied');

    // Create with phonebook.create
    Cache::put(PhonebookCache::CATEGORIES_KEY, ['stale'], 600);
    Cache::put(PhonebookCache::ENTRIES_KEY, ['stale'], 600);
    agentToken($staff, ['phonebook.create']);

    $created = toolPayload(callTool(CreatePhonebookCategoryTool::class, [
        'id' => 'utilities',
        'label_ar' => 'الخدمات والمرافق',
        'label_en' => 'Utilities',
        'icon' => 'wrench',
    ]));

    expect($created['created'])->toBeTrue()
        ->and($created['category']['id'])->toBe('utilities')
        ->and($created['category']['is_active'])->toBeTrue()
        ->and(Cache::has(PhonebookCache::CATEGORIES_KEY))->toBeFalse()
        ->and(Cache::has(PhonebookCache::ENTRIES_KEY))->toBeFalse();

    // Edit-only token can update labels but cannot toggle is_active
    agentToken($staff, ['phonebook.edit']);
    $toggleRefused = callTool(UpdatePhonebookCategoryTool::class, [
        'id' => 'utilities',
        'is_active' => false,
    ]);
    // Refused by PhonebookPolicy inside the service, the same rule the web
    // admin is held to.
    expect(toolText($toggleRefused))->toContain(ActionNotAllowed::missing('phonebook.toggle')->getMessage())
        ->and(PhonebookCategory::find('utilities')->is_active)->toBeTrue();

    Cache::put(PhonebookCache::CATEGORIES_KEY, ['stale'], 600);
    $updated = toolPayload(callTool(UpdatePhonebookCategoryTool::class, [
        'id' => 'utilities',
        'label_ar' => 'المرافق العامة',
    ]));
    expect($updated['updated'])->toBeTrue()
        ->and($updated['category']['label_ar'])->toBe('المرافق العامة')
        ->and($updated['category']['label_en'])->toBe('Utilities')
        ->and(Cache::has(PhonebookCache::CATEGORIES_KEY))->toBeFalse();

    // Toggle-only token can hide via toggle-phonebook-category
    agentToken($staff, ['phonebook.toggle']);
    Cache::put(PhonebookCache::CATEGORIES_KEY, ['stale'], 600);
    $toggled = toolPayload(callTool(TogglePhonebookCategoryTool::class, [
        'id' => 'utilities',
        'is_active' => false,
    ]));
    expect($toggled['is_active'])->toBeFalse()
        ->and(PhonebookCategory::find('utilities')->is_active)->toBeFalse()
        ->and(Cache::has(PhonebookCache::CATEGORIES_KEY))->toBeFalse();

    // Add an entry to verify delete blast-radius reporting
    PhonebookEntry::create([
        'id' => 'water-117',
        'category_id' => 'utilities',
        'name_ar' => 'طوارئ المياه',
        'number' => '117',
        'is_whatsapp' => false,
        'order_column' => 1,
        'is_active' => true,
    ]);

    // Edit token cannot delete
    agentToken($staff, ['phonebook.edit']);
    expect(toolText(callTool(DeletePhonebookCategoryTool::class, ['id' => 'utilities', 'confirm' => true])))
        ->toContain('Permission denied');

    // Delete with phonebook.delete flushes cache and reports entries deleted
    agentToken($staff, ['phonebook.delete']);
    Cache::put(PhonebookCache::CATEGORIES_KEY, ['stale'], 600);
    Cache::put(PhonebookCache::ENTRIES_KEY, ['stale'], 600);

    $deleted = toolPayload(callTool(DeletePhonebookCategoryTool::class, ['id' => 'utilities', 'confirm' => true]));

    expect($deleted['deleted'])->toBeTrue()
        ->and($deleted['entries_deleted'])->toBe(1)
        ->and($deleted['warning'])->toContain('1 entries were permanently deleted')
        ->and(PhonebookCategory::find('utilities'))->toBeNull()
        ->and(Cache::has(PhonebookCache::CATEGORIES_KEY))->toBeFalse()
        ->and(Cache::has(PhonebookCache::ENTRIES_KEY))->toBeFalse();
});

/*
|--------------------------------------------------------------------------
| Superadmin-gated Civic MCP tools (Crossings, SyrianSites, HouseMembers)
|--------------------------------------------------------------------------
*/

it('denies civic admin MCP tools to non-superadmins, wildcard users, banned superadmins, and anonymous contexts', function () {
    $wildcardUser = User::factory()->create([
        'role' => 'user',
        'permissions' => ['*'],
    ]);
    $plainWildcard = app(TokenIssuer::class)->issue($wildcardUser, 'all-caps', PermissionCatalogue::all())['token']->plainTextToken;

    // Hidden from tools/list and search_tools for non-superadmin
    $advertised = mcpToolNames($plainWildcard);
    expect($advertised)->not->toContain(
        'list-crossings-admin',
        'list-syrian-sites-admin',
        'list-house-members-admin',
    );
    expect(mcpSearchToolNames($plainWildcard, 'create crossing'))->not->toContain('create-crossing');
    expect(mcpSearchToolNames($plainWildcard, 'create syrian site'))->not->toContain('create-syrian-site');
    expect(mcpSearchToolNames($plainWildcard, 'create house member'))->not->toContain('create-house-member');

    // Direct handle() calls are refused and audited as denied
    agentToken($wildcardUser, PermissionCatalogue::all());
    foreach ([
        ListCrossingsAdminTool::class,
        CreateCrossingTool::class,
        ListSyrianSitesAdminTool::class,
        CreateSyrianSiteTool::class,
        ListHouseMembersAdminTool::class,
        CreateHouseMemberTool::class,
    ] as $toolClass) {
        expect(toolText(callTool($toolClass)))->toContain('Permission denied');
    }

    // Banned superadmin is refused
    $bannedSuper = User::factory()->create(['role' => 'superadmin', 'is_banned' => true]);
    agentToken($bannedSuper, ['site.navigation']);
    expect(toolText(callTool(ListCrossingsAdminTool::class)))->toContain('Permission denied');

    // Anonymous context is refused
    app()->instance(AgentContext::class, AgentContext::anonymous());
    expect(toolText(callTool(ListCrossingsAdminTool::class)))->toContain('Permission denied');
});

it('performs full CRUD and flushes cache for Crossings via superadmin MCP tools', function () {
    $super = User::factory()->create(['role' => 'superadmin']);
    agentToken($super, PermissionCatalogue::all());

    Cache::put(Crossing::CACHE_KEY, ['crossings' => []], 300);

    $created = toolPayload(callTool(CreateCrossingTool::class, [
        'slug' => 'bab-al-hawa-test',
        'name_ar' => 'معبر باب الهوى',
        'name_en' => 'Bab al-Hawa',
        'country' => 'تركيا',
        'governorate' => 'إدلب',
        'type' => 'crossing',
        'status' => 'open',
        'hours_ar' => '08:00 - 18:00',
        'lat' => 36.2089,
        'lng' => 36.6877,
    ]));

    expect($created['created'])->toBeTrue()
        ->and($created['crossing']['slug'])->toBe('bab-al-hawa-test')
        ->and($created['crossing']['status'])->toBe('open')
        ->and(Cache::has(Crossing::CACHE_KEY))->toBeFalse();

    $id = $created['crossing']['id'];

    $listed = toolPayload(callTool(ListCrossingsAdminTool::class, ['q' => 'باب الهوى', 'type' => 'crossing']));
    expect($listed['count'])->toBe(1)
        ->and($listed['crossings'][0]['id'])->toBe($id);

    Cache::put(Crossing::CACHE_KEY, ['crossings' => []], 300);
    $updated = toolPayload(callTool(UpdateCrossingTool::class, [
        'id' => $id,
        'status' => 'closed',
        'is_active' => false,
    ]));

    expect($updated['updated'])->toBeTrue()
        ->and($updated['crossing']['status'])->toBe('closed')
        ->and($updated['crossing']['is_active'])->toBeFalse()
        ->and(Cache::has(Crossing::CACHE_KEY))->toBeFalse();

    Cache::put(Crossing::CACHE_KEY, ['crossings' => []], 300);
    $deleted = toolPayload(callTool(DeleteCrossingTool::class, ['id' => $id, 'confirm' => true]));

    expect($deleted['deleted'])->toBeTrue()
        ->and(Crossing::find($id))->toBeNull()
        ->and(Cache::has(Crossing::CACHE_KEY))->toBeFalse();
});

it('performs full CRUD and flushes both caches for SyrianSites via superadmin MCP tools', function () {
    $super = User::factory()->create(['role' => 'superadmin']);
    agentToken($super, PermissionCatalogue::all());

    Cache::put(SyrianSite::CACHE_KEY, ['stale'], 300);
    Cache::put(ExternalSheetCache::SITES, ['stale'], 300);

    $created = toolPayload(callTool(CreateSyrianSiteTool::class, [
        'slug' => 'syrian-archive-test',
        'name' => 'الأرشيف السوري',
        'description' => 'توثيق مفتوح المصدر.',
        'url' => 'https://syrianarchive.org',
        'category' => 'توثيق',
        'tags' => ['أرشيف', 'حقوق'],
    ]));

    expect($created['created'])->toBeTrue()
        ->and($created['site']['slug'])->toBe('syrian-archive-test')
        ->and($created['site']['tags'])->toBe(['أرشيف', 'حقوق'])
        ->and(Cache::has(SyrianSite::CACHE_KEY))->toBeFalse()
        ->and(Cache::has(ExternalSheetCache::SITES))->toBeFalse();

    $id = $created['site']['id'];

    $listed = toolPayload(callTool(ListSyrianSitesAdminTool::class, ['category' => 'توثيق']));
    expect($listed['count'])->toBe(1)
        ->and($listed['sites'][0]['id'])->toBe($id);

    Cache::put(SyrianSite::CACHE_KEY, ['stale'], 300);
    Cache::put(ExternalSheetCache::SITES, ['stale'], 300);
    $updated = toolPayload(callTool(UpdateSyrianSiteTool::class, [
        'id' => $id,
        'name' => 'الأرشيف السوري المحدّث',
        'is_active' => false,
    ]));

    expect($updated['updated'])->toBeTrue()
        ->and($updated['site']['name'])->toBe('الأرشيف السوري المحدّث')
        ->and($updated['site']['is_active'])->toBeFalse()
        ->and(Cache::has(SyrianSite::CACHE_KEY))->toBeFalse()
        ->and(Cache::has(ExternalSheetCache::SITES))->toBeFalse();

    Cache::put(SyrianSite::CACHE_KEY, ['stale'], 300);
    Cache::put(ExternalSheetCache::SITES, ['stale'], 300);
    $deleted = toolPayload(callTool(DeleteSyrianSiteTool::class, ['id' => $id, 'confirm' => true]));

    expect($deleted['deleted'])->toBeTrue()
        ->and(SyrianSite::find($id))->toBeNull()
        ->and(Cache::has(SyrianSite::CACHE_KEY))->toBeFalse()
        ->and(Cache::has(ExternalSheetCache::SITES))->toBeFalse();
});

it('performs full CRUD and flushes roster cache for HouseMembers via superadmin MCP tools', function () {
    $super = User::factory()->create(['role' => 'superadmin']);
    agentToken($super, PermissionCatalogue::all());

    Cache::put(HouseMember2026::CACHE_KEY, ['stale'], 300);

    $created = toolPayload(callTool(CreateHouseMemberTool::class, [
        'name_ar' => 'أحمد العلي',
        'governorate_ar' => 'دمشق',
        'district' => 'المزة',
        'gender' => 'm',
        'birth_year' => 1982,
        'age' => 44,
        'status' => 'active',
        'member_number' => 'H-2026-001',
    ]));

    expect($created['created'])->toBeTrue()
        ->and($created['member']['gender'])->toBe('M')
        ->and($created['member']['member_number'])->toBe('H-2026-001')
        ->and(Cache::has(HouseMember2026::CACHE_KEY))->toBeFalse();

    $id = $created['member']['id'];

    $listed = toolPayload(callTool(ListHouseMembersAdminTool::class, [
        'governorate' => 'دمشق',
        'gender' => 'M',
    ]));
    expect($listed['count'])->toBe(1)
        ->and($listed['members'][0]['id'])->toBe($id);

    Cache::put(HouseMember2026::CACHE_KEY, ['stale'], 300);
    $updated = toolPayload(callTool(UpdateHouseMemberTool::class, [
        'id' => $id,
        'status' => 'resigned',
        'management_position' => 'نائب سابق',
    ]));

    expect($updated['updated'])->toBeTrue()
        ->and($updated['member']['status'])->toBe('resigned')
        ->and($updated['member']['management_position'])->toBe('نائب سابق')
        ->and(Cache::has(HouseMember2026::CACHE_KEY))->toBeFalse();

    Cache::put(HouseMember2026::CACHE_KEY, ['stale'], 300);
    $deleted = toolPayload(callTool(DeleteHouseMemberTool::class, ['id' => $id, 'confirm' => true]));

    expect($deleted['deleted'])->toBeTrue()
        ->and(HouseMember2026::find($id))->toBeNull()
        ->and(Cache::has(HouseMember2026::CACHE_KEY))->toBeFalse();
});

it('advertises and executes civic and phonebook category tools over the real JSON-RPC surface', function () {
    $super = User::factory()->create(['role' => 'superadmin']);
    $plain = app(TokenIssuer::class)->issue($super, 'super-full', PermissionCatalogue::all())['token']->plainTextToken;

    $tools = collect(
        mcpCall($plain, [
            'method' => 'tools/list',
            'params' => ['per_page' => 60],
        ])->assertOk()->json('result.tools')
    )->pluck('name');

    expect($tools)->toContain(
        'get-gov-app',
        'list-crossings-admin',
        'list-syrian-sites-admin',
        'list-house-members-admin',
    );

    expect(mcpSearchToolNames($plain, 'create phonebook category'))->toContain('create-phonebook-category');
    expect(mcpSearchToolNames($plain, 'create border crossing'))->toContain('create-crossing');
    expect(mcpSearchToolNames($plain, 'create syrian site'))->toContain('create-syrian-site');
    expect(mcpSearchToolNames($plain, 'create house member'))->toContain('create-house-member');

    $executed = mcpExecuteTool($plain, 'create-crossing', [
        'slug' => 'naseeb-jsonrpc',
        'name_ar' => 'معبر نصيب',
        'country' => 'الأردن',
    ]);

    expect($executed['ok'] ?? false)->toBeTrue()
        ->and($executed['results'][0]['isError'] ?? true)->toBeFalse()
        ->and(Crossing::where('slug', 'naseeb-jsonrpc')->exists())->toBeTrue()
        ->and(McpToolCall::where('tool', 'create-crossing')->where('outcome', 'ok')->exists())->toBeTrue();
});
