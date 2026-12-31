<?php

use App\Mcp\Tools\Directories\LookupByHostTool;
use App\Mcp\Tools\House\CreateHouseMemberTool;
use App\Mcp\Tools\House\ListHouseMembersAdminTool;
use App\Mcp\Tools\House\UpdateHouseMemberTool;
use App\Mcp\Tools\Phonebook\CreatePhonebookEntryTool;
use App\Mcp\Tools\Phonebook\ListPhonebookEntriesTool;
use App\Mcp\Tools\Phonebook\UpdatePhonebookEntryTool;
use App\Mcp\Tools\SyOfficial\CreateSyOfficialEntityTool;
use App\Mcp\Tools\SyOfficial\ListSyOfficialEntitiesTool;
use App\Mcp\Tools\SyOfficial\UpdateSyOfficialEntityTool;
use App\Models\GovWebSite;
use App\Models\HouseMember2026;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\PhonebookCategory;
use App\Models\PhonebookEntry;
use App\Models\User;
use App\Services\Civic\CivicDirectory;
use App\Services\Directories\DirectoryParityService;
use App\Services\Governorates\GovernorateDataService;
use App\Services\Phonebook\PhonebookCache;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

beforeEach(function () {
    config()->set('mcp.enabled', true);
    Cache::flush();
});

it('validates, persists, and exposes governorate_id on OfficialEntity via admin API, public API, and MCP tools', function () {
    $category = OfficialCategory::factory()->create([
        'id' => 'governorates',
        'label_ar' => 'المحافظات',
        'label_en' => 'Governorates',
        'is_active' => true,
    ]);

    $admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('syofficial')]);

    // Invalid governorate slug fails 422
    $this->actingAs($admin)
        ->postJson('/api/v1/admin/syofficial/entities', [
            'id' => 'bad-gov-entity',
            'category_id' => $category->id,
            'governorate_id' => 'atlantis',
            'name' => 'Bad Governorate',
            'name_ar' => 'محافظة غير موجودة',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['governorate_id']);

    // Valid creation via admin API
    $created = $this->actingAs($admin)
        ->postJson('/api/v1/admin/syofficial/entities', [
            'id' => 'custom-aleppo-office',
            'category_id' => $category->id,
            'governorate_id' => 'aleppo',
            'name' => 'Aleppo Governorate',
            'name_ar' => 'محافظة حلب',
            'socials' => ['website' => 'https://aleppo.gov.sy'],
        ])
        ->assertCreated();

    expect($created->json('data.governorate_id'))->toBe('aleppo')
        ->and(OfficialEntity::find('custom-aleppo-office')?->governorate_id)->toBe('aleppo');

    // Public SyOfficial API includes additive governorate_id
    $publicRes = $this->getJson('/api/v1/syofficial?category_id=governorates')->assertOk();
    $publicItem = collect($publicRes->json('data.entities'))->firstWhere('id', 'custom-aleppo-office');
    expect($publicItem)->not->toBeNull()
        ->and($publicItem['governorate_id'])->toBe('aleppo');

    // Update via admin API
    $this->actingAs($admin)
        ->putJson('/api/v1/admin/syofficial/entities/custom-aleppo-office', [
            'category_id' => $category->id,
            'governorate_id' => 'homs',
            'name' => 'Homs Governorate',
            'name_ar' => 'محافظة حمص',
        ])
        ->assertOk()
        ->assertJsonPath('data.governorate_id', 'homs');

    expect(OfficialEntity::find('custom-aleppo-office')?->governorate_id)->toBe('homs');

    // MCP create, list filter, and update (including clearing to null)
    agentToken(
        capabilityUser([PermissionCatalogue::SYOFFICIAL_CREATE, PermissionCatalogue::SYOFFICIAL_EDIT]),
        [PermissionCatalogue::SYOFFICIAL_CREATE, PermissionCatalogue::SYOFFICIAL_EDIT],
    );

    $mcpCreated = toolPayload(callTool(CreateSyOfficialEntityTool::class, [
        'id' => 'custom-latakia-office',
        'category_id' => $category->id,
        'governorate_id' => 'latakia',
        'name' => 'Latakia Governorate',
        'name_ar' => 'محافظة اللاذقية',
    ]));

    expect($mcpCreated['created'])->toBeTrue()
        ->and($mcpCreated['entity']['governorate_id'])->toBe('latakia');

    $mcpListed = toolPayload(callTool(ListSyOfficialEntitiesTool::class, [
        'governorate_id' => 'latakia',
    ]));

    expect($mcpListed['count'])->toBe(1)
        ->and($mcpListed['entities'][0]['id'])->toBe('custom-latakia-office')
        ->and($mcpListed['entities'][0]['governorate_id'])->toBe('latakia');

    $mcpCleared = toolPayload(callTool(UpdateSyOfficialEntityTool::class, [
        'id' => 'custom-latakia-office',
        'governorate_id' => null,
    ]));

    expect($mcpCleared['updated'])->toBeTrue()
        ->and($mcpCleared['entity']['governorate_id'])->toBeNull();
});

