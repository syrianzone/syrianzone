<?php

use App\Mcp\Tools\Directories\AuditDirectoryParityTool;
use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\DailyScore;
use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\HouseMember2026;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\Poll;
use App\Models\PromiseSpeaker;
use App\Models\User;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicPresenter;
use App\Services\Directories\DirectoryParityService;
use App\Services\GovtCvs\GovtCvPresenter;
use App\Services\GovtCvs\GovtOfficialEditor;
use App\Services\GovtCvs\GovtTenureTracker;
use App\Services\Ministries\MinistryDirectoryService;
use App\Services\Polls\PollEditor;
use App\Services\Polls\PollPresenter;
use App\Services\Promises\PromiseSpeakerService;
use App\Services\Promises\SpeakerDirectory;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Services\SyOfficial\SyOfficialPresenter;
use App\Services\TierlistLeaderboard;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\QueryException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    Cache::flush();
});

it('projects published GovtOfficial rows with socials into /api/v1/syofficial and /syofficial and omits officials without socials', function () {
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true, 'order_column' => 1]);
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true, 'order_column' => 2]);
    $governors = OfficialCategory::factory()->create(['id' => 'governors', 'is_active' => true, 'order_column' => 3]);

    $ministry = OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => 'min-energy',
        'name' => 'Ministry of Energy',
        'name_ar' => 'وزارة الطاقة',
        'socials' => ['website' => 'https://energy.gov.sy'],
        'is_active' => true,
    ]);

    // Legacy people row with NO linked GovtOfficial stays visible until migrated
    OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'legacy-minister',
        'name' => 'Legacy Minister',
        'name_ar' => 'وزير قديم',
        'socials' => ['facebook' => 'https://facebook.com/legacy-minister'],
        'is_active' => true,
    ]);

    // Published official with explicit syofficial_category_id + socials + current tenure
    $minister = GovtOfficial::create([
        'slug' => 'projected-minister',
        'full_name_ar' => 'الدكتور محمد البشير',
        'display_name_ar' => 'محمد البشير',
        'full_name_en' => 'Mohammed Al-Bashir',
        'highest_tier' => 'minister',
        'publish_status' => 'published',
        'published_at' => now(),
        'portrait_url' => 'https://cdn.example.sy/minister.webp',
        'syofficial_category_id' => 'ministers',
        'socials' => [
            'twitter' => 'https://x.com/m_albashir',
            'facebook' => 'https://facebook.com/m.albashir',
        ],
    ]);

    GovtTenure::create([
        'official_id' => $minister->id,
        'institution_id' => $ministry->id,
        'institution_name_ar' => 'وزارة الطاقة',
        'role_title_ar' => 'وزير الطاقة',
        'tier' => 'minister',
        'status' => 'current',
        'started_at' => '2025-03-29',
    ]);

    // Published governor with inferred category (syofficial_category_id = null, socials non-empty, highest_tier = governor)
    GovtOfficial::create([
        'slug' => 'inferred-governor',
        'full_name_ar' => 'عزام الغريب',
        'display_name_ar' => 'عزام الغريب',
        'highest_tier' => 'governor',
        'publish_status' => 'published',
        'published_at' => now(),
        'syofficial_category_id' => null,
        'socials' => ['telegram' => 'https://t.me/aleppo_gov'],
    ]);

    // Published official with NO socials MUST NOT appear in /syofficial
    GovtOfficial::create([
        'slug' => 'no-socials-minister',
        'full_name_ar' => 'وزير بلا حسابات',
        'display_name_ar' => 'وزير بلا حسابات',
        'highest_tier' => 'minister',
        'publish_status' => 'published',
        'published_at' => now(),
        'syofficial_category_id' => 'ministers',
        'socials' => null,
    ]);

    // Draft official with socials MUST NOT appear in /syofficial
    GovtOfficial::create([
        'slug' => 'draft-minister',
        'full_name_ar' => 'وزير مسودة',
        'display_name_ar' => 'وزير مسودة',
        'highest_tier' => 'minister',
        'publish_status' => 'draft',
        'syofficial_category_id' => 'ministers',
        'socials' => ['twitter' => 'https://x.com/draft_minister'],
    ]);

    $api = $this->getJson('/api/v1/syofficial')->assertOk();
    $items = collect($api->json('data.entities'))->keyBy('id');

    expect($items->has('min-energy'))->toBeTrue()
        ->and($items->has('legacy-minister'))->toBeTrue()
        ->and($items->has('official-projected-minister'))->toBeTrue()
        ->and($items->has('official-inferred-governor'))->toBeTrue()
        ->and($items->has('official-no-socials-minister'))->toBeFalse()
        ->and($items->has('official-draft-minister'))->toBeFalse();

    $projected = $items->get('official-projected-minister');
    expect($projected['name'])->toBe('Mohammed Al-Bashir')
        ->and($projected['name_ar'])->toBe('محمد البشير')
        ->and($projected['category'])->toBe('ministers')
        ->and($projected['description_ar'])->toContain('وزير الطاقة')
        ->and($projected['image'])->toBe('https://cdn.example.sy/minister.webp')
        ->and($projected['socials'])->toBe([
            'twitter' => 'https://x.com/m_albashir',
            'facebook' => 'https://facebook.com/m.albashir',
        ]);

    expect($items->get('official-inferred-governor')['category'])->toBe('governors');

    $this->get('/syofficial')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('SyOfficial/Index')
        ->has('initialData', 4)
    );
});

