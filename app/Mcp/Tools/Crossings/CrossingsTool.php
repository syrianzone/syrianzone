<?php

namespace App\Mcp\Tools\Crossings;

use App\Mcp\Tools\AuditedTool;
use App\Support\Agents\AgentContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;

/**
 * Shared superadmin gate and output schema for Crossings admin tools.
 *
 * Matches the `superadmin` route middleware on `routes/admin-api-civic-crud.php`:
 * only an authenticated, non-banned superadmin holding a real API bearer token
 * may see or invoke these tools.
 */
abstract class CrossingsTool extends AuditedTool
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
