<?php

use App\Models\DirectorySuggestion;
use App\Models\JobListing;
use App\Models\JobListingSource;
use App\Models\User;
use App\Services\Jobs\JobDirectory;
use App\Services\Jobs\JobRules;
use App\Support\Facts;
use Database\Seeders\JobListingSeeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Inertia\Testing\AssertableInertia as Assert;

/** @param array<string, mixed> $extra */
function jobListing(array $extra = []): JobListing
{
    static $n = 0;
    $n++;

    return JobListing::create([
        'slug' => "job-{$n}", 'origin' => JobListing::ORIGIN_SYNC, 'source_key' => 'ssf', 'external_id' => (string) $n,
        'title' => 'محاسب', 'organization' => 'الصندوق السيادي السوري', 'org_type' => 'government', 'field' => 'finance',
        'employment_type' => 'full_time', 'governorate' => 'damascus', 'is_remote' => false,
        'url' => "https://recruitment.ssf.gov.sy/Jobs/Details/{$n}", 'deadline' => '2026-12-31',
        'status' => JobListing::OPEN, 'is_active' => true, ...$extra,
    ]);
}

beforeEach(function () {
    Carbon::setTestNow('2026-12-17 09:00:00');
    JobDirectory::forgetCache();
});

it('shows open, visible jobs with the nearest deadline first', function () {
    jobListing(['title' => 'بلا موعد', 'deadline' => null]);
    jobListing(['title' => 'لاحقاً']);
    jobListing(['title' => 'اليوم', 'deadline' => '2026-12-17']);
    jobListing(['title' => 'فات', 'deadline' => '2026-12-16']);
    jobListing(['title' => 'مغلقة', 'status' => JobListing::CLOSED]);
    jobListing(['title' => 'مخفية', 'is_active' => false]);

    $this->get('/jobs')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('Jobs/Index')
        ->where('today', '2026-12-17')
        ->where('jobs', fn ($jobs) => collect($jobs)->pluck('title')->all() === ['اليوم', 'لاحقاً', 'بلا موعد'])
        ->has('portals')
        ->missing('jobs.0.origin'));
});

it('filters the public API', function () {
    jobListing();
    jobListing(['title' => 'مطور ويب', 'field' => 'it', 'governorate' => null, 'is_remote' => true, 'org_type' => 'company']);
    jobListing(['title' => 'سائق', 'field' => 'supply', 'governorate' => null, 'country' => 'بلجيكا']);

    $all = $this->getJson('/api/v1/jobs')->assertOk()->assertJsonPath('meta.total', 3);
    assertMatchesContract($all, 'GET', '/v1/jobs');

    foreach (['governorate=remote' => 'مطور ويب', 'governorate=abroad' => 'سائق', 'governorate=damascus' => 'محاسب', 'field=it' => 'مطور ويب', 'q='.urlencode('سائق') => 'سائق'] as $query => $title) {
        $this->getJson("/api/v1/jobs?{$query}")->assertOk()->assertJsonPath('meta.total', 1)->assertJsonPath('data.0.title', $title);
    }
    $this->getJson('/api/v1/jobs?field=nope')->assertUnprocessable();
});

it('keeps the snapshot to the vocabulary and to https links', function () {
    $jobs = Facts::json('jobs')['jobs'];
    expect($jobs)->not->toBeEmpty();

    foreach ($jobs as $job) {
        expect($job['org_type'])->toBeIn(JobRules::orgTypes())
            ->and($job['field'])->toBeIn(JobRules::fields())
            ->and($job['employment_type'])->toBeIn([null, ...JobRules::employmentTypes()])
            ->and($job['governorate'])->toBeIn([null, ...JobRules::governorates()])
            ->and($job['url'])->toStartWith('https://');
    }

    $this->seed(JobListingSeeder::class);
    expect(JobListing::count())->toBe(count($jobs));
});

