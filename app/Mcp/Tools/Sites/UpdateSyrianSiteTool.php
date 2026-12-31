<?php

namespace App\Mcp\Tools\Sites;

use App\Services\Civic\CivicDirectory;
use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicPresenter;
use App\Services\Civic\CivicRules;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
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

#[Name('update-syrian-site')]
#[Title('Update Syrian Site')]
#[Description(
    'Update an existing Syrian site by numeric id and flush the public sites cache and ExternalSheetCache. '
    .'Only passed fields are modified; omitted fields stay unchanged. Call list-syrian-sites-admin first '
    .'to inspect valid ids. Superadmin only.'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdateSyrianSiteTool extends SyrianSitesTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->integer()
                ->description('Numeric id of the site to update.')
                ->min(1)
                ->required(),

            'slug' => $schema->string()
                ->description('Optional new unique lowercase slug (a-z, 0-9, dashes).'),

            'name' => $schema->string()
                ->description('Optional new site display name.'),

            'description' => $schema->string()
                ->description('Optional new description.'),

            'url' => $schema->string()
                ->description('Optional new website URL (http:// or https://).'),

            'category' => $schema->string()
                ->description('Optional new category label.'),

            'tags' => $schema->array()
                ->items($schema->string()->max(64))
                ->description('Optional replacement list of tags.'),

            'icon_url' => $schema->string()
                ->description('Optional new icon URL (http:// or https://).'),

            'official_entity_id' => $schema->string()
                ->description('Optional linked SyOfficial official_entities.id (null to unlink).')
                ->nullable(),

            'track_in_gov_web' => $schema->boolean()
                ->description('Optional toggle for tracking this site in /gov-web.'),

            'is_active' => $schema->boolean()
                ->description('Optional visibility toggle.'),

            'sort_order' => $schema->integer()
                ->description('Optional new sort order.')
                ->min(0),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::siteChanges($request->get('id'));
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        try {
            $site = app(CivicDirectory::class)->siteOrFail((int) $validated['id']);
        } catch (ModelNotFoundException) {
            return Response::error(sprintf(
                'Syrian site with id %d not found. Call list-syrian-sites-admin to see valid ids.',
                $validated['id']
            ));
        }

        $data = collect($validated)->except('id')->all();

        if ($data === []) {
            return Response::error('Provide at least one field to update.');
        }

        $site = app(CivicEditor::class)->updateSite(Actor::fromAgent($context), $site, $data);

        return Response::structured([
            'updated' => true,
            'site' => app(CivicPresenter::class)->site($site),
        ]);
    }
}
