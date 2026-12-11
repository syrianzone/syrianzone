<?php

namespace App\Mcp\Tools\GovWeb;

use App\Services\GovWeb\GovWebService;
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

#[Name('sync-gov-web-sites')]
#[Title('Sync Government Websites from Directories')]
#[Description(
    'Sync tracked government websites from active OfficialEntity (socials.website) and GovApp (links.official) '
    .'records without overwriting existing manual checks or audit history.'
)]
#[IsDestructive]
class SyncGovWebSitesTool extends GovWebTool
{
    protected array $permissions = [PermissionCatalogue::GOVWEB_SCAN];

    public function schema(JsonSchema $schema): array
    {
        return [];
    }

    public function outputSchema(JsonSchema $schema): array
    {
        return [
            'created' => $schema->integer(),
            'updated' => $schema->integer(),
            'skipped' => $schema->integer(),
            'total' => $schema->integer(),
        ];
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $stats = app(GovWebService::class)->syncFromDirectories(Actor::fromAgent($context));

        return Response::structured($stats);
    }
}
