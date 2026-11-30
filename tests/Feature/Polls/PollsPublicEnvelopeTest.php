<?php

use App\Models\Ballot;
use App\Models\BallotItem;
use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\DailyScore;
use App\Models\Poll;

/*
|--------------------------------------------------------------------------
| Polls public API: the {data, included?, meta?} envelope
|--------------------------------------------------------------------------
|
| The read-only data API (/api/v1/polls) answers lists as `data`, a poll as
| `data` with its groups and candidates `included`, and pages of scores and
| ballots with `meta.pagination`; a ballot submission answers `data: null`.
| Each answer matches the generated contract.
|
*/

beforeEach(function () {
    $this->poll = Poll::factory()->create(['slug' => 'envelope-poll', 'is_active' => true]);
    $group = CandidateGroup::create(['poll_id' => $this->poll->id, 'name' => 'الحكومة', 'key' => 'ministers', 'sort_order' => 0, 'is_active' => true, 'is_default' => true]);
    $this->candidate = Candidate::factory()->create(['poll_id' => $this->poll->id, 'candidate_group_id' => $group->id, 'term_started_at' => '2025-03-29']);
    DailyScore::create(['poll_id' => $this->poll->id, 'candidate_id' => $this->candidate->id, 'day' => '2026-11-01', 'votes' => 3, 'score' => 12]);
    $ballot = Ballot::create(['poll_id' => $this->poll->id, 'vote_day' => '2026-11-01 00:00:00', 'voter_key' => hash('sha256', 'device'), 'ip_hash' => hash('sha256', 'ip'), 'user_agent' => 'agent']);
    BallotItem::create(['ballot_id' => $ballot->id, 'candidate_id' => $this->candidate->id, 'tier' => 'S', 'position' => 0]);
});

it('answers the poll list and a poll in the envelope', function () {
    $list = $this->getJson('/api/v1/polls')->assertOk();
    expect(array_keys($list->json()))->toBe(['data']);
    assertMatchesContract($list, 'GET', '/v1/polls');

    $poll = $this->getJson('/api/v1/polls/envelope-poll')->assertOk();
    // The poll is `data`, its categories and candidates `included`, and
    // today's scores with the vote day they count toward `meta`.
    expect(array_keys($poll->json()))->toBe(['data', 'included', 'meta'])
        ->and($poll->json('included.candidates.0.id'))->toBe($this->candidate->id);
    assertMatchesContract($poll, 'GET', '/v1/polls/{idOrSlug}');

    $candidates = $this->getJson('/api/v1/polls/envelope-poll/candidates')->assertOk();
    expect($candidates->json('data.0.id'))->toBe($this->candidate->id);
    assertMatchesContract($candidates, 'GET', '/v1/polls/{idOrSlug}/candidates');
});

it('pages scores and ballots with meta.pagination only', function () {
    foreach (['scores', 'ballots'] as $resource) {
        $page = $this->getJson("/api/v1/polls/envelope-poll/{$resource}?from=2026-11-01&to=2026-11-02")->assertOk();

        expect(array_keys($page->json()))->toBe(['data', 'meta'])
            ->and($page->json('meta.pagination.total'))->toBe(1)
            ->and($page->json())->not->toHaveKey('current_page');
        assertMatchesContract($page, 'GET', "/v1/polls/{idOrSlug}/{$resource}");
    }
});

it('answers a ballot with null data', function () {
    // A ballot ranks at least three candidates.
    $others = Candidate::factory()->count(2)->create(['poll_id' => $this->poll->id, 'candidate_group_id' => $this->candidate->candidate_group_id]);

    $res = $this->postJson('/api/v1/polls/envelope-poll/ballots', [
        'deviceId' => 'device-envelope-1',
        'tiers' => ['S' => [
            ['candidateId' => $this->candidate->id, 'pos' => 0],
            ['candidateId' => $others[0]->id, 'pos' => 1],
            ['candidateId' => $others[1]->id, 'pos' => 2],
        ]],
    ])->assertOk();

    expect($res->json())->toBe(['data' => null]);
    assertMatchesContract($res, 'POST', '/v1/polls/{idOrSlug}/ballots');
});
