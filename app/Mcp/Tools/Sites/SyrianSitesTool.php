<?php

namespace App\Mcp\Tools\Sites;

use App\Mcp\Tools\AuditedTool;
use App\Models\SyrianSite;
use App\Support\Agents\AgentContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Validation\Rule;
use Laravel\Mcp\Request;

/**
 * Shared superadmin gate, validation rules, and presenter for Syrian Sites admin tools.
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
    protected function rules(?SyrianSite $site = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        return [
            'slug' => [
                $isUpdate ? 'sometimes' : 'nullable',
                'string',
                'max:128',
                'regex:/^[a-z0-9-]+$/',
                Rule::unique('syrian_sites', 'slug')->ignore($site?->id),
            ],
            'name' => [$required, 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'url' => [$required, 'string', 'max:2048', 'starts_with:http://,https://'],
            'category' => ['sometimes', 'nullable', 'string', 'max:128'],
            'tags' => ['sometimes', 'nullable', 'array', 'max:30'],
            'tags.*' => ['string', 'max:64'],
            'icon_url' => ['sometimes', 'nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
            'is_active' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    protected function present(SyrianSite $site): array
    {
        return [
            'id' => (int) $site->id,
            'slug' => $site->slug,
            'name' => $site->name,
            'description' => $site->description,
            'url' => $site->url,
            'category' => $site->category,
            'tags' => is_array($site->tags) ? array_values($site->tags) : [],
            'icon_url' => $site->icon_url,
            'is_active' => (bool) $site->is_active,
            'sort_order' => (int) $site->sort_order,
        ];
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
