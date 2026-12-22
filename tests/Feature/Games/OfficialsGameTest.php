<?php

use App\Models\GovtOfficial;
use App\Models\GovtTenure;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Services\Games\OfficialsQuizPool;
use Inertia\Testing\AssertableInertia as Assert;

/**
 * One official with one tenure. Defaults describe a published, in-office
 * official with a portrait and a current tenure; each test overrides what it
 * is about.
 *
 * @param  array<string, mixed>  $official
 * @param  array<string, mixed>  $tenure
 */
function quizOfficial(string $slug, string $name, array $tenure, array $official = []): GovtOfficial
{
    $row = GovtOfficial::create(array_merge([
        'slug' => $slug,
        'full_name_ar' => $name,
        'display_name_ar' => $name,
        'office_status' => 'in_office',
        'highest_tier' => $tenure['tier'] ?? 'minister',
        'cv_completeness' => 'basic',
        'portrait_url' => "https://media.syrian.zone/test/{$slug}.webp",
        'publish_status' => 'published',
        'published_at' => now(),
    ], $official));

    GovtTenure::create(array_merge([
        'official_id' => $row->id,
        'status' => 'current',
        'started_at' => '2025-03-29',
    ], $tenure));

    return $row;
}

function quizPool(): array
{
    return app(OfficialsQuizPool::class)->build();
}

/** @return array<string, array<string, mixed>> */
function quizBySlug(): array
{
    return collect(quizPool()['officials'])->keyBy('id')->all();
}

test('ministers carry their portfolio without the title, feminine titles included', function () {
    quizOfficial('energy', 'محمد البشير', ['tier' => 'minister', 'role_title_ar' => 'وزير الطاقة', 'institution_name_ar' => 'وزارة الطاقة السورية']);
    quizOfficial('nada-aswad', 'ندى أسود', [
        'tier' => 'minister',
        'role_title_ar' => 'وزيرة الشؤون الاجتماعية والعمل',
        'institution_name_ar' => 'وزارة الشؤون الاجتماعية والعمل السورية',
        'started_at' => '2026-12-10',
    ], ['gender' => 'female']);

    $people = quizBySlug();

    expect($people['energy'])->toMatchArray(['kind' => 'minister', 'answer' => 'الطاقة', 'name' => 'محمد البشير'])
        ->and($people['nada-aswad'])->toMatchArray(['kind' => 'minister', 'answer' => 'الشؤون الاجتماعية والعمل']);
});

test('a replaced minister is not in the pool, only the successor', function () {
    quizOfficial('hind-kabawat', 'هند قبوات', [
        'tier' => 'minister',
        'role_title_ar' => 'وزيرة الشؤون الاجتماعية والعمل',
        'status' => 'ended',
        'ended_at' => '2026-12-10',
    ], ['office_status' => 'out_of_office']);
    quizOfficial('nada-aswad', 'ندى أسود', ['tier' => 'minister', 'role_title_ar' => 'وزيرة الشؤون الاجتماعية والعمل']);

    expect(array_keys(quizBySlug()))->toBe(['nada-aswad']);
});

test('governors carry the canonical governorate name', function () {
    quizOfficial('aleppo', 'عزام الغريب', ['tier' => 'governor', 'role_title_ar' => 'محافظ حلب', 'institution_name_ar' => 'محافظة حلب']);
    quizOfficial('rif', 'عامر الشيخ', ['tier' => 'governor', 'role_title_ar' => 'محافظ ريف دمشق', 'institution_name_ar' => 'محافظة ريف دمشق']);
    // An unusual title still resolves through the institution.
    quizOfficial('deir', 'زياد العايش', ['tier' => 'governor', 'role_title_ar' => 'المحافظ', 'institution_name_ar' => 'محافظة دير الزور']);

    $people = quizBySlug();

    expect($people['aleppo']['answer'])->toBe('حلب')
        ->and($people['rif']['answer'])->toBe('ريف دمشق')
        ->and($people['deir']['answer'])->toBe('دير الزور')
        ->and(collect($people)->pluck('kind')->unique()->all())->toBe(['governor']);
});

