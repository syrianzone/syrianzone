<?php

namespace App\Services\Codex;

use App\Models\CodexProject;
use App\Support\Auth\Actor;
use Illuminate\Database\Eloquent\ModelNotFoundException;

/**
 * Authorized write service for Codex open-source projects.
 */
final class CodexEditor
{
    public function __construct(
        private readonly CodexPolicy $policy,
        private readonly CodexData $data,
    ) {}

    /**
     * @param  array<string, mixed>  $attributes
     */
    public function create(Actor $actor, array $attributes): CodexProject
    {
        $this->policy->authorizeCreate($actor);

        $attributes = $this->normalizeAttributes($attributes);
        $attributes['version'] = 1;

        $project = CodexProject::create($attributes);
        $this->data->forget();

        return $project->fresh() ?? $project;
    }

    /**
     * @param  array<string, mixed>  $attributes
     *
     * @throws ModelNotFoundException
     */
    public function update(Actor $actor, int $id, array $attributes): CodexProject
    {
        $this->policy->authorizeEdit($actor);
        if (array_key_exists('is_hidden', $attributes)) {
            $this->policy->authorizeToggle($actor);
        }

        $project = CodexProject::query()->findOrFail($id);
        $attributes = $this->normalizeAttributes($attributes, $project);
        $attributes['version'] = ((int) $project->version) + 1;

        $project->fill($attributes);
        if ($project->isDirty('github_repo')) {
            $project->github_synced_at = null;
        }
        $project->save();
        $this->data->forget();

        return $project->fresh() ?? $project;
    }

    /**
     * Toggle visibility (`is_hidden`) of a project.
     *
     * @throws ModelNotFoundException
     */
    public function toggleHidden(Actor $actor, int $id): CodexProject
    {
        $this->policy->authorizeToggle($actor);

        $project = CodexProject::query()->findOrFail($id);
        $project->is_hidden = ! $project->is_hidden;
        $project->version = ((int) $project->version) + 1;
        $project->save();
        $this->data->forget();

        return $project->fresh() ?? $project;
    }

    /**
     * @throws ModelNotFoundException
     */
    public function delete(Actor $actor, int $id): void
    {
        $this->policy->authorizeDelete($actor);

        $project = CodexProject::query()->findOrFail($id);
        $project->delete();
        $this->data->forget();
    }

    /**
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    private function normalizeAttributes(array $attributes, ?CodexProject $project = null): array
    {
        if (isset($attributes['github_repo']) && is_string($attributes['github_repo'])) {
            $repo = trim($attributes['github_repo']);
            $attributes['github_repo'] = $repo !== '' ? $repo : null;
            $keepCustomUrl = ! array_key_exists('github_url', $attributes) && $project?->hasCustomGithubUrl();
            if ($attributes['github_repo'] !== null && empty($attributes['github_url']) && ! $keepCustomUrl) {
                $attributes['github_url'] = 'https://github.com/'.$attributes['github_repo'];
            }
        }

        return $attributes;
    }
}
