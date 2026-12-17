<?php

use App\Models\DirectorySuggestion;
use App\Models\JobListing;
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
