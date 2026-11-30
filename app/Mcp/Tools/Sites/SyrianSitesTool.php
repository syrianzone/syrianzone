<?php

namespace App\Mcp\Tools\Sites;

use App\Mcp\Tools\AuditedTool;
use App\Support\Agents\AgentContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;

/**
 * Shared superadmin gate and output schema for Syrian Sites admin tools.
 *
 * Matches the `superadmin` route middleware on `routes/admin-api-civic-crud.php`:
 * only an authenticated, non-banned superadmin holding a real API bearer token
 * may see or invoke these tools.
 */
abstract class SyrianSitesTool extends AuditedTool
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
    protected function siteOutputProperties(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer(),
            'slug' => $schema->string(),
            'name' => $schema->string(),
            'description' => $schema->string()->nullable(),
            'url' => $schema->string(),
            'category' => $schema->string()->nullable(),
            'tags' => $schema->array()->items($schema->string()),
            'icon_url' => $schema->string()->nullable(),
            'is_active' => $schema->boolean(),
            'sort_order' => $schema->integer(),
        ];
    }
}
