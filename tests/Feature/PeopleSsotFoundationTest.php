<?php

use App\Models\Candidate;
use App\Models\GovtOfficial;
use App\Models\HouseMember2026;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\Poll;
use App\Models\PromiseSpeaker;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

test('people ssot migration down, up backfill, and idempotent re-run work cleanly', function () {
    $originalDefault = config('database.default');
    $tmpDb = tempnam(sys_get_temp_dir(), 'people_ssot_mig_').'.sqlite';
    touch($tmpDb);

    config()->set('database.connections.sqlite_people_mig', [
        'driver' => 'sqlite',
        'database' => $tmpDb,
        'prefix' => '',
        'foreign_key_constraints' => true,
    ]);
    config()->set('database.default', 'sqlite_people_mig');
    DB::purge('sqlite_people_mig');

    try {
        Artisan::call('migrate', ['--database' => 'sqlite_people_mig', '--force' => true]);
        Artisan::call('migrate:rollback', ['--database' => 'sqlite_people_mig', '--step' => 1, '--force' => true]);

        expect(Schema::hasColumn('govt_officials', 'socials'))->toBeFalse()
            ->and(Schema::hasColumn('govt_officials', 'syofficial_category_id'))->toBeFalse()
            ->and(Schema::hasColumn('promise_speakers', 'govt_official_id'))->toBeFalse()
            ->and(Schema::hasColumn('candidates', 'govt_official_id'))->toBeFalse()
            ->and(Schema::hasColumn('house_members_2026', 'govt_official_id'))->toBeFalse();

        $ministersCategory = OfficialCategory::factory()->create(['id' => 'ministers']);
        $ministriesCategory = OfficialCategory::factory()->create(['id' => 'ministries']);

        $ministerEntity = OfficialEntity::factory()->inCategory($ministersCategory)->create([
            'id' => 'min-test-person',
            'socials' => [
                'facebook' => 'https://facebook.com/minister',
                'twitter' => 'https://x.com/minister',
            ],
        ]);

        $emptySocialsEntity = OfficialEntity::factory()->inCategory($ministriesCategory)->create([
            'id' => 'min-empty-socials',
            'socials' => [],
        ]);

        $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);
        $candidate = Candidate::factory()->create(['poll_id' => $poll->id]);
        $speaker = PromiseSpeaker::factory()->create();
        $houseMember = HouseMember2026::create([
            'name_ar' => 'عضو مجلس',
            'status' => 'active',
        ]);

        $officialId1 = (string) Str::uuid();
        DB::table('govt_officials')->insert([
            'id' => $officialId1,
            'slug' => 'minister-ssot-test',
            'full_name_ar' => 'وزير اختبار',
            'display_name_ar' => 'وزير اختبار',
            'official_entity_id' => $ministerEntity->id,
            'candidate_id' => $candidate->id,
            'promise_speaker_id' => $speaker->id,
            'house_member_id' => $houseMember->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $officialId2 = (string) Str::uuid();
        DB::table('govt_officials')->insert([
            'id' => $officialId2,
            'slug' => 'org-ssot-test',
            'full_name_ar' => 'مسؤول هيئة',
            'display_name_ar' => 'مسؤول هيئة',
            'official_entity_id' => $emptySocialsEntity->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        // Run migration up()
        Artisan::call('migrate', ['--database' => 'sqlite_people_mig', '--force' => true]);

        expect(Schema::hasColumn('govt_officials', 'socials'))->toBeTrue()
            ->and(Schema::hasColumn('govt_officials', 'syofficial_category_id'))->toBeTrue()
            ->and(Schema::hasColumn('promise_speakers', 'govt_official_id'))->toBeTrue()
            ->and(Schema::hasColumn('candidates', 'govt_official_id'))->toBeTrue()
            ->and(Schema::hasColumn('house_members_2026', 'govt_official_id'))->toBeTrue();

        $official1 = GovtOfficial::findOrFail($officialId1);
        $official2 = GovtOfficial::findOrFail($officialId2);

        expect($official1->socials)->toBe([
            'facebook' => 'https://facebook.com/minister',
            'twitter' => 'https://x.com/minister',
        ])
            ->and($official1->syofficial_category_id)->toBe('ministers')
            ->and($official2->socials)->toBeNull()
            ->and($official2->syofficial_category_id)->toBeNull()
            ->and($speaker->fresh()->govt_official_id)->toBe($officialId1)
            ->and($candidate->fresh()->govt_official_id)->toBe($officialId1)
            ->and($houseMember->fresh()->govt_official_id)->toBe($officialId1);

        // Mutate canonical socials on official1 and ensure an idempotent re-run does not overwrite it.
        $official1->update(['socials' => ['telegram' => 'https://t.me/canonical']]);
        $migration = require database_path('migrations/2026_12_14_120000_add_people_ssot_links.php');
        $migration->up();

        expect($official1->fresh()->socials)->toBe(['telegram' => 'https://t.me/canonical'])
            ->and($speaker->fresh()->govt_official_id)->toBe($officialId1);

        // Verify unique constraint on promise_speakers.govt_official_id allows multiple NULLs
        // while refusing a duplicate non-null govt_official_id.
        PromiseSpeaker::factory()->create(['govt_official_id' => null]);
        PromiseSpeaker::factory()->create(['govt_official_id' => null]);

        expect(fn () => PromiseSpeaker::factory()->create(['govt_official_id' => $officialId1]))
            ->toThrow(QueryException::class);

        // Verify clean down() and re-migration.
        Artisan::call('migrate:rollback', ['--database' => 'sqlite_people_mig', '--step' => 1, '--force' => true]);
        expect(Schema::hasColumn('govt_officials', 'socials'))->toBeFalse()
            ->and(Schema::hasColumn('govt_officials', 'syofficial_category_id'))->toBeFalse()
            ->and(Schema::hasColumn('promise_speakers', 'govt_official_id'))->toBeFalse()
            ->and(Schema::hasColumn('candidates', 'govt_official_id'))->toBeFalse()
            ->and(Schema::hasColumn('house_members_2026', 'govt_official_id'))->toBeFalse();

        Artisan::call('migrate', ['--database' => 'sqlite_people_mig', '--force' => true]);
        expect(Schema::hasColumn('govt_officials', 'socials'))->toBeTrue()
            ->and(Schema::hasColumn('promise_speakers', 'govt_official_id'))->toBeTrue();
    } finally {
        config()->set('database.default', $originalDefault);
        DB::purge('sqlite_people_mig');
        @unlink($tmpDb);
    }
});

test('GovtOfficial resolvedSocials treats explicit socials as authoritative and only falls back to legacy records when socials is null', function () {
    $category = OfficialCategory::factory()->create(['id' => 'governors']);
    $entity = OfficialEntity::factory()->inCategory($category)->create([
        'id' => 'gov-aleppo-person',
        'socials' => [
            'facebook' => 'https://facebook.com/legacy-entity',
            'telegram' => 'https://t.me/legacy-entity',
        ],
    ]);

    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);
    $candidate = Candidate::factory()->create([
        'poll_id' => $poll->id,
        'x_handle' => 'legacy_cand',
    ]);
    $houseMember = HouseMember2026::create([
        'name_ar' => 'نائب اختبار',
        'status' => 'active',
        'facebook_url' => 'https://facebook.com/house-fallback',
        'twitter_url' => 'https://x.com/house_fallback',
    ]);

    // 1. Explicit non-null socials map is authoritative: does NOT merge legacy telegram or candidate handle back in.
    $official = GovtOfficial::create([
        'slug' => 'governor-test',
        'full_name_ar' => 'محافظ حلب',
        'display_name_ar' => 'محافظ حلب',
        'syofficial_category_id' => 'governors',
        'socials' => [
            'facebook' => 'https://facebook.com/canonical-gov',
            'twitter' => 'https://x.com/canonical_gov',
            'website' => 'https://gov.example.sy',
            'empty_key' => '   ',
        ],
        'official_entity_id' => $entity->id,
        'candidate_id' => $candidate->id,
        'house_member_id' => $houseMember->id,
    ]);

    expect($official->resolvedSocials())->toBe([
        'facebook' => 'https://facebook.com/canonical-gov',
        'twitter' => 'https://x.com/canonical_gov',
        'website' => 'https://gov.example.sy',
        'x_handle' => 'canonical_gov',
    ]);

    expect($official->syOfficialSocials())->toBe([
        'facebook' => 'https://facebook.com/canonical-gov',
        'twitter' => 'https://x.com/canonical_gov',
        'website' => 'https://gov.example.sy',
    ])
        ->and($official->syOfficialSocials())->not->toHaveKey('x_handle');

    // 2. Explicitly cleared empty array `[]` stays empty and does NOT restore legacy links.
    $official->update(['socials' => []]);
    $official->refresh();

    expect($official->socials)->toBe([])
        ->and($official->resolvedSocials())->toBe([])
        ->and($official->syOfficialSocials())->toBe([]);

    // 3. When socials is null (never populated on GovtOfficial), legacy fallbacks apply.
    $official->update(['socials' => null]);
    $official->refresh();

    expect($official->resolvedSocials())->toBe([
        'facebook' => 'https://facebook.com/legacy-entity',
        'telegram' => 'https://t.me/legacy-entity',
        'twitter' => 'https://x.com/house_fallback',
        'x_handle' => 'legacy_cand',
    ])
        ->and($official->syOfficialSocials())->toBe([
            'facebook' => 'https://facebook.com/legacy-entity',
            'telegram' => 'https://t.me/legacy-entity',
            'twitter' => 'https://x.com/house_fallback',
        ]);
});

test('PromiseSpeaker, Candidate, and HouseMember2026 resolve govtOfficial relations and fallback media safely without recursion', function () {
    $poll = Poll::factory()->create(['slug' => Poll::coreSlug(), 'is_active' => true]);

    // 1. Official with canonical portrait + socials linked to speaker, candidate, and house member lacking own media.
    $official = GovtOfficial::create([
        'slug' => 'ssot-person',
        'full_name_ar' => 'مسؤول موحد',
        'display_name_ar' => 'مسؤول موحد',
        'portrait_url' => 'https://cdn.example.sy/official.webp',
        'socials' => ['twitter' => 'https://x.com/ssot_person'],
    ]);

    $speaker = PromiseSpeaker::factory()->create([
        'govt_official_id' => $official->id,
        'image_url' => null,
        'x_handle' => null,
    ]);
    $candidate = Candidate::factory()->create([
        'poll_id' => $poll->id,
        'govt_official_id' => $official->id,
        'image_url' => null,
        'x_handle' => null,
    ]);
    $houseMember = HouseMember2026::create([
        'name_ar' => 'عضو موحد',
        'govt_official_id' => $official->id,
        'status' => 'active',
    ]);

    expect($speaker->govtOfficial->is($official))->toBeTrue()
        ->and($speaker->resolvedImage())->toBe('https://cdn.example.sy/official.webp')
        ->and($speaker->resolvedXHandle())->toBe('ssot_person')
        ->and($speaker->linkKind())->toBe('govt_official')
        ->and($speaker->toAdminPayload()['govtOfficialId'])->toBe($official->id)
        ->and($candidate->govtOfficial->is($official))->toBeTrue()
        ->and($candidate->resolvedImageUrl())->toBe('https://cdn.example.sy/official.webp')
        ->and($candidate->resolvedXHandle())->toBe('ssot_person')
        ->and($houseMember->govtOfficial->is($official))->toBeTrue();

    // 2. Mutual links with ALL portraits/socials/handles null MUST NOT recurse infinitely.
    $emptyOfficial = GovtOfficial::create([
        'slug' => 'empty-mutual',
        'full_name_ar' => 'بلا صور',
        'display_name_ar' => 'بلا صور',
        'portrait_url' => null,
        'socials' => null,
    ]);

    $mutualSpeaker = PromiseSpeaker::factory()->create([
        'govt_official_id' => $emptyOfficial->id,
        'image_url' => null,
        'x_handle' => null,
    ]);
    $mutualCandidate = Candidate::factory()->create([
        'poll_id' => $poll->id,
        'govt_official_id' => $emptyOfficial->id,
        'image_url' => null,
        'x_handle' => null,
    ]);

    $emptyOfficial->update([
        'promise_speaker_id' => $mutualSpeaker->id,
        'candidate_id' => $mutualCandidate->id,
    ]);
    $emptyOfficial->refresh();
    $mutualSpeaker->refresh();
    $mutualCandidate->refresh();

    expect($emptyOfficial->resolvedPortrait())->toBeNull()
        ->and($emptyOfficial->resolvedSocials())->toBe([])
        ->and($emptyOfficial->syOfficialSocials())->toBe([])
        ->and($mutualSpeaker->resolvedImage())->toBeNull()
        ->and($mutualSpeaker->resolvedXHandle())->toBeNull()
        ->and($mutualCandidate->resolvedImageUrl())->toBeNull()
        ->and($mutualCandidate->resolvedXHandle())->toBeNull();
});
