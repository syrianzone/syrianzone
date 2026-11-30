<?php

use App\Models\Ballot;
use App\Models\BallotItem;
use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\DailyScore;
use App\Models\Poll;
use App\Models\User;

test('lists only active polls without user_id', function () {
    $user = User::factory()->create();
    Poll::factory()->create(['is_active' => true, 'user_id' => $user->id, 'slug' => 'visible']);
    Poll::factory()->create(['is_active' => false, 'slug' => 'hidden']);

    $response = $this->getJson('/api/v1/polls')->assertOk()->assertJsonCount(1, 'data');

    expect($response->json('data.0.slug'))->toBe('visible');
    expect($response->json('data.0'))->not->toHaveKey('user_id');
});

test('shows poll with groups and candidates by slug or id', function () {
    $poll = Poll::factory()->create(['slug' => 'test-poll']);
    $group = CandidateGroup::factory()->create(['poll_id' => $poll->id]);
    Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $group->id]);

    $this->getJson('/api/v1/polls/test-poll')
        ->assertOk()
        ->assertJsonPath('data.slug', 'test-poll')
        ->assertJsonCount(1, 'included.groups')
        ->assertJsonCount(1, 'included.candidates');

    $this->getJson("/api/v1/polls/{$poll->id}")
        ->assertOk()
        ->assertJsonPath('data.id', $poll->id);
});

test('unknown poll returns 404', function () {
    $this->getJson('/api/v1/polls/does-not-exist')->assertNotFound();
});

test('candidates can be filtered by status', function () {
    $poll = Poll::factory()->create(['slug' => 'test-poll']);
    Candidate::factory()->create(['poll_id' => $poll->id, 'status' => 'active']);
    Candidate::factory()->create(['poll_id' => $poll->id, 'status' => 'archived']);

    $this->getJson('/api/v1/polls/test-poll/candidates')->assertOk()->assertJsonCount(2, 'data');
    $this->getJson('/api/v1/polls/test-poll/candidates?status=active')->assertOk()->assertJsonCount(1, 'data');
    $this->getJson('/api/v1/polls/test-poll/candidates?status=archived')->assertOk()->assertJsonCount(1, 'data');
});

test('scores are scoped to the poll and filterable by date and candidate', function () {
    $this->travelTo('2026-08-05 12:00:00');
    $poll = Poll::factory()->create(['slug' => 'test-poll']);
    $otherPoll = Poll::factory()->create();
    $a = Candidate::factory()->create(['poll_id' => $poll->id]);
    $b = Candidate::factory()->create(['poll_id' => $poll->id]);
    $other = Candidate::factory()->create(['poll_id' => $otherPoll->id]);

    DailyScore::create(['poll_id' => $poll->id, 'candidate_id' => $a->id, 'day' => '2026-08-01', 'votes' => 5, 'score' => 20]);
    DailyScore::create(['poll_id' => $poll->id, 'candidate_id' => $a->id, 'day' => '2026-08-02', 'votes' => 3, 'score' => 12]);
    DailyScore::create(['poll_id' => $poll->id, 'candidate_id' => $b->id, 'day' => '2026-08-01', 'votes' => 2, 'score' => 4]);
    DailyScore::create(['poll_id' => $otherPoll->id, 'candidate_id' => $other->id, 'day' => '2026-08-01', 'votes' => 9, 'score' => 9]);

    $this->getJson('/api/v1/polls/test-poll/scores')
        ->assertOk()
        ->assertJsonCount(3, 'data');

    $this->getJson('/api/v1/polls/test-poll/scores?from=2026-08-02')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.candidate_id', $a->id);

    $this->getJson("/api/v1/polls/test-poll/scores?candidate_id={$a->id}")
        ->assertOk()
        ->assertJsonCount(2, 'data');
});

