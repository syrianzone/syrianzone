<?php

use App\Mcp\Tools\Compass\CreateCompassFigureTool;
use App\Mcp\Tools\Compass\DeleteCompassFigureTool;
use App\Mcp\Tools\Compass\UpdateCompassFigureTool;
use App\Models\CompassFigure;
use App\Support\Compass\CompassStats;

it('creates, edits and deletes a figure through the MCP tools', function () {
    $user = agentUser(['permissions' => ['compass.figures']]);
    agentToken($user, ['compass.figures']);

    $created = toolPayload(callTool(CreateCompassFigureTool::class, [
        'name' => 'شخصية', 'category' => CompassFigure::CATEGORIES[0], 'positions' => [CompassStats::AXIS_IDS[0] => 0.5],
    ]));
    $id = $created['figure']['id'];

    expect($created['created'])->toBeTrue()
        ->and($created['figure']['align'])->toBe('neutral')
        ->and($created['figure']['enabled'])->toBeFalse();

    // Keeping its own name is not a clash; a null sort order keeps the current one.
    $updated = toolPayload(callTool(UpdateCompassFigureTool::class, ['id' => $id, 'name' => 'شخصية', 'align' => 'west', 'sort_order' => null]));
    expect($updated['figure']['align'])->toBe('west')
        ->and($updated['figure']['sortOrder'])->toBe($created['figure']['sortOrder']);

    CompassFigure::create(['name' => 'أخرى', 'category' => CompassFigure::CATEGORIES[0], 'align' => 'neutral', 'positions' => [], 'enabled' => false, 'sort_order' => 9]);
    expect(callTool(UpdateCompassFigureTool::class, ['id' => $id, 'name' => 'أخرى'])->isError())->toBeTrue()
        ->and(callTool(UpdateCompassFigureTool::class, ['id' => $id, 'image_path' => '../x.png'])->isError())->toBeTrue()
        ->and(callTool(UpdateCompassFigureTool::class, ['id' => 999999, 'align' => 'west'])->isError())->toBeTrue();

    expect(toolPayload(callTool(DeleteCompassFigureTool::class, ['id' => $id, 'confirm' => true])))->toBe(['deleted' => true, 'id' => $id])
        ->and(CompassFigure::find($id))->toBeNull();
});
