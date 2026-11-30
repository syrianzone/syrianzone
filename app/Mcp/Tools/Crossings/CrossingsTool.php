<?php

namespace App\Mcp\Tools\Crossings;

use App\Mcp\Tools\AuditedTool;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;

/**
 * Shared gate and output schema for Crossings admin tools.
 *
 * Superadmin-only, like the `superadmin` route middleware on
 * the civic routes in `routes/admin.php`, and the token must carry the dataset's
 * own capability: a superadmin's token is still a ceiling.
 */
abstract class CrossingsTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::CIVIC_CROSSINGS];

    protected bool $superadminOnly = true;

    /**
     * @return array<string, mixed>
     */
    protected function crossingOutputProperties(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer(),
            'slug' => $schema->string(),
            'name_ar' => $schema->string(),
            'name_en' => $schema->string()->nullable(),
            'country' => $schema->string()->nullable(),
            'governorate' => $schema->string()->nullable(),
            'type' => $schema->string(),
            'status' => $schema->string(),
            'hours_ar' => $schema->string()->nullable(),
            'notes_ar' => $schema->string()->nullable(),
            'phone' => $schema->string()->nullable(),
            'lat' => $schema->number()->nullable(),
            'lng' => $schema->number()->nullable(),
            'sort_order' => $schema->integer(),
            'is_active' => $schema->boolean(),
            'meta' => $schema->object()->nullable(),
        ];
    }
}
