<?php

namespace App\Mcp\Tools\Jobs;

use App\Services\Jobs\JobPresenter;
use App\Services\Jobs\JobRules;
use App\Services\Jobs\JobService;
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
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('toggle-job')]
#[Title('Show or Hide Job Listing')]
#[Description(
    'Set a job listing active or inactive. Hiding removes it from the public /jobs directory while keeping its record.'
)]
#[IsDestructive]
#[IsIdempotent]
class ToggleJobTool extends JobsTool
{
    protected array $permissions = [PermissionCatalogue::JOBS_TOGGLE];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Slug of the job listing to show or hide.')
                ->required(),

            'is_active' => $schema->boolean()
                ->description('True to show publicly, false to hide.')
                ->required(),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return JobRules::mcpToggle();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            $job = app(JobService::class)->setActive(
                Actor::fromAgent($context),
                (string) $validated['slug'],
                (bool) $validated['is_active'],
            );

            return Response::structured([
                'is_active' => $job->is_active,
                'job' => app(JobPresenter::class)->job($job),
            ]);
        });
    }
}