test('only advisors to the presidency count as presidential advisors', function () {
    OfficialCategory::create(['id' => 'other', 'label_ar' => 'أخرى', 'label_en' => 'Other', 'is_active' => true]);
    OfficialEntity::create(['id' => 'other-presidency', 'category_id' => 'other', 'name' => 'Presidency', 'name_ar' => 'رئاسة الجمهورية العربية السورية', 'is_active' => true]);

    // By the presidency's institution id, with a title that does not say so.
    quizOfficial('attoun', 'عبد الرحيم عطون', [
        'tier' => 'advisory',
        'role_title_ar' => 'مستشار',
        'institution_id' => 'other-presidency',
    ]);
    // By the title, with no institution id.
    quizOfficial('zaidan', 'أحمد موفق زيدان', [
        'tier' => 'advisory',
        'role_title_ar' => 'المستشار الإعلامي لرئيس الجمهورية',
    ]);
    quizOfficial('foreign-advisor', 'حمزة المصطفى', [
        'tier' => 'advisory',
        'role_title_ar' => 'مستشار الشؤون الأوروبية في وزارة الخارجية والمغتربين',
        'institution_name_ar' => 'وزارة الخارجية والمغتربين',
    ]);

    $people = quizBySlug();

    expect(array_keys($people))->toEqualCanonicalizing(['attoun', 'zaidan'])
        ->and($people['zaidan'])->toMatchArray(['kind' => 'advisor', 'answer' => 'المستشار الإعلامي لرئيس الجمهورية']);
});

test('the pool leaves out drafts, people out of office, deputies and faceless records', function () {
    quizOfficial('draft', 'مسودة', ['tier' => 'minister', 'role_title_ar' => 'وزير الصحة'], ['publish_status' => 'draft']);
    quizOfficial('gone', 'سابق', ['tier' => 'minister', 'role_title_ar' => 'وزير العدل'], ['office_status' => 'out_of_office']);
    quizOfficial('deputy', 'نائب', ['tier' => 'minister', 'role_title_ar' => 'نائب وزير المالية']);
    quizOfficial('faceless', 'بلا صورة', ['tier' => 'minister', 'role_title_ar' => 'وزير النقل'], ['portrait_url' => null]);
    quizOfficial('deputy-tier', 'معاون', ['tier' => 'deputy_minister', 'role_title_ar' => 'معاون وزير الطاقة']);
    quizOfficial('kept', 'باقٍ', ['tier' => 'minister', 'role_title_ar' => 'وزير السياحة']);

    expect(array_keys(quizBySlug()))->toBe(['kept']);
});

test('a person with two current posts is classed once, as a minister first', function () {
    $official = quizOfficial('double', 'مزدوج', ['tier' => 'minister', 'role_title_ar' => 'وزير الإعلام']);
    GovtTenure::create([
        'official_id' => $official->id,
        'tier' => 'advisory',
        'role_title_ar' => 'مستشار رئاسة الجمهورية',
        'status' => 'current',
        'started_at' => '2026-01-01',
    ]);

    $pool = quizPool();

    expect($pool['officials'])->toHaveCount(1)
        ->and($pool['officials'][0])->toMatchArray(['kind' => 'minister', 'answer' => 'الإعلام'])
        ->and($pool['counts'])->toBe(['minister' => 1, 'governor' => 0, 'advisor' => 0]);
});

test('two current holders of one portfolio keep only the newest', function () {
    quizOfficial('old', 'القديم', ['tier' => 'minister', 'role_title_ar' => 'وزير الثقافة', 'started_at' => '2025-03-29']);
    quizOfficial('new', 'الجديد', ['tier' => 'minister', 'role_title_ar' => 'وزير الثقافة', 'started_at' => '2026-06-01']);

    expect(array_keys(quizBySlug()))->toBe(['new']);
});

test('the pool lists all fourteen governorates for distractors', function () {
    expect(quizPool()['governorates'])->toHaveCount(14)
        ->toContain('دمشق', 'حلب', 'الحسكة');
});

test('/games/officials renders the quiz with its pool', function () {
    quizOfficial('energy', 'محمد البشير', ['tier' => 'minister', 'role_title_ar' => 'وزير الطاقة']);
    quizOfficial('aleppo', 'عزام الغريب', ['tier' => 'governor', 'role_title_ar' => 'محافظ حلب']);

    $this->get('/games/officials')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Games/Officials/Index')
            ->has('officials', 2)
            ->has('governorates', 14)
            ->where('counts.minister', 1)
            ->where('counts.governor', 1)
            ->where('counts.advisor', 0)
            ->where('officials.0.kind', 'minister')
            ->where('officials.0.portrait', 'https://media.syrian.zone/test/energy.webp'));
});

test('/games/officials renders with an empty tracker', function () {
    $this->get('/games/officials')
        ->assertOk()
        ->assertInertia(fn (Assert $page) => $page
            ->component('Games/Officials/Index')
            ->has('officials', 0)
            ->where('initialStats.modes.full.runs', 0)
            ->where('initialStats.modes.full.average_percentage', null)
            ->where('initialStats.rounds.positions.answers', 0));
});

