<?php

use App\Exceptions\ActionNotAllowed;
use App\Mcp\Tools\Suggestions\ReviewDirectorySuggestionTool;
use App\Models\DirectorySuggestion;
use App\Models\User;
use App\Services\Directories\DirectorySuggestionService;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\Request;

/*
|--------------------------------------------------------------------------
| Reviewing a suggestion needs that module's edit capability
|--------------------------------------------------------------------------
|
| Each module's admin routes demand `<module>.edit` to accept or dismiss, and
| the review tool is offered to any one module editor. DirectorySuggestionPolicy
| holds every caller, inside the service, to the edit capability of the
| suggestion's own module, so an editor of one directory cannot review another's.
|
*/

function phonebookSuggestion(): DirectorySuggestion
{
    return DirectorySuggestion::create([
        'module' => 'phonebook',
        'kind' => 'add',
        'title' => 'رقم طوارئ مقترح',
        'details' => 'إضافة رقم خدمة طوارئ جديد في حلب.',
        'payload' => ['number' => '113'],
        'user_id' => User::factory()->create()->id,
        'status' => 'pending',
    ]);
}

function suggestionActor(User $user): Actor
{
    $request = Request::create('/');
    $request->setUserResolver(fn () => $user);

    return Actor::fromRequest($request);
}

it('refuses an editor of another module inside the service, and leaves the suggestion pending', function () {
    $suggestion = phonebookSuggestion();
    $actor = suggestionActor(capabilityUser(PermissionCatalogue::GOVAPPS_EDIT));

    expect(fn () => app(DirectorySuggestionService::class)->review($actor, 'phonebook', $suggestion->id, 'accepted'))
        ->toThrow(ActionNotAllowed::missing(PermissionCatalogue::PHONEBOOK_EDIT)->getMessage());

    expect($suggestion->fresh()->status)->toBe('pending');
});

it('refuses the review over HTTP without the module edit capability', function () {
    $suggestion = phonebookSuggestion();

    $this->actingAs(capabilityUser(PermissionCatalogue::GOVAPPS_EDIT))
        ->postJson("/api/v1/admin/phonebook/suggestions/{$suggestion->id}/accept")
        ->assertForbidden();

    expect($suggestion->fresh()->status)->toBe('pending');
});

it('refuses the review tool to a token of another module', function () {
    $suggestion = phonebookSuggestion();
    agentToken(capabilityUser(PermissionCatalogue::GOVAPPS_EDIT), [PermissionCatalogue::GOVAPPS_EDIT]);

    $refused = callTool(ReviewDirectorySuggestionTool::class, [
        'module' => 'phonebook',
        'id' => $suggestion->id,
        'decision' => 'accepted',
    ]);

    expect($refused->isError())->toBeTrue()
        ->and(toolText($refused))->toContain(ActionNotAllowed::missing(PermissionCatalogue::PHONEBOOK_EDIT)->getMessage());
    expect($suggestion->fresh()->status)->toBe('pending');
});

it('records the reviewing editor', function () {
    $suggestion = phonebookSuggestion();
    $editor = capabilityUser(PermissionCatalogue::PHONEBOOK_EDIT);

    $reviewed = app(DirectorySuggestionService::class)->review(suggestionActor($editor), 'phonebook', $suggestion->id, 'dismissed', ' مكرر ');

    expect($reviewed->status)->toBe('dismissed')
        ->and($reviewed->reviewed_by)->toBe($editor->id)
        ->and($reviewed->resolution_note)->toBe('مكرر');
});