it('lets each capability do only its own work', function () {
    $input = ['title' => 'مصممة', 'organization' => 'شركة', 'org_type' => 'company', 'field' => 'design', 'url' => 'https://example.sy/jobs/1', 'governorate' => 'homs'];

    $this->actingAs(User::factory()->create())->postJson('/api/v1/admin/jobs', $input)->assertForbidden();
    $this->actingAs(capabilityUser('jobs.edit'))->postJson('/api/v1/admin/jobs', $input)->assertForbidden();

    $created = $this->actingAs(capabilityUser('jobs.create'))->postJson('/api/v1/admin/jobs', $input)->assertCreated();
    assertMatchesContract($created, 'POST', '/v1/admin/jobs');
    $slug = $created->json('data.slug');
    expect($created->json('data.origin'))->toBe('manual');
    $this->getJson('/api/v1/jobs')->assertJsonPath('data.0.title', 'مصممة');

    // Working remotely and in a governorate at once is one place: remote.
    $updated = $this->actingAs(capabilityUser('jobs.edit'))->putJson("/api/v1/admin/jobs/{$slug}", ['is_remote' => true])->assertOk();
    assertMatchesContract($updated, 'PUT', '/v1/admin/jobs/{slug}');
    expect($updated->json('data.governorate'))->toBeNull();

    $this->actingAs(capabilityUser('jobs.edit'))->putJson("/api/v1/admin/jobs/{$slug}", ['status' => 'closed'])
        ->assertOk()->assertJsonPath('data.is_open', false);
    $this->actingAs(capabilityUser('jobs.edit'))->patchJson("/api/v1/admin/jobs/{$slug}/toggle")->assertForbidden();
    $hidden = $this->actingAs(capabilityUser('jobs.toggle'))->patchJson("/api/v1/admin/jobs/{$slug}/toggle", ['is_active' => false])->assertOk();
    assertMatchesContract($hidden, 'PATCH', '/v1/admin/jobs/{slug}/toggle');
    $this->actingAs(capabilityUser('jobs.edit'))->putJson('/api/v1/admin/jobs/missing', ['field' => 'it'])->assertNotFound();
});

it('changes only the field and governorate of a job copied from an official page', function () {
    $job = jobListing();

    $this->actingAs(capabilityUser('jobs.edit'))
        ->putJson("/api/v1/admin/jobs/{$job->slug}", ['title' => 'غير ذلك', 'field' => 'admin', 'governorate' => 'homs', 'status' => 'closed'])
        ->assertOk();

    expect($job->refresh())->title->toBe('محاسب')->field->toBe('admin')->governorate->toBe('homs')->status->toBe(JobListing::OPEN);
});

it('keeps a job in one place when an edit names only the new one', function (array $saved, array $edit, array $expected) {
    $job = jobListing(['origin' => JobListing::ORIGIN_MANUAL, 'source_key' => null, 'external_id' => null, 'governorate' => null, ...$saved]);

    $this->actingAs(capabilityUser('jobs.edit'))->putJson("/api/v1/admin/jobs/{$job->slug}", $edit)->assertOk();

    expect($job->refresh()->only(['is_remote', 'country', 'governorate']))->toBe($expected);
})->with([
    'remote, now abroad' => [['is_remote' => true], ['country' => 'بلجيكا'], ['is_remote' => false, 'country' => 'بلجيكا', 'governorate' => null]],
    'remote, now in Homs' => [['is_remote' => true], ['governorate' => 'homs'], ['is_remote' => false, 'country' => null, 'governorate' => 'homs']],
    'abroad, now in Homs' => [['country' => 'بلجيكا'], ['governorate' => 'homs'], ['is_remote' => false, 'country' => null, 'governorate' => 'homs']],
    'in Homs, now remote' => [['governorate' => 'homs'], ['is_remote' => true], ['is_remote' => true, 'country' => null, 'governorate' => null]],
    'abroad, only the title changes' => [['country' => 'بلجيكا'], ['title' => 'سائق'], ['is_remote' => false, 'country' => 'بلجيكا', 'governorate' => null]],
]);

