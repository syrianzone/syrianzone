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

#[Name('create-house-member')]
#[Title('Create House Member')]
#[Description(
    'Create a new member record in the 2026 Syrian People\'s Assembly roster and flush the public roster cache. '
    .'Superadmin only.'
)]
#[IsDestructive]
class CreateHouseMemberTool extends HouseTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'name_ar' => $schema->string()
                ->description('Full Arabic name of the member. Required.')
                ->required(),

            'governorate_ar' => $schema->string()
                ->description('Arabic governorate name.'),

            'district' => $schema->string()
                ->description('Electoral district.'),

            'town' => $schema->string()
                ->description('Town or city.'),

            'gender' => $schema->string()
                ->enum(['M', 'F'])
                ->description('Gender ("M" or "F").'),

            'birth_year' => $schema->integer()
                ->description('Birth year (1900 to 2025).')
                ->min(1900)
                ->max(2025),

            'age' => $schema->integer()
                ->description('Age (18 to 120).')
                ->min(18)
                ->max(120),

            'selection_method' => $schema->string()
                ->description('How the member was selected (e.g. elected, appointed).'),

            'category' => $schema->string()
                ->description('Member category or bloc.'),

            'status' => $schema->string()
                ->enum(['active', 'resigned', 'dead', 'inactive'])
                ->description('Membership status. Defaults to "active".')
                ->default('active'),

            'member_number' => $schema->string()
                ->description('Optional unique official member number.'),

            'management_position' => $schema->string()
                ->description('Optional assembly leadership/management role.'),

            'facebook_url' => $schema->string()
                ->description('Optional Facebook profile URL (http:// or https://).'),

            'twitter_url' => $schema->string()
                ->description('Optional X/Twitter profile URL (http:// or https://).'),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $request->validate($this->rules());

        $member = HouseMember2026::create([
            'name_ar' => $data['name_ar'],
            'governorate_ar' => $data['governorate_ar'] ?? null,
            'district' => $data['district'] ?? null,
            'town' => $data['town'] ?? null,
            'gender' => isset($data['gender']) ? strtoupper((string) $data['gender']) : null,
            'birth_year' => $data['birth_year'] ?? null,
            'age' => $data['age'] ?? null,
            'selection_method' => $data['selection_method'] ?? null,
            'category' => $data['category'] ?? null,
            'status' => $data['status'] ?? 'active',
            'member_number' => $data['member_number'] ?? null,
            'management_position' => $data['management_position'] ?? null,
            'facebook_url' => $data['facebook_url'] ?? null,
            'twitter_url' => $data['twitter_url'] ?? null,
        ]);

        HouseMember2026::forgetRosterCache();

        return Response::structured([
            'created' => true,
            'member' => $this->present($member),
        ]);
    }
}
