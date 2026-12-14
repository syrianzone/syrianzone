<?php

namespace App\Mcp\Tools\Sites;

use App\Mcp\Tools\AuditedTool;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;

/**
 * Shared gate and output schema for Syrian Sites admin tools.
 *
 * Superadmin-only, like the `superadmin` route middleware on
 * the civic routes in `routes/admin.php`, and the token must carry the dataset's
 * own capability: a superadmin's token is still a ceiling.
 */
abstract class SyrianSitesTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::CIVIC_SITES];

    protected bool $superadminOnly = true;

    /**
     * @return array<string, mixed>
     */
    protected function siteOutputProperties(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer(),
            'slug' => $schema->string(),
            'name' => $schema->string(),
            'description' => $schema->string()->nullable(),
            'url' => $schema->string(),
            'canonical_host' => $schema->string()->nullable(),
            'category' => $schema->string()->nullable(),
            'tags' => $schema->array()->items($schema->string()),
            'icon_url' => $schema->string()->nullable(),
            'official_entity_id' => $schema->string()->nullable(),
            'track_in_gov_web' => $schema->boolean(),
            'is_active' => $schema->boolean(),
            'sort_order' => $schema->integer(),
        ];
    }
}