it('does not put a remote job of an official page into a governorate', function () {
    $job = jobListing(['is_remote' => true, 'governorate' => null]);

    $this->actingAs(capabilityUser('jobs.edit'))->putJson("/api/v1/admin/jobs/{$job->slug}", ['governorate' => 'homs', 'field' => 'it'])->assertOk();

    expect($job->refresh())->governorate->toBeNull()->field->toBe('it')->is_remote->toBeTrue();
});

it('gives clients a new version when a job passes its last day', function () {
    jobListing(['deadline' => '2026-12-17']);
    $version = function (): string {
        Cache::flush();

        return $this->getJson('/api/v1/bootstrap')->assertOk()->json('data.datasetVersions.jobs');
    };
    $before = $version();

    // 21:30 UTC is already the next day in Damascus.
    Carbon::setTestNow('2026-12-17 20:30:00');
    expect($version())->toBe($before);
    Carbon::setTestNow('2026-12-17 21:30:00');
    expect($version())->not->toBe($before);
});

it('takes a correction to a job with a very long name', function () {
    $job = jobListing(['title' => str_repeat('م', 250), 'organization' => str_repeat('ج', 100)]);

    $this->actingAs(User::factory()->create())->postJson('/api/v1/suggestions/jobs', [
        'kind' => 'edit', 'target_id' => $job->slug, 'details' => 'مُدد التقديم أسبوعاً.',
    ])->assertSuccessful();

    $sent = DirectorySuggestion::sole();
    expect(mb_strlen($sent->target_label))->toBe(255)->and(mb_strlen($sent->title))->toBe(200);
});

it('lists an old closed job when a link or a suggestion points to it', function () {
    foreach (range(1, 501) as $i) {
        jobListing(['status' => JobListing::CLOSED, 'closed_at' => now()->subDays(1000 - $i)]);
    }
    $old = JobListing::orderBy('closed_at')->first()->slug;
    $listed = fn (string $query = ''): bool => collect($this->actingAs(capabilityUser('jobs.edit'))->get('/admin/jobs'.$query)
        ->assertOk()->inertiaProps('jobs'))->contains('slug', $old);

    expect($listed())->toBeFalse()->and($listed('?edit='.$old))->toBeTrue();
    DirectorySuggestion::create(['module' => 'jobs', 'kind' => 'edit', 'target_id' => $old, 'title' => 'تعديل', 'details' => 'تفاصيل', 'user_id' => User::factory()->create()->id, 'status' => 'pending']);
    expect($listed())->toBeTrue();
});

it('opens the admin page to jobs staff only', function () {
    jobListing(['status' => JobListing::CLOSED]);

    $this->actingAs(User::factory()->create())->get('/admin/jobs')->assertForbidden();
    $this->actingAs(capabilityUser('jobs.edit'))->get('/admin/jobs')->assertOk()->assertInertia(fn (Assert $page) => $page
        ->component('Admin/Jobs/Index')
        ->has('jobs', 1)
        ->where('jobs.0.is_open', false)
        ->has('sources.0.page_url')
        ->where('pendingSuggestionsCount', 0));
});

