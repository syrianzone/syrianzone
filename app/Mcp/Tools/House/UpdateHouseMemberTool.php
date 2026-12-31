<?php

namespace App\Mcp\Tools\House;

use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicPresenter;
use App\Services\Civic\CivicRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Governorates;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('update-house-member')]
#[Title('Update House Member')]
#[Description(
    'Update an existing 2026 Syrian People\'s Assembly member by numeric id and flush the public roster cache. '
    .'Only passed fields are modified; omitted fields stay unchanged. Call list-house-members-admin first '
    .'to inspect valid ids. Superadmin only.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdateHouseMemberTool extends HouseTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the house member to update.')
                ->min(1)
                ->required(),

            'name_ar' => $schema->string()
                ->description('Optional new Arabic name.'),

            'governorate_ar' => $schema->string()
                ->description('Optional new Arabic governorate name.'),

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->nullable()
                ->description('Optional new canonical governorate slug (e.g. "damascus", "aleppo").'),

            'govt_official_id' => $schema->string()
                ->nullable()
                ->description('Optional UUID of the canonical GovtOfficial record from list-govt-officials. Pass null to clear.'),

            'district' => $schema->string()
                ->description('Optional new electoral district.'),

            'town' => $schema->string()
                ->description('Optional new town or city.'),

            'gender' => $schema->string()
                ->enum(CivicRules::MEMBER_GENDERS)
                ->description('Optional new gender: "M" or "F" (either case; stored upper-case).'),

            'birth_year' => $schema->integer()
                ->description('Optional new birth year (1900 to 2025).')
                ->min(1900)
                ->max(2025),

            'age' => $schema->integer()
                ->description('Optional new age (18 to 120).')
                ->min(18)
                ->max(120),

            'selection_method' => $schema->string()
                ->description('Optional new selection method.'),

            'category' => $schema->string()
                ->description('Optional new category or bloc.'),

            'status' => $schema->string()
                ->enum(['active', 'resigned', 'dead', 'inactive'])
                ->description('Optional new membership status.'),

            'member_number' => $schema->string()
                ->description('Optional new unique official member number.'),

            'management_position' => $schema->string()
                ->description('Optional new assembly leadership/management role.'),

            'facebook_url' => $schema->string()
                ->description('Optional new Facebook profile URL (http:// or https://).'),

            'twitter_url' => $schema->string()
                ->description('Optional new X/Twitter profile URL (http:// or https://).'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::houseMemberChanges($request->get('id'));
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $member = app(CivicDirectory::class)->houseMemberOrFail((int) $validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error(sprintf(
                'House member with id %d not found. Call list-house-members-admin to see valid ids.',
                $validated['id']
            ));
        }

        $data = collect($validated)->except('id')->all();

        if ($data === []) {
            return Response::error('Provide at least one field to update.');
        }

        $member = app(CivicEditor::class)->updateMember(Actor::fromAgent($context), $member, $data);

        return Response::structured([
            'updated' => true,
            'member' => app(CivicPresenter::class)->houseMember($member),
        ]);
    }
}
