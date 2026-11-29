<?php

use App\Exceptions\ActionNotAllowed;
use App\Exceptions\Polls\PollActionException;
use App\Models\Candidate;
use App\Models\CandidateGroup;
use App\Models\Poll;
use App\Models\User;
use App\Services\Polls\PollEditor;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;

/*
|--------------------------------------------------------------------------
| PollEditor authorizes every Polls write itself
|--------------------------------------------------------------------------
|
| PollPolicy is the routes' capability map (polls.create to build, polls.edit
| to change, polls.delete to remove), applied inside PollEditor to the Actor
| it is given, so a caller that skips the route middleware is still held to
| it.
|
*/

function pollsActor(array $permissions): Actor
{
    $user = User::factory()->create(['permissions' => $permissions]);
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

/** @return array{poll: Poll, group: CandidateGroup, candidate: Candidate} */
function pollFixture(): array
{
    $poll = Poll::factory()->create();
    $group = CandidateGroup::create(['poll_id' => $poll->id, 'name' => 'الحكومة', 'sort_order' => 0, 'is_active' => true]);
    $candidate = Candidate::factory()->create(['poll_id' => $poll->id, 'candidate_group_id' => $group->id]);

    return compact('poll', 'group', 'candidate');
}

dataset('poll writes', [
    'create a poll' => ['polls.create', fn (PollEditor $e, Actor $a, array $f) => $e->createPoll($a, ['title' => 'استبيان', 'slug' => 'policy-poll'])],
    'update a poll' => ['polls.edit', fn (PollEditor $e, Actor $a, array $f) => $e->updatePoll($a, $f['poll'], ['title' => 'عنوان'])],
    'delete a poll' => ['polls.delete', fn (PollEditor $e, Actor $a, array $f) => $e->deletePoll($a, $f['poll'])],
    'create a group' => ['polls.create', fn (PollEditor $e, Actor $a, array $f) => $e->createGroup($a, ['poll_id' => $f['poll']->id, 'name' => 'فئة'])],
    'update a group' => ['polls.edit', fn (PollEditor $e, Actor $a, array $f) => $e->updateGroup($a, $f['group'], ['name' => 'فئة'])],
    'delete a group' => ['polls.delete', fn (PollEditor $e, Actor $a, array $f) => $e->deleteGroup($a, $f['group'])],
    'reorder groups' => ['polls.edit', fn (PollEditor $e, Actor $a, array $f) => $e->reorderGroups($a, [['id' => $f['group']->id, 'sort_order' => 3]])],
    'set the default group' => ['polls.edit', fn (PollEditor $e, Actor $a, array $f) => $e->setDefaultGroup($a, $f['group'])],
    'create a candidate' => ['polls.create', fn (PollEditor $e, Actor $a, array $f) => $e->createCandidate($a, ['poll_id' => $f['poll']->id, 'name' => 'مرشح'])],
    'update a candidate' => ['polls.edit', fn (PollEditor $e, Actor $a, array $f) => $e->updateCandidate($a, $f['candidate'], ['name' => 'اسم'])],
    'archive a candidate' => ['polls.edit', fn (PollEditor $e, Actor $a, array $f) => $e->archiveCandidate($a, $f['candidate'])],
    'restore a candidate' => ['polls.edit', fn (PollEditor $e, Actor $a, array $f) => $e->restoreCandidate($a, $f['candidate'])],
    'delete a candidate' => ['polls.delete', fn (PollEditor $e, Actor $a, array $f) => $e->deleteCandidate($a, $f['candidate'])],
]);

it('refuses a write to an actor without its capability, inside the service', function (string $capability, Closure $write) {
    $fixture = pollFixture();
    $others = array_values(array_diff(['polls.create', 'polls.edit', 'polls.delete'], [$capability]));
    $before = [Poll::count(), CandidateGroup::count(), Candidate::count(), $fixture['poll']->fresh()->title, $fixture['candidate']->fresh()->status];

    expect(fn () => $write(app(PollEditor::class), pollsActor($others), $fixture))
        ->toThrow(ActionNotAllowed::class);

    expect([Poll::count(), CandidateGroup::count(), Candidate::count(), $fixture['poll']->fresh()->title, $fixture['candidate']->fresh()->status])
        ->toBe($before);
})->with('poll writes');

it('lets an actor holding exactly that capability make the write', function (string $capability, Closure $write) {
    $fixture = pollFixture();

    expect(fn () => $write(app(PollEditor::class), pollsActor([$capability]), $fixture))->not->toThrow(Throwable::class);
})->with('poll writes');

it('holds an MCP agent to the same map', function () {
    $owner = User::factory()->create(['permissions' => ['polls.create', 'polls.edit']]);
    $actor = Actor::fromAgent(AgentContext::for($owner, agentToken($owner, ['polls.edit'])));
    $fixture = pollFixture();

    // The token carries polls.edit only, so creating is refused even though
    // the owner could.
    expect(fn () => app(PollEditor::class)->createCandidate($actor, ['poll_id' => $fixture['poll']->id, 'name' => 'مرشح']))
        ->toThrow(ActionNotAllowed::class);

    expect(app(PollEditor::class)->updateCandidate($actor, $fixture['candidate'], ['name' => 'اسم جديد'])->name)->toBe('اسم جديد');
});

it('keeps the core poll: no renaming it away, no deleting it', function () {
    $core = Poll::factory()->create(['slug' => Poll::coreSlug()]);
    $editor = app(PollEditor::class);
    $actor = pollsActor(['polls.edit', 'polls.delete']);

    expect(fn () => $editor->updatePoll($actor, $core, ['slug' => 'renamed']))
        ->toThrow(PollActionException::class, 'لا يمكن إعادة تسمية الاستطلاع الأساسي.');
    expect(fn () => $editor->deletePoll($actor, $core))
        ->toThrow(PollActionException::class, 'لا يمكن حذف الاستطلاع الأساسي.');

    expect($core->fresh()->slug)->toBe(Poll::coreSlug());
});

it('refuses a disabled category as the default one', function () {
    $fixture = pollFixture();
    $fixture['group']->update(['is_active' => false]);

    expect(fn () => app(PollEditor::class)->setDefaultGroup(pollsActor(['polls.edit']), $fixture['group']))
        ->toThrow(PollActionException::class, 'A disabled category cannot be the default one.');
});
