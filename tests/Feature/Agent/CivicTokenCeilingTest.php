<?php

use App\Mcp\Tools\Crossings\CreateCrossingTool;
use App\Mcp\Tools\Crossings\DeleteCrossingTool;
use App\Mcp\Tools\Crossings\ListCrossingsAdminTool;
use App\Mcp\Tools\House\CreateHouseMemberTool;
use App\Mcp\Tools\Sites\CreateSyrianSiteTool;
use App\Models\Crossing;
use App\Models\McpToolCall;
use App\Models\User;
use App\Support\Agents\TokenIssuer;
use App\Support\Permissions\PermissionCatalogue;

/*
|--------------------------------------------------------------------------
| A superadmin's token is a ceiling on the civic datasets too
|--------------------------------------------------------------------------
|
| Crossings, sites and House members are superadmin-only, and the tools used
| to check only that: any token of a superadmin, whatever it was minted for,
| could list and call them. Each dataset now has its own ability the token
| must carry, on top of the owner being a superadmin.
|
*/

beforeEach(function () {
    config()->set('mcp.enabled', true);
    $this->super = User::factory()->create(['role' => 'superadmin']);
    $this->crossing = Crossing::create(['slug' => 'nassib', 'name_ar' => 'نصيب', 'type' => 'crossing', 'status' => 'open', 'sort_order' => 1, 'is_active' => true]);
});

it('neither lists nor runs create-crossing for a superadmin token minted for places.review only', function () {
    $plain = app(TokenIssuer::class)->issue($this->super, 'narrow', [PermissionCatalogue::PLACES_REVIEW])['token']->plainTextToken;

    expect(mcpToolNames($plain))->toContain('list-places')
        ->not->toContain('list-crossings-admin', 'list-syrian-sites-admin', 'list-house-members-admin');
    expect(mcpSearchToolNames($plain, 'crossing'))->not->toContain('create-crossing', 'update-crossing', 'delete-crossing');

    $executed = mcpExecuteTool($plain, 'create-crossing', ['name_ar' => 'معبر جديد']);

    expect($executed['ok'] ?? null)->toBeFalse()
        ->and($executed['results'][0]['isError'] ?? null)->toBeTrue()
        ->and(Crossing::count())->toBe(1);

    mcpExecuteTool($plain, 'delete-crossing', ['id' => $this->crossing->id, 'confirm' => true]);

    expect(Crossing::count())->toBe(1);
});

it('refuses the civic tools called directly, past the listing', function (string $tool) {
    agentToken($this->super, [PermissionCatalogue::PLACES_REVIEW]);

    expect(toolText(callTool($tool, ['name_ar' => 'x', 'name' => 'x', 'url' => 'https://x.example', 'id' => $this->crossing->id, 'confirm' => true])))
        ->toContain('Permission denied');

    expect(Crossing::count())->toBe(1)
        ->and(McpToolCall::where('outcome', 'denied')->count())->toBe(1);
})->with([
    ListCrossingsAdminTool::class,
    CreateCrossingTool::class,
    DeleteCrossingTool::class,
    CreateSyrianSiteTool::class,
    CreateHouseMemberTool::class,
]);

it('opens one dataset per ability, not all three', function () {
    $plain = app(TokenIssuer::class)->issue($this->super, 'crossings', [PermissionCatalogue::CIVIC_CROSSINGS])['token']->plainTextToken;

    expect(mcpToolNames($plain))->toContain('list-crossings-admin')
        ->not->toContain('list-syrian-sites-admin', 'list-house-members-admin');

    $executed = mcpExecuteTool($plain, 'create-crossing', ['name_ar' => 'معبر جديد']);

    expect($executed['ok'] ?? null)->toBeTrue()
        ->and(Crossing::count())->toBe(2);

    expect(mcpExecuteTool($plain, 'create-syrian-site', ['name' => 'موقع', 'url' => 'https://a.example'])['ok'] ?? null)->toBeFalse();
});

it('gives a civic capability no effect for an account that is not a superadmin', function () {
    $staff = capabilityUser(PermissionCatalogue::forModule('civic'));
    $plain = app(TokenIssuer::class)->issue($staff, 'civic', PermissionCatalogue::forModule('civic'))['token']->plainTextToken;

    expect(mcpToolNames($plain))->not->toContain('list-crossings-admin', 'list-syrian-sites-admin', 'list-house-members-admin');
    expect(mcpExecuteTool($plain, 'create-crossing', ['name_ar' => 'معبر جديد'])['ok'] ?? null)->toBeFalse();

    // The HTTP admin API stays behind the `superadmin` middleware.
    app('auth')->forgetGuards();
    $this->actingAs($staff)->postJson('/api/v1/admin/crossings', ['name_ar' => 'معبر جديد'])->assertForbidden();
    $this->actingAs($staff)->getJson('/api/v1/admin/sites')->assertForbidden();
    $this->actingAs($staff)->getJson('/api/v1/admin/house/members')->assertForbidden();

    expect(Crossing::count())->toBe(1);
});
