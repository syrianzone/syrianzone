<?php

namespace App\Mcp\Tools\Ministries;

use App\Exceptions\DomainActionException;
use App\Mcp\Tools\AuditedTool;
use App\Services\Ministries\MinistryDirectoryService;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;

/**
 * Shared base for Ministry Hierarchy (`هيكلية الوزارات والمديريات التابعة`) MCP tools.
 */
abstract class MinistryTool extends AuditedTool
{
    /**
     * @param  callable(): (Response|ResponseFactory)  $callback
     */
    protected function attempt(callable $callback): Response|ResponseFactory
    {
        try {
            return $callback();
        } catch (DomainActionException $e) {
            return Response::error($e->getMessage());
        }
    }

    /**
     * Resolve a ministry or sovereign body entry from `resources/data/government/ministries.json`.
     *
     * @return array<string, mixed>|null
     */
    protected function findMinistryRaw(string $slug): ?array
    {
        return app(MinistryDirectoryService::class)->findRaw(trim($slug));
    }

    protected function ministryNotFoundResponse(string $slug): Response
    {
        $sample = array_slice(app(MinistryDirectoryService::class)->slugs(), 0, 8);

        return Response::error(sprintf(
            'Ministry "%s" was not found in ministries.json. Example valid slugs: %s.',
            $slug,
            implode(', ', $sample),
        ));
    }
}
