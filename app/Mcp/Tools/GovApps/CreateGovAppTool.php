<?php

namespace App\Mcp\Tools\GovApps;

use App\Services\GovApps\GovAppPresenter;
use App\Services\GovApps\GovAppRules;
use App\Services\GovApps\GovAppService;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;

#[Name('create-gov-app')]
#[Title('Create Government App')]
#[Description(
    'Add a government application to the directory. The id is a permanent slug you choose, in lowercase '
    .'words and dashes, and it cannot be changed later. The app is appended to the end of the display order. '
    .'Its image gallery starts empty and is maintained outside this tool.'
)]
#[IsDestructive]
class CreateGovAppTool extends GovAppsTool
{
    protected array $permissions = [PermissionCatalogue::GOVAPPS_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Permanent slug, lowercase words and dashes only, e.g. "services". Cannot be changed later.')
                ->required(),

            'name' => $schema->string()
                ->description('English name. Required.')
                ->required(),

            'name_ar' => $schema->string()
                ->description('Arabic name. Required.')
                ->required(),

            'description' => $schema->string()->description('Optional English description.'),

            'description_ar' => $schema->string()->description('Optional Arabic description.'),

            'icon_url' => $schema->string()->description('Optional remote HTTP(S) image URL to download, convert to a square WebP icon, and store on R2.'),

            'links' => $schema->object($this->linkProperties($schema))
                ->description('Optional store or official links as an object keyed by channel: {"official": "...", "android": "...", "apple": "..."}. Only http and https are kept; an empty value drops that key. A plain list is refused.'),

            ...$this->guideProperties($schema),

            'is_active' => $schema->boolean()
                ->description('Defaults to true. Set false to add it hidden while you prepare it.')
                ->default(true),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return GovAppRules::newApp();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            $app = app(GovAppService::class)->create(
                Actor::fromAgent($context),
                $validated,
                $validated['links'] ?? [],
            );

            return Response::structured([
                'created' => true,
                'app' => app(GovAppPresenter::class)->item($app->fresh()),
            ]);
        });
    }
}
