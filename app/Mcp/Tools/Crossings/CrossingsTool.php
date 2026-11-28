<?php

namespace App\Mcp\Tools\Crossings;

use App\Mcp\Tools\AuditedTool;
use App\Models\Crossing;
use App\Support\Agents\AgentContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Validation\Rule;
use Laravel\Mcp\Request;

/**
 * Shared superadmin gate, validation rules, and presenter for Crossings admin tools.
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
    protected function rules(?Crossing $crossing = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        return [
            'slug' => [
                $isUpdate ? 'sometimes' : 'nullable',
                'string',
                'max:128',
                'regex:/^[a-z0-9-]+$/',
                Rule::unique('crossings', 'slug')->ignore($crossing?->id),
            ],
            'name_ar' => [$required, 'string', 'max:255'],
            'name_en' => ['sometimes', 'nullable', 'string', 'max:255'],
            'country' => ['sometimes', 'nullable', 'string', 'max:128'],
            'governorate' => ['sometimes', 'nullable', 'string', 'max:128'],
            'type' => ['sometimes', 'string', Rule::in(['crossing', 'port'])],
            'status' => ['sometimes', 'string', Rule::in(['open', 'closed', 'opening_soon', 'unknown'])],
            'hours_ar' => ['sometimes', 'nullable', 'string', 'max:500'],
            'notes_ar' => ['sometimes', 'nullable', 'string', 'max:5000'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:64'],
            'lat' => ['sometimes', 'nullable', 'numeric', 'between:-90,90'],
            'lng' => ['sometimes', 'nullable', 'numeric', 'between:-180,180'],
            'sort_order' => ['sometimes', 'integer', 'min:0'],
            'is_active' => ['sometimes', 'boolean'],
            'meta' => ['sometimes', 'nullable', 'array'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    protected function present(Crossing $crossing): array
    {
        return [
            'id' => (int) $crossing->id,
            'slug' => $crossing->slug,
            'name_ar' => $crossing->name_ar,
            'name_en' => $crossing->name_en,
            'country' => $crossing->country,
            'governorate' => $crossing->governorate,
            'type' => $crossing->type,
            'status' => $crossing->status,
            'hours_ar' => $crossing->hours_ar,
            'notes_ar' => $crossing->notes_ar,
            'phone' => $crossing->phone,
            'lat' => $crossing->lat !== null ? (float) $crossing->lat : null,
            'lng' => $crossing->lng !== null ? (float) $crossing->lng : null,
            'sort_order' => (int) $crossing->sort_order,
            'is_active' => (bool) $crossing->is_active,
            'meta' => is_array($crossing->meta) ? $crossing->meta : null,
        ];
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
