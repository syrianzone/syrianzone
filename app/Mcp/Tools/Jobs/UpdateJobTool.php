<?php

namespace App\Mcp\Tools\Jobs;

use App\Models\JobListing;
use App\Services\Jobs\JobPresenter;
use App\Services\Jobs\JobRules;
use App\Services\Jobs\JobService;
use App\Support\Agents\AgentContext;
use App\Support\Auth\Actor;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Illuminate\Support\Arr;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsDestructive;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;

#[Name('update-job')]
#[Title('Update Job Listing')]
#[Description(
    'Update fields of an existing job listing by slug. Manual jobs can edit all fields and close/reopen via status; '
    .'synced jobs only persist changes to field, governorate, and is_active (changing is_active also requires jobs.toggle).'
)]
#[IsDestructive]
#[IsIdempotent]
class UpdateJobTool extends JobsTool
{
    protected array $permissions = [PermissionCatalogue::JOBS_EDIT];

    public function schema(JsonSchema $schema): array
    {
        return [
            'slug' => $schema->string()
                ->description('Slug of the job listing to update (from list-jobs-admin).')
                ->required(),

            ...$this->jobEditableProperties($schema, creating: false),

            'status' => $schema->string()
                ->enum([JobListing::OPEN, JobListing::CLOSED])
                ->description('Close ("closed") or reopen ("open") a manual job listing.'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return JobRules::mcpUpdate();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $slug = (string) $validated['slug'];
        $payload = Arr::except($validated, ['slug']);

        return $this->attempt(function () use ($slug, $payload, $context) {
            $job = app(JobService::class)->update(Actor::fromAgent($context), $slug, $payload);

            return Response::structured([
                'updated' => true,
                'job' => app(JobPresenter::class)->job($job),
            ]);
        });
    }
}
