<?php

namespace App\Mcp\Tools\House;

use App\Mcp\Tools\AuditedTool;
use App\Models\HouseMember2026;
use App\Support\Agents\AgentContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Validation\Rule;
use Laravel\Mcp\Request;

/**
 * Shared superadmin gate, validation rules, and presenter for House Members 2026 admin tools.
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
    protected function rules(?HouseMember2026 $member = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        return [
            'name_ar' => [$required, 'string', 'max:255'],
            'governorate_ar' => ['sometimes', 'nullable', 'string', 'max:128'],
            'district' => ['sometimes', 'nullable', 'string', 'max:128'],
            'town' => ['sometimes', 'nullable', 'string', 'max:128'],
            'gender' => ['sometimes', 'nullable', 'string', Rule::in(['M', 'F', 'm', 'f'])],
            'birth_year' => ['sometimes', 'nullable', 'integer', 'between:1900,2025'],
            'age' => ['sometimes', 'nullable', 'integer', 'between:18,120'],
            'selection_method' => ['sometimes', 'nullable', 'string', 'max:128'],
            'category' => ['sometimes', 'nullable', 'string', 'max:128'],
            'status' => ['sometimes', 'string', Rule::in(['active', 'resigned', 'dead', 'inactive'])],
            'member_number' => [
                'sometimes',
                'nullable',
                'string',
                'max:64',
                Rule::unique('house_members_2026', 'member_number')->ignore($member?->id),
            ],
            'management_position' => ['sometimes', 'nullable', 'string', 'max:255'],
            'facebook_url' => ['sometimes', 'nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
            'twitter_url' => ['sometimes', 'nullable', 'string', 'max:2048', 'starts_with:http://,https://'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    protected function present(HouseMember2026 $member): array
    {
        return [
            'id' => (int) $member->id,
            'name_ar' => $member->name_ar,
            'governorate_ar' => $member->governorate_ar,
            'district' => $member->district,
            'town' => $member->town,
            'gender' => $member->gender,
            'birth_year' => $member->birth_year !== null ? (int) $member->birth_year : null,
            'age' => $member->age !== null ? (int) $member->age : null,
            'selection_method' => $member->selection_method,
            'category' => $member->category,
            'status' => $member->status,
            'member_number' => $member->member_number,
            'management_position' => $member->management_position,
            'facebook_url' => $member->facebook_url,
            'twitter_url' => $member->twitter_url,
        ];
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
