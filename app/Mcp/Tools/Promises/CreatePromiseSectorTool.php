<?php

namespace App\Mcp\Tools\Promises;

use App\Services\Promises\PromisePresenter;
use App\Services\Promises\PromiseRules;
use App\Services\Promises\PromiseSectorService;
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

#[Name('create-promise-sector')]
#[Title('Create Promise Sector')]
#[Description(
    'Add a sector promises can be filed under, shown at the end of the list. Check list-promise-sectors first: '
    .'a new sector is only worth it when several promises fit none of the existing ones. Its id is permanent.'
)]
#[IsDestructive]
class CreatePromiseSectorTool extends PromisesTool
{
    protected array $permissions = [PermissionCatalogue::PROMISES_SPEAKERS];

    protected bool $formMessages = true;

    public function schema(JsonSchema $schema): array
    {
        return [
            'id' => $schema->string()
                ->description('Permanent slug: lowercase English letters, digits, - and _, starting with a letter. Max 32 characters.')
                ->max(32)
                ->required(),

            'label' => $schema->string()
                ->description('Name shown on the site, in Arabic. Max 255 characters.')
                ->max(255)
                ->required(),

            'icon' => $schema->string()
                ->description('Icon key, e.g. "zap", "house", "heart-pulse", "graduation-cap"; an unknown key shows a generic icon.')
                ->max(64),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return app(PromiseRules::class)->sector(creating: true);
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $data = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($data, $actor) {
            $sector = app(PromiseSectorService::class)->create($actor, $data);

            return Response::structured([
                'created' => true,
                'sector' => app(PromisePresenter::class)->adminSector($sector),
            ]);
        });
    }
}
