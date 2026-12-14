<?php

namespace App\Mcp\Tools\GovWeb;

use App\Exceptions\Directories\DirectoryActionException;
use App\Mcp\Tools\AuditedTool;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;

/**
 * Shared helpers and JSON Schema fragments for `/gov-web` admin MCP tools.
 */
abstract class GovWebTool extends AuditedTool
{
    /**
     * Shared JSON Schema properties for a tracked website in tool outputs.
     *
     * @return array<string, mixed>
     */
    protected function siteOutputProperties(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string(),
            'slug' => $schema->string(),
            'name_ar' => $schema->string(),
            'name_en' => $schema->string()->nullable(),
            'url' => $schema->string(),
            'canonical_host' => $schema->string(),
            'category' => $schema->string(),
            'official_entity_id' => $schema->string()->nullable(),
            'gov_app_id' => $schema->string()->nullable(),
            'syrian_site_id' => $schema->integer()->nullable(),
            'source_type' => $schema->string()->enum(['official_entity', 'gov_app', 'syrian_site', 'manual']),
            'ministry_slug' => $schema->string()->nullable(),
            'is_gov_sy' => $schema->boolean(),
            'is_active' => $schema->boolean(),
            'latest_score' => $schema->integer()->nullable(),
            'latest_automated_score' => $schema->integer()->nullable(),
            'latest_health_status' => $schema->string(),
            'latest_http_status' => $schema->integer()->nullable(),
            'latest_response_time_ms' => $schema->integer()->nullable(),
            'latest_checked_at' => $schema->string()->nullable(),
            'manual_checks_count' => $schema->integer(),
            'notes_ar' => $schema->string()->nullable(),
        ];
    }

    /**
     * @param  callable(): (Response|ResponseFactory)  $callback
     */
    protected function attempt(callable $callback): Response|ResponseFactory
    {
        try {
            return $callback();
        } catch (DirectoryActionException $e) {
            return Response::error(match ($e->kind) {
                DirectoryActionException::NOT_FOUND => sprintf(
                    '%s Call list-gov-web-sites to see valid slugs and rule ids.',
                    $e->getMessage()
                ),
                DirectoryActionException::ID_TAKEN => sprintf(
                    '%s Choose a different slug or update the existing site.',
                    $e->getMessage()
                ),
                DirectoryActionException::ID_REQUIRED => sprintf(
                    '%s Slugs use lowercase ASCII letters, digits, and dashes only.',
                    $e->getMessage()
                ),
                default => $e->getMessage(),
            });
        }
    }
}
