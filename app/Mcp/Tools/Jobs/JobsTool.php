<?php

namespace App\Mcp\Tools\Jobs;

use App\Exceptions\Directories\DirectoryActionException;
use App\Mcp\Tools\AuditedTool;
use App\Services\Jobs\JobRules;
use Illuminate\Contracts\JsonSchema\JsonSchema;
use Laravel\Mcp\Response;
use Laravel\Mcp\ResponseFactory;

/**
 * Shared helpers and schemas for jobs admin MCP tools.
 */
abstract class JobsTool extends AuditedTool
{
    /**
     * Shared editable fields for create/update job tools.
     *
     * @return array<string, mixed>
     */
    protected function jobEditableProperties(JsonSchema $schema, bool $creating): array
    {
        $title = $schema->string()
            ->description('Job title (2-200 characters).');

        $organization = $schema->string()
            ->description('Hiring organization name (2-200 characters).');

        $orgType = $schema->string()
            ->enum(JobRules::orgTypes())
            ->description('Organization type key from jobs-vocabulary.json.');

        $field = $schema->string()
            ->enum(JobRules::fields())
            ->description('Job field / sector key from jobs-vocabulary.json.');

        $url = $schema->string()
            ->description('Official job announcement URL (http or https).');

        if ($creating) {
            $title->required();
            $organization->required();
            $orgType->required();
            $field->required();
            $url->required();
        }

        return [
            'title' => $title,
            'organization' => $organization,
            'org_type' => $orgType,
            'unit' => $schema->string()
                ->description('Optional department or directorate within the organization.')
                ->nullable(),
            'field' => $field,
            'employment_type' => $schema->string()
                ->enum(JobRules::employmentTypes())
                ->description('Optional employment type key from jobs-vocabulary.json.')
                ->nullable(),
            'governorate' => $schema->string()
                ->enum(JobRules::governorates())
                ->description('Optional Syrian governorate slug (cleared if is_remote or country is set).')
                ->nullable(),
            'place' => $schema->string()
                ->description('Optional specific city, town, or workplace location.')
                ->nullable(),
            'country' => $schema->string()
                ->description('Optional country name for jobs abroad (clears governorate and is_remote).')
                ->nullable(),
            'is_remote' => $schema->boolean()
                ->description('True for remote roles (clears governorate and country).'),
            'url' => $url,
            'posted_at' => $schema->string()
                ->description('Optional posting date (YYYY-MM-DD).')
                ->nullable(),
            'deadline' => $schema->string()
                ->description('Optional application deadline date (YYYY-MM-DD).')
                ->nullable(),
            'is_active' => $schema->boolean()
                ->description('Whether visible on the public /jobs directory.'),
        ];
    }

    /**
     * @param  callable(): (Response|ResponseFactory)  $callback
     */
    protected function attempt(callable $callback): Response|ResponseFactory
    {
        try {
            return $callback();
        } catch (DirectoryActionException $e) {
            return Response::error(match ($e->kind) {
                DirectoryActionException::NOT_FOUND => sprintf(
                    '%s Call list-jobs-admin to see valid job slugs.',
                    $e->getMessage()
                ),
                default => $e->getMessage(),
            });
        }
    }
}
