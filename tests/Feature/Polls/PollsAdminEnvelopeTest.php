<?php

use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\Poll;
use App\Models\User;

/*
|--------------------------------------------------------------------------
| Polls admin API: the {data, meta} envelope
|--------------------------------------------------------------------------
|
| Every write under /api/v1/admin/polls answers with what it wrote as `data`
| (null for a delete or a reorder, whose confirmation is `meta.message`),
| and every answer matches the generated contract.
|
*/

beforeEach(function () {
    $this->admin = User::factory()->withPermissions(['polls.create', 'polls.edit', 'polls.delete'])->create();
    $this->base = '/api/v1/admin/polls';
});

it('answers poll writes in the envelope', function () {
    $created = $this->actingAs($this->admin)->postJson($this->base, ['title' => 'استبيان', 'slug' => 'envelope-poll'])->assertCreated();
    expect(array_keys($created->json()))->toBe(['data'])
        ->and($created->json('data.slug'))->toBe('envelope-poll');
    assertMatchesContract($created, 'POST', '/v1/admin/polls');

    $id = $created->json('data.id');
    $updated = $this->actingAs($this->admin)->putJson("{$this->base}/{$id}", ['title' => 'عنوان جديد'])->assertOk();
    expect($updated->json('data.title'))->toBe('عنوان جديد');
    assertMatchesContract($updated, 'PUT', '/v1/admin/polls/{id}');

    $deleted = $this->actingAs($this->admin)->deleteJson("{$this->base}/{$id}")->assertOk();
    expect($deleted->json())->toBe(['data' => null]);
    assertMatchesContract($deleted, 'DELETE', '/v1/admin/polls/{id}');
});

it('answers candidate group reads and writes in the envelope', function () {
    $poll = Poll::factory()->create();
    $groups = "{$this->base}/candidate-groups";

    $created = $this->actingAs($this->admin)->postJson($groups, ['poll_id' => $poll->id, 'name' => 'الحكومة'])->assertCreated();
    $id = $created->json('data.id');
    assertMatchesContract($created, 'POST', '/v1/admin/polls/candidate-groups');

    $list = $this->actingAs($this->admin)->getJson("{$groups}?poll_id={$poll->id}")->assertOk();
    expect($list->json('data.0.id'))->toBe($id);
    assertMatchesContract($list, 'GET', '/v1/admin/polls/candidate-groups');

    assertMatchesContract($this->actingAs($this->admin)->getJson("{$groups}/{$id}")->assertOk(), 'GET', '/v1/admin/polls/candidate-groups/{id}');
    assertMatchesContract($this->actingAs($this->admin)->putJson("{$groups}/{$id}", ['name' => 'المحافظون'])->assertOk(), 'PUT', '/v1/admin/polls/candidate-groups/{id}');
    assertMatchesContract($this->actingAs($this->admin)->postJson("{$groups}/{$id}/default")->assertOk(), 'POST', '/v1/admin/polls/candidate-groups/{id}/default');

    $reordered = $this->actingAs($this->admin)->postJson("{$groups}/reorder", ['groups' => [['id' => $id, 'sort_order' => 2]]])->assertOk();
    expect($reordered->json())->toBe(['data' => null, 'meta' => ['message' => 'Groups reordered']]);
    assertMatchesContract($reordered, 'POST', '/v1/admin/polls/candidate-groups/reorder');

    $deleted = $this->actingAs($this->admin)->deleteJson("{$groups}/{$id}")->assertOk();
    expect($deleted->json())->toBe(['data' => null, 'meta' => ['message' => 'Group deleted']]);
    assertMatchesContract($deleted, 'DELETE', '/v1/admin/polls/candidate-groups/{id}');
});

it('answers candidate writes in the envelope', function () {
    $poll = Poll::factory()->create();
    $group = CandidateGroup::create(['poll_id' => $poll->id, 'name' => 'الحكومة', 'sort_order' => 0, 'is_active' => true]);
    $successor = Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $group->id]);
    $candidates = "{$this->base}/candidates";

    $created = $this->actingAs($this->admin)->postJson($candidates, [
        'poll_id' => $poll->id, 'candidate_group_id' => $group->id, 'name' => 'وزير', 'title' => 'وزير المالية', 'x_handle' => 'minister',
    ])->assertCreated();
    $id = $created->json('data.id');
    assertMatchesContract($created, 'POST', '/v1/admin/polls/candidates');

    assertMatchesContract($this->actingAs($this->admin)->putJson("{$candidates}/{$id}", ['name' => 'وزير جديد', 'sort' => 2])->assertOk(), 'PUT', '/v1/admin/polls/candidates/{id}');

    $archived = $this->actingAs($this->admin)->patchJson("{$candidates}/{$id}/archive", [
        'term_ended_at' => '2026-11-18', 'archive_reason' => 'تغيير حكومي', 'successor_id' => $successor->id,
    ])->assertOk();
    expect($archived->json('data.status'))->toBe('archived');
    assertMatchesContract($archived, 'PATCH', '/v1/admin/polls/candidates/{id}/archive');

    $restored = $this->actingAs($this->admin)->patchJson("{$candidates}/{$id}/restore")->assertOk();
    expect($restored->json('data.status'))->toBe('active');
    assertMatchesContract($restored, 'PATCH', '/v1/admin/polls/candidates/{id}/restore');

    $deleted = $this->actingAs($this->admin)->deleteJson("{$candidates}/{$id}")->assertOk();
    expect($deleted->json())->toBe(['data' => null]);
    assertMatchesContract($deleted, 'DELETE', '/v1/admin/polls/candidates/{id}');
});

it('refuses a candidate as its own successor', function () {
    $poll = Poll::factory()->create();
    $group = CandidateGroup::create(['poll_id' => $poll->id, 'name' => 'الحكومة', 'sort_order' => 0, 'is_active' => true]);
    $candidate = Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $group->id]);

    // `different:<id>` named a field, not a value, so this used to pass.
    $this->actingAs($this->admin)->patchJson("{$this->base}/candidates/{$candidate->id}/archive", [
        'successor_id' => $candidate->id,
    ])->assertUnprocessable()->assertJsonValidationErrors('successor_id');

    expect($candidate->fresh()->status)->not->toBe('archived');
});