it('enforces the people-category write guard on SyOfficial while still allowing legacy toggle and delete', function () {
    $admin = User::factory()->superadmin()->create();
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);
    $governors = OfficialCategory::factory()->create(['id' => 'governors', 'is_active' => true]);
    $publicFigures = OfficialCategory::factory()->create(['id' => 'public_figures', 'is_active' => true]);

    // Creating in any people category is refused with 422
    foreach (['ministers', 'governors', 'public_figures'] as $peopleCat) {
        $this->actingAs($admin)
            ->postJson('/api/v1/admin/syofficial/entities', [
                'id' => 'person-'.$peopleCat,
                'category_id' => $peopleCat,
                'name' => 'Some Person',
                'name_ar' => 'شخص ما',
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('category_id');
    }

    // Moving a non-people entity into a people category is refused with 422
    $orgEntity = OfficialEntity::factory()->inCategory($ministries)->create(['id' => 'min-test-org']);
    $this->actingAs($admin)
        ->putJson("/api/v1/admin/syofficial/entities/{$orgEntity->id}", [
            'category_id' => 'ministers',
            'name' => 'Moved',
            'name_ar' => 'منقول',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('category_id');

    // Updating a people entity that is linked to a GovtOfficial is refused with 422
    $linkedLegacy = OfficialEntity::factory()->inCategory($ministers)->create(['id' => 'min-linked-legacy']);
    GovtOfficial::create([
        'slug' => 'linked-minister-slug',
        'full_name_ar' => 'وزير مرتبط',
        'display_name_ar' => 'وزير مرتبط',
        'official_entity_id' => $linkedLegacy->id,
    ]);

    $this->actingAs($admin)
        ->putJson("/api/v1/admin/syofficial/entities/{$linkedLegacy->id}", [
            'category_id' => 'ministers',
            'name' => 'Attempt Edit',
            'name_ar' => 'محاولة تعديل',
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('category_id');

    // Toggling and deleting legacy unlinked people rows still works
    $unlinkedLegacy = OfficialEntity::factory()->inCategory($governors)->create([
        'id' => 'gov-unlinked-legacy',
        'is_active' => true,
    ]);

    $service = app(SyOfficialDirectoryService::class);
    $toggled = $service->setEntityActive(Actor::system(), $unlinkedLegacy->id, false);
    expect($toggled->is_active)->toBeFalse();

    $service->deleteEntity(Actor::system(), $unlinkedLegacy->id);
    expect(OfficialEntity::find($unlinkedLegacy->id))->toBeNull();
});

it('saves socials and syofficial_category_id via GovtOfficialEditor, syncs reciprocal links, and busts SyOfficial cache', function () {
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);

    $speaker1 = PromiseSpeaker::factory()->create(['name' => 'متحدث أول']);
    $speaker2 = PromiseSpeaker::factory()->create(['name' => 'متحدث ثاني']);
    $cand1 = Candidate::factory()->create(['poll_id' => $poll->id, 'name' => 'مرشح أول']);
    $cand2 = Candidate::factory()->create(['poll_id' => $poll->id, 'name' => 'مرشح ثاني']);
    $house1 = HouseMember2026::create(['name_ar' => 'نائب أول', 'status' => 'active']);
    $house2 = HouseMember2026::create(['name_ar' => 'نائب ثاني', 'status' => 'active']);

    $editor = app(GovtOfficialEditor::class);
    $tracker = app(GovtTenureTracker::class);
    $presenter = app(SyOfficialPresenter::class);

    // Prime SyOfficial entities cache
    expect(SyOfficialDirectoryService::publicEntities($presenter))->toBe([]);

    // List-shaped socials must be refused
    expect(fn () => $editor->saveOfficial(Actor::system(), null, [
        'full_name_ar' => 'اختبار قائمة',
        'socials' => ['https://x.com/bad_list'],
    ]))->toThrow(ValidationException::class);

    // Save published official with socials + syofficial_category_id + reciprocal links
    $official = $editor->saveOfficial(Actor::system(), null, [
        'full_name_ar' => 'مسؤول موحد للاختبار',
        'syofficial_category_id' => 'ministers',
        'socials' => [
            'twitter' => 'https://x.com/unified_official',
            'instagram' => '',
            'invalid' => 'javascript:alert(1)',
        ],
        'promise_speaker_id' => $speaker1->id,
        'candidate_id' => $cand1->id,
        'house_member_id' => $house1->id,
        'publish_status' => 'published',
    ]);

    expect($official->syofficial_category_id)->toBe('ministers')
        ->and($official->socials)->toBe(['twitter' => 'https://x.com/unified_official'])
        ->and($speaker1->fresh()->govt_official_id)->toBe($official->id)
        ->and($cand1->fresh()->govt_official_id)->toBe($official->id)
        ->and($house1->fresh()->govt_official_id)->toBe($official->id);

    // Cache must have been invalidated so the newly created official appears immediately
    $public = collect(SyOfficialDirectoryService::publicEntities($presenter))->keyBy('id');
    expect($public->has('official-'.$official->slug))->toBeTrue();

    // Adding a tenure invalidates the SyOfficial cache so description_ar updates immediately
    $tracker->saveTenure(Actor::system(), $official, null, [
        'role_title_ar' => 'وزير الاقتصاد',
        'tier' => 'minister',
        'status' => 'current',
        'started_at' => '2025-04-01',
    ]);
    $afterTenure = collect(SyOfficialDirectoryService::publicEntities($presenter))->keyBy('id');
    expect($afterTenure->get('official-'.$official->slug)['description_ar'])->toBe('وزير الاقتصاد');

    // Reassigning links clears old reciprocal govt_official_id and sets new ones
    $editor->saveOfficial(Actor::system(), $official, [
        'promise_speaker_id' => $speaker2->id,
        'candidate_id' => $cand2->id,
        'house_member_id' => $house2->id,
    ]);

    expect($speaker1->fresh()->govt_official_id)->toBeNull()
        ->and($speaker2->fresh()->govt_official_id)->toBe($official->id)
        ->and($cand1->fresh()->govt_official_id)->toBeNull()
        ->and($cand2->fresh()->govt_official_id)->toBe($official->id)
        ->and($house1->fresh()->govt_official_id)->toBeNull()
        ->and($house2->fresh()->govt_official_id)->toBe($official->id);

    // Archiving official busts SyOfficial cache and removes it from public directory
    $editor->archive(Actor::system(), $official->fresh());
    $afterArchive = collect(SyOfficialDirectoryService::publicEntities($presenter))->keyBy('id');
    expect($afterArchive->has('official-'.$official->slug))->toBeFalse();
});

it('resolves govt_official refs in SpeakerDirectory and inherits portrait and X handle on PromiseSpeaker, Candidate, and HouseMember2026', function () {
    $official = GovtOfficial::create([
        'slug' => 'minister-farouk',
        'full_name_ar' => 'الدكتور فاروق الشامي',
        'display_name_ar' => 'فاروق الشامي',
        'portrait_url' => 'https://cdn.example.sy/farouk.webp',
        'socials' => ['twitter' => 'https://x.com/farouk_shami'],
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtTenure::create([
        'official_id' => $official->id,
        'role_title_ar' => 'وزير المالية',
        'tier' => 'minister',
        'status' => 'current',
    ]);

    // 1. SpeakerDirectory searches and resolves govt_official:{uuid} idempotently
    $speakerDir = app(SpeakerDirectory::class);
    $results = $speakerDir->search('فاروق');
    $match = collect($results)->firstWhere('source', 'govt_official');

    expect($match)->not->toBeNull()
        ->and($match['ref'])->toBe('govt_official:'.$official->id)
        ->and($match['image'])->toBe('https://cdn.example.sy/farouk.webp');

    $resolved1 = $speakerDir->resolve('govt_official:'.$official->id);
    $resolved2 = $speakerDir->resolve('govt_official:'.$official->id);

    expect($resolved1->id)->toBe($resolved2->id)
        ->and($resolved1->govt_official_id)->toBe($official->id)
        ->and($official->fresh()->promise_speaker_id)->toBe($resolved1->id)
        ->and($resolved1->resolvedImage())->toBe('https://cdn.example.sy/farouk.webp')
        ->and($resolved1->resolvedXHandle())->toBe('farouk_shami');

    // Direct PromiseSpeakerService creation with govt_official_id
    $official2 = GovtOfficial::create([
        'slug' => 'minister-salma',
        'full_name_ar' => 'سلمى الحسن',
        'display_name_ar' => 'سلمى الحسن',
        'portrait_url' => 'https://cdn.example.sy/salma.webp',
        'socials' => ['twitter' => 'https://x.com/salma_hassan'],
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $speakerService = app(PromiseSpeakerService::class);
    $createdSpeaker = $speakerService->create(Actor::system(), [
        'name' => 'سلمى الحسن',
        'govt_official_id' => $official2->id,
    ]);
    expect($createdSpeaker->govt_official_id)->toBe($official2->id)
        ->and($official2->fresh()->promise_speaker_id)->toBe($createdSpeaker->id)
        ->and($createdSpeaker->toAdminPayload()['image'])->toBe('https://cdn.example.sy/salma.webp')
        ->and($createdSpeaker->toAdminPayload()['xHandle'])->toBe('salma_hassan');

    // 2. PollEditor + PollPresenter + TierlistLeaderboard inherit portrait & X handle from GovtOfficial
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);
    $group = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'key' => 'ministers', 'is_active' => true]);
    $pollEditor = app(PollEditor::class);
    $candidate = $pollEditor->createCandidate(Actor::system(), [
        'poll_id' => $poll->id,
        'candidate_group_id' => $group->id,
        'govt_official_id' => $official->id,
        'name' => 'فاروق الشامي',
        'title' => 'وزير المالية',
        'image_url' => null,
        'x_handle' => null,
    ]);

    expect($candidate->govt_official_id)->toBe($official->id)
        ->and($official->fresh()->candidate_id)->toBe($candidate->id);

    $presented = app(PollPresenter::class)->candidate($candidate);
    expect($presented['govt_official_id'])->toBe($official->id)
        ->and($presented['image_url'])->toBe('https://cdn.example.sy/farouk.webp')
        ->and($presented['x_handle'])->toBe('farouk_shami');

    DailyScore::create([
        'poll_id' => $poll->id,
        'candidate_id' => $candidate->id,
        'day' => now()->toDateString(),
        'votes' => 10,
        'score' => 50,
    ]);

    $board = app(TierlistLeaderboard::class)->publicPayload($poll, 'active');
    expect($board['rankings']['ministers'][0]['imageUrl'])->toBe('https://cdn.example.sy/farouk.webp')
        ->and($board['rankings']['ministers'][0]['xHandle'])->toBe('farouk_shami');

    // 3. CivicEditor + CivicPresenter persist and expose govt_official_id on HouseMember2026
    $civicEditor = app(CivicEditor::class);
    $member = $civicEditor->createMember(Actor::system(), [
        'name_ar' => 'فاروق الشامي',
        'govt_official_id' => $official->id,
    ]);

    expect($member->govt_official_id)->toBe($official->id)
        ->and($official->fresh()->house_member_id)->toBe($member->id)
        ->and(app(CivicPresenter::class)->houseMember($member)['govt_official_id'])->toBe($official->id);
});

it('prefers live current GovtTenure over static ministries.json for current_holder without duplicating holders', function () {
    $service = app(MinistryDirectoryService::class);
    $rawFinance = $service->findRaw('finance');
    expect($rawFinance)->not->toBeNull()
        ->and($rawFinance['official_entity_id'])->not->toBeEmpty();

    $entityId = (string) $rawFinance['official_entity_id'];
    $ministries = OfficialCategory::factory()->create(['id' => 'ministries', 'is_active' => true]);
    OfficialEntity::factory()->inCategory($ministries)->create([
        'id' => $entityId,
        'name' => 'Ministry of Finance',
        'name_ar' => 'وزارة المالية',
    ]);

    // Create a live published replacement minister with a current tenure on finance's institution_id
    $newMinister = GovtOfficial::create([
        'slug' => 'live-finance-minister',
        'full_name_ar' => 'وزير المالية الحي الجديد',
        'display_name_ar' => 'وزير المالية الحي الجديد',
        'bio_summary_ar' => 'سيرة مختصرة من قاعدة البيانات.',
        'portrait_url' => 'https://cdn.example.sy/live-finance.webp',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
        'cv_completeness' => 'partial_bio',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    GovtTenure::create([
        'official_id' => $newMinister->id,
        'institution_id' => $entityId,
        'institution_name_ar' => 'وزارة المالية',
        'role_title_ar' => 'وزير المالية',
        'tier' => 'minister',
        'government_phase' => 'transitional_2025',
        'status' => 'current',
        'started_at' => '2026-06-01',
        'start_decree_ref' => 'مرسوم رقم 99 لعام 2026',
    ]);

    $show = $service->showPayload('finance');
    expect($show)->not->toBeNull()
        ->and($show['ministry']['current_holder']['name'])->toBe('وزير المالية الحي الجديد')
        ->and($show['ministry']['current_holder']['govtcvs_slug'])->toBe('live-finance-minister')
        ->and($show['ministry']['current_holder']['portrait_url'])->toBe('https://cdn.example.sy/live-finance.webp')
        ->and($show['ministry']['current_holder']['decree'])->toBe('مرسوم رقم 99 لعام 2026')
        ->and($show['ministry']['current_holder']['is_current'])->toBeTrue();

    // Only one holder in holders should have is_current = true, and no duplicates of live-finance-minister
    $currentHolders = collect($show['ministry']['holders'])->where('is_current', true);
    $matchingSlugHolders = collect($show['ministry']['holders'])->where('govtcvs_slug', 'live-finance-minister');
    expect($currentHolders)->toHaveCount(1)
        ->and($matchingSlugHolders)->toHaveCount(1);

    // Index payload reflects the same live current_holder
    $index = $service->indexPayload();
    $financeRow = collect($index['all_ministries'])->firstWhere('slug', 'finance');
    expect($financeRow['current_holder']['govtcvs_slug'])->toBe('live-finance-minister');
});

it('runs syofficial:migrate-people-to-govtcvs in dry-run and --apply modes idempotently', function () {
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);

    $linkedEntity = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'min-mig-linked',
        'name_ar' => 'وزير للترحيل',
        'socials' => [
            'facebook' => 'https://facebook.com/migrated',
            'twitter' => 'https://x.com/migrated_legacy',
        ],
        'is_active' => true,
    ]);

    $unlinkedEntity = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'min-mig-unlinked',
        'name_ar' => 'وزير بلا سيرة',
        'socials' => ['facebook' => 'https://facebook.com/unlinked'],
        'is_active' => true,
    ]);

    $official = GovtOfficial::create([
        'slug' => 'mig-linked-official',
        'full_name_ar' => 'وزير للترحيل',
        'display_name_ar' => 'وزير للترحيل',
        'official_entity_id' => $linkedEntity->id,
        'socials' => ['twitter' => 'https://x.com/canonical_keep'],
        'syofficial_category_id' => null,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    // Dry-run leaves DB untouched
    $exitDry = Artisan::call('syofficial:migrate-people-to-govtcvs');
    $outDry = Artisan::output();
    expect($exitDry)->toBe(0)
        ->and($outDry)->toContain('linked_ready')
        ->and($outDry)->toContain('unlinked_needs_cv')
        ->and($linkedEntity->fresh()->is_active)->toBeTrue()
        ->and($official->fresh()->syofficial_category_id)->toBeNull();

    // Prime SyOfficial cache before --apply
    SyOfficialDirectoryService::publicEntities(app(SyOfficialPresenter::class));

    // Apply copies missing socials & category, deactivates linked legacy entity, leaves unlinked active
    $exitApply = Artisan::call('syofficial:migrate-people-to-govtcvs', ['--apply' => true]);
    expect($exitApply)->toBe(0)
        ->and($linkedEntity->fresh()->is_active)->toBeFalse()
        ->and($unlinkedEntity->fresh()->is_active)->toBeTrue()
        ->and($official->fresh()->syofficial_category_id)->toBe('ministers')
        ->and($official->fresh()->socials)->toBe([
            'twitter' => 'https://x.com/canonical_keep',
            'facebook' => 'https://facebook.com/migrated',
        ]);

    // Idempotent second --apply does not fail or touch unlinked entity
    $exitSecond = Artisan::call('syofficial:migrate-people-to-govtcvs', ['--apply' => true]);
    expect($exitSecond)->toBe(0)
        ->and($unlinkedEntity->fresh()->is_active)->toBeTrue();
});

it('reports legacy SyOfficial people entities and unlinked speakers/candidates in DirectoryParityService and MCP tool', function () {
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);

    $legacyLinked = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'legacy-p-1',
        'name_ar' => 'الدكتور سامي العلي',
        'is_active' => true,
    ]);
    $legacyUnlinked = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'legacy-p-2',
        'name_ar' => 'شخصية قديمة',
        'is_active' => true,
    ]);

    $official = GovtOfficial::create([
        'slug' => 'sami-al-ali',
        'full_name_ar' => 'الدكتور سامي العلي',
        'display_name_ar' => 'سامي العلي',
        'official_entity_id' => $legacyLinked->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $unlinkedSpeaker = PromiseSpeaker::factory()->create([
        'name' => 'سامي العلي',
        'status' => 'approved',
        'govt_official_id' => null,
    ]);

    $unlinkedCandidate = Candidate::factory()->create([
        'poll_id' => $poll->id,
        'name' => 'سامي العلي',
        'status' => 'active',
        'govt_official_id' => null,
    ]);

    $report = app(DirectoryParityService::class)->auditParity();

    expect($report['summary']['legacy_syofficial_people_entities'])->toBe(2)
        ->and($report['summary']['unlinked_promise_speakers'])->toBe(1)
        ->and($report['summary']['unlinked_candidates'])->toBe(1);

    $legacyById = collect($report['legacy_syofficial_people_entities'])->keyBy('official_entity_id');
    expect($legacyById->get('legacy-p-1')['has_linked_official'])->toBeTrue()
        ->and($legacyById->get('legacy-p-1')['linked_govt_official_slug'])->toBe('sami-al-ali')
        ->and($legacyById->get('legacy-p-2')['has_linked_official'])->toBeFalse()
        ->and($legacyById->get('legacy-p-2')['linked_govt_official_id'])->toBeNull();

    expect($report['unlinked_promise_speakers'][0]['promise_speaker_id'])->toBe($unlinkedSpeaker->id)
        ->and($report['unlinked_promise_speakers'][0]['suggested_govt_official_id'])->toBe($official->id)
        ->and($report['unlinked_candidates'][0]['candidate_id'])->toBe($unlinkedCandidate->id)
        ->and($report['unlinked_candidates'][0]['suggested_govt_official_id'])->toBe($official->id);

    // Artisan command prints the new checks without failing
    $exit = Artisan::call('directory:audit-parity');
    $out = Artisan::output();
    expect($exit)->toBe(0)
        ->and($out)->toContain('Legacy SyOfficial people entities')
        ->and($out)->toContain('sami-al-ali');

    // AuditDirectoryParityTool outputSchema declares the new fields
    $tool = app(AuditDirectoryParityTool::class);
    $outputSchema = $tool->toArray()['outputSchema']['properties'] ?? [];
    expect($outputSchema)->toHaveKeys([
        'legacy_syofficial_people_entities',
        'unlinked_promise_speakers',
        'unlinked_candidates',
    ]);
});

it('keeps removed and cleared socials from returning via linked legacy records and strips x_handle from adminDetail', function () {
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);
    $deactivatedLegacy = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'deactivated-minister-entity',
        'name_ar' => 'وزير مرحّل',
        'socials' => [
            'facebook' => 'https://facebook.com/legacy-minister',
            'twitter' => 'https://x.com/legacy_minister',
            'telegram' => 'https://t.me/legacy_minister',
        ],
        'is_active' => false,
    ]);

    $official = GovtOfficial::create([
        'slug' => 'minister-remove-socials',
        'full_name_ar' => 'وزير اختبار الحذف',
        'display_name_ar' => 'وزير اختبار الحذف',
        'official_entity_id' => $deactivatedLegacy->id,
        'syofficial_category_id' => 'ministers',
        'socials' => [
            'facebook' => 'https://facebook.com/legacy-minister',
            'twitter' => 'https://x.com/legacy_minister',
        ],
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $presenter = app(GovtCvPresenter::class);
    $adminDetail = $presenter->adminDetail($official->fresh());
    $publicDetail = $presenter->publicDetail($official->fresh());

    // adminDetail omits synthetic x_handle while publicDetail keeps it
    expect((array) $adminDetail['socials'])->toBe([
        'facebook' => 'https://facebook.com/legacy-minister',
        'twitter' => 'https://x.com/legacy_minister',
    ])
        ->and((array) $adminDetail['socials'])->not->toHaveKey('x_handle')
        ->and((array) $publicDetail['socials'])->toHaveKey('x_handle', 'legacy_minister');

    // Removing facebook via HTTP admin API MUST NOT restore facebook or telegram from deactivated OfficialEntity
    $admin = User::factory()->superadmin()->create();
    $this->actingAs($admin)
        ->putJson("/api/v1/admin/govtcvs/officials/{$official->id}", [
            'socials' => [
                'twitter' => 'https://x.com/legacy_minister',
            ],
        ])
        ->assertOk()
        ->assertJsonPath('data.socials', [
            'twitter' => 'https://x.com/legacy_minister',
        ]);

    $official->refresh();
    expect($official->socials)->toBe(['twitter' => 'https://x.com/legacy_minister'])
        ->and($official->syOfficialSocials())->toBe(['twitter' => 'https://x.com/legacy_minister']);

    // Clearing ALL accounts with `{}` persists `[]` (NOT null) and removes official from /syofficial
    $this->actingAs($admin)
        ->putJson("/api/v1/admin/govtcvs/officials/{$official->id}", [
            'socials' => [],
        ])
        ->assertOk();

    $official->refresh();
    expect($official->socials)->toBe([])
        ->and($official->resolvedSocials())->toBe([])
        ->and($official->syOfficialSocials())->toBe([]);

    $publicSyOfficial = collect(SyOfficialDirectoryService::publicEntities(app(SyOfficialPresenter::class)))->keyBy('id');
    expect($publicSyOfficial->has('official-'.$official->slug))->toBeFalse();

    // Unknown/synthetic keys (e.g. x_handle) and list-shaped payloads are rejected with 422
    $this->actingAs($admin)
        ->putJson("/api/v1/admin/govtcvs/officials/{$official->id}", [
            'socials' => ['x_handle' => 'legacy_minister'],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('socials');

    $this->actingAs($admin)
        ->putJson("/api/v1/admin/govtcvs/officials/{$official->id}", [
            'socials' => ['https://x.com/list_item'],
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('socials');
});

it('keeps bidirectional people links synchronized across Candidate, PromiseSpeaker, HouseMember2026, and GovtOfficial', function () {
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);

    $officialA = GovtOfficial::create([
        'slug' => 'official-link-a',
        'full_name_ar' => 'مسؤول أ',
        'display_name_ar' => 'مسؤول أ',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);
    $officialB = GovtOfficial::create([
        'slug' => 'official-link-b',
        'full_name_ar' => 'مسؤول ب',
        'display_name_ar' => 'مسؤول ب',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    // 1. Candidate: A -> B (displacing existing candidate on B) -> null
    $pollEditor = app(PollEditor::class);
    $cand1 = $pollEditor->createCandidate(Actor::system(), [
        'poll_id' => $poll->id,
        'name' => 'مرشح 1',
        'govt_official_id' => $officialA->id,
    ]);
    $cand2 = $pollEditor->createCandidate(Actor::system(), [
        'poll_id' => $poll->id,
        'name' => 'مرشح 2',
        'govt_official_id' => $officialB->id,
    ]);

    expect($officialA->fresh()->candidate_id)->toBe($cand1->id)
        ->and($officialB->fresh()->candidate_id)->toBe($cand2->id);

    $pollEditor->updateCandidate(Actor::system(), $cand1, ['govt_official_id' => $officialB->id]);
    expect($cand1->fresh()->govt_official_id)->toBe($officialB->id)
        ->and($cand2->fresh()->govt_official_id)->toBeNull()
        ->and($officialA->fresh()->candidate_id)->toBeNull()
        ->and($officialB->fresh()->candidate_id)->toBe($cand1->id);

    $pollEditor->updateCandidate(Actor::system(), $cand1, ['govt_official_id' => null]);
    expect($cand1->fresh()->govt_official_id)->toBeNull()
        ->and($officialB->fresh()->candidate_id)->toBeNull();

    // 2. PromiseSpeaker: A -> B (displacing existing speaker on B without unique violation) -> null
    $speakerService = app(PromiseSpeakerService::class);
    $speaker1 = $speakerService->create(Actor::system(), [
        'name' => 'متحدث 1',
        'govt_official_id' => $officialA->id,
    ]);
    $speaker2 = $speakerService->create(Actor::system(), [
        'name' => 'متحدث 2',
        'govt_official_id' => $officialB->id,
    ]);

    expect($officialA->fresh()->promise_speaker_id)->toBe($speaker1->id)
        ->and($officialB->fresh()->promise_speaker_id)->toBe($speaker2->id);

    $speakerService->update(Actor::system(), $speaker1, [
        'name' => 'متحدث 1',
        'govt_official_id' => $officialB->id,
    ]);
    expect($speaker1->fresh()->govt_official_id)->toBe($officialB->id)
        ->and($speaker2->fresh()->govt_official_id)->toBeNull()
        ->and($officialA->fresh()->promise_speaker_id)->toBeNull()
        ->and($officialB->fresh()->promise_speaker_id)->toBe($speaker1->id);

    $speakerService->update(Actor::system(), $speaker1, [
        'name' => 'متحدث 1',
        'govt_official_id' => null,
    ]);
    expect($speaker1->fresh()->govt_official_id)->toBeNull()
        ->and($officialB->fresh()->promise_speaker_id)->toBeNull();

    // 3. HouseMember2026: A -> B (displacing existing member on B) -> null
    $civicEditor = app(CivicEditor::class);
    $member1 = $civicEditor->createMember(Actor::system(), [
        'name_ar' => 'نائب 1',
        'govt_official_id' => $officialA->id,
    ]);
    $member2 = $civicEditor->createMember(Actor::system(), [
        'name_ar' => 'نائب 2',
        'govt_official_id' => $officialB->id,
    ]);

    expect($officialA->fresh()->house_member_id)->toBe($member1->id)
        ->and($officialB->fresh()->house_member_id)->toBe($member2->id);

    $civicEditor->updateMember(Actor::system(), $member1, ['govt_official_id' => $officialB->id]);
    expect($member1->fresh()->govt_official_id)->toBe($officialB->id)
        ->and($member2->fresh()->govt_official_id)->toBeNull()
        ->and($officialA->fresh()->house_member_id)->toBeNull()
        ->and($officialB->fresh()->house_member_id)->toBe($member1->id);

    $civicEditor->updateMember(Actor::system(), $member1, ['govt_official_id' => null]);
    expect($member1->fresh()->govt_official_id)->toBeNull()
        ->and($officialB->fresh()->house_member_id)->toBeNull();
});

it('refuses to deactivate legacy SyOfficial people rows when linked GovtOfficial is draft, archived, or lacks public socials', function () {
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);
    $governors = OfficialCategory::factory()->create(['id' => 'governors', 'is_active' => false]);

    $draftEntity = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'legacy-draft-person',
        'name_ar' => 'مسؤول مسودة',
        'socials' => ['twitter' => 'https://x.com/draft_legacy'],
        'is_active' => true,
    ]);
    GovtOfficial::create([
        'slug' => 'linked-draft-official',
        'full_name_ar' => 'مسؤول مسودة',
        'display_name_ar' => 'مسؤول مسودة',
        'official_entity_id' => $draftEntity->id,
        'socials' => ['twitter' => 'https://x.com/draft_legacy'],
        'publish_status' => 'draft',
    ]);

    $archivedEntity = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'legacy-archived-person',
        'name_ar' => 'مسؤول مؤرشف',
        'socials' => ['twitter' => 'https://x.com/archived_legacy'],
        'is_active' => true,
    ]);
    GovtOfficial::create([
        'slug' => 'linked-archived-official',
        'full_name_ar' => 'مسؤول مؤرشف',
        'display_name_ar' => 'مسؤول مؤرشف',
        'official_entity_id' => $archivedEntity->id,
        'socials' => ['twitter' => 'https://x.com/archived_legacy'],
        'publish_status' => 'archived',
    ]);

    $noSocialsEntity = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'legacy-no-socials-person',
        'name_ar' => 'مسؤول بلا روابط',
        'socials' => [],
        'is_active' => true,
    ]);
    GovtOfficial::create([
        'slug' => 'linked-no-socials-official',
        'full_name_ar' => 'مسؤول بلا روابط',
        'display_name_ar' => 'مسؤول بلا روابط',
        'official_entity_id' => $noSocialsEntity->id,
        'socials' => [],
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $inactiveCatEntity = OfficialEntity::factory()->inCategory($governors)->create([
        'id' => 'legacy-inactive-cat-person',
        'name_ar' => 'محافظ تصنيف متوقف',
        'socials' => ['facebook' => 'https://facebook.com/inactive-cat'],
        'is_active' => true,
    ]);
    GovtOfficial::create([
        'slug' => 'linked-inactive-cat-official',
        'full_name_ar' => 'محافظ تصنيف متوقف',
        'display_name_ar' => 'محافظ تصنيف متوقف',
        'official_entity_id' => $inactiveCatEntity->id,
        'socials' => ['facebook' => 'https://facebook.com/inactive-cat'],
        'publish_status' => 'published',
        'published_at' => now(),
    ]);

    $exit = Artisan::call('syofficial:migrate-people-to-govtcvs', ['--apply' => true]);
    $out = Artisan::output();

    expect($exit)->toBe(0)
        ->and($out)->toContain('draft_or_archived')
        ->and($out)->toContain('no_public_socials')
        ->and($out)->toContain('inactive_category')
        ->and($draftEntity->fresh()->is_active)->toBeTrue()
        ->and($archivedEntity->fresh()->is_active)->toBeTrue()
        ->and($noSocialsEntity->fresh()->is_active)->toBeTrue()
        ->and($inactiveCatEntity->fresh()->is_active)->toBeTrue();
});

it('deduplicates SpeakerDirectory resolution across candidate, official entity, house member, and govt_official refs in any order', function () {
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);
    $group = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'key' => 'ministers', 'is_active' => true]);
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);
    $speakerDir = app(SpeakerDirectory::class);

    // Order A: resolve candidate:{id} FIRST, then govt_official:{id} -> MUST return same PromiseSpeaker
    $official1 = GovtOfficial::create([
        'slug' => 'dedup-order-a',
        'full_name_ar' => 'مسؤول ترتيب أ',
        'display_name_ar' => 'مسؤول ترتيب أ',
        'publish_status' => 'published',
        'published_at' => now(),
    ]);
    $candidate1 = Candidate::factory()->create([
        'poll_id' => $poll->id,
        'candidate_group_id' => $group->id,
        'govt_official_id' => $official1->id,
        'name' => 'مسؤول ترتيب أ',
        'status' => 'active',
    ]);
    $official1->update(['candidate_id' => $candidate1->id]);

    $fromCandFirst = $speakerDir->resolve('candidate:'.$candidate1->id);
    $fromOfficialSecond = $speakerDir->resolve('govt_official:'.$official1->id);

    expect($fromCandFirst->id)->toBe($fromOfficialSecond->id)
        ->and($fromOfficialSecond->govt_official_id)->toBe($official1->id)
        ->and($fromOfficialSecond->candidate_id)->toBe($candidate1->id)
        ->and($official1->fresh()->promise_speaker_id)->toBe($fromCandFirst->id)
        ->and(PromiseSpeaker::where('govt_official_id', $official1->id)->count())->toBe(1);

    // Order B: resolve govt_official:{id} FIRST, then candidate:{id}, official:{id}, house:{id} -> MUST return same PromiseSpeaker
    $entity2 = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'dedup-entity-b',
        'name_ar' => 'مسؤول ترتيب ب',
        'is_active' => true,
    ]);
    $house2 = HouseMember2026::create([
        'name_ar' => 'مسؤول ترتيب ب',
        'status' => 'active',
    ]);
    $official2 = GovtOfficial::create([
        'slug' => 'dedup-order-b',
        'full_name_ar' => 'مسؤول ترتيب ب',
        'display_name_ar' => 'مسؤول ترتيب ب',
        'official_entity_id' => $entity2->id,
        'house_member_id' => $house2->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);
    $house2->update(['govt_official_id' => $official2->id]);
    $candidate2 = Candidate::factory()->create([
        'poll_id' => $poll->id,
        'candidate_group_id' => $group->id,
        'govt_official_id' => $official2->id,
        'name' => 'مسؤول ترتيب ب',
        'status' => 'active',
    ]);
    $official2->update(['candidate_id' => $candidate2->id]);

    $fromOfficialFirst = $speakerDir->resolve('govt_official:'.$official2->id);
    $fromCandSecond = $speakerDir->resolve('candidate:'.$candidate2->id);
    $fromEntityThird = $speakerDir->resolve('official:'.$entity2->id);
    $fromHouseFourth = $speakerDir->resolve('house:'.$house2->id);

    expect($fromCandSecond->id)->toBe($fromOfficialFirst->id)
        ->and($fromEntityThird->id)->toBe($fromOfficialFirst->id)
        ->and($fromHouseFourth->id)->toBe($fromOfficialFirst->id)
        ->and(PromiseSpeaker::where('govt_official_id', $official2->id)->count())->toBe(1);

    // Unique constraint on promise_speakers.govt_official_id enforces single speaker per official at DB level
    expect(fn () => PromiseSpeaker::factory()->create(['govt_official_id' => $official2->id]))
        ->toThrow(QueryException::class);
});