it('takes a visitor\'s job and a correction to one through the shared suggestion queue', function () {
    $visitor = User::factory()->create();
    $job = jobListing();
    $details = 'دوام كامل في المكتب الرئيسي، والتقديم عبر الموقع.';

    $this->actingAs($visitor)->postJson('/api/v1/suggestions/jobs', ['kind' => 'add', 'title' => 'محاسبة', 'details' => $details])
        ->assertUnprocessable()->assertJsonValidationErrors(['payload.url' => 'يرجى إدخال الرابط.', 'payload.organization']);

    $this->actingAs($visitor)->postJson('/api/v1/suggestions/jobs', [
        'kind' => 'add', 'title' => 'محاسبة', 'details' => $details,
        'payload' => ['organization' => 'شركة', 'url' => 'https://example.sy/jobs/9', 'place' => 'حمص', 'deadline' => '2026-12-30', 'extra' => 'x'],
    ])->assertCreated();
    expect(DirectorySuggestion::forModule('jobs')->sole()->payload)
        ->toEqual(['organization' => 'شركة', 'url' => 'https://example.sy/jobs/9', 'place' => 'حمص', 'deadline' => '2026-12-30']);

    $this->actingAs($visitor)->postJson('/api/v1/suggestions/jobs', ['kind' => 'edit', 'target_id' => $job->slug, 'details' => 'أُغلق باب التقديم على هذه الوظيفة.'])->assertCreated();
    $queue = $this->actingAs(capabilityUser('jobs.edit'))->getJson('/api/v1/admin/jobs/suggestions?status=pending')->assertOk()->assertJsonCount(2, 'data');
    expect(collect($queue->json('data'))->firstWhere('kind', 'edit'))
        ->target_label->toContain('محاسب')
        ->target_edit_url->toContain("/admin/jobs?edit={$job->slug}");
});

it('deduplicates cross-source duplicates in favor of MOAD while preserving multi-governorate MOAD postings', function () {
    // Same opening on MOAD (with deadline) and ministry site (without deadline): MOAD wins.
    jobListing([
        'slug' => 'moenergy-dup',
        'source_key' => 'moenergy',
        'external_id' => '10',
        'title' => 'مهندس كهرباء',
        'organization' => 'وزارة الطاقة',
        'governorate' => 'damascus',
        'deadline' => null,
        'url' => 'https://career.moenergy.gov.sy',
    ]);
    jobListing([
        'slug' => 'moad-canonical',
        'source_key' => 'moad',
        'external_id' => 'MD26009999',
        'title' => 'مهندس كهرباء',
        'organization' => 'وزارة الطاقة',
        'governorate' => 'damascus',
        'deadline' => '2026-12-30',
        'url' => 'https://moad.gov.sy/recruitment/jobs/MD26009999',
    ]);
    // Same MOAD posting in another governorate stays distinct so per-governorate links and map counts work.
    jobListing([
        'slug' => 'moad-aleppo',
        'source_key' => 'moad',
        'external_id' => 'MD26009998',
        'title' => 'مهندس كهرباء',
        'organization' => 'وزارة الطاقة',
        'governorate' => 'aleppo',
        'deadline' => '2026-12-30',
        'url' => 'https://moad.gov.sy/recruitment/jobs/MD26009998',
    ]);

    $slugs = collect($this->getJson('/api/v1/jobs')->assertOk()->json('data'))->pluck('slug')->all();

    expect($slugs)->toBe(['moad-canonical', 'moad-aleppo']);
});

it('publishes the vacancies of an opening once when two sources list it, and null when none states them', function () {
    jobListing(['slug' => 'ministry', 'source_key' => 'moenergy', 'title' => 'مهندس كهرباء', 'organization' => 'وزارة الطاقة']);
    jobListing(['slug' => 'moad', 'source_key' => 'moad', 'title' => 'مهندس كهرباء', 'organization' => 'وزارة الطاقة', 'vacancies' => 5]);
    jobListing(['slug' => 'unstated', 'title' => 'سائق']);

    $response = $this->getJson('/api/v1/jobs')->assertOk();

    assertMatchesContract($response, 'GET', '/v1/jobs');
    expect(array_column($response->json('data'), 'vacancies', 'slug'))->toBe(['moad' => 5, 'unstated' => null]);
    $this->get('/jobs')->assertInertia(fn (Assert $page) => $page->where('jobs.0.vacancies', 5)->where('jobs.1.vacancies', null));
});

