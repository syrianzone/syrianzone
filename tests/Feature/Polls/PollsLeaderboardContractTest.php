<?php

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\DailyScore;
use App\Models\Poll;

/*
|--------------------------------------------------------------------------
| The poll leaderboard matches its documented contract
|--------------------------------------------------------------------------
|
| TierlistLeaderboard::publicPayload() is shared by the leaderboard pages and
| GET /api/v1/polls/{slug}/leaderboard. Rankings sit under `rankings`, keyed
| by each published category's rankingKey, and the maps stay JSON objects
| even when empty.
|
*/

it('answers a ranked leaderboard in the documented shape', function () {
    $poll = Poll::factory()->create(['slug' => 'governors-2026']);
    $group = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'name' => 'محافظون', 'key' => 'governor', 'is_active' => true]);
    $first = Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $group->id, 'name' => 'أول']);
    $second = Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $group->id, 'name' => 'ثان']);
    DailyScore::create(['poll_id' => $poll->id, 'candidate_id' => $first->id, 'day' => '2026-10-01', 'votes' => 4, 'score' => 20]);
    DailyScore::create(['poll_id' => $poll->id, 'candidate_id' => $second->id, 'day' => '2026-10-01', 'votes' => 0, 'score' => 0]);

    $res = $this->getJson('/api/v1/polls/governors-2026/leaderboard')->assertOk()
        ->assertJsonPath('data.poll.slug', 'governors-2026')
        ->assertJsonPath('data.groups.0.rankingKey', 'governors')
        ->assertJsonPath('data.rankings.governors.0.candidateId', $first->id)
        ->assertJsonPath('data.rankings.governors.0.rank', 1)
        ->assertJsonPath('data.rankings.governors.1.avg', 0)
        ->assertJsonPath("data.history.{$first->id}.0.votes", 4);
    assertMatchesContract($res, 'GET', '/v1/polls/{slug}/leaderboard');

    // The legacy top-level ranking keys are gone; the poll is the public fields only.
    expect($res->json('data'))->not->toHaveKeys(['ministers', 'governors', 'security', 'jolani'])
        ->and(array_keys($res->json('data.poll')))->toBe(['id', 'slug', 'title', 'timezone', 'is_active']);
});

it('keeps empty rankings and history JSON objects', function () {
    Poll::factory()->create(['slug' => 'empty-poll']);

    $res = $this->getJson('/api/v1/polls/empty-poll/leaderboard')->assertOk();
    assertMatchesContract($res, 'GET', '/v1/polls/{slug}/leaderboard');
    expect($res->getContent())->toContain('"rankings":{}')->toContain('"history":{}');
});