it('resolves GovernorateDataService govWebFor via officialEntity.governorate_id first and falls back to legacy slugs', function () {
    $category = OfficialCategory::factory()->create(['id' => 'governorates', 'is_active' => true]);

    // Non-legacy custom slug linked via governorate_id FK
    $customEntity = OfficialEntity::factory()->inCategory($category)->create([
        'id' => 'custom-aleppo-portal-slug',
        'governorate_id' => 'aleppo',
        'name' => 'Aleppo Portal',
        'name_ar' => 'بوابة حلب',
        'is_active' => true,
    ]);

    GovWebSite::create([
        'slug' => 'aleppo-custom-site',
        'name_ar' => 'موقع محافظة حلب',
        'url' => 'https://aleppo.gov.sy',
        'canonical_host' => 'aleppo.gov.sy',
        'category' => 'governorate',
        'official_entity_id' => $customEntity->id,
        'latest_score' => 91,
        'latest_health_status' => 'up',
        'is_gov_sy' => true,
        'is_active' => true,
    ]);

    // Legacy un-backfilled fixture (official_entity_id = gov-lattakia, governorate_id = null)
    $legacyEntity = OfficialEntity::factory()->inCategory($category)->create([
        'id' => 'gov-lattakia',
        'governorate_id' => null,
        'name' => 'Latakia Governorate',
        'name_ar' => 'محافظة اللاذقية',
        'is_active' => true,
    ]);

    GovWebSite::create([
        'slug' => 'latakia-legacy-site',
        'name_ar' => 'موقع محافظة اللاذقية',
        'url' => 'https://latakia.gov.sy',
        'canonical_host' => 'latakia.gov.sy',
        'category' => 'governorate',
        'official_entity_id' => $legacyEntity->id,
        'latest_score' => 77,
        'latest_health_status' => 'up',
        'is_gov_sy' => true,
        'is_active' => true,
    ]);

    $service = app(GovernorateDataService::class);

    $aleppo = $service->forGovernorate('aleppo');
    expect($aleppo)->not->toBeNull()
        ->and($aleppo['govWeb'])->not->toBeNull()
        ->and($aleppo['govWeb']['slug'])->toBe('aleppo-custom-site')
        ->and($aleppo['govWeb']['score'])->toBe(91);

    $latakia = $service->forGovernorate('latakia');
    expect($latakia)->not->toBeNull()
        ->and($latakia['govWeb'])->not->toBeNull()
        ->and($latakia['govWeb']['slug'])->toBe('latakia-legacy-site')
        ->and($latakia['govWeb']['score'])->toBe(77);
});