test('ballots exclude voter identifiers but include tier items', function () {
    $this->travelTo('2026-08-05 12:00:00');
    $poll = Poll::factory()->create(['slug' => 'test-poll']);
    $candidate = Candidate::factory()->create(['poll_id' => $poll->id]);
    $ballot = Ballot::create([
        'poll_id' => $poll->id,
        'vote_day' => '2026-08-01 00:00:00',
        'voter_key' => hash('sha256', 'device-secret'),
        'ip_hash' => hash('sha256', '1.2.3.4'),
        'user_agent' => 'Mozilla/5.0 secret agent',
    ]);
    BallotItem::create(['ballot_id' => $ballot->id, 'candidate_id' => $candidate->id, 'tier' => 'S', 'position' => 0]);

    $response = $this->getJson('/api/v1/polls/test-poll/ballots')
        ->assertOk()
        ->assertJsonCount(1, 'data')
        ->assertJsonPath('data.0.items.0.tier', 'S')
        ->assertJsonPath('data.0.items.0.candidate_id', $candidate->id);

    $row = $response->json('data.0');
    expect($row)->not->toHaveKeys(['voter_key', 'ip_hash', 'user_agent']);
    expect(json_encode($response->json()))
        ->not->toContain(hash('sha256', 'device-secret'))
        ->not->toContain(hash('sha256', '1.2.3.4'))
        ->not->toContain('secret agent');
});

test('per_page is capped at 200', function () {
    $poll = Poll::factory()->create(['slug' => 'test-poll']);

    $this->getJson('/api/v1/polls/test-poll/ballots?per_page=5000')
        ->assertOk()
        ->assertJsonPath('meta.pagination.per_page', 200);

    $this->getJson('/api/v1/polls/test-poll/scores?per_page=0')
        ->assertOk()
        ->assertJsonPath('meta.pagination.per_page', 1);
});

test('public api is rate limited', function () {
    Poll::factory()->create(['slug' => 'test-poll']);

    foreach (range(1, 60) as $i) {
        $this->getJson('/api/v1/polls')->assertOk();
    }
    $this->getJson('/api/v1/polls')->assertStatus(429);
});

test('a scan without a full date range is held to the latest window, or to one derived from the given end', function () {
    $this->travelTo('2026-11-30 12:00:00');
    $poll = Poll::factory()->create(['slug' => 'test-poll', 'timezone' => 'UTC']);
    $candidate = Candidate::factory()->create(['poll_id' => $poll->id]);

    foreach (['2026-08-01', '2026-09-15', '2026-11-20'] as $i => $day) {
        DailyScore::create(['poll_id' => $poll->id, 'candidate_id' => $candidate->id, 'day' => $day, 'votes' => 1, 'score' => 1]);
        Ballot::create(['poll_id' => $poll->id, 'vote_day' => $day.' 00:00:00', 'voter_key' => 'voter-'.$i]);
    }

    foreach (['scores' => 'day', 'ballots' => 'vote_day'] as $resource => $column) {
        $days = fn (string $query) => collect($this->getJson("/api/v1/polls/test-poll/{$resource}{$query}")->assertOk()->json('data'))
            ->map(fn ($row) => substr($row[$column], 0, 10))->all();

        // No range: the 31 days up to today, not the whole table.
        expect($days(''))->toBe(['2026-11-20'])
            // One end: 31 days from it, forwards or backwards.
            ->and($days('?from=2026-08-01'))->toBe(['2026-08-01'])
            ->and($days('?to=2026-09-20'))->toBe(['2026-09-15'])
            ->and($days('?from=2026-09-01&to=2026-09-30'))->toBe(['2026-09-15']);
    }

    $this->getJson('/api/v1/polls/test-poll/ballots?from=2026-08-01&to=2026-11-30')->assertStatus(422);
});

