<?php

use App\Exceptions\ActionNotAllowed;
use App\Models\GovtOfficeSlot;
use App\Models\GovtOfficial;
use App\Models\User;
use App\Services\GovtCvs\GovtCvVocabulary;
use App\Services\GovtCvs\GovtOfficialEditor;
use App\Services\GovtCvs\GovtTenureTracker;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;

/*
|--------------------------------------------------------------------------
| The GovtCvs services authorize every write themselves
|--------------------------------------------------------------------------
|
| Routes and MCP tools check capabilities at their edge; GovtOfficialEditor
| and GovtTenureTracker now apply the same map (GovtCvPolicy) to the Actor
| they are given, so a caller that forgets the edge check still cannot write.
| These call the services directly, with no route or tool in front.
|
*/

function actorFor(User $user): Actor
{
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

function makeOfficial(): GovtOfficial
{
    return GovtOfficial::create([
        'slug' => 'test-official-'.Str::random(6),
        'full_name_ar' => 'مسؤول',
        'display_name_ar' => 'مسؤول',
        'publish_status' => 'published',
        'office_status' => 'in_office',
        'highest_tier' => 'minister',
    ]);
}

dataset('writes and the capability each needs', [
    'create an official' => ['govtcvs.create', fn (Actor $a) => app(GovtOfficialEditor::class)->saveOfficial($a, null, ['full_name_ar' => 'جديد'])],
    'edit an official' => ['govtcvs.edit', fn (Actor $a) => app(GovtOfficialEditor::class)->saveOfficial($a, makeOfficial(), ['full_name_ar' => 'معدل'])],
    'publish' => ['govtcvs.publish', fn (Actor $a) => app(GovtOfficialEditor::class)->publish($a, makeOfficial())],
    'unpublish' => ['govtcvs.publish', fn (Actor $a) => app(GovtOfficialEditor::class)->unpublish($a, makeOfficial())],
    'archive' => ['govtcvs.publish', fn (Actor $a) => app(GovtOfficialEditor::class)->archive($a, makeOfficial())],
    'delete an official' => ['govtcvs.delete', fn (Actor $a) => app(GovtOfficialEditor::class)->deleteOfficial($a, makeOfficial())],
    'add a CV entry' => ['govtcvs.edit', fn (Actor $a) => app(GovtOfficialEditor::class)->saveCvEntry($a, makeOfficial(), null, ['section' => GovtCvVocabulary::cvSections()[0], 'title_ar' => 'شهادة'])],
    'add a source' => ['govtcvs.edit', fn (Actor $a) => app(GovtOfficialEditor::class)->saveEvidenceLink($a, makeOfficial(), null, ['url' => 'https://example.org', 'title' => 'مصدر'])],
    'create a slot' => ['govtcvs.slots', fn (Actor $a) => app(GovtTenureTracker::class)->saveSlot($a, null, ['title_ar' => 'وزير', 'slug' => 'minister-'.Str::random(6), 'tier' => 'minister'])],
    'delete a slot' => ['govtcvs.slots', fn (Actor $a) => app(GovtTenureTracker::class)->deleteSlot($a, GovtOfficeSlot::create(['title_ar' => 'وزير', 'slug' => 'm-'.Str::random(6), 'tier' => 'minister']))],
]);

it('refuses a write without its capability', function (string $capability, Closure $write) {
    $others = array_values(array_diff(
        ['govtcvs.view', 'govtcvs.create', 'govtcvs.edit', 'govtcvs.publish', 'govtcvs.slots', 'govtcvs.delete'],
        [$capability],
    ));

    expect(fn () => $write(actorFor(capabilityUser($others))))
        ->toThrow(ActionNotAllowed::class);
})->with('writes and the capability each needs');

it('allows a write with exactly its capability', function (string $capability, Closure $write) {
    $write(actorFor(capabilityUser([$capability])));

    expect(true)->toBeTrue();
})->with('writes and the capability each needs');

it('refuses a banned user even with the capability', function () {
    $user = capabilityUser(['govtcvs.publish']);
    $user->update(['is_banned' => true]);

    expect(fn () => app(GovtOfficialEditor::class)->publish(actorFor($user), makeOfficial()))
        ->toThrow(ActionNotAllowed::class);
});

it('holds an agent to its token abilities, not only its owner\'s capabilities', function () {
    $owner = moduleStaff('govtcvs');
    $token = agentToken($owner, ['govtcvs.view']);
    $actor = Actor::fromAgent(AgentContext::for($owner, $token));

    expect($actor->channel)->toBe(Actor::CHANNEL_AGENT)
        ->and(fn () => app(GovtOfficialEditor::class)->publish($actor, makeOfficial()))
        ->toThrow(ActionNotAllowed::class);
});

it('answers a refused service write with 403', function () {
    expect(ActionNotAllowed::missing('govtcvs.edit')->httpStatus())->toBe(403);
});

it('still lets a publisher take an official back to draft over HTTP', function () {
    $official = makeOfficial();

    $this->actingAs(capabilityUser(['govtcvs.view', 'govtcvs.publish']))
        ->patchJson("/api/v1/admin/govtcvs/officials/{$official->id}/publish", ['publish_status' => 'draft'])
        ->assertOk()
        ->assertJsonPath('official.publish_status', 'draft');
});
