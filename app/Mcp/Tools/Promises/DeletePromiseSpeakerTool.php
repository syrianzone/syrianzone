<?php

namespace App\Mcp\Tools\Promises;

use App\Services\Promises\PromiseRules;
use App\Services\Promises\PromiseSpeakerService;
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

#[Name('delete-promise-speaker')]
#[Title('Delete Promise Speaker')]
#[Description(
    'Delete a person who was added by mistake. Refused while any promise, including a deleted one, is attributed '
    .'to them: move those promises to the right person with update-promise first.'
)]
#[IsDestructive]
class DeletePromiseSpeakerTool extends PromisesTool
{
    protected bool $confirmsDeletion = true;

    protected array $permissions = [PermissionCatalogue::PROMISES_SPEAKERS];

    public function schema(JsonSchema $schema): array
    {
        return [
            'speaker_id' => $schema->string()
                ->description('UUID of the person (the id in their `speaker:` ref).')
                ->required(),

            'confirm' => $this->confirmField($schema),
        ];
    }

    protected function notFoundHint(): string
    {
        return 'Call list-promise-speakers to find valid ids.';
    }

    protected function inputRules(Request $request): array
    {
        return app(PromiseRules::class)->speakerId();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $actor = Actor::fromAgent($context);

        return $this->attempt(function () use ($validated, $actor) {
            $service = app(PromiseSpeakerService::class);
            $service->delete($actor, $service->find($validated['speaker_id']));

            return Response::structured([
                'deleted' => true,
                'speaker_id' => $validated['speaker_id'],
            ]);
        });
    }
}