it('eager-loads GovtOfficial media relations in VotingDataController without N+1 queries', function () {
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);
    $group = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'key' => 'ministers', 'is_active' => true]);
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);

    for ($i = 1; $i <= 5; $i++) {
        $entity = OfficialEntity::factory()->inCategory($ministers)->create([
            'id' => "eager-ent-{$i}",
            'image' => "https://cdn.example.sy/eager-{$i}.webp",
            'socials' => null,
        ]);
        $house = HouseMember2026::create([
            'name_ar' => "نائب {$i}",
            'twitter_url' => "https://x.com/eager_handle_{$i}",
            'status' => 'active',
        ]);
        $speaker = PromiseSpeaker::factory()->create([
            'name' => "متحدث {$i}",
            'image_url' => null,
            'x_handle' => null,
        ]);
        $official = GovtOfficial::create([
            'slug' => "eager-official-{$i}",
            'full_name_ar' => "مسؤول {$i}",
            'display_name_ar' => "مسؤول {$i}",
            'portrait_url' => null,
            'socials' => null,
            'official_entity_id' => $entity->id,
            'house_member_id' => $house->id,
            'promise_speaker_id' => $speaker->id,
            'publish_status' => 'published',
            'published_at' => now(),
        ]);

        Candidate::factory()->create([
            'poll_id' => $poll->id,
            'candidate_group_id' => $group->id,
            'govt_official_id' => $official->id,
            'name' => "مرشح {$i}",
            'image_url' => null,
            'x_handle' => null,
            'status' => 'active',
            'sort' => $i,
        ]);
    }

    DB::flushQueryLog();
    DB::enableQueryLog();

    $res = $this->getJson("/api/v1/polls/{$poll->slug}/candidates")->assertOk();
    $queries = DB::getQueryLog();
    DB::disableQueryLog();

    $items = collect($res->json('data'));
    expect($items)->toHaveCount(5)
        ->and($items->first()['image_url'])->toBe('https://cdn.example.sy/eager-1.webp')
        ->and($items->first()['x_handle'])->toBe('eager_handle_1')
        // Constant query count (poll + disabled groups + candidates + eager loads), well below N+1
        ->and(count($queries))->toBeLessThanOrEqual(12);
});

