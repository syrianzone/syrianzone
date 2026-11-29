<?php

use App\Models\CandidateGroup;
use App\Models\Poll;
use App\Models\User;

test('can list groups for poll', function () {
    $poll = Poll::factory()->create();
    CandidateGroup::factory()->count(3)->create(['poll_id' => $poll->id]);

    // list groups is gated on polls.create by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.create'])->create())
        ->getJson("/api/v1/admin/polls/candidate-groups?poll_id={$poll->id}")
        ->assertOk()
        ->assertJsonCount(3, 'data');
});

test('can create group', function () {
    $poll = Poll::factory()->create();

    // create group is gated on polls.create by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.create'])->create())
        ->postJson('/api/v1/admin/polls/candidate-groups', ['poll_id' => $poll->id, 'name' => 'Ministers'])
        ->assertCreated()
        ->assertJsonPath('data.name', 'Ministers');
});

test('can show group', function () {
    $group = CandidateGroup::factory()->create();

    // show group is gated on polls.create by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.create'])->create())
        ->getJson("/api/v1/admin/polls/candidate-groups/{$group->id}")
        ->assertOk()
        ->assertJsonPath('data.id', $group->id);
});

test('can update group', function () {
    $group = CandidateGroup::factory()->create();

    // update group is gated on polls.edit by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.edit'])->create())
        ->putJson("/api/v1/admin/polls/candidate-groups/{$group->id}", ['name' => 'Governors'])
        ->assertOk()
        ->assertJsonPath('data.name', 'Governors');
});

test('can delete group', function () {
    $group = CandidateGroup::factory()->create();

    // delete group is gated on polls.delete by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.delete'])->create())
        ->deleteJson("/api/v1/admin/polls/candidate-groups/{$group->id}")
        ->assertOk();

    $this->assertDatabaseMissing('candidate_groups', ['id' => $group->id]);
});

test('can reorder groups', function () {
    $poll = Poll::factory()->create();
    $g1 = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'sort_order' => 0]);
    $g2 = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'sort_order' => 1]);

    // reorder groups is gated on polls.edit by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.edit'])->create())
        ->postJson('/api/v1/admin/polls/candidate-groups/reorder', [
            'groups' => [
                ['id' => $g1->id, 'sort_order' => 1],
                ['id' => $g2->id, 'sort_order' => 0],
            ],
        ])->assertOk();

    expect($g1->fresh()->sort_order)->toBe(1);
    expect($g2->fresh()->sort_order)->toBe(0);
});

test('refuses to reorder groups from different polls with a field error', function () {
    $g1 = CandidateGroup::factory()->create(['poll_id' => Poll::factory()->create()->id, 'sort_order' => 0]);
    $g2 = CandidateGroup::factory()->create(['poll_id' => Poll::factory()->create()->id, 'sort_order' => 1]);

    // Same shape as every other 422: a message and the field errors.
    $this->actingAs(User::factory()->withPermissions(['polls.edit'])->create())
        ->postJson('/api/v1/admin/polls/candidate-groups/reorder', [
            'groups' => [
                ['id' => $g1->id, 'sort_order' => 1],
                ['id' => $g2->id, 'sort_order' => 0],
            ],
        ])
        ->assertUnprocessable()
        ->assertJsonPath('message', 'All groups must belong to the same poll.')
        ->assertJsonValidationErrors(['groups']);

    expect($g1->fresh()->sort_order)->toBe(0);
});

test('can set default group', function () {
    $poll = Poll::factory()->create();
    $g1 = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'is_default' => true]);
    $g2 = CandidateGroup::factory()->create(['poll_id' => $poll->id, 'is_default' => false]);

    // set default group is gated on polls.edit by its route, so grant exactly that.
    $this->actingAs(User::factory()->withPermissions(['polls.edit'])->create())
        ->postJson("/api/v1/admin/polls/candidate-groups/{$g2->id}/default")
        ->assertOk();

    expect($g1->fresh()->is_default)->toBeFalse();
    expect($g2->fresh()->is_default)->toBeTrue();
});
