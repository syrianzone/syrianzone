<?php

use App\Exceptions\ActionNotAllowed;
use App\Models\Route;
use App\Models\User;
use App\Services\Transit\TransitAdminService;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\Request;

/*
|--------------------------------------------------------------------------
| TransitAdminService authorizes every write itself
|--------------------------------------------------------------------------
|
| It applies TransitPolicy to the Actor it is given: the capability the
| route requires, in the governorate the record actually sits in. A linked
| edit also needs the live route's governorate, and a move needs both ends.
|
*/

beforeEach(function () {
    seedCity('homs');
    seedCity('aleppo');
});

function transitActor(array $capabilities, ?array $cities = null): Actor
{
    $user = capabilityUser($capabilities, $cities);
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

/** Every write, with the capability it needs, run against records in Homs. */
dataset('transit writes', [
    'approve a draft' => ['transit.approve', fn (Actor $a) => app(TransitAdminService::class)->approveDraft($a, transitDraft('homs'), null)],
    'reject a draft' => ['transit.reject', fn (Actor $a) => app(TransitAdminService::class)->rejectDraft($a, transitDraft('homs'), 'لا')],
    'change a status' => ['transit.edit_routes', fn (Actor $a) => app(TransitAdminService::class)->setRouteStatus($a, transitRoute('r-1', 'homs', ['status' => 'published']), 'hidden')],
    'edit a route' => ['transit.edit_routes', fn (Actor $a) => app(TransitAdminService::class)->updateRoute($a, transitRoute('r-1', 'homs'), ['name_ar' => 'جديد'])],
    'delete a route' => ['transit.delete_routes', fn (Actor $a) => app(TransitAdminService::class)->destroyRoute($a, transitRoute('r-1', 'homs'))],
]);

it('refuses a write without its capability', function (string $capability, Closure $write) {
    $others = array_values(array_diff(PermissionCatalogue::forModule('transit'), [$capability]));

    expect(fn () => $write(transitActor($others, ['homs'])))->toThrow(ActionNotAllowed::class);
})->with('transit writes');

it('refuses a write outside the governorate scope', function (string $capability, Closure $write) {
    expect(fn () => $write(transitActor([$capability], ['aleppo'])))->toThrow(ActionNotAllowed::class);
})->with('transit writes');

it('allows a write with its capability in scope', function (string $capability, Closure $write) {
    $write(transitActor([$capability], ['homs']));

    expect(true)->toBeTrue();
})->with('transit writes');

it('checks the live route\'s governorate when approving or rejecting a linked edit', function (string $method, string $capability) {
    $route = transitRoute('r-aleppo', 'aleppo', ['status' => 'published']);
    $draft = transitDraft('homs', ['route_id' => $route->id]);
    $service = app(TransitAdminService::class);
    $args = $method === 'approveDraft' ? [$draft, null] : [$draft, 'لا'];

    expect(fn () => $service->{$method}(transitActor([$capability], ['homs']), ...$args))->toThrow(ActionNotAllowed::class)
        ->and($draft->fresh()->status)->toBe('pending');
})->with([
    'approve' => ['approveDraft', 'transit.approve'],
    'reject' => ['rejectDraft', 'transit.reject'],
]);

it('needs the capability in both governorates to move a route', function (array $cities, bool $allowed) {
    $route = transitRoute('r-1', 'homs');
    $move = fn () => app(TransitAdminService::class)->moveRoute(transitActor(['transit.edit_routes'], $cities), $route, 'aleppo');

    $allowed ? expect($move()->city_id)->toBe('aleppo') : expect($move)->toThrow(ActionNotAllowed::class);
})->with([
    'source only' => [['homs'], false],
    'target only' => [['aleppo'], false],
    'both' => [['homs', 'aleppo'], true],
]);

it('holds an agent to its token abilities', function () {
    $owner = moduleStaff('transit');
    $actor = Actor::fromAgent(AgentContext::for($owner, agentToken($owner, ['transit.review_drafts'])));

    expect(fn () => app(TransitAdminService::class)->destroyRoute($actor, transitRoute('r-1', 'homs')))
        ->toThrow(ActionNotAllowed::class)
        ->and(Route::find('r-1'))->not->toBeNull();
});

it('refuses a banned moderator', function () {
    $user = capabilityUser(PermissionCatalogue::forModule('transit'));
    $user->forceFill(['is_banned' => true])->save();
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user->fresh());

    expect(fn () => app(TransitAdminService::class)->rejectDraft(Actor::fromRequest($request), transitDraft('homs'), 'لا'))
        ->toThrow(ActionNotAllowed::class);
});

it('lets a contributor\'s own withdrawal restore the route their edit took offline', function () {
    $route = transitRoute('r-1', 'homs', ['status' => 'published']);
    $draft = transitDraft('homs', ['route_id' => $route->id, 'user_id' => User::factory()->create()->id]);
    $route->forceFill(['status' => 'disapproved', 'withdrawn_for_draft_id' => $draft->id])->save();

    app(TransitAdminService::class)->restoreLinkedRoute(Actor::system(User::find($draft->user_id)), $draft);

    expect($route->fresh()->status)->toBe('published');
});

it('refuses to restore a withdrawn route without the reject capability in both governorates', function (array $capabilities, array $cities, string $draftCity) {
    $route = transitRoute('r-aleppo', 'aleppo', ['status' => 'published']);
    $draft = transitDraft($draftCity, ['route_id' => $route->id]);
    $route->forceFill(['status' => 'disapproved', 'withdrawn_for_draft_id' => $draft->id])->save();

    expect(fn () => app(TransitAdminService::class)->restoreLinkedRoute(transitActor($capabilities, $cities), $draft))
        ->toThrow(ActionNotAllowed::class)
        ->and($route->fresh()->status)->toBe('disapproved');
})->with([
    'without transit.reject' => [array_values(array_diff(PermissionCatalogue::forModule('transit'), ['transit.reject'])), ['aleppo'], 'aleppo'],
    'the draft out of scope' => [['transit.reject'], ['aleppo'], 'homs'],
    'the linked route out of scope' => [['transit.reject'], ['homs'], 'homs'],
]);

it('restores a withdrawn route for a moderator holding reject in both governorates', function () {
    $route = transitRoute('r-aleppo', 'aleppo', ['status' => 'published']);
    $draft = transitDraft('homs', ['route_id' => $route->id]);
    $route->forceFill(['status' => 'disapproved', 'withdrawn_for_draft_id' => $draft->id])->save();

    app(TransitAdminService::class)->restoreLinkedRoute(transitActor(['transit.reject'], ['homs', 'aleppo']), $draft);

    expect($route->fresh()->status)->toBe('published');
});
