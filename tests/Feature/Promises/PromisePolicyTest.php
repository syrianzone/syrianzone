<?php

use App\Exceptions\ActionNotAllowed;
use App\Models\Promise;
use App\Models\PromiseReport;
use App\Models\PromiseSector;
use App\Models\PromiseSpeaker;
use App\Models\User;
use App\Services\Promises\PromiseEditor;
use App\Services\Promises\PromiseModerationService;
use App\Services\Promises\PromiseSectorService;
use App\Services\Promises\PromiseSpeakerService;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/*
|--------------------------------------------------------------------------
| The Promises services authorize every write themselves
|--------------------------------------------------------------------------
|
| PromiseEditor, PromiseModerationService, PromiseSpeakerService and
| PromiseSectorService apply PromisePolicy (the routes' capability map) to the
| Actor they are given. Whether a save may also rule (postpone a restated
| promise) is the actor's own capability, not a flag the caller passes.
|
*/

function promisesActor(array $capabilities): Actor
{
    $user = capabilityUser($capabilities);
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

function anyReport(): PromiseReport
{
    $promise = Promise::factory()->published()->create();

    return PromiseReport::create([
        'promise_id' => $promise->id, 'user_id' => User::factory()->create()->id,
        'kind' => 'progress', 'body' => 'تقدم', 'source_url' => 'https://example.com/r', 'status' => 'pending',
    ]);
}

function anySector(): PromiseSector
{
    return PromiseSector::create([
        'id' => 'sector-'.Str::lower(Str::random(6)), 'label' => 'قطاع', 'order_column' => 99, 'is_active' => true,
    ]);
}

/** An unpublished promise with one verdict on it, and that verdict's id. */
function promiseWithVerdict(): array
{
    $promise = app(PromiseEditor::class)->changeStatus(Actor::system(), Promise::factory()->create(), 'in_progress', [
        'happened_on' => now()->format('Y-m-d'), 'source_url' => 'https://example.com/v',
    ]);

    return [$promise, (int) $promise->updates()->where('type', 'status_change')->value('id')];
}

/** A promise with one removable note on it, and that note's id. */
function promiseWithNote(): array
{
    $promise = Promise::factory()->published()->create();
    $note = app(PromiseEditor::class)->addUpdate(Actor::system(), $promise, [
        'type' => 'note', 'happened_on' => now()->format('Y-m-d'), 'body' => 'ملاحظة',
    ]);

    return [$promise, $note->id];
}

dataset('promise writes', [
    'create' => ['promises.create', fn (Actor $a) => app(PromiseEditor::class)->save($a, null, promisePayload())],
    'edit' => ['promises.edit', fn (Actor $a) => app(PromiseEditor::class)->save($a, Promise::factory()->create(), promisePayload())],
    'delete' => ['promises.delete', fn (Actor $a) => app(PromiseEditor::class)->delete($a, Promise::factory()->create())],
    'add an update' => ['promises.edit', fn (Actor $a) => app(PromiseEditor::class)->addUpdate($a, Promise::factory()->published()->create(), ['type' => 'note', 'happened_on' => now()->format('Y-m-d'), 'body' => 'ملاحظة'])],
    'rule a verdict' => ['promises.rule', fn (Actor $a) => app(PromiseEditor::class)->changeStatus($a, Promise::factory()->published()->create(), 'in_progress', ['happened_on' => now()->format('Y-m-d'), 'source_url' => 'https://example.com/v'])],
    'publish' => ['promises.review', fn (Actor $a) => app(PromiseModerationService::class)->publish($a, Promise::factory()->create())],
    'reject' => ['promises.review', fn (Actor $a) => app(PromiseModerationService::class)->reject($a, Promise::factory()->create(), 'سبب')],
    'approve a speaker' => ['promises.review', fn (Actor $a) => app(PromiseModerationService::class)->approveSpeaker($a, PromiseSpeaker::factory()->pending()->create())],
    'dismiss a report' => ['promises.review', fn (Actor $a) => app(PromiseModerationService::class)->dismissReport($a, anyReport())],
    'create a speaker' => ['promises.speakers', fn (Actor $a) => app(PromiseSpeakerService::class)->create($a, ['name' => 'متحدث'])],
    'create a sector' => ['promises.speakers', fn (Actor $a) => app(PromiseSectorService::class)->create($a, ['id' => 'test-sector', 'label' => 'قطاع'])],
    'edit if unchanged' => ['promises.edit', function (Actor $a) {
        $promise = Promise::factory()->create()->fresh();

        return app(PromiseEditor::class)->saveIfUnchanged($a, $promise, $promise->version, promisePayload());
    }],
    'remove an update' => ['promises.edit', function (Actor $a) {
        [$promise, $noteId] = promiseWithNote();

        app(PromiseEditor::class)->removeUpdate($a, $promise, $noteId);
    }],
    'reschedule a deadline' => ['promises.rule', fn (Actor $a) => app(PromiseEditor::class)->rescheduleDeadline($a, Promise::factory()->published()->create(), [
        'deadline_date' => now()->addYear()->format('Y-m-d'), 'happened_on' => now()->format('Y-m-d'), 'source_url' => 'https://example.com/d',
    ])],
    'undo a verdict' => ['promises.rule', function (Actor $a) {
        [$promise, $verdictId] = promiseWithVerdict();

        return app(PromiseEditor::class)->undoStatusChange($a, $promise, $verdictId);
    }],
    'unpublish' => ['promises.review', fn (Actor $a) => app(PromiseModerationService::class)->unpublish($a, Promise::factory()->published()->create())],
    'reject a speaker' => ['promises.review', fn (Actor $a) => app(PromiseModerationService::class)->rejectSpeaker($a, PromiseSpeaker::factory()->pending()->create(), 'سبب')],
    'accept a report' => ['promises.review', fn (Actor $a) => app(PromiseModerationService::class)->acceptReport($a, anyReport(), 'مقبول')],
    'edit a speaker' => ['promises.speakers', fn (Actor $a) => app(PromiseSpeakerService::class)->update($a, PromiseSpeaker::factory()->create(), ['name' => 'متحدث آخر'])],
    'delete a speaker' => ['promises.speakers', fn (Actor $a) => app(PromiseSpeakerService::class)->delete($a, PromiseSpeaker::factory()->create())],
    'edit a sector' => ['promises.speakers', fn (Actor $a) => app(PromiseSectorService::class)->update($a, anySector(), ['label' => 'قطاع آخر'])],
    'hide a sector' => ['promises.speakers', fn (Actor $a) => app(PromiseSectorService::class)->setActive($a, anySector(), false)],
    'delete a sector' => ['promises.speakers', fn (Actor $a) => app(PromiseSectorService::class)->delete($a, anySector())],
    'reorder sectors' => ['promises.speakers', fn (Actor $a) => app(PromiseSectorService::class)->reorder($a, [anySector()->id])],
]);

it('refuses a write without its capability', function (string $capability, Closure $write) {
    $others = array_values(array_diff(
        ['promises.create', 'promises.edit', 'promises.delete', 'promises.rule', 'promises.review', 'promises.speakers'],
        [$capability],
    ));

    expect(fn () => $write(promisesActor($others)))->toThrow(ActionNotAllowed::class);
})->with('promise writes');

it('allows a write with exactly its capability', function (string $capability, Closure $write) {
    $write(promisesActor([$capability]));

    expect(true)->toBeTrue();
})->with('promise writes');

it('lets a reviewer without edit rights accept a report, which records an update', function () {
    $report = anyReport();

    app(PromiseModerationService::class)->acceptReport(promisesActor(['promises.review']), $report, 'مقبول');

    expect($report->fresh()->status)->toBe('accepted')
        ->and($report->promise->updates()->count())->toBe(1);
});

it('holds an agent to its token abilities for a verdict', function () {
    $owner = moduleStaff('promises');
    $actor = Actor::fromAgent(AgentContext::for($owner, agentToken($owner, ['promises.edit'])));

    expect(fn () => app(PromiseEditor::class)->changeStatus($actor, Promise::factory()->published()->create(), 'in_progress', [
        'happened_on' => now()->format('Y-m-d'), 'source_url' => 'https://example.com/v',
    ]))->toThrow(ActionNotAllowed::class);
});

it('lets a trusted internal caller write on a visitor\'s behalf and records them', function () {
    $visitor = User::factory()->create();

    $promise = app(PromiseEditor::class)->save(Actor::system($visitor), null, promisePayload(['origin' => 'public']));

    expect($promise->submitted_by)->toBe($visitor->id)
        ->and(Actor::system()->channel)->toBe(Actor::CHANNEL_SYSTEM);
});

it('postpones a restated original only when the actor may rule', function (array $capabilities, bool $postponed) {
    $original = Promise::factory()->published()->create();
    $restated = Promise::factory()->published()->create(['restates_promise_id' => $original->id]);

    app(PromiseEditor::class)->postponeRestatedOriginal(promisesActor($capabilities), $restated);

    expect($original->fresh()->status === 'postponed')->toBe($postponed);
})->with([
    'without promises.rule' => [['promises.edit', 'promises.review'], false],
    'with promises.rule' => [['promises.rule'], true],
]);