test('a window holds 31 calendar dates, both ends included', function () {
    $this->travelTo('2026-11-30 12:00:00');
    $poll = Poll::factory()->create(['slug' => 'edges', 'timezone' => 'UTC']);
    $candidate = Candidate::factory()->create(['poll_id' => $poll->id]);

    // 31 dates up to 30 November start on 31 October; 30 October is outside.
    foreach (['2026-10-30', '2026-10-31', '2026-11-30', '2026-12-01'] as $day) {
        DailyScore::create(['poll_id' => $poll->id, 'candidate_id' => $candidate->id, 'day' => $day, 'votes' => 1, 'score' => 1]);
    }

    $days = fn (string $query) => collect($this->getJson("/api/v1/polls/edges/scores{$query}")->assertOk()->json('data'))
        ->map(fn ($row) => substr($row['day'], 0, 10))->all();

    expect($days(''))->toBe(['2026-10-31', '2026-11-30'])
        ->and($days('?from=2026-10-31'))->toBe(['2026-10-31', '2026-11-30'])
        ->and($days('?to=2026-11-30'))->toBe(['2026-10-31', '2026-11-30'])
        ->and($days('?from=2026-10-31&to=2026-11-30'))->toBe(['2026-10-31', '2026-11-30']);

    // 32 dates is one too many.
    $this->getJson('/api/v1/polls/edges/scores?from=2026-10-30&to=2026-11-30')->assertStatus(422);
});

test('a poll that is not running is not found on any public read, except by a polls editor', function () {
    $poll = Poll::factory()->create(['slug' => 'closed-poll', 'is_active' => false]);
    Candidate::factory()->create(['poll_id' => $poll->id]);

    $paths = ['', '/candidates', '/scores', '/ballots', '/leaderboard'];

    foreach ($paths as $path) {
        $this->getJson('/api/v1/polls/closed-poll'.$path)->assertNotFound();
        $this->getJson("/api/v1/polls/{$poll->id}".$path)->assertNotFound();
    }
    $this->get('/polls/closed-poll')->assertNotFound();
    $this->get('/polls/closed-poll/leaderboard')->assertNotFound();

    $this->actingAs(User::factory()->create());
    $this->getJson('/api/v1/polls/closed-poll')->assertNotFound();

    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['polls.edit']]);
    $this->actingAs($editor);

    foreach ($paths as $path) {
        $this->getJson('/api/v1/polls/closed-poll'.$path)->assertOk();
    }
    $this->get('/polls/closed-poll')->assertOk();

    // The editor's copy of the leaderboard is not one a shared cache may keep.
    expect($this->getJson('/api/v1/polls/closed-poll/leaderboard')->headers->get('Cache-Control'))->toContain('private');
});

test('candidates and scores leave out a disabled category, except for a polls editor', function () {
    $this->travelTo('2026-08-05 12:00:00');
    $poll = Poll::factory()->create(['slug' => 'test-poll']);
    $hiddenGroup = CandidateGroup::create(['poll_id' => $poll->id, 'name' => 'مخفية', 'sort_order' => 1, 'is_active' => false]);
    $shown = Candidate::factory()->create(['poll_id' => $poll->id]);
    $hidden = Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $hiddenGroup->id]);

    foreach ([$shown, $hidden] as $candidate) {
        DailyScore::create(['poll_id' => $poll->id, 'candidate_id' => $candidate->id, 'day' => '2026-08-01', 'votes' => 1, 'score' => 1]);
    }

    expect($this->getJson('/api/v1/polls/test-poll/candidates')->assertOk()->json('data.*.id'))->toBe([$shown->id])
        ->and($this->getJson('/api/v1/polls/test-poll/scores')->assertOk()->json('data.*.candidate_id'))->toBe([$shown->id]);

    $editor = User::factory()->create(['role' => 'user', 'permissions' => ['polls.edit']]);
    $this->actingAs($editor);

    expect($this->getJson('/api/v1/polls/test-poll/candidates')->assertOk()->json('data'))->toHaveCount(2)
        ->and($this->getJson('/api/v1/polls/test-poll/scores')->assertOk()->json('data'))->toHaveCount(2);
});
