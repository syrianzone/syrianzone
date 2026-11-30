<?php

namespace App\Mcp\Tools\House;

use App\Models\HouseMember2026;
use App\Services\Civic\CivicEditor;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('delete-house-member')]
#[Title('Delete House Member')]
#[Description(
    'Permanently delete a 2026 Syrian People\'s Assembly member by numeric id and flush the public roster cache. '
    .'To record a resignation or inactive status without losing the record, use update-house-member instead. Superadmin only.'
)]
#[IsDestructive]
class DeleteHouseMemberTool extends HouseTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the house member to delete permanently.')
                ->min(1)
                ->required(),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $request->validate([
            'id' => 'required|integer|min:1',
        ]);

        $member = HouseMember2026::find($validated['id']);
        if ($member === null) {
            return Response::error(sprintf(
                'House member with id %d not found. Call list-house-members-admin to see valid ids.',
                $validated['id']
            ));
        }

        $id = (int) $member->id;
        $nameAr = $member->name_ar;
        app(CivicEditor::class)->deleteMember(Actor::fromAgent($context), $member);

        return Response::structured([
            'deleted' => true,
            'id' => $id,
            'name_ar' => $nameAr,
        ]);
    }
}
