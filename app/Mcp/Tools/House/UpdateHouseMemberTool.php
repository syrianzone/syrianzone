<?php

namespace App\Mcp\Tools\House;

use App\Models\HouseMember2026;
use App\Support\Agents\AgentContext;
use Illuminate\Contracts\JsonSchema\JsonSchema;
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

            'district' => $schema->string()
                ->description('Optional new electoral district.'),

            'town' => $schema->string()
                ->description('Optional new town or city.'),

            'gender' => $schema->string()
                ->enum(['M', 'F'])
                ->description('Optional new gender ("M" or "F").'),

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

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $idValidated = $request->validate([
            'id' => 'required|integer|min:1',
        ]);

        $member = HouseMember2026::find($idValidated['id']);
        if ($member === null) {
            return Response::error(sprintf(
                'House member with id %d not found. Call list-house-members-admin to see valid ids.',
                $idValidated['id']
            ));
        }

        $data = $request->validate($this->rules($member, isUpdate: true));

        if ($data === []) {
            return Response::error('Provide at least one field to update.');
        }

        if (array_key_exists('gender', $data) && $data['gender'] !== null) {
            $data['gender'] = strtoupper((string) $data['gender']);
        }

        $member->fill($data);
        $member->save();

        HouseMember2026::forgetRosterCache();

        return Response::structured([
            'updated' => true,
            'member' => $this->present($member->fresh()),
        ]);
    }
}
