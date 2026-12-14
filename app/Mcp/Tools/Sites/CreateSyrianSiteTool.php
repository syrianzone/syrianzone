<?php

namespace App\Mcp\Tools\Sites;

use App\Services\Civic\CivicEditor;
use App\Services\Civic\CivicPresenter;
use App\Services\Civic\CivicRules;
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

#[Name('create-syrian-site')]
#[Title('Create Syrian Site')]
#[Description(
    'Create a new entry in the Syrian sites directory and flush both the public sites cache and ExternalSheetCache. '
    .'Call lookup-by-host first: active official_entities and gov_apps websites project live into /sites automatically, '
    .'so do not duplicate root ministry/app hosts here — reserve syrian_sites for independent Syrian websites or '
    .'distinct sub-portals (linked via official_entity_id). If slug is omitted, one is derived automatically from '
    .'name and url. Superadmin only.'
)]
#[IsDestructive]
class CreateSyrianSiteTool extends SyrianSitesTool
{
    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Optional unique lowercase slug (a-z, 0-9, dashes). Auto-generated if omitted.'),

            'name' => $schema->string()
                ->description('Site display name. Required.')
                ->required(),

            'description' => $schema->string()
                ->description('Optional site description.'),

            'url' => $schema->string()
                ->description('Website URL starting with http:// or https://. Required.')
                ->required(),

            'category' => $schema->string()
                ->description('Optional site category label.'),

            'tags' => $schema->array()
                ->items($schema->string()->max(64))
                ->description('Optional list of tags (up to 30).'),

            'icon_url' => $schema->string()
                ->description('Optional icon URL starting with http:// or https://.'),

            'official_entity_id' => $schema->string()
                ->description('Optional linked SyOfficial official_entities.id (for sub-portals/subdomains).'),

            'track_in_gov_web' => $schema->boolean()
                ->description('Whether to track this site in /gov-web (non-.gov.sy public portals). Defaults to false.')
                ->default(false),

            'is_active' => $schema->boolean()
                ->description('Whether visible on the public site. Defaults to true.')
                ->default(true),

            'sort_order' => $schema->integer()
                ->description('Display sort order (defaults to appending at the end).')
                ->min(0),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return CivicRules::site();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);

        $site = app(CivicEditor::class)->createSite(Actor::fromAgent($context), $data);

        return Response::structured([
            'created' => true,
            'site' => app(CivicPresenter::class)->site($site),
        ]);
    }
}
