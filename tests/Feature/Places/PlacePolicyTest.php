<?php

use App\Exceptions\ActionNotAllowed;
use App\Http\Middleware\ModuleCapabilityGuard;
use App\Models\Place;
use App\Models\User;
use App\Services\Places\PlaceMergeService;
use App\Services\Places\PlaceModerationService;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| The Places services authorize every write themselves
|--------------------------------------------------------------------------
|
| PlaceModerationService and PlaceMergeService apply PlacePolicy (the
| routes' capability map) to the Actor they are given. A place's owner may
| edit it, manage its photos and delete it without a staff capability; an
| MCP agent always needs the capability.
|
*/

beforeEach(fn () => Storage::fake('public'));

function placesActor(User $user): Actor
{
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

/** A place owned by $owner, with two photos so one can be removed. */
function ownedPlace(?User $owner = null, string $status = 'pending'): Place
{
    $place = Place::factory()->create(['status' => $status, 'user_id' => ($owner ?? User::factory()->create())->id]);
    placePhoto($place->id, 0, 'a.jpg');
    placePhoto($place->id, 1, 'b.jpg');

    return $place->fresh('photos');
}

/** Every write, with the capability it needs and whether the owner may do it without one. */
dataset('place writes', [
    'approve' => ['places.approve', false, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->approve($a, $p->id)],
    'reject' => ['places.approve', false, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->reject($a, $p->id, 'سبب')],
    'unpublish' => ['places.approve', false, function (Actor $a, Place $p) {
        $p->update(['status' => 'approved', 'approved_at' => now()]);

        return app(PlaceModerationService::class)->unpublish($a, $p->id);
    }],
    'edit' => ['places.edit', false, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->update($a, $p->id, ['name' => 'اسم جديد'])],
    'add a photo' => ['places.edit', true, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->addPhoto($a, $p->id, UploadedFile::fake()->image('c.jpg', 800, 600))],
    'return to moderation' => ['places.edit', true, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->returnToModeration($a, $p, ['name' => 'اسم جديد'])],
    'replace a photo' => ['places.moderate_photos', false, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->replacePhoto($a, $p->photos->first()->id, UploadedFile::fake()->image('d.jpg', 800, 600))],
    'rotate a photo' => ['places.moderate_photos', true, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->rotatePhoto($a, $p->photos->first()->id)],
    'delete a photo' => ['places.moderate_photos', true, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->deletePhoto($a, $p->photos->first()->id)],
    'delete' => ['places.delete', true, fn (Actor $a, Place $p) => app(PlaceModerationService::class)->delete($a, $p->id)],
]);

const PLACE_CAPABILITIES = ['places.review', 'places.approve', 'places.edit', 'places.moderate_photos', 'places.delete'];

it('refuses a write without its capability', function (string $capability, bool $ownerMay, Closure $write) {
    $actor = placesActor(capabilityUser(array_values(array_diff(PLACE_CAPABILITIES, [$capability]))));

    expect(fn () => $write($actor, ownedPlace()))->toThrow(ActionNotAllowed::class);
})->with('place writes');

it('allows a write with exactly its capability', function (string $capability, bool $ownerMay, Closure $write) {
    $write(placesActor(capabilityUser([$capability])), ownedPlace());

    expect(true)->toBeTrue();
})->with('place writes');

it('lets the owner make the owner writes, and only those', function (string $capability, bool $ownerMay, Closure $write) {
    $owner = User::factory()->create();
    $attempt = fn () => $write(placesActor($owner), ownedPlace($owner));

    $ownerMay ? $attempt() : expect($attempt)->toThrow(ActionNotAllowed::class);

    expect(true)->toBeTrue();
})->with('place writes');

it('does not treat a banned owner as the owner', function () {
    $owner = User::factory()->create(['is_banned' => true]);

    expect(fn () => app(PlaceModerationService::class)->delete(placesActor($owner), ownedPlace($owner)->id))
        ->toThrow(ActionNotAllowed::class);
});

it('holds an agent to its capability even on its owner\'s own place', function () {
    $owner = moduleStaff('places');
    $actor = Actor::fromAgent(AgentContext::for($owner, agentToken($owner, ['places.review'])));

    expect(fn () => app(PlaceModerationService::class)->delete($actor, ownedPlace($owner)->id))
        ->toThrow(ActionNotAllowed::class);
});

it('needs both edit and delete to merge, even as a dry run', function (array $capabilities, bool $allowed) {
    $source = ownedPlace(status: 'approved');
    $target = ownedPlace(status: 'approved');
    $merge = fn () => app(PlaceMergeService::class)->merge(placesActor(capabilityUser($capabilities)), $source->id, $target->id);

    $allowed ? expect($merge())->toBeArray() : expect($merge)->toThrow(ActionNotAllowed::class);
})->with([
    'edit only' => [['places.edit'], false],
    'delete only' => [['places.delete'], false],
    'edit and delete' => [['places.edit', 'places.delete'], true],
]);

it('refuses an unpublish before it resolves the reports', function () {
    $place = ownedPlace(status: 'approved');
    $report = $place->reports()->create(['reason' => 'closed', 'status' => 'open', 'user_id' => User::factory()->create()->id]);

    // The route's own capability tag would refuse first; lift it so the
    // controller's check is the one under test.
    $this->withoutMiddleware(ModuleCapabilityGuard::class)
        ->actingAs(capabilityUser('places.review'))
        ->postJson("/api/v1/admin/place-reports/{$report->id}/resolve", ['action' => 'unpublish'])
        ->assertForbidden();

    expect($report->fresh()->status)->toBe('open')
        ->and($place->fresh()->status)->toBe('approved');
});
