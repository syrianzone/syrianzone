<?php

use App\Mcp\Tools\Public\ListAbroadResourcesTool;
use App\Mcp\Tools\Public\ListCrossingsTool;
use App\Mcp\Tools\Public\ListGovernoratesTool;
use App\Mcp\Tools\Public\ListMinistriesTool;
use App\Mcp\Tools\Public\ListPromisesTool;
use App\Mcp\Tools\Public\ListWildlifeTool;
use App\Mcp\Tools\Public\SearchOfficialAccountsTool;
use App\Mcp\Tools\Public\SearchOfficialsTool;
use App\Mcp\Tools\Public\SearchPhonebookTool;
use App\Support\Facts;
use Illuminate\Support\Facades\DB;

/*
|--------------------------------------------------------------------------
| The public MCP tools answer without a token
|--------------------------------------------------------------------------
|
| The public server has no token, so these tools run under the anonymous
| context. Each declares no capability, validates against its module's Rules
| class, and answers its documented keys.
|
*/

dataset('public tools', [
    'list-abroad-resources' => [ListAbroadResourcesTool::class, ['countries', 'count', 'resources']],
    'list-crossings' => [ListCrossingsTool::class, ['meta', 'count', 'crossings']],
    'list-governorates' => [ListGovernoratesTool::class, ['count', 'governorates']],
    'list-ministries' => [ListMinistriesTool::class, ['count', 'stats', 'ministries']],
    'list-promises' => [ListPromisesTool::class, ['total', 'count', 'stats', 'promises']],
    'list-wildlife' => [ListWildlifeTool::class, ['total', 'count', 'species']],
    'search-official-accounts' => [SearchOfficialAccountsTool::class, ['total', 'count', 'categories', 'entities']],
    'search-officials' => [SearchOfficialsTool::class, ['total', 'count', 'stats', 'officials']],
    'search-phonebook' => [SearchPhonebookTool::class, ['total', 'count', 'categories', 'entries']],
]);

it('answers an anonymous call with its documented keys', function (string $tool, array $keys) {
    $response = callTool($tool);

    expect(toolPayload($response))->toHaveKeys($keys);
})->with('public tools');

it('rejects arguments its rules refuse, without an audit row', function () {
    // A public read answers with the plain validation messages and writes
    // nothing: PublicTool has no audit trail, unlike the admin tools.
    $wildlife = callTool(ListWildlifeTool::class, ['limit' => 0]);
    $ministries = callTool(ListMinistriesTool::class, ['kind' => 'embassy']);

    expect($wildlife->isError())->toBeTrue()
        ->and(toolText($wildlife))->not->toBe('')
        ->and($ministries->isError())->toBeTrue()
        ->and(toolText($ministries))->not->toBe('')
        ->and(DB::table('mcp_tool_calls')->count())->toBe(0);
});

it('narrows the published wildlife by group and limit', function () {
    $mammals = collect(Facts::json('wildlife')['species'])->where('group', 'mammal')->count();

    $payload = toolPayload(callTool(ListWildlifeTool::class, ['group' => 'mammal', 'limit' => 1]));

    expect($payload['total'])->toBe($mammals)
        ->and($payload['count'])->toBe(min(1, $mammals))
        ->and(collect($payload['species'])->pluck('group')->unique()->all())->toBe($mammals > 0 ? ['mammal'] : []);
});

it('reads one governorate and refuses an unknown one', function () {
    expect(toolPayload(callTool(ListGovernoratesTool::class, ['id' => 'damascus'])))->not->toBeNull()
        ->and(toolText(callTool(ListGovernoratesTool::class, ['id' => 'atlantis'])))->toContain("Governorate 'atlantis' was not found.");
});
