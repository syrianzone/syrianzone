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

test('a candidate can only sit in a category of its own poll', function () {
    $poll = Poll::factory()->create();
    $other = Poll::factory()->create();
    $own = CandidateGroup::create(['poll_id' => $poll->id, 'name' => 'وزراء', 'sort_order' => 1]);
    $foreign = CandidateGroup::create(['poll_id' => $other->id, 'name' => 'محافظون', 'sort_order' => 1]);
    $candidate = Candidate::factory()->create(['poll_id' => $poll->id]);
    $staff = User::factory()->withPermissions(['polls.create', 'polls.edit'])->create();

    $this->actingAs($staff)
        ->postJson('/api/v1/admin/polls/candidates', ['poll_id' => $poll->id, 'name' => 'مرشح', 'candidate_group_id' => $foreign->id])
        ->assertStatus(422)
        ->assertJsonPath('message', 'الفئة المحددة لا تتبع استطلاع هذا المرشح.');
    $this->actingAs($staff)
        ->putJson("/api/v1/admin/polls/candidates/{$candidate->id}", ['candidate_group_id' => $foreign->id])
        ->assertStatus(422);

    expect($candidate->fresh()->candidate_group_id)->toBeNull()
        ->and(Candidate::where('candidate_group_id', $foreign->id)->exists())->toBeFalse();

    $this->actingAs($staff)
        ->putJson("/api/v1/admin/polls/candidates/{$candidate->id}", ['candidate_group_id' => $own->id])
        ->assertOk();
    $this->actingAs($staff)
        ->putJson("/api/v1/admin/polls/candidates/{$candidate->id}", ['candidate_group_id' => null, 'name' => 'بلا فئة'])
        ->assertOk();
});

test('a candidate image is a web address or a path on this site, of a sane length', function (?string $url, bool $accepted) {
    $candidate = Candidate::factory()->create();

    $response = $this->actingAs(User::factory()->withPermissions(['polls.edit'])->create())
        ->putJson("/api/v1/admin/polls/candidates/{$candidate->id}", ['image_url' => $url]);

    $accepted
        ? $response->assertOk()
        : $response->assertStatus(422)->assertJsonValidationErrors('image_url');
})->with([
    'https' => ['https://example.org/a.jpg', true],
    'site path' => ['/assets/tierlist/a.webp', true],
    'relative path' => ['storage/candidates/a.webp', true],
    'cleared' => [null, true],
    'javascript' => ['javascript:alert(1)', false],
    'data' => ['data:text/html;base64,AAAA', false],
    'protocol-relative' => ['//evil.example/a.jpg', false],
    'too long' => ['https://example.org/'.str_repeat('a', 2100), false],
]);
