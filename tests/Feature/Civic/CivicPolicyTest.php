<?php

use App\Exceptions\ActionNotAllowed;
use App\Models\Crossing;
use App\Models\HouseMember2026;
use App\Models\SyrianSite;
use App\Models\User;
use App\Services\Civic\CivicEditor;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\Request;

/*
|--------------------------------------------------------------------------
| CivicEditor authorizes every civic write itself
|--------------------------------------------------------------------------
|
| The civic datasets are superadmin-only, as the `superadmin` route
| middleware and the MCP tools' gate already require. CivicPolicy applies
| the same rule inside CivicEditor to the Actor it is given.
|
*/

function civicActor(User $user): Actor
{
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

dataset('civic writes', [
    'create a crossing' => [fn (CivicEditor $e, Actor $a, array $f) => $e->createCrossing($a, ['name_ar' => 'معبر جديد'])],
    'update a crossing' => [fn (CivicEditor $e, Actor $a, array $f) => $e->updateCrossing($a, $f['crossing'], ['status' => 'closed'])],
    'delete a crossing' => [fn (CivicEditor $e, Actor $a, array $f) => $e->deleteCrossing($a, $f['crossing'])],
    'create a site' => [fn (CivicEditor $e, Actor $a, array $f) => $e->createSite($a, ['name' => 'موقع جديد', 'url' => 'https://new.example'])],
    'update a site' => [fn (CivicEditor $e, Actor $a, array $f) => $e->updateSite($a, $f['site'], ['name' => 'اسم'])],
    'delete a site' => [fn (CivicEditor $e, Actor $a, array $f) => $e->deleteSite($a, $f['site'])],
    'create a member' => [fn (CivicEditor $e, Actor $a, array $f) => $e->createMember($a, ['name_ar' => 'عضو جديد'])],
    'update a member' => [fn (CivicEditor $e, Actor $a, array $f) => $e->updateMember($a, $f['member'], ['status' => 'resigned'])],
    'delete a member' => [fn (CivicEditor $e, Actor $a, array $f) => $e->deleteMember($a, $f['member'])],
]);

beforeEach(function () {
    $this->fixtures = [
        'crossing' => Crossing::create(['slug' => 'nassib', 'name_ar' => 'نصيب', 'type' => 'crossing', 'status' => 'open', 'sort_order' => 1, 'is_active' => true]),
        'site' => SyrianSite::create(['slug' => 'site-a', 'name' => 'موقع', 'url' => 'https://a.example', 'tags' => [], 'sort_order' => 1, 'is_active' => true]),
        'member' => HouseMember2026::create(['name_ar' => 'عضو', 'status' => 'active']),
    ];
});

/** Everything a civic write could change. */
function civicState(array $fixtures): array
{
    return [
        Crossing::count(), SyrianSite::count(), HouseMember2026::count(),
        Crossing::find($fixtures['crossing']->id)?->getAttributes(),
        SyrianSite::find($fixtures['site']->id)?->getAttributes(),
        HouseMember2026::find($fixtures['member']->id)?->getAttributes(),
    ];
}

it('refuses a write to an admin who is not a superadmin, inside the service, and changes nothing', function (Closure $write) {
    // Every capability there is, but not the superadmin role.
    $actor = civicActor(User::factory()->withPermissions(PermissionCatalogue::all())->create());
    $before = civicState($this->fixtures);

    expect(fn () => $write(app(CivicEditor::class), $actor, $this->fixtures))
        ->toThrow(ActionNotAllowed::class);

    expect(civicState($this->fixtures))->toBe($before);
})->with('civic writes');

it('refuses a banned superadmin', function (Closure $write) {
    $actor = civicActor(User::factory()->create(['role' => 'superadmin', 'is_banned' => true]));
    $before = civicState($this->fixtures);

    expect(fn () => $write(app(CivicEditor::class), $actor, $this->fixtures))
        ->toThrow(ActionNotAllowed::class);

    expect(civicState($this->fixtures))->toBe($before);
})->with('civic writes');

it('lets a superadmin make the write', function (Closure $write) {
    $actor = civicActor(User::factory()->create(['role' => 'superadmin']));
    $before = civicState($this->fixtures);

    expect(fn () => $write(app(CivicEditor::class), $actor, $this->fixtures))->not->toThrow(Throwable::class);

    expect(civicState($this->fixtures))->not->toBe($before);
})->with('civic writes');

it('lets an MCP agent write only with a superadmin owner\'s token that carries the dataset\'s ability', function () {
    $owner = User::factory()->create(['role' => 'superadmin']);
    $editor = app(CivicEditor::class);
    $agent = fn (array $abilities) => Actor::fromAgent(AgentContext::for($owner, agentToken($owner, $abilities)));

    $editor->updateCrossing($agent([PermissionCatalogue::CIVIC_CROSSINGS]), $this->fixtures['crossing'], ['status' => 'closed']);
    expect($this->fixtures['crossing']->fresh()->status)->toBe('closed');

    // A superadmin's token minted for something else, or for another dataset.
    foreach ([[PermissionCatalogue::COMPASS_FIGURES], [PermissionCatalogue::CIVIC_SITES, PermissionCatalogue::CIVIC_HOUSE]] as $abilities) {
        expect(fn () => $editor->updateCrossing($agent($abilities), $this->fixtures['crossing'], ['status' => 'open']))
            ->toThrow(ActionNotAllowed::class);
    }

    // The ability without the role is worth nothing.
    $staff = User::factory()->withPermissions(PermissionCatalogue::all())->create();
    $staffAgent = Actor::fromAgent(AgentContext::for($staff, agentToken($staff, PermissionCatalogue::all())));
    expect(fn () => $editor->updateCrossing($staffAgent, $this->fixtures['crossing'], ['status' => 'open']))
        ->toThrow(ActionNotAllowed::class);

    expect(fn () => $editor->updateCrossing(Actor::fromAgent(AgentContext::anonymous()), $this->fixtures['crossing'], ['status' => 'open']))
        ->toThrow(ActionNotAllowed::class);

    expect($this->fixtures['crossing']->fresh()->status)->toBe('closed');
});

it('keeps a generated slug unique for every caller', function () {
    $actor = civicActor(User::factory()->create(['role' => 'superadmin']));
    $editor = app(CivicEditor::class);

    $a = $editor->createCrossing($actor, ['name_ar' => 'معبر', 'name_en' => 'Bab Al Hawa']);
    $b = $editor->createCrossing($actor, ['name_ar' => 'معبر', 'name_en' => 'Bab Al Hawa']);

    expect($a->slug)->toBe('bab-al-hawa')->and($b->slug)->not->toBe($a->slug);
});

it('stores a member\'s gender upper-case on create and update', function () {
    $actor = civicActor(User::factory()->create(['role' => 'superadmin']));
    $editor = app(CivicEditor::class);

    expect($editor->createMember($actor, ['name_ar' => 'عضو', 'gender' => 'f'])->gender)->toBe('F');
    expect($editor->updateMember($actor, $this->fixtures['member'], ['gender' => 'm'])->gender)->toBe('M');
});
