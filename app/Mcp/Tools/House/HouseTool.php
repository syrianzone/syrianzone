<?php

namespace App\Mcp\Tools\House;

use App\Mcp\Tools\AuditedTool;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;

/**
 * Shared gate and output schema for House Members 2026 admin tools.
 *
 * Superadmin-only, like the `superadmin` route middleware on
 * the civic routes in `routes/admin.php`, and the token must carry the dataset's
 * own capability: a superadmin's token is still a ceiling.
 */
abstract class HouseTool extends AuditedTool
{
    protected array $permissions = [PermissionCatalogue::CIVIC_HOUSE];

    protected bool $superadminOnly = true;

    /**
     * @return array<string, mixed>
     */
    protected function memberOutputProperties(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer(),
            'name_ar' => $schema->string(),
            'governorate_ar' => $schema->string()->nullable(),
            'governorate_id' => $schema->string()->nullable(),
            'govt_official_id' => $schema->string()->nullable(),
            'district' => $schema->string()->nullable(),
            'town' => $schema->string()->nullable(),
            'gender' => $schema->string()->nullable(),
            'birth_year' => $schema->integer()->nullable(),
            'age' => $schema->integer()->nullable(),
            'selection_method' => $schema->string()->nullable(),
            'category' => $schema->string()->nullable(),
            'status' => $schema->string()->nullable(),
            'member_number' => $schema->string()->nullable(),
            'management_position' => $schema->string()->nullable(),
            'facebook_url' => $schema->string()->nullable(),
            'twitter_url' => $schema->string()->nullable(),
        ];
    }
}
