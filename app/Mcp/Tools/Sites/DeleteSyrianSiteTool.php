<?php

namespace App\Mcp\Tools\Sites;

use App\Models\SyrianSite;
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

#[Name('delete-syrian-site')]
#[Title('Delete Syrian Site')]
#[Description(
    'Permanently delete a Syrian site by numeric id and flush the public sites cache and ExternalSheetCache. '
    .'To hide a site while keeping its record, use update-syrian-site with is_active=false instead. Superadmin only.'
)]
#[IsDestructive]
class DeleteSyrianSiteTool extends SyrianSitesTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the site to delete permanently.')
                ->min(1)
                ->required(),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $request->validate([
            'id' => 'required|integer|min:1',
        ]);

        $site = SyrianSite::find($validated['id']);
        if ($site === null) {
            return Response::error(sprintf(
                'Syrian site with id %d not found. Call list-syrian-sites-admin to see valid ids.',
                $validated['id']
            ));
        }

        $id = (int) $site->id;
        $slug = $site->slug;
        app(CivicEditor::class)->deleteSite(Actor::fromAgent($context), $site);

        return Response::structured([
            'deleted' => true,
            'id' => $id,
            'slug' => $slug,
        ]);
    }
}