it('scopes Phase 3 sections in DirectoryParityService::auditParity strictly to authorized modules', function () {
    $ministers = OfficialCategory::factory()->create(['id' => 'ministers', 'is_active' => true]);
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);

    $legacy = OfficialEntity::factory()->inCategory($ministers)->create([
        'id' => 'scoped-legacy-person',
        'name_ar' => 'الدكتور ناصر العلي',
        'is_active' => true,
    ]);
    GovtOfficial::create([
        'slug' => 'nasser-al-ali',
        'full_name_ar' => 'الدكتور ناصر العلي',
        'display_name_ar' => 'ناصر العلي',
        'official_entity_id' => $legacy->id,
        'publish_status' => 'published',
        'published_at' => now(),
    ]);
    PromiseSpeaker::factory()->create([
        'name' => 'ناصر العلي',
        'status' => 'approved',
        'govt_official_id' => null,
    ]);
    Candidate::factory()->create([
        'poll_id' => $poll->id,
        'name' => 'ناصر العلي',
        'status' => 'active',
        'govt_official_id' => null,
    ]);

    $parity = app(DirectoryParityService::class);
    $actorFor = static fn (User $user): Actor => Actor::fromRequest(
        Request::create('/')->setUserResolver(static fn (): User => $user),
    );

    // 1. Abroad-only actor sees 0 for all three Phase 3 sections
    $abroadOnly = $actorFor(User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::ABROAD_EDIT]]));
    $abroadReport = $parity->auditParity($parity->allowedModulesFor($abroadOnly));
    expect($abroadReport['summary']['legacy_syofficial_people_entities'])->toBe(0)
        ->and($abroadReport['summary']['unlinked_promise_speakers'])->toBe(0)
        ->and($abroadReport['summary']['unlinked_candidates'])->toBe(0);

    // 2. SyOfficial-only actor sees legacy_syofficial_people_entities WITHOUT linked GovtOfficial details, and 0 speakers/candidates
    $syOfficialOnly = $actorFor(User::factory()->create(['role' => 'user', 'permissions' => [PermissionCatalogue::SYOFFICIAL_EDIT]]));
    $syOfficialReport = $parity->auditParity($parity->allowedModulesFor($syOfficialOnly));
    expect($syOfficialReport['summary']['legacy_syofficial_people_entities'])->toBe(1)
        ->and($syOfficialReport['legacy_syofficial_people_entities'][0]['has_linked_official'])->toBeFalse()
        ->and($syOfficialReport['legacy_syofficial_people_entities'][0]['linked_govt_official_id'])->toBeNull()
        ->and($syOfficialReport['summary']['unlinked_promise_speakers'])->toBe(0)
        ->and($syOfficialReport['summary']['unlinked_candidates'])->toBe(0);

    // 3. GovtCvs + Promises actor sees unlinked_promise_speakers, NOT unlinked_candidates or legacy SyOfficial
    $govtAndPromises = $actorFor(User::factory()->create([
        'role' => 'user',
        'permissions' => [PermissionCatalogue::GOVTCVS_VIEW, PermissionCatalogue::PROMISES_SPEAKERS],
    ]));
    $gpReport = $parity->auditParity($parity->allowedModulesFor($govtAndPromises));
    expect($gpReport['summary']['legacy_syofficial_people_entities'])->toBe(0)
        ->and($gpReport['summary']['unlinked_promise_speakers'])->toBe(1)
        ->and($gpReport['summary']['unlinked_candidates'])->toBe(0);

    // 4. GovtCvs + Polls actor sees unlinked_candidates, NOT unlinked_promise_speakers
    $govtAndPolls = $actorFor(User::factory()->create([
        'role' => 'user',
        'permissions' => [PermissionCatalogue::GOVTCVS_VIEW, PermissionCatalogue::POLLS_EDIT],
    ]));
    $gPollReport = $parity->auditParity($parity->allowedModulesFor($govtAndPolls));
    expect($gPollReport['summary']['legacy_syofficial_people_entities'])->toBe(0)
        ->and($gPollReport['summary']['unlinked_promise_speakers'])->toBe(0)
        ->and($gPollReport['summary']['unlinked_candidates'])->toBe(1);
});