test('anonymous quiz stats record per-question answers and per-mode runs', function () {
    quizOfficial('energy', 'محمد البشير', ['tier' => 'minister', 'role_title_ar' => 'وزير الطاقة']);
    quizOfficial('aleppo', 'عزام الغريب', ['tier' => 'governor', 'role_title_ar' => 'محافظ حلب']);

    $this->getJson('/api/v1/games/officials/stats')
        ->assertOk()
        ->assertJsonPath('data.modes.full.runs', 0)
        ->assertJsonPath('data.modes.full.average_percentage', null)
        ->assertJsonPath('data.rounds.positions.answers', 0)
        ->assertJsonPath('data.rounds.positions.average_percentage', null);

    // Record per-question answers in full mode and in single-round practice mode.
    $this->postJson('/api/v1/games/officials/answer', [
        'mode' => 'full',
        'round' => 'positions',
        'official_id' => 'energy',
        'correct' => true,
    ])->assertOk()
        ->assertJsonPath('data.rounds.positions.answers', 1)
        ->assertJsonPath('data.rounds.positions.average_percentage', 100);

    $this->postJson('/api/v1/games/officials/answer', [
        'mode' => 'positions',
        'round' => 'positions',
        'official_id' => 'energy',
        'correct' => false,
    ])->assertOk()
        ->assertJsonPath('data.rounds.positions.answers', 2)
        ->assertJsonPath('data.rounds.positions.average_percentage', 50);

    $this->postJson('/api/v1/games/officials/answer', [
        'mode' => 'full',
        'round' => 'governorates',
        'official_id' => 'aleppo',
        'correct' => true,
    ])->assertOk();

    // Verify per-question rows are stored separately per mode and official.
    $this->assertDatabaseHas('officials_quiz_question_stats', [
        'mode' => 'full',
        'round' => 'positions',
        'official_slug' => 'energy',
        'correct_count' => 1,
        'wrong_count' => 0,
    ]);
    $this->assertDatabaseHas('officials_quiz_question_stats', [
        'mode' => 'positions',
        'round' => 'positions',
        'official_slug' => 'energy',
        'correct_count' => 0,
        'wrong_count' => 1,
    ]);
    $this->assertDatabaseHas('officials_quiz_question_stats', [
        'mode' => 'full',
        'round' => 'governorates',
        'official_slug' => 'aleppo',
        'correct_count' => 1,
        'wrong_count' => 0,
    ]);

    // Record completed runs across different modes.
    $this->postJson('/api/v1/games/officials/result', [
        'mode' => 'full',
        'correct' => 20,
        'total' => 25,
    ])->assertOk()
        ->assertJsonPath('data.modes.full.runs', 1)
        ->assertJsonPath('data.modes.full.average_percentage', 80);

    $this->postJson('/api/v1/games/officials/result', [
        'mode' => 'full',
        'correct' => 10,
        'total' => 25,
    ])->assertOk()
        ->assertJsonPath('data.modes.full.runs', 2)
        ->assertJsonPath('data.modes.full.average_percentage', 60);

    $this->postJson('/api/v1/games/officials/result', [
        'mode' => 'governorates',
        'correct' => 7,
        'total' => 10,
    ])->assertOk()
        ->assertJsonPath('data.modes.governorates.runs', 1)
        ->assertJsonPath('data.modes.governorates.average_percentage', 70)
        ->assertJsonPath('data.modes.full.runs', 2);
});

test('anonymous quiz stats reject invalid payloads', function () {
    quizOfficial('energy', 'محمد البشير', ['tier' => 'minister', 'role_title_ar' => 'وزير الطاقة']);

    // Unknown official slug
    $this->postJson('/api/v1/games/officials/answer', [
        'mode' => 'full',
        'round' => 'positions',
        'official_id' => 'does-not-exist',
        'correct' => true,
    ])->assertUnprocessable()->assertJsonValidationErrors(['official_id']);

    // Mismatched round for single-round practice mode
    $this->postJson('/api/v1/games/officials/answer', [
        'mode' => 'positions',
        'round' => 'names',
        'official_id' => 'energy',
        'correct' => true,
    ])->assertUnprocessable()->assertJsonValidationErrors(['round']);

    // Correct > total
    $this->postJson('/api/v1/games/officials/result', [
        'mode' => 'full',
        'correct' => 12,
        'total' => 10,
    ])->assertUnprocessable()->assertJsonValidationErrors(['correct']);

    // Zero total
    $this->postJson('/api/v1/games/officials/result', [
        'mode' => 'full',
        'correct' => 0,
        'total' => 0,
    ])->assertUnprocessable()->assertJsonValidationErrors(['total']);
});
