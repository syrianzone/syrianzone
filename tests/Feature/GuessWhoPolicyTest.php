<?php

use App\Exceptions\ActionNotAllowed;
use App\Mcp\Tools\GuessWho\CreateGuessWhoCharacterTool;
use App\Mcp\Tools\GuessWho\DeleteGuessWhoCharacterTool;
use App\Mcp\Tools\GuessWho\UpdateGuessWhoCharacterTool;
use App\Models\GuessWhoCategory;
use App\Models\GuessWhoCharacter;
use App\Models\User;
use App\Services\GuessWho\GuessWhoEditor;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;

/*
|--------------------------------------------------------------------------
| GuessWhoEditor authorizes every editor write itself
|--------------------------------------------------------------------------
|
| GuessWhoPolicy is the routes' capability (guesswho.manage), applied inside
| GuessWhoEditor to the Actor it is given, so the dashboard and the MCP tools
| are held to the same check.
|
*/

function guessWhoActor(array $permissions): Actor
{
    $user = User::factory()->create(['permissions' => $permissions]);
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

beforeEach(function () {
    Storage::fake('public');
    $this->category = GuessWhoCategory::create(['name_ar' => 'فنانون', 'name_en' => 'Artists', 'slug' => 'artists', 'is_active' => true]);
    $this->character = GuessWhoCharacter::create([
        'category_id' => $this->category->id, 'name_ar' => 'شخصية', 'name_en' => 'Someone',
        'image_path' => 'guesswho/characters/a.png', 'attributes' => ['نظارة' => 'نعم'], 'is_active' => true,
    ]);
});

dataset('guesswho writes', [
    'create a category' => [fn (GuessWhoEditor $e, Actor $a, $t) => $e->createCategory($a, ['name_ar' => 'رياضيون', 'name_en' => 'Athletes', 'slug' => 'athletes'])],
    'update a category' => [fn (GuessWhoEditor $e, Actor $a, $t) => $e->updateCategory($a, $t->category, ['name_ar' => 'اسم', 'name_en' => 'Name', 'slug' => 'artists'])],
    'delete a category' => [fn (GuessWhoEditor $e, Actor $a, $t) => $e->deleteCategory($a, $t->category)],
    'create a character' => [fn (GuessWhoEditor $e, Actor $a, $t) => $e->createCharacter($a, ['category_id' => $t->category->id, 'name_ar' => 'جديد', 'name_en' => 'New'], UploadedFile::fake()->image('p.png', 50, 50))],
    'update a character' => [fn (GuessWhoEditor $e, Actor $a, $t) => $e->updateCharacter($a, $t->character, ['category_id' => $t->category->id, 'name_ar' => 'اسم', 'name_en' => 'Name'], null)],
    'change a character' => [fn (GuessWhoEditor $e, Actor $a, $t) => $e->changeCharacter($a, $t->character, ['name_ar' => 'اسم'])],
    'delete a character' => [fn (GuessWhoEditor $e, Actor $a, $t) => $e->deleteCharacter($a, $t->character)],
]);

it('refuses an editor write without guesswho.manage and changes nothing', function (Closure $write) {
    $before = [GuessWhoCategory::all()->toArray(), GuessWhoCharacter::all()->toArray()];

    expect(fn () => $write(app(GuessWhoEditor::class), guessWhoActor(['polls.edit']), $this))
        ->toThrow(ActionNotAllowed::class, ActionNotAllowed::missing('guesswho.manage')->getMessage());

    expect([GuessWhoCategory::all()->toArray(), GuessWhoCharacter::all()->toArray()])->toBe($before);
})->with('guesswho writes');

it('allows every editor write with guesswho.manage', function (Closure $write) {
    $write(app(GuessWhoEditor::class), guessWhoActor(['guesswho.manage']), $this);
})->with('guesswho writes')->throwsNoExceptions();

it('refuses the dashboard writes over HTTP without guesswho.manage', function () {
    $other = User::factory()->create(['permissions' => ['polls.edit']]);

    $this->actingAs($other)->postJson('/api/v1/admin/guesswho/categories', [
        'name_ar' => 'رياضيون', 'name_en' => 'Athletes', 'slug' => 'athletes',
    ])->assertForbidden();
    $this->actingAs($other)->deleteJson("/api/v1/admin/guesswho/characters/{$this->character->id}")->assertForbidden();

    expect(GuessWhoCategory::count())->toBe(1)->and(GuessWhoCharacter::count())->toBe(1);
});

it('refuses an agent whose token lacks guesswho.manage, even when its owner holds it', function () {
    $owner = User::factory()->create(['permissions' => ['guesswho.manage', 'polls.edit']]);
    $actor = Actor::fromAgent(AgentContext::for($owner, agentToken($owner, ['polls.edit'])));

    expect(fn () => app(GuessWhoEditor::class)->deleteCharacter($actor, $this->character))
        ->toThrow(ActionNotAllowed::class, ActionNotAllowed::missing('guesswho.manage')->getMessage());
    expect(GuessWhoCharacter::find($this->character->id))->not->toBeNull();

    expect(callTool(DeleteGuessWhoCharacterTool::class, ['id' => $this->character->id, 'confirm' => true])->isError())->toBeTrue();
    expect(GuessWhoCharacter::find($this->character->id))->not->toBeNull();
});

it('creates, edits and deletes a character through the MCP tools', function () {
    $user = agentUser(['permissions' => ['guesswho.manage']]);
    agentToken($user, ['guesswho.manage']);

    $created = toolPayload(callTool(CreateGuessWhoCharacterTool::class, [
        'category_id' => $this->category->id, 'name_ar' => 'جديد', 'name_en' => 'New',
        'image_path' => 'guesswho/characters/new.png', 'attributes' => ['شعر' => 'أسود'],
    ]));

    expect($created['created'])->toBeTrue()
        ->and($created['character'])->toMatchArray([
            'category_id' => $this->category->id, 'category_name_ar' => 'فنانون', 'name_ar' => 'جديد',
            'image_path' => 'guesswho/characters/new.png', 'attributes' => ['شعر' => 'أسود'], 'is_active' => true,
        ]);

    $updated = toolPayload(callTool(UpdateGuessWhoCharacterTool::class, ['id' => $created['character']['id'], 'name_en' => 'Renamed']));
    expect($updated['character']['name_en'])->toBe('Renamed')
        ->and($updated['character']['name_ar'])->toBe('جديد');

    // A path outside guesswho/ is refused.
    expect(callTool(UpdateGuessWhoCharacterTool::class, ['id' => $created['character']['id'], 'image_path' => '../secret'])->isError())->toBeTrue();

    $deleted = toolPayload(callTool(DeleteGuessWhoCharacterTool::class, ['id' => $created['character']['id'], 'confirm' => true]));
    expect($deleted)->toBe(['deleted' => true, 'id' => $created['character']['id']])
        ->and(GuessWhoCharacter::find($created['character']['id']))->toBeNull();
});
