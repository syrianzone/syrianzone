<?php

namespace App\Mcp\Tools\Jobs;

use App\Models\JobListing;
use App\Services\Jobs\JobPresenter;
use App\Services\Jobs\JobRules;
use App\Services\Jobs\JobService;
use App\Support\Agents\AgentContext;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Attributes\Title;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list-jobs-admin')]
#[Title('List Jobs (Admin)')]
#[Description(
    'List job listings in admin order, including hidden and recently closed entries, along with sync source status. '
    .'Supports optional filters for status, origin, is_active, field, org_type, governorate, and search text.'
)]
#[IsReadOnly]
#[IsIdempotent]
class ListJobsAdminTool extends JobsTool
{
    protected ?int $defaultLimit = 100;

    public function __construct()
    {
        $this->anyPermissions = PermissionCatalogue::forModule('jobs');
    }

    public function schema(JsonSchema $schema): array
    {
        return [
            'status' => $schema->string()
                ->enum([JobListing::OPEN, JobListing::CLOSED])
                ->description('Optional status filter ("open" or "closed").'),

            'origin' => $schema->string()
                ->enum([JobListing::ORIGIN_MANUAL, JobListing::ORIGIN_SYNC])
                ->description('Optional origin filter ("manual" or "sync").'),

            'is_active' => $schema->boolean()
                ->description('Optional visibility filter (true for active only, false for hidden only).'),

            'field' => $schema->string()
                ->enum(JobRules::fields())
                ->description('Optional job field key filter.'),

            'org_type' => $schema->string()
                ->enum(JobRules::orgTypes())
                ->description('Optional organization type key filter.'),

            'governorate' => $schema->string()
                ->enum([...JobRules::governorates(), 'abroad', 'remote'])
                ->description('Optional governorate slug, "abroad", or "remote".'),

            'q' => $schema->string()
                ->description('Optional Arabic or English search text matched against slug, title, organization, unit, place, or country.'),

            'limit' => $this->limitField($schema, 'jobs'),
            'offset' => $this->offsetField($schema, 'jobs'),
        ];
    }

    protected function inputRules(Request $request): array
    {
        return JobRules::adminFilters();
    }

    protected function run(Request $request, AgentContext $context): Response|ResponseFactory
    {
        $validated = $this->validated($request);
        $service = app(JobService::class);
        $presenter = app(JobPresenter::class);

        $all = $service->listFiltered(
            status: ($validated['status'] ?? null) ?: null,
            origin: ($validated['origin'] ?? null) ?: null,
            isActive: array_key_exists('is_active', $validated) ? (bool) $validated['is_active'] : null,
            field: ($validated['field'] ?? null) ?: null,
            orgType: ($validated['org_type'] ?? null) ?: null,
            governorate: ($validated['governorate'] ?? null) ?: null,
            q: ($validated['q'] ?? null) ?: null,
        )->map(fn (JobListing $job) => $presenter->job($job))->values()->all();

        [$jobs, $total, $truncated] = $this->sliceBounded($all, $request);

        return Response::structured([
            'total' => $total,
            'count' => count($jobs),
            'truncated' => $truncated,
            'sources' => $presenter->sources(),
            'jobs' => $jobs,
        ]);
    }
}
