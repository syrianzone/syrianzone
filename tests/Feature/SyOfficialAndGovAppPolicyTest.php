<?php

use App\Exceptions\ActionNotAllowed;
use App\Mcp\Tools\GovApps\ToggleGovAppTool;
use App\Mcp\Tools\SyOfficial\DeleteSyOfficialEntityTool;
use App\Models\GovApp;
use App\Models\OfficialCategory;
use App\Models\OfficialEntity;
use App\Models\User;
use App\Services\GovApps\GovAppService;
use App\Services\SyOfficial\SyOfficialDirectoryService;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;

/*
|--------------------------------------------------------------------------
| SyOfficial and government apps authorize every write in the service
|--------------------------------------------------------------------------
|
| The admin routes and the MCP tools check capabilities at their edge;
| SyOfficialDirectoryService and GovAppService apply the same map
| (SyOfficialPolicy, GovAppPolicy) to the Actor they are given, so a caller
| that forgets the edge check still cannot write.
|
*/

function directoryActorFor(User $user): Actor
{
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

dataset('directory writes and the capability each needs', [
    'create a category' => ['syofficial.create', fn (Actor $a) => app(SyOfficialDirectoryService::class)->createCategory($a, ['id' => 'c-'.Str::lower(Str::random(6)), 'label_ar' => 'ف', 'label_en' => 'C'])],
    'edit a category' => ['syofficial.edit', fn (Actor $a) => app(SyOfficialDirectoryService::class)->updateCategory($a, OfficialCategory::factory()->create()->id, ['label_en' => 'Renamed'])],
    'hide a category' => ['syofficial.toggle', fn (Actor $a) => app(SyOfficialDirectoryService::class)->setCategoryActive($a, OfficialCategory::factory()->create()->id, false)],
    'delete a category' => ['syofficial.delete', fn (Actor $a) => app(SyOfficialDirectoryService::class)->deleteCategory($a, OfficialCategory::factory()->create()->id)],
    'reorder categories' => ['syofficial.reorder', fn (Actor $a) => app(SyOfficialDirectoryService::class)->reorderCategories($a, [])],
    'create an entity' => ['syofficial.create', fn (Actor $a) => app(SyOfficialDirectoryService::class)->createEntity($a, ['id' => 'e-'.Str::lower(Str::random(6)), 'category_id' => OfficialCategory::factory()->create()->id, 'name' => 'E', 'name_ar' => 'ج'])],
    'edit an entity' => ['syofficial.edit', fn (Actor $a) => app(SyOfficialDirectoryService::class)->updateEntity($a, OfficialEntity::factory()->create()->id, ['name' => 'Renamed'])],
    'hide an entity' => ['syofficial.toggle', fn (Actor $a) => app(SyOfficialDirectoryService::class)->setEntityActive($a, OfficialEntity::factory()->create()->id, false)],
    'delete an entity' => ['syofficial.delete', fn (Actor $a) => app(SyOfficialDirectoryService::class)->deleteEntity($a, OfficialEntity::factory()->create()->id)],
    'reorder entities' => ['syofficial.reorder', fn (Actor $a) => app(SyOfficialDirectoryService::class)->reorderEntities($a, [])],
    'create an app' => ['govapps.create', fn (Actor $a) => app(GovAppService::class)->create($a, ['id' => 'a-'.Str::lower(Str::random(6)), 'name' => 'A', 'name_ar' => 'ت'])],
    'edit an app' => ['govapps.edit', fn (Actor $a) => app(GovAppService::class)->update($a, GovApp::factory()->create()->id, ['name' => 'Renamed'])],
    'hide an app' => ['govapps.toggle', fn (Actor $a) => app(GovAppService::class)->setActive($a, GovApp::factory()->create()->id, false)],
    'delete an app' => ['govapps.delete', fn (Actor $a) => app(GovAppService::class)->delete($a, GovApp::factory()->create()->id)],
    'reorder apps' => ['govapps.reorder', fn (Actor $a) => app(GovAppService::class)->reorder($a, [])],
]);

it('refuses a write without its capability', function (string $capability, Closure $write) {
    $module = explode('.', $capability)[0];
    $others = array_values(array_diff(
        array_map(fn (string $verb) => "{$module}.{$verb}", ['create', 'edit', 'toggle', 'delete', 'reorder']),
        [$capability],
    ));

    expect(fn () => $write(directoryActorFor(capabilityUser($others))))
        ->toThrow(ActionNotAllowed::class, ActionNotAllowed::missing($capability)->getMessage());
})->with('directory writes and the capability each needs');

it('allows a write with exactly its capability', function (string $capability, Closure $write) {
    $write(directoryActorFor(capabilityUser([$capability])));

    expect(true)->toBeTrue();
})->with('directory writes and the capability each needs');

it('needs both delete and edit to restore an app', function () {
    $app = GovApp::factory()->create();
    app(GovAppService::class)->delete(Actor::system(), $app->id);

    foreach ([['govapps.delete'], ['govapps.edit']] as $partial) {
        expect(fn () => app(GovAppService::class)->restore(directoryActorFor(capabilityUser($partial)), $app->id))
            ->toThrow(ActionNotAllowed::class);
    }

    expect(app(GovAppService::class)->restore(directoryActorFor(capabilityUser(['govapps.delete', 'govapps.edit'])), $app->id)->trashed())
        ->toBeFalse();
});

it('holds an agent to its token abilities, not only its owner\'s capabilities', function () {
    $owner = capabilityUser(['govapps.toggle', 'syofficial.delete']);
    $token = agentToken($owner, ['govapps.edit']);
    $actor = Actor::fromAgent(AgentContext::for($owner, $token));
    $app = GovApp::factory()->create(['is_active' => true]);

    expect(fn () => app(GovAppService::class)->setActive($actor, $app->id, false))
        ->toThrow(ActionNotAllowed::class)
        ->and($app->fresh()->is_active)->toBeTrue();
});

it('refuses the MCP tools without their capability', function () {
    $owner = capabilityUser(['govapps.edit', 'syofficial.edit']);
    $app = GovApp::factory()->create(['is_active' => true]);
    $entity = OfficialEntity::factory()->create();
    agentToken($owner, ['govapps.edit', 'syofficial.edit']);

    expect(toolText(callTool(ToggleGovAppTool::class, ['id' => $app->id, 'is_active' => false])))->toContain('Permission denied')
        ->and(toolText(callTool(DeleteSyOfficialEntityTool::class, ['id' => $entity->id, 'confirm' => true])))->toContain('Permission denied')
        ->and($app->fresh()->is_active)->toBeTrue()
        ->and(OfficialEntity::find($entity->id))->not->toBeNull();
});

it('lets an editor save a category unchanged in visibility over HTTP, but not show or hide it', function () {
    $editor = capabilityUser(['syofficial.edit']);
    $category = OfficialCategory::factory()->create(['is_active' => true]);
    $form = ['label_ar' => 'الوزارات', 'label_en' => 'Ministries'];

    $this->actingAs($editor)->putJson("/api/v1/admin/syofficial/categories/{$category->id}", [...$form, 'is_active' => true])
        ->assertOk()->assertJsonPath('data.label_en', 'Ministries');

    $this->actingAs($editor)->putJson("/api/v1/admin/syofficial/categories/{$category->id}", [...$form, 'is_active' => false])
        ->assertForbidden();

    expect($category->fresh()->is_active)->toBeTrue();
});

it('refuses an HTTP write without its capability', function () {
    $app = GovApp::factory()->create();

    $this->actingAs(capabilityUser(['govapps.edit']))->deleteJson("/api/v1/admin/govapps/{$app->id}")
        ->assertForbidden();

    expect(GovApp::find($app->id))->not->toBeNull();
});

it('applies the edit form\'s visibility switch, needing toggle only when it changes', function () {
    // The dashboard's edit dialogs send `is_active`; the services used to drop
    // it, so the switch did nothing on edit.
    $editor = directoryActorFor(User::factory()->create(['role' => 'user', 'permissions' => ['syofficial.edit', 'govapps.edit']]));
    $toggler = directoryActorFor(User::factory()->create(['role' => 'user', 'permissions' => ['syofficial.edit', 'syofficial.toggle', 'govapps.edit', 'govapps.toggle']]));

    $entity = OfficialEntity::factory()->create(['is_active' => true]);
    $app = GovApp::factory()->create(['is_active' => true]);

    // Unchanged visibility: edit alone is enough.
    app(SyOfficialDirectoryService::class)->updateEntity($editor, $entity->id, ['name' => 'Same', 'is_active' => true]);
    app(GovAppService::class)->update($editor, $app->id, ['name' => 'Same', 'is_active' => true]);

    // Changing it needs toggle too.
    expect(fn () => app(SyOfficialDirectoryService::class)->updateEntity($editor, $entity->id, ['is_active' => false]))
        ->toThrow(ActionNotAllowed::class)
        ->and(fn () => app(GovAppService::class)->update($editor, $app->id, ['is_active' => false]))
        ->toThrow(ActionNotAllowed::class);

    app(SyOfficialDirectoryService::class)->updateEntity($toggler, $entity->id, ['is_active' => false]);
    app(GovAppService::class)->update($toggler, $app->id, ['is_active' => false]);

    expect($entity->fresh()->is_active)->toBeFalse()
        ->and($app->fresh()->is_active)->toBeFalse();
});
