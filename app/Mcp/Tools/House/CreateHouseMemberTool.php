<?php

namespace App\Mcp\Tools\House;

use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicPresenter;
use App\Services\Civic\CivicRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Governorates;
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

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->nullable()
                ->description('Optional canonical governorate slug (e.g. "damascus", "aleppo"). Auto-resolved from governorate_ar when omitted.'),

            'govt_official_id' => $schema->string()
                ->nullable()
                ->description('Optional UUID of the canonical GovtOfficial record from list-govt-officials.'),

            'district' => $schema->string()
                ->description('Electoral district.'),

            'town' => $schema->string()
                ->description('Town or city.'),

            'gender' => $schema->string()
                ->enum(CivicRules::MEMBER_GENDERS)
                ->description('Gender: "M" or "F" (either case; stored upper-case).'),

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

    protected function inputRules(Request $request): array
    {
        return CivicRules::houseMember();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);

        $member = app(CivicEditor::class)->createMember(Actor::fromAgent($context), $data);

        return Response::structured([
            'created' => true,
            'member' => app(CivicPresenter::class)->houseMember($member),
        ]);
    }
}
