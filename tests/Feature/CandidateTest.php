<?php

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\Poll;
use App\Models\User;

test('authenticated user can create candidate', function () {
    $poll = Poll::factory()->create();

    // create candidate is gated on polls.create by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.create'])->create())
        ->postJson('/api/v1/admin/polls/candidates', ['poll_id' => $poll->id, 'name' => 'John Doe'])
        ->assertCreated()
        ->assertJsonPath('data.name', 'John Doe');
});

test('unauthenticated user cannot create candidate', function () {
    $poll = Poll::factory()->create();

    $this->postJson('/api/v1/admin/polls/candidates', ['poll_id' => $poll->id, 'name' => 'John'])
        ->assertUnauthorized();
});

test('authenticated user can update candidate', function () {
    $candidate = Candidate::factory()->create();

    // update candidate is gated on polls.edit by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.edit'])->create())
        ->putJson("/api/v1/admin/polls/candidates/{$candidate->id}", ['name' => 'Jane Doe'])
        ->assertOk()
        ->assertJsonPath('data.name', 'Jane Doe');
});

test('authenticated user can delete candidate', function () {
    $candidate = Candidate::factory()->create();

    // delete candidate is gated on polls.delete by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.delete'])->create())
        ->deleteJson("/api/v1/admin/polls/candidates/{$candidate->id}")
        ->assertOk()->assertJsonPath('data', null);

    $this->assertDatabaseMissing('candidates', ['id' => $candidate->id]);
});

test('can assign candidate to group', function () {
    $poll = Poll::factory()->create();
    $group = CandidateGroup::factory()->create(['poll_id' => $poll->id]);
    $candidate = Candidate::factory()->create(['poll_id' => $poll->id]);

    // assign candidate to group is gated on polls.edit by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.edit'])->create())
        ->putJson("/api/v1/admin/polls/candidates/{$candidate->id}", ['candidate_group_id' => $group->id])
        ->assertOk()
        ->assertJsonPath('data.candidate_group_id', $group->id);
});
