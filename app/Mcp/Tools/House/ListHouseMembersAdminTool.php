<?php

namespace App\Mcp\Tools\House;

use App\Models\HouseMember2026;
use App\Support\Agents\AgentContext;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Validation\Rule;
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
    public function schema(JsonSchema $schema): array
    {
        return [
            'governorate' => $schema->string()
                ->description('Optional Arabic governorate filter (exact match against governorate_ar).'),

            'status' => $schema->string()
                ->enum(['active', 'resigned', 'dead', 'inactive'])
                ->description('Optional membership status filter.'),

            'gender' => $schema->string()
                ->enum(['M', 'F'])
                ->description('Optional gender filter ("M" or "F").'),

            'q' => $schema->string()
                ->description('Optional search text matched against name_ar, governorate_ar, district, town, member_number, or management_position.'),
        ];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'count' => $schema->integer(),
            'members' => $schema->array()
                ->items($schema->object($this->memberOutputProperties($schema))),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $request->validate([
            'governorate' => ['sometimes', 'nullable', 'string', 'max:128'],
            'status' => ['sometimes', 'nullable', 'string', Rule::in(['active', 'resigned', 'dead', 'inactive'])],
            'gender' => ['sometimes', 'nullable', 'string', Rule::in(['M', 'F', 'm', 'f'])],
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);

        $query = HouseMember2026::query()
            ->orderBy('governorate_ar')
            ->orderBy('name_ar');

        if (! empty($validated['governorate'])) {
            $query->where('governorate_ar', $validated['governorate']);
        }
        if (! empty($validated['status'])) {
            $query->where('status', $validated['status']);
        }
        if (! empty($validated['gender'])) {
            $query->where('gender', strtoupper((string) $validated['gender']));
        }
        if (! empty($validated['q']) && trim((string) $validated['q']) !== '') {
            $q = '%'.trim((string) $validated['q']).'%';
            $query->where(function ($sub) use ($q) {
                $sub->where('name_ar', 'like', $q)
                    ->orWhere('governorate_ar', 'like', $q)
                    ->orWhere('district', 'like', $q)
                    ->orWhere('town', 'like', $q)
                    ->orWhere('member_number', 'like', $q)
                    ->orWhere('management_position', 'like', $q);
            });
        }

        $members = $query->get();

        return Response::structured([
            'count' => $members->count(),
            'members' => $members->map(fn (HouseMember2026 $member) => $this->present($member))->values()->all(),
        ]);
    }
}
