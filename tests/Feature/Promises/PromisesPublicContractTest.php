<?php

use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\Promise;
use App\Models\PromiseSpeaker;
use Illuminate\Support\Facades\Cache;

/*
|--------------------------------------------------------------------------
| The public promises API answers exactly its documented shape
|--------------------------------------------------------------------------
| One promise carries every optional part (co-speaker, institution,
| governorates, tags, a measured target with a reading); the other carries
| none, so both sides of every nullable field are checked against the spec.
*/

beforeEach(function () {
    Cache::flush();

    OfficialCategory::create(['id' => 'zz-cat', 'label_ar' => 'وزارات', 'label_en' => 'Ministries', 'order_column' => 1, 'is_active' => true]);
    OfficialEntity::factory()->create(['id' => 'zz-energy', 'category_id' => 'zz-cat', 'name' => 'Energy', 'name_ar' => 'وزارة الطاقة']);

    $this->minister = PromiseSpeaker::factory()->create(['name' => 'سامر الوزير']);
    $this->deputy = PromiseSpeaker::factory()->create(['name' => 'ليلى المعاونة']);

    $this->full = Promise::factory()->published()->create([
        'title' => 'إعادة تأهيل محطة الكهرباء',
        'speaker_id' => $this->minister->id,
        'institution_id' => 'zz-energy',
        'is_national' => false,
        'target_value' => 12, 'target_unit' => 'ساعة', 'baseline_value' => 4,
    ]);
    $this->full->coSpeakerRows()->create(['speaker_id' => $this->deputy->id, 'sort' => 1]);
    $this->full->governorateRows()->create(['governorate' => 'aleppo']);
    $this->full->governorateRows()->create(['governorate' => 'not-a-governorate']);
    $this->full->tagRows()->create(['tag' => 'محطات']);
    $this->full->updates()->create(['type' => 'progress', 'happened_on' => '2025-09-01', 'value' => 8]);

    $this->bare = Promise::factory()->published()->create([
        'title' => 'مشروع بلا هدف رقمي',
        'sector_id' => null,
        'deadline_date' => null,
        'deadline_wording' => null,
    ]);

    Promise::factory()->create(['title' => 'وعد غير منشور']);
});

it('lists the published promises in their documented shape', function () {
    $res = $this->getJson('/api/v1/promises')->assertOk();

    expect(collect($res->json('data.promises'))->pluck('number')->sort()->values()->all())
        ->toBe([$this->full->number, $this->bare->number])
        ->and($res->json('meta.total'))->toBe(2)
        ->and($res->json('data.stats.total'))->toBe(2);

    $full = collect($res->json('data.promises'))->firstWhere('number', $this->full->number);
    expect($full['target'])->toMatchArray(['value' => 12, 'baseline' => 4, 'current' => 8, 'percent' => 50])
        ->and($full['coSpeakers'][0]['name'])->toBe('ليلى المعاونة')
        ->and($full['votes'])->toBe(['yes' => 0, 'no' => 0]);
    assertMatchesContract($res, 'GET', '/v1/promises');
});

it('filters by every documented filter, and a miss returns none', function () {
    $numbers = fn (string $query) => collect($this->getJson('/api/v1/promises?'.$query)->assertOk()->json('data.promises'))
        ->pluck('number')->all();

    expect($numbers('speaker_id='.$this->deputy->id))->toBe([$this->full->number])
        ->and($numbers('institution_id=zz-energy'))->toBe([$this->full->number])
        ->and($numbers('governorate=aleppo'))->toBe([$this->full->number])
        ->and($numbers('sector=electricity'))->toBe([$this->full->number])
        // Folded search over the title, the speaker, the institution and the tags.
        ->and($numbers('q='.urlencode('المحطة')))->toBe([])
        ->and($numbers('q='.urlencode('محطات')))->toBe([$this->full->number])
        ->and($numbers('q='.urlencode('ليلى')))->toBe([])
        ->and($numbers('q='.urlencode('سامر')))->toBe([$this->full->number])
        ->and($numbers('q='.urlencode('الطاقه')))->toBe([$this->full->number])
        ->and($numbers('q=zz-no-such-promise'))->toBe([]);

    $res = $this->getJson('/api/v1/promises?state=no-such-state')->assertOk();
    expect($res->json('data.promises'))->toBe([]);
    assertMatchesContract($res, 'GET', '/v1/promises');
});

it('matches a state against the displayed state or the stored status, under either query name', function () {
    $late = Promise::factory()->published()->overdue()->create(['title' => 'وعد متأخر']);
    $kept = Promise::factory()->published()->create(['title' => 'وعد منجز', 'status' => 'fulfilled', 'resolved_at' => '2025-08-01']);
    $numbers = fn (string $query) => collect($this->getJson('/api/v1/promises?'.$query)->assertOk()->json('data.promises'))
        ->pluck('number')->sort()->values()->all();

    // Displayed as overdue, stored as pending: each name finds it.
    expect($numbers('state=overdue'))->toBe([$late->number])
        ->and($numbers('status=overdue'))->toBe([$late->number])
        ->and($numbers('state=pending'))->toBe([$this->full->number, $this->bare->number, $late->number])
        ->and($numbers('state=fulfilled'))->toBe([$kept->number])
        ->and($numbers('status=fulfilled'))->toBe([$kept->number]);
});

it('searches the sector by its label', function () {
    $label = $this->full->sector->label;

    $res = $this->getJson('/api/v1/promises?q='.urlencode($label))->assertOk();

    expect(collect($res->json('data.promises'))->pluck('number')->all())->toBe([$this->full->number]);
});

it('shows one promise in its documented shape, with known governorate names only', function () {
    $res = $this->getJson("/api/v1/promises/{$this->full->number}")->assertOk();

    expect($res->json('data.governorateNames'))->toBe(['حلب'])
        ->and($res->json('data.target.percent'))->toBe(50);
    assertMatchesContract($res, 'GET', '/v1/promises/{number}');

    $res = $this->getJson("/api/v1/promises/{$this->bare->number}")->assertOk();
    expect($res->json('data.target'))->toBeNull()
        ->and($res->json('data.sector'))->toBeNull();
    assertMatchesContract($res, 'GET', '/v1/promises/{number}');
});

it('sends a target with no reading yet with a null percent', function () {
    $this->full->updates()->delete();

    $res = $this->getJson("/api/v1/promises/{$this->full->number}")->assertOk();

    expect($res->json('data.target.percent'))->toBeNull()
        ->and($res->json('data.target.current'))->toBeNull();
    assertMatchesContract($res, 'GET', '/v1/promises/{number}');
});