it('emits CollectionPage with deduplicated ItemList JSON-LD and real dateModified on /jobs', function () {
    JobListingSource::create([
        'key' => 'moad',
        'checked_at' => '2026-12-17 08:00:00',
        'succeeded_at' => '2026-12-17 08:00:00',
        'open_count' => 2,
    ]);
    jobListing(['slug' => 'moad-1', 'source_key' => 'moad', 'title' => 'محاسب إدارة', 'organization' => 'وزارة المالية', 'governorate' => 'damascus', 'deadline' => '2026-12-20']);
    jobListing(['slug' => 'moad-2', 'source_key' => 'moad', 'title' => 'محاسب إدارة', 'organization' => 'وزارة المالية', 'governorate' => 'aleppo', 'deadline' => '2026-12-20']);
    jobListing(['slug' => 'ssf-1', 'source_key' => 'ssf', 'title' => 'مدقق داخلي', 'organization' => 'الصندوق السيادي السوري', 'governorate' => 'damascus', 'deadline' => '2026-12-21']);

    $html = $this->get('/jobs')->assertOk()->getContent();
    preg_match('/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/s', $html, $m);
    $graph = json_decode($m[1], true)['@graph'];
    $page = collect($graph)->firstWhere('@type', 'CollectionPage');

    expect($page)->not->toBeNull()
        ->and($page['dateModified'])->toStartWith('2026-12-17T08:00:00')
        ->and($page['mainEntity']['@type'])->toBe('ItemList')
        ->and($page['mainEntity']['numberOfItems'])->toBe(2)
        ->and($page['mainEntity']['itemListElement'][0]['name'])->toBe('محاسب إدارة — وزارة المالية')
        ->and($page['mainEntity']['itemListElement'][0]['item']['@type'])->toBe('JobPosting')
        ->and($page['mainEntity']['itemListElement'][0]['item']['title'])->toBe('محاسب إدارة')
        ->and($page['mainEntity']['itemListElement'][0]['item']['hiringOrganization']['name'])->toBe('وزارة المالية')
        ->and($page['mainEntity']['itemListElement'][0]['item']['validThrough'])->toBe('2026-12-20')
        ->and($page['mainEntity']['itemListElement'][0]['item']['jobLocation']['address']['addressCountry'])->toBe('SY')
        ->and($page['mainEntity']['itemListElement'][0]['item'])->not->toHaveKey('datePosted');
});

it('exposes Jard attribution and official Telegram URL on Jard listings', function () {
    jobListing([
        'slug' => 'jard-sample',
        'source_key' => 'jard',
        'external_id' => '284332',
        'title' => 'مسابقة تعيين أعضاء الهيئة التدريسية',
        'organization' => 'وزارة التعليم العالي والبحث العلمي السورية',
        'url' => 'https://jard.chat/jobs/item/284332',
        'official_url' => 'https://t.me/SyMOHEASR/14188',
        'deadline' => '2026-12-30',
    ]);

    $response = $this->getJson('/api/v1/jobs')->assertOk();
    assertMatchesContract($response, 'GET', '/v1/jobs');

    expect($response->json('data.0'))
        ->url->toBe('https://jard.chat/jobs/item/284332')
        ->official_url->toBe('https://t.me/SyMOHEASR/14188')
        ->via->toBe('جَرد (jard.chat)');
});