it('validates, persists, and exposes governorate_id and official_entity_id on PhonebookEntry via admin API, public API, MCP tools, and host lookup', function () {
    $pbCat = PhonebookCategory::create([
        'id' => 'public_services',
        'label_ar' => 'خدمات عامة',
        'label_en' => 'Public Services',
        'order_column' => 1,
        'is_active' => true,
    ]);

    $offCat = OfficialCategory::factory()->create(['id' => 'governorates', 'is_active' => true]);
    $entity = OfficialEntity::factory()->inCategory($offCat)->create([
        'id' => 'entity-homs-gov',
        'governorate_id' => 'homs',
        'name' => 'Homs Governorate',
        'name_ar' => 'محافظة حمص',
        'is_active' => true,
    ]);

    $admin = User::factory()->create(['permissions' => PermissionCatalogue::forModule('phonebook')]);

    // Invalid governorate_id and unknown official_entity_id fail 422
    $this->actingAs($admin)
        ->postJson('/api/v1/admin/phonebook/entries', [
            'category_id' => $pbCat->id,
            'name_ar' => 'رقم اختبار',
            'number' => '031222333',
            'governorate_id' => 'invalid-gov',
            'official_entity_id' => 'does-not-exist',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['governorate_id', 'official_entity_id']);

    // Valid creation via admin API
    $created = $this->actingAs($admin)
        ->postJson('/api/v1/admin/phonebook/entries', [
            'id' => 'pb-homs-main',
            'category_id' => $pbCat->id,
            'name_ar' => 'مقسم المحافظة',
            'number' => '031222444',
            'source_url' => 'https://homs.gov.sy/contact',
            'governorate_id' => 'homs',
            'official_entity_id' => $entity->id,
            'is_active' => true,
        ])
        ->assertCreated();

    expect($created->json('data.governorate_id'))->toBe('homs')
        ->and($created->json('data.official_entity_id'))->toBe('entity-homs-gov');

    // Public Phonebook API exposes additive governorate_id and official_entity_id
    $publicRes = $this->getJson('/api/v1/phonebook?category_id=public_services')->assertOk();
    $publicEntry = collect($publicRes->json('data.entries'))->firstWhere('id', 'pb-homs-main');
    expect($publicEntry)->not->toBeNull()
        ->and($publicEntry['governorate_id'])->toBe('homs')
        ->and($publicEntry['official_entity_id'])->toBe('entity-homs-gov');

    // DirectoryParityService::lookupByHost and LookupByHostTool include the FK fields
    $parity = app(DirectoryParityService::class)->lookupByHost('https://homs.gov.sy');
    expect($parity['phonebook_entries'])->toHaveCount(1)
        ->and($parity['phonebook_entries'][0]['governorate_id'])->toBe('homs')
        ->and($parity['phonebook_entries'][0]['official_entity_id'])->toBe('entity-homs-gov');

    // MCP tools: create, list with filters, update, and lookup-by-host
    agentToken(
        capabilityUser([PermissionCatalogue::PHONEBOOK_CREATE, PermissionCatalogue::PHONEBOOK_EDIT]),
        [PermissionCatalogue::PHONEBOOK_CREATE, PermissionCatalogue::PHONEBOOK_EDIT],
    );

    $mcpLookup = toolPayload(callTool(LookupByHostTool::class, ['url' => 'homs.gov.sy']));
    expect($mcpLookup['phonebook_entries'][0]['governorate_id'])->toBe('homs')
        ->and($mcpLookup['phonebook_entries'][0]['official_entity_id'])->toBe('entity-homs-gov');

    $mcpCreated = toolPayload(callTool(CreatePhonebookEntryTool::class, [
        'id' => 'pb-daraa-office',
        'category_id' => $pbCat->id,
        'name_ar' => 'خدمة المواطنين',
        'number' => '015111222',
        'governorate_id' => 'daraa',
        'official_entity_id' => $entity->id,
    ]));

    expect($mcpCreated['created'])->toBeTrue()
        ->and($mcpCreated['entry']['governorate_id'])->toBe('daraa')
        ->and($mcpCreated['entry']['official_entity_id'])->toBe('entity-homs-gov');

    $mcpFiltered = toolPayload(callTool(ListPhonebookEntriesTool::class, [
        'governorate_id' => 'daraa',
        'official_entity_id' => $entity->id,
    ]));

    expect($mcpFiltered['count'])->toBe(1)
        ->and($mcpFiltered['entries'][0]['id'])->toBe('pb-daraa-office');

    $mcpUpdated = toolPayload(callTool(UpdatePhonebookEntryTool::class, [
        'id' => 'pb-daraa-office',
        'governorate_id' => null,
        'official_entity_id' => null,
    ]));

    expect($mcpUpdated['updated'])->toBeTrue()
        ->and($mcpUpdated['entry']['governorate_id'])->toBeNull()
        ->and($mcpUpdated['entry']['official_entity_id'])->toBeNull();

    // Deleting linked OfficialEntity nulls official_entity_id on PhonebookEntry
    $entity->delete();
    expect(PhonebookEntry::find('pb-homs-main')?->official_entity_id)->toBeNull();
});

it('matches governorate phonebook entries strictly by governorate_id or officialEntity.governorate_id before substring fallback', function () {
    $servicesCat = PhonebookCategory::create([
        'id' => 'utilities',
        'label_ar' => 'الخدمات',
        'label_en' => 'Utilities',
        'order_column' => 1,
        'is_active' => true,
    ]);

    $offCat = OfficialCategory::factory()->create(['id' => 'governorates', 'is_active' => true]);
    $homsEntity = OfficialEntity::factory()->inCategory($offCat)->create([
        'id' => 'homs-custom-entity',
        'governorate_id' => 'homs',
        'name' => 'Homs Entity',
        'name_ar' => 'جهة حمص',
        'is_active' => true,
    ]);

    // 1. Explicitly tagged for aleppo even though its text mentions Damascus -> MUST match aleppo ONLY, NOT damascus!
    PhonebookEntry::create([
        'id' => 'pb-tagged-aleppo',
        'category_id' => $servicesCat->id,
        'governorate_id' => 'aleppo',
        'name_ar' => 'مكتب ربط دمشق الدولي',
        'number' => '021111111',
        'order_column' => 1,
        'is_active' => true,
    ]);

    // 2. No direct governorate_id, but linked to homsEntity (governorate_id = homs), generic name -> MUST match homs ONLY!
    PhonebookEntry::create([
        'id' => 'pb-via-entity-homs',
        'category_id' => $servicesCat->id,
        'governorate_id' => null,
        'official_entity_id' => $homsEntity->id,
        'name_ar' => 'مكتب الشكاوى المركزي دمشق',
        'number' => '031555555',
        'order_column' => 2,
        'is_active' => true,
    ]);

    // 3. Untagged legacy row -> falls back to substring matching
    PhonebookEntry::create([
        'id' => 'pb-legacy-damascus',
        'category_id' => $servicesCat->id,
        'governorate_id' => null,
        'official_entity_id' => null,
        'name_ar' => 'طوارئ كهرباء دمشق',
        'number' => '011999999',
        'order_column' => 3,
        'is_active' => true,
    ]);

    $service = app(GovernorateDataService::class);

    $damascusIds = collect($service->seoContextFor('damascus')['phonebook'])->pluck('id')->all();
    $aleppoIds = collect($service->seoContextFor('aleppo')['phonebook'])->pluck('id')->all();
    $homsIds = collect($service->seoContextFor('homs')['phonebook'])->pluck('id')->all();

    expect($damascusIds)->toBe(['pb-legacy-damascus'])
        ->and($aleppoIds)->toBe(['pb-tagged-aleppo'])
        ->and($homsIds)->toBe(['pb-via-entity-homs']);
});

it('auto-populates and honors governorate_id on HouseMember2026 across model, admin API, directory, and MCP tools', function () {
    // 1. Model saving hook auto-resolves governorate_id from governorate_ar
    $autoMember = HouseMember2026::create([
        'name_ar' => 'أحمد الدمشقي',
        'governorate_ar' => 'دمشق',
        'member_number' => 'M-101',
        'status' => 'active',
    ]);

    expect($autoMember->fresh()->governorate_id)->toBe('damascus');

    // 2. Admin API honors explicit governorate_id and rejects invalid values
    $superadmin = User::factory()->superadmin()->create();

    $this->actingAs($superadmin)
        ->postJson('/api/v1/admin/house/members', [
            'name_ar' => 'عضو غير صالح',
            'governorate_id' => 'not-a-governorate',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['governorate_id']);

    $apiCreated = $this->actingAs($superadmin)
        ->postJson('/api/v1/admin/house/members', [
            'name_ar' => 'سارة الحلبية',
            'governorate_ar' => 'نص قديم غير معياري',
            'governorate_id' => 'aleppo',
            'member_number' => 'M-102',
        ])
        ->assertCreated();

    expect($apiCreated->json('data.governorate_id'))->toBe('aleppo');

    // CivicDirectory prefers stored governorate_id over unparseable governorate_ar
    $directory = app(CivicDirectory::class);
    $publicRow = collect($directory->publicHouseMembers())->firstWhere('member_number', 'M-102');
    expect($publicRow)->not->toBeNull()
        ->and($publicRow['governorate_id'])->toBe('aleppo')
        ->and($publicRow['governorate_display_ar'])->toBe('حلب');

    [$memberPage] = $directory->houseMemberPage('M-102');
    expect($memberPage)->not->toBeNull()
        ->and($memberPage['governorate_id'])->toBe('aleppo')
        ->and($memberPage['governorate_display_ar'])->toBe('حلب');

    // 3. MCP tools: create, list filter, update
    agentToken($superadmin, [PermissionCatalogue::CIVIC_HOUSE]);

    $mcpCreated = toolPayload(callTool(CreateHouseMemberTool::class, [
        'name_ar' => 'خالد الحموي',
        'governorate_ar' => 'حماة',
        'member_number' => 'M-103',
    ]));

    expect($mcpCreated['created'])->toBeTrue()
        ->and($mcpCreated['member']['governorate_id'])->toBe('hama');

    $mcpExplicit = toolPayload(callTool(CreateHouseMemberTool::class, [
        'name_ar' => 'ليلى اللاذقانية',
        'governorate_id' => 'latakia',
        'member_number' => 'M-104',
    ]));

    expect($mcpExplicit['created'])->toBeTrue()
        ->and($mcpExplicit['member']['governorate_id'])->toBe('latakia');

    $mcpListed = toolPayload(callTool(ListHouseMembersAdminTool::class, [
        'governorate_id' => 'latakia',
    ]));

    expect($mcpListed['count'])->toBe(1)
        ->and($mcpListed['members'][0]['member_number'])->toBe('M-104');

    $mcpUpdated = toolPayload(callTool(UpdateHouseMemberTool::class, [
        'id' => $mcpExplicit['member']['id'],
        'governorate_id' => 'tartus',
    ]));

    expect($mcpUpdated['updated'])->toBeTrue()
        ->and($mcpUpdated['member']['governorate_id'])->toBe('tartus');
});

it('backfills official_entities.governorate_id and house_members_2026.governorate_id cleanly and is idempotent on re-run', function () {
    $govCat = OfficialCategory::factory()->create(['id' => 'governorates', 'is_active' => true]);
    $minCat = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);

    // Insert raw rows with null governorate_id to simulate pre-migration state
    DB::table('official_entities')->insert([
        ['id' => 'gov-lattakia', 'category_id' => $govCat->id, 'governorate_id' => null, 'name' => 'Latakia', 'name_ar' => 'محافظة اللاذقية', 'is_active' => true, 'order_column' => 1],
        ['id' => 'gov-rif-dimashq', 'category_id' => $govCat->id, 'governorate_id' => null, 'name' => 'Rural Damascus', 'name_ar' => 'ريف دمشق', 'is_active' => true, 'order_column' => 2],
        ['id' => 'gov-damascus', 'category_id' => $govCat->id, 'governorate_id' => null, 'name' => 'Damascus', 'name_ar' => 'دمشق', 'is_active' => true, 'order_column' => 3],
        ['id' => 'custom-aleppo-id', 'category_id' => $govCat->id, 'governorate_id' => null, 'name' => 'Aleppo', 'name_ar' => 'محافظة حلب', 'is_active' => true, 'order_column' => 4],
        ['id' => 'gov-suwayda', 'category_id' => $govCat->id, 'governorate_id' => null, 'name' => 'Sweida', 'name_ar' => 'السويداء', 'is_active' => true, 'order_column' => 5],
        ['id' => 'min-health', 'category_id' => $minCat->id, 'governorate_id' => null, 'name' => 'Health', 'name_ar' => 'وزارة الصحة', 'is_active' => true, 'order_column' => 1],
    ]);

    DB::table('house_members_2026')->insert([
        ['name_ar' => 'نائب أول', 'governorate_ar' => 'دير الزور', 'governorate_id' => null, 'status' => 'active'],
        ['name_ar' => 'نائب ثانٍ', 'governorate_ar' => 'درعا', 'governorate_id' => null, 'status' => 'active'],
        ['name_ar' => 'نائب محفوظ', 'governorate_ar' => 'دمشق', 'governorate_id' => 'homs', 'status' => 'active'],
    ]);

    $migration = require database_path('migrations/2026_12_14_110000_add_geography_and_phonebook_ssot_links.php');

    // Re-running up() on existing columns backfills cleanly and idempotently
    $migration->up();

    expect(DB::table('official_entities')->where('id', 'gov-lattakia')->value('governorate_id'))->toBe('latakia')
        ->and(DB::table('official_entities')->where('id', 'gov-rif-dimashq')->value('governorate_id'))->toBe('rural-damascus')
        ->and(DB::table('official_entities')->where('id', 'gov-damascus')->value('governorate_id'))->toBe('damascus')
        ->and(DB::table('official_entities')->where('id', 'custom-aleppo-id')->value('governorate_id'))->toBe('aleppo')
        ->and(DB::table('official_entities')->where('id', 'gov-suwayda')->value('governorate_id'))->toBe('sweida')
        ->and(DB::table('official_entities')->where('id', 'min-health')->value('governorate_id'))->toBeNull()
        ->and(DB::table('house_members_2026')->where('name_ar', 'نائب أول')->value('governorate_id'))->toBe('deir-ez-zor')
        ->and(DB::table('house_members_2026')->where('name_ar', 'نائب ثانٍ')->value('governorate_id'))->toBe('daraa')
        ->and(DB::table('house_members_2026')->where('name_ar', 'نائب محفوظ')->value('governorate_id'))->toBe('homs');

    // Clean down() and up() round-trip on SQLite
    $migration->down();
    expect(Schema::hasColumn('official_entities', 'governorate_id'))->toBeFalse()
        ->and(Schema::hasColumn('phonebook_entries', 'governorate_id'))->toBeFalse()
        ->and(Schema::hasColumn('phonebook_entries', 'official_entity_id'))->toBeFalse()
        ->and(Schema::hasColumn('house_members_2026', 'governorate_id'))->toBeFalse();

    $migration->up();
    expect(Schema::hasColumn('official_entities', 'governorate_id'))->toBeTrue()
        ->and(Schema::hasColumn('phonebook_entries', 'governorate_id'))->toBeTrue()
        ->and(Schema::hasColumn('phonebook_entries', 'official_entity_id'))->toBeTrue()
        ->and(Schema::hasColumn('house_members_2026', 'governorate_id'))->toBeTrue()
        ->and(DB::table('official_entities')->where('id', 'gov-lattakia')->value('governorate_id'))->toBe('latakia')
        ->and(DB::table('house_members_2026')->where('name_ar', 'نائب أول')->value('governorate_id'))->toBe('deir-ez-zor');
});

it('recomputes or clears HouseMember2026 governorate_id when governorate_ar changes unless governorate_id is explicitly changed', function () {
    $member = HouseMember2026::create([
        'name_ar' => 'عضو قابل للتحديث',
        'governorate_ar' => 'دمشق',
        'status' => 'active',
    ]);
    expect($member->governorate_id)->toBe('damascus');

    // Simulating an admin edit that submits the unchanged previous governorate_id alongside a new governorate_ar
    $member->fill([
        'governorate_ar' => 'حلب',
        'governorate_id' => 'damascus',
    ]);
    $member->save();
    expect($member->fresh()->governorate_id)->toBe('aleppo');

    // Clearing governorate_ar without explicitly changing governorate_id clears governorate_id
    $member->fill([
        'governorate_ar' => null,
        'governorate_id' => 'aleppo',
    ]);
    $member->save();
    expect($member->fresh()->governorate_id)->toBeNull();

    // Explicitly changing governorate_id still overrides auto-derivation
    $member->fill([
        'governorate_ar' => 'دمشق',
        'governorate_id' => 'homs',
    ]);
    $member->save();
    expect($member->fresh()->governorate_id)->toBe('homs');
});

it('does not leak a governorate website tagged for another governorate through legacy slug alias fallback', function () {
    $govCat = OfficialCategory::factory()->create(['id' => 'governorates', 'is_active' => true]);

    $retagged = OfficialEntity::factory()->inCategory($govCat)->create([
        'id' => 'gov-lattakia',
        'governorate_id' => 'tartus',
        'name' => 'Retagged Entity',
        'name_ar' => 'جهة أعيد تعيينها',
        'is_active' => true,
    ]);

    GovWebSite::create([
        'slug' => 'retagged-gov-site',
        'name_ar' => 'موقع جهة أعيد تعيينها',
        'url' => 'https://tartus-retagged.gov.sy',
        'canonical_host' => 'tartus-retagged.gov.sy',
        'category' => 'governorate',
        'official_entity_id' => $retagged->id,
        'is_active' => true,
        'latest_score' => 88,
        'latest_health_status' => 'good',
    ]);

    $service = app(GovernorateDataService::class);
    $latakia = $service->forGovernorate('latakia');
    $tartus = $service->forGovernorate('tartus');

    expect($latakia['govWeb'])->toBeNull()
        ->and($tartus['govWeb'])->not->toBeNull()
        ->and($tartus['govWeb']['slug'])->toBe('retagged-gov-site');
});

it('invalidates PhonebookCache when a linked OfficialEntity is deleted', function () {
    $pbCat = PhonebookCategory::create([
        'id' => 'services-cache-test',
        'label_ar' => 'خدمات',
        'label_en' => 'Services',
        'order_column' => 1,
        'is_active' => true,
    ]);

    $offCat = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    $entity = OfficialEntity::factory()->inCategory($offCat)->create([
        'id' => 'min-delete-cache-test',
        'name' => 'Ministry Delete Test',
        'name_ar' => 'وزارة اختبار الحذف',
        'is_active' => true,
    ]);

    PhonebookEntry::create([
        'id' => 'pb-delete-cache-test',
        'category_id' => $pbCat->id,
        'name_ar' => 'بدالة الوزارة',
        'number' => '011999888',
        'official_entity_id' => $entity->id,
        'order_column' => 1,
        'is_active' => true,
    ]);

    // Warm the phonebook cache first
    $before = collect(PhonebookCache::entries())->firstWhere('id', 'pb-delete-cache-test');
    expect($before['official_entity_id'])->toBe('min-delete-cache-test');

    // Delete the OfficialEntity via service (triggers nullOnDelete + cache flush)
    $superadmin = User::factory()->create(['role' => 'superadmin']);
    app(SyOfficialDirectoryService::class)->deleteEntity(
        Actor::system($superadmin),
        $entity->id,
    );

    $after = collect(PhonebookCache::entries())->firstWhere('id', 'pb-delete-cache-test');
    expect($after['official_entity_id'])->toBeNull();
});
