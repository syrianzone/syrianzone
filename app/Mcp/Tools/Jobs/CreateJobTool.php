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

#[Name('create-job')]
#[Title('Create Job Listing')]
#[Description(
    'Create a manual job listing in the Syrian Zone /jobs directory. '
    .'A job occupies one workplace: set governorate, country (for abroad), or is_remote=true.'
)]
#[IsDestructive]
class CreateJobTool extends JobsTool
{
    protected array $permissions = [PermissionCatalogue::JOBS_CREATE];

    public function schema(JsonSchema $schema): array
    {
        return $this->jobEditableProperties($schema, creating: true);
    }

    protected function inputRules(Request $request): array
    {
        return JobRules::store();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);

        return $this->attempt(function () use ($validated, $context) {
            $job = app(JobService::class)->create(Actor::fromAgent($context), $validated);

            return Response::structured([
                'created' => true,
                'job' => app(JobPresenter::class)->job($job),
            ]);
        });
    }
}
