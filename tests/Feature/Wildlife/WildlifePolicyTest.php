<?php

use App\Exceptions\ActionNotAllowed;
use App\Mcp\Tools\Wildlife\DeleteWildlifeSpeciesTool;
use App\Mcp\Tools\Wildlife\PublishWildlifeSpeciesTool;
use App\Models\User;
use App\Models\WildlifeSpecies;
use App\Services\Wildlife\WildlifeEditor;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Facts;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\Request;

/*
|--------------------------------------------------------------------------
| WildlifeEditor authorizes every change itself
|--------------------------------------------------------------------------
|
| Writing a draft, publishing it and deleting a species are three separate
| capabilities: that separation is what lets the guide ask for a second
| reviewer. WildlifePolicy applies the same map the MCP tools declare inside
| WildlifeEditor, so a caller that skips the tool's gate is still held to it.
|
*/

function wildlifeActor(User $user): Actor
{
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

function wildlifePolicyRecord(string $slug): array
{
    $record = collect(Facts::json('wildlife')['species'])->firstWhere('slug', 'dorcas-gazelle');
    $record['slug'] = $slug;

    return $record;
}

dataset('wildlife writes', [
    'create a species' => [PermissionCatalogue::WILDLIFE_EDIT, fn (WildlifeEditor $e, Actor $a, WildlifeSpecies $s) => $e->create($a, wildlifePolicyRecord('another-gazelle'))],
    'save a draft' => [PermissionCatalogue::WILDLIFE_EDIT, fn (WildlifeEditor $e, Actor $a, WildlifeSpecies $s) => $e->saveDraft($a, $s->slug, wildlifePolicyRecord($s->slug), $s->version)],
    'discard a draft' => [PermissionCatalogue::WILDLIFE_EDIT, fn (WildlifeEditor $e, Actor $a, WildlifeSpecies $s) => $e->discardDraft($a, $s->slug, $s->version)],
    'move a species' => [PermissionCatalogue::WILDLIFE_EDIT, fn (WildlifeEditor $e, Actor $a, WildlifeSpecies $s) => $e->move($a, $s->slug, null, $s->version)],
    'publish a draft' => [PermissionCatalogue::WILDLIFE_PUBLISH, fn (WildlifeEditor $e, Actor $a, WildlifeSpecies $s) => $e->publish($a, $s->slug, $s->version)],
    'unpublish a species' => [PermissionCatalogue::WILDLIFE_PUBLISH, fn (WildlifeEditor $e, Actor $a, WildlifeSpecies $s) => $e->unpublish($a, $s->slug, $s->version)],
    'delete a species' => [PermissionCatalogue::WILDLIFE_DELETE, fn (WildlifeEditor $e, Actor $a, WildlifeSpecies $s) => $e->delete($a, $s->slug, $s->version)],
]);

beforeEach(function () {
    $this->species = app(WildlifeEditor::class)->create(
        wildlifeActor(capabilityUser(PermissionCatalogue::WILDLIFE_EDIT)),
        wildlifePolicyRecord('policy-gazelle'),
    );
});

/** Everything a wildlife write could change. */
function wildlifeState(): array
{
    return WildlifeSpecies::query()->orderBy('id')->get()->map->getAttributes()->all();
}

it('refuses a write to an editor without its capability, inside the service, and changes nothing', function (string $capability, Closure $write) {
    // Every capability there is, except the one this write needs.
    $actor = wildlifeActor(capabilityUser(array_values(array_diff(PermissionCatalogue::all(), [$capability]))));
    $before = wildlifeState();

    expect(fn () => $write(app(WildlifeEditor::class), $actor, $this->species))
        ->toThrow(ActionNotAllowed::missing($capability)->getMessage());

    expect(wildlifeState())->toBe($before);
})->with('wildlife writes');

it('refuses an agent whose token lacks the capability, even when its owner holds it', function () {
    $owner = capabilityUser([PermissionCatalogue::WILDLIFE_EDIT, PermissionCatalogue::WILDLIFE_PUBLISH]);
    agentToken($owner, [PermissionCatalogue::WILDLIFE_EDIT]);
    $actor = Actor::fromAgent(app(AgentContext::class));

    expect(fn () => app(WildlifeEditor::class)->publish($actor, $this->species->slug, $this->species->version))
        ->toThrow(ActionNotAllowed::class);

    expect($this->species->fresh()->record)->toBeNull();
});

it('refuses the publish and delete tools to a drafting token', function () {
    agentToken(capabilityUser(PermissionCatalogue::WILDLIFE_EDIT), [PermissionCatalogue::WILDLIFE_EDIT]);
    $arguments = ['slug' => $this->species->slug, 'expected_version' => $this->species->version];

    expect(callTool(PublishWildlifeSpeciesTool::class, $arguments)->isError())->toBeTrue()
        ->and(callTool(DeleteWildlifeSpeciesTool::class, $arguments)->isError())->toBeTrue();

    expect($this->species->fresh())->not->toBeNull()
        ->and($this->species->fresh()->record)->toBeNull();
});

it('lets a reviewer holding the capability publish', function () {
    $actor = wildlifeActor(capabilityUser(PermissionCatalogue::WILDLIFE_PUBLISH));

    $published = app(WildlifeEditor::class)->publish($actor, $this->species->slug, $this->species->version);

    expect($published->isPublic())->toBeTrue()
        ->and($published->published_by)->toBe($actor->id());
});
