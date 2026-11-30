<?php

use App\Mcp\Tools\Transit\ApproveTransitDraftTool;
use App\Mcp\Tools\Transit\GetTransitDraftGeometryTool;
use App\Models\McpToolCall;
use App\Models\Place;
use App\Models\User;
use App\Support\Agents\TokenIssuer;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Schema;

/*
|--------------------------------------------------------------------------
| A refused tool call is in the trail
|--------------------------------------------------------------------------
|
| A tool the token is not offered is refused by the MCP package before the
| tool runs, so AuditedTool never audited it: an agent reaching past its
| token left no row. AdminServer records those refusals itself.
|
*/

beforeEach(function () {
    config()->set('mcp.enabled', true);
    $this->staff = capabilityUser(PermissionCatalogue::PLACES_REVIEW);
    $this->token = app(TokenIssuer::class)->issue($this->staff, 'reviewer', [PermissionCatalogue::PLACES_REVIEW])['token'];
    $this->plain = $this->token->plainTextToken;
});

it('audits a direct tools/call for a tool the token may not use', function () {
    mcpCall($this->plain, [
        'method' => 'tools/call',
        'params' => ['name' => 'list-transit-drafts', 'arguments' => ['password' => 'hunter2']],
    ])->assertJsonPath('error.code', -32602);

    $row = McpToolCall::sole();

    expect($row->tool)->toBe('list-transit-drafts')
        ->and($row->outcome)->toBe('denied')
        ->and($row->user_id)->toBe($this->staff->id)
        ->and($row->token_id)->toBe($this->token->accessToken->id)
        ->and($row->token_name)->toBe('reviewer')
        ->and($row->arguments)->toBe([]);
});

it('audits each refused call inside execute_tools', function () {
    $place = Place::factory()->create(['status' => 'pending']);

    $executed = mcpExecuteTool($this->plain, 'approve-place', ['place_id' => $place->id]);

    expect($executed['ok'] ?? null)->toBeFalse()
        ->and($place->fresh()->status)->toBe('pending');

    mcpCall($this->plain, [
        'method' => 'tools/call',
        'params' => ['name' => 'execute_tools', 'arguments' => ['calls' => [
            ['name' => 'set-user-ban', 'arguments' => ['user_id' => $this->staff->id, 'is_banned' => true]],
            ['name' => 'delete-place', 'arguments' => ['place_id' => $place->id, 'confirm' => true]],
        ]]],
    ])->assertOk();

    expect(McpToolCall::where('outcome', 'denied')->orderBy('id')->pluck('tool')->all())
        ->toBe(['approve-place', 'set-user-ban', 'delete-place'])
        ->and(McpToolCall::whereNotNull('arguments')->get()->every(fn (McpToolCall $row) => $row->arguments === []))->toBeTrue();
});

it('records nothing extra for a tool the token may use, or for a name that is no tool', function () {
    mcpCall($this->plain, [
        'method' => 'tools/call',
        'params' => ['name' => 'list-places', 'arguments' => []],
    ])->assertOk();

    mcpCall($this->plain, [
        'method' => 'tools/call',
        'params' => ['name' => 'no-such-tool', 'arguments' => []],
    ])->assertJsonPath('error.code', -32602);

    expect(McpToolCall::pluck('outcome', 'tool')->all())->toBe(['list-places' => 'ok']);
});

it('still refuses the call when the audit row cannot be written', function () {
    Schema::drop('mcp_tool_calls');

    mcpCall($this->plain, [
        'method' => 'tools/call',
        'params' => ['name' => 'list-transit-drafts', 'arguments' => []],
    ])->assertJsonPath('error.code', -32602);
});

/*
|--------------------------------------------------------------------------
| A missing record is a "not found" answer, not an internal error
|--------------------------------------------------------------------------
*/

it('answers a missing record as not found, without reporting an exception', function (string $tool, array $abilities, array $arguments) {
    Exceptions::fake();

    $super = User::factory()->create(['role' => 'superadmin']);
    agentToken($super, $abilities);

    $text = toolText(callTool($tool, $arguments));

    expect($text)->toContain('Not found')
        ->not->toContain('internal error');

    Exceptions::assertNothingReported();

    expect(McpToolCall::sole())
        ->outcome->toBe('error')
        ->error->toContain('Not found');
})->with([
    'approve-transit-draft' => [ApproveTransitDraftTool::class, [PermissionCatalogue::TRANSIT_APPROVE], ['draft_id' => 999_999]],
    'get-transit-draft-geometry' => [GetTransitDraftGeometryTool::class, [PermissionCatalogue::TRANSIT_REVIEW_DRAFTS], ['draft_id' => 999_999]],
]);
