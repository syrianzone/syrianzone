<?php

namespace App\Mcp\Tools\House;

use App\Models\HouseMember2026;
use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicPresenter;
use App\Services\Civic\CivicRules;
use App\Support\Agents\AgentContext;
use App\Support\Governorates;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-house-members-admin')]
#[Title('List House Members (Admin)')]
#[Description(
    'List members of the 2026 Syrian People\'s Assembly ordered by governorate and name, with optional '
    .'filters for governorate, status, gender, and search text. Superadmin only.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListHouseMembersAdminTool extends HouseTool
{
    protected ?int $defaultLimit = 100;

    public function schema(JsonSchema $schema): array
    {
        return [
            'governorate' => $schema->string()
                ->description('Optional Arabic governorate filter (exact match against governorate_ar).'),

            'governorate_id' => $schema->string()
                ->enum(Governorates::slugs())
                ->nullable()
                ->description('Optional canonical governorate slug filter (e.g. "damascus", "aleppo").'),

            'status' => $schema->string()
                ->enum(['active', 'resigned', 'dead', 'inactive'])
                ->description('Optional membership status filter.'),

            'gender' => $schema->string()
                ->enum(CivicRules::MEMBER_GENDERS)
                ->description('Optional gender filter: "M" or "F" (either case).'),

            'q' => $schema->string()
                ->description('Optional search text matched against name_ar, governorate_ar, district, town, member_number, or management_position.'),

            'limit' => $this->limitField($schema, 'members'),
            'offset' => $this->offsetField($schema, 'members'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'total' => $schema->integer(),
            'count' => $schema->integer(),
            'truncated' => $schema->boolean(),
            'members' => $schema->array()
                ->items($schema->object($this->memberOutputProperties($schema))),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::houseMemberFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $q = trim((string) ($validated['q'] ?? ''));

        $members = app(CivicDirectory::class)->searchHouseMembers(
            governorate: ($validated['governorate'] ?? null) ?: null,
            status: ($validated['status'] ?? null) ?: null,
            gender: ($validated['gender'] ?? null) ?: null,
            q: $q !== '' ? $q : null,
            governorateId: ($validated['governorate_id'] ?? null) ?: null,
        );

        $presenter = app(CivicPresenter::class);

        $presented = $members->map(fn (HouseMember2026 $member) => $presenter->houseMember($member))->values()->all();
        [$sliced, $total, $truncated] = $this->sliceBounded($presented, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($sliced),
            'truncated' => $truncated,
            'members' => $sliced,
        ]);
    }
}
