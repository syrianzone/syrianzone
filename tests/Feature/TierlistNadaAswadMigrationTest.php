<?php

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\Poll;
use App\Models\TierlistSocialPost;
use App\Models\TierlistSocialState;
use App\Services\TierlistChangeDetector;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;

beforeEach(function () {
    Carbon::setTestNow('2026-12-17 12:00:00');

    config([
        'services.x_tierlist.enabled' => true,
        'services.x_tierlist.settle_minutes' => 0,
        'services.x_tierlist.min_post_interval_minutes' => 0,
        'services.x_tierlist.daily_post_limit' => 10,
        'services.x_tierlist.api_key' => 'k',
        'services.x_tierlist.api_secret' => 's',
        'services.x_tierlist.access_token' => 't',
        'services.x_tierlist.access_token_secret' => 'ts',
        'services.x_tierlist.expected_user_id' => 'u',
    ]);
});

afterEach(function () {
    Carbon::setTestNow();
});

function nadaMigrationFixture(): array
{
    $poll = Poll::factory()->create(['slug' => 'best-ministers']);
    $group = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'name' => 'الوزراء', 'key' => 'minister']);

    $make = function (string $name, int $sort, int $score) use ($poll, $group) {
        $candidate = Candidate::factory()->create([
            'poll_id' => $poll->id,
            'candidate_group_id' => $group->id,
            'name' => $name,
            'title' => 'وزير',
            'category' => 'minister',
            'sort' => $sort,
        ]);
        DB::table('daily_scores')->insert([
            'poll_id' => $poll->id,
            'candidate_id' => $candidate->id,
            'day' => '2026-12-01',
            'votes' => 3,
            'score' => $score,
            'updated_at' => now(),
        ]);

        return $candidate;
    };

    $top = $make('ألف', 1, 12);
    $hind = $make('هند قبوات', 7, 9);
    $below = $make('جيم', 9, 6);

    return compact('poll', 'group', 'top', 'hind', 'below');
}

function runNadaMigration(): void
{
    (require database_path('migrations/2026_12_17_120000_replace_hind_kabawat_with_nada_aswad.php'))->up();
}

test('Kabawat is archived with Aswad as her active successor', function () {
    ['poll' => $poll, 'group' => $group, 'hind' => $hind] = nadaMigrationFixture();

    runNadaMigration();
    runNadaMigration();

    $hind->refresh();
    $nada = Candidate::query()->where('poll_id', $poll->id)->where('name', 'ندى أسود')->sole();

    expect($hind->status)->toBe('archived')
        ->and($hind->term_ended_at->toDateString())->toBe('2026-12-10')
        ->and($hind->successor_id)->toBe($nada->id)
        ->and($hind->archive_reason)->not->toBeEmpty()
        ->and($nada->status)->toBe('active')
        ->and($nada->title)->toBe('وزيرة الشؤون الاجتماعية والعمل')
        ->and($nada->image_url)->toBe('/assets/tierlist/nada-aswad.webp')
        ->and($nada->candidate_group_id)->toBe($group->id)
        ->and($nada->sort)->toBe(7)
        ->and($nada->term_started_at->toDateString())->toBe('2026-12-10')
        ->and(DB::table('daily_scores')->where('candidate_id', $hind->id)->count())->toBe(1)
        ->and(file_exists(public_path('assets/tierlist/nada-aswad.webp')))->toBeTrue();
});

test('the appointment does not create an X post about rank movement', function () {
    Queue::fake();
    ['poll' => $poll] = nadaMigrationFixture();
    $detector = app(TierlistChangeDetector::class);

    $detector->detect($poll);
    expect(TierlistSocialState::query()->where('group_key', 'ministers')->exists())->toBeTrue();

    runNadaMigration();
    $detector->detect($poll);
    $detector->detect($poll);

    expect(TierlistSocialPost::query()->count())->toBe(0)
        ->and(TierlistSocialState::query()->where('group_key', 'ministers')->sole()->published_snapshot)
        ->toHaveCount(2);
});

test('the migration does nothing without the poll or an active Kabawat', function () {
    runNadaMigration();
    expect(Candidate::query()->count())->toBe(0);

    ['hind' => $hind] = nadaMigrationFixture();
    $hind->update(['status' => 'archived']);
    runNadaMigration();

    expect(Candidate::query()->where('name', 'ندى أسود')->exists())->toBeFalse();
});