it('preserves distinct departments, restores deadline order, and survives midnight expiration during deduplication', function () {
    // Distinct department on manual row must not be shadowed by synced row.
    jobListing(['slug' => 'ssf-dept-a', 'source_key' => 'ssf', 'title' => 'محاسب', 'organization' => 'هيئة', 'unit' => 'قسم الرواتب', 'deadline' => '2026-12-20']);
    jobListing(['slug' => 'manual-dept-b', 'origin' => JobListing::ORIGIN_MANUAL, 'source_key' => null, 'external_id' => null, 'title' => 'محاسب', 'organization' => 'هيئة', 'unit' => 'قسم الموازنة', 'deadline' => '2026-12-20']);

    // Undated MOAD row beating a dated ministry mirror must sort after unrelated dated rows, not ahead of them.
    jobListing(['slug' => 'moenergy-dated', 'source_key' => 'moenergy', 'title' => 'مهندس', 'organization' => 'وزارة الطاقة', 'deadline' => '2026-12-17']);
    jobListing(['slug' => 'unrelated-dated', 'source_key' => 'ssf', 'title' => 'مترجم', 'organization' => 'هيئة', 'deadline' => '2026-12-21']);
    jobListing(['slug' => 'moad-undated', 'source_key' => 'moad', 'title' => 'مهندس', 'organization' => 'وزارة الطاقة', 'deadline' => null]);

    $slugs = collect($this->getJson('/api/v1/jobs')->assertOk()->json('data'))->pluck('slug')->all();
    expect($slugs)->toBe(['ssf-dept-a', 'manual-dept-b', 'unrelated-dated', 'moad-undated']);

    // Midnight cache transition: if MOAD closes today and ministry row is undated, ministry row re-emerges immediately.
    JobListing::query()->delete();
    JobDirectory::forgetCache();
    jobListing(['slug' => 'moad-closing-today', 'source_key' => 'moad', 'title' => 'فني', 'organization' => 'وزارة الطاقة', 'deadline' => '2026-12-17']);
    jobListing(['slug' => 'moenergy-undated', 'source_key' => 'moenergy', 'title' => 'فني', 'organization' => 'وزارة الطاقة', 'deadline' => null]);

    // Warm the cache before Damascus midnight (MOAD wins).
    expect(collect($this->getJson('/api/v1/jobs')->assertOk()->json('data'))->pluck('slug')->all())->toBe(['moad-closing-today']);

    // Advance past Damascus midnight without clearing cache: MOAD expires, undated ministry row appears.
    Carbon::setTestNow('2026-12-17 21:30:00');
    expect(collect($this->getJson('/api/v1/jobs')->assertOk()->json('data'))->pluck('slug')->all())->toBe(['moenergy-undated']);

    // Distinct employment types and distinct units separated by a generic MOAD mirror must all survive.
    Carbon::setTestNow('2026-12-17 09:00:00');
    JobListing::query()->delete();
    JobDirectory::forgetCache();
    jobListing(['slug' => 'manual-unit-a', 'origin' => JobListing::ORIGIN_MANUAL, 'source_key' => null, 'external_id' => null, 'title' => 'محاسب', 'organization' => 'هيئة', 'unit' => 'قسم أ', 'employment_type' => 'full_time', 'deadline' => '2026-12-20']);
    jobListing(['slug' => 'moad-generic', 'source_key' => 'moad', 'title' => 'محاسب', 'organization' => 'هيئة', 'unit' => null, 'employment_type' => null, 'deadline' => '2026-12-20']);
    jobListing(['slug' => 'manual-unit-b', 'origin' => JobListing::ORIGIN_MANUAL, 'source_key' => null, 'external_id' => null, 'title' => 'محاسب', 'organization' => 'هيئة', 'unit' => 'قسم ب', 'employment_type' => 'full_time', 'deadline' => '2026-12-20']);
    jobListing(['slug' => 'manual-part-time', 'origin' => JobListing::ORIGIN_MANUAL, 'source_key' => null, 'external_id' => null, 'title' => 'محاسب', 'organization' => 'هيئة', 'unit' => 'قسم أ', 'employment_type' => 'part_time', 'deadline' => '2026-12-20']);

    $slugs = collect($this->getJson('/api/v1/jobs')->assertOk()->json('data'))->pluck('slug')->all();
    expect($slugs)->toBe(['moad-generic', 'manual-unit-b', 'manual-part-time']);
});
