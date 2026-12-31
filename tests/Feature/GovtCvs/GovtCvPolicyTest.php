<?php

use App\Exceptions\ActionNotAllowed;
use App\Mcp\Tools\GovtCvs\UpdateGovtOfficialTool;
use App\Models\GovtOfficeSlot;
use App\Models\GovtOfficial;
use App\Models\McpToolCall;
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
    $user->forceFill(['is_banned' => true])->save();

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
        ->assertJsonPath('data.publish_status', 'draft');
});

it('needs the publish capability to change the publish state through a save', function () {
    $official = makeOfficial();
    $official->update(['publish_status' => 'draft']);
    $editor = capabilityUser(['govtcvs.view', 'govtcvs.edit']);

    // An editor saving the form with the status unchanged is fine.
    app(GovtOfficialEditor::class)->saveOfficial(actorFor($editor), $official->fresh(), ['full_name_ar' => 'معدل', 'publish_status' => 'draft']);

    expect(fn () => app(GovtOfficialEditor::class)->saveOfficial(actorFor($editor), $official->fresh(), ['publish_status' => 'published']))
        ->toThrow(ActionNotAllowed::class);

    $publisher = capabilityUser(['govtcvs.view', 'govtcvs.edit', 'govtcvs.publish']);
    expect(app(GovtOfficialEditor::class)->saveOfficial(actorFor($publisher), $official->fresh(), ['publish_status' => 'published'])->publish_status)
        ->toBe('published');
});

it('needs the publish capability to create an official that is not a draft', function () {
    $creator = capabilityUser(['govtcvs.view', 'govtcvs.create']);

    expect(app(GovtOfficialEditor::class)->saveOfficial(actorFor($creator), null, ['full_name_ar' => 'مسودة', 'publish_status' => 'draft'])->publish_status)
        ->toBe('draft');

    expect(fn () => app(GovtOfficialEditor::class)->saveOfficial(actorFor($creator), null, ['full_name_ar' => 'منشور', 'publish_status' => 'published']))
        ->toThrow(ActionNotAllowed::class);
});

it('refuses an editor publishing through PUT over HTTP', function () {
    $official = makeOfficial();
    $official->update(['publish_status' => 'draft']);

    $this->actingAs(capabilityUser(['govtcvs.view', 'govtcvs.edit']))
        ->putJson("/api/v1/admin/govtcvs/officials/{$official->id}", ['publish_status' => 'published'])
        ->assertForbidden();

    expect($official->fresh()->publish_status)->toBe('draft');
});

it('does not let an editor undo a takedown that happened after they loaded the official', function () {
    $official = makeOfficial(); // published
    $editor = capabilityUser(['govtcvs.view', 'govtcvs.edit']);

    // The editor loaded it while published; a publisher then archives it.
    $loaded = $official->fresh();
    GovtOfficial::whereKey($official->id)->update(['publish_status' => 'archived']);

    // Saving the form with the status the editor saw would restore it.
    expect(fn () => app(GovtOfficialEditor::class)->saveOfficial(actorFor($editor), $loaded, ['publish_status' => 'published']))
        ->toThrow(ActionNotAllowed::class);

    expect($official->fresh()->publish_status)->toBe('archived');
});

it('keeps alias syncing internal to the gated save', function () {
    expect((new ReflectionMethod(GovtOfficialEditor::class, 'syncAliases'))->isPrivate())->toBeTrue();
});

it('refuses a banned owner acting through an agent token', function () {
    $owner = moduleStaff('govtcvs');
    $token = agentToken($owner, ['govtcvs.publish']);
    $owner->forceFill(['is_banned' => true])->save();

    $actor = Actor::fromAgent(AgentContext::for($owner->fresh(), $token));

    expect($actor->can('govtcvs.publish'))->toBeFalse()
        ->and(fn () => app(GovtOfficialEditor::class)->publish($actor, makeOfficial()))
        ->toThrow(ActionNotAllowed::class);
});

it('records a service refusal to an agent as denied, not as an error', function () {
    $official = makeOfficial();
    $official->update(['publish_status' => 'draft']);
    agentToken(moduleStaff('govtcvs'), ['govtcvs.view', 'govtcvs.edit']);

    callTool(UpdateGovtOfficialTool::class, [
        'id' => $official->id,
        'version' => $official->fresh()->version,
        'publish_status' => 'published',
    ]);

    expect(McpToolCall::latest('id')->value('outcome'))->toBe('denied')
        ->and($official->fresh()->publish_status)->toBe('draft');
});
