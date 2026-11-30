<?php

namespace App\Mcp\Tools\House;

use App\Mcp\Tools\AuditedTool;
use App\Support\Agents\AgentContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;

/**
 * Shared superadmin gate and output schema for House Members 2026 admin tools.
 *
 * Matches the `superadmin` route middleware on `routes/admin-api-civic-crud.php`:
 * only an authenticated, non-banned superadmin holding a real API bearer token
 * may see or invoke these tools.
 */
abstract class HouseTool extends AuditedTool
{
    public function shouldRegister(?AgentContext $context = null): bool
    {
        $context ??= app()->bound(AgentContext::class) ? app(AgentContext::class) : null;

        if ($context === null) {
            return true;
        }

        return $this->isAuthorizedSuperAdmin($context);
    }

    protected function authorize(AgentContext $context, Request $request): void
    {
        if (! $this->isAuthorizedSuperAdmin($context)) {
            throw new AuthorizationException(
                'Permission denied: this tool requires an authenticated superadmin API token.'
            );
        }
    }

    protected function isAuthorizedSuperAdmin(AgentContext $context): bool
    {
        return $context->user !== null
            && $context->token !== null
            && $context->user->isSuperAdmin()
            && ! $context->user->is_banned;
    }

    /**
     * @return array<string, mixed>
     */
    protected function memberOutputProperties(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer(),
            'name_ar' => $schema->string(),
            'governorate_ar' => $schema->string()->nullable(),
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
