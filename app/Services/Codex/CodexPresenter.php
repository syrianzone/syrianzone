<?php

namespace App\Services\Codex;

use App\Models\CodexProject;
use Illuminate\Support\Collection;

/**
 * Single snake_case serialization shape for Codex projects across Inertia
 * props, public `/api/v1/codex/*` endpoints, and admin `/api/v1/admin/codex/*`.
 */
final class CodexPresenter
{
    /**
     * @return array{
     *     id: int,
     *     slug: string,
     *     name: string,
     *     name_ar: string,
     *     tagline_ar: string,
     *     description_ar: string,
     *     category: string,
     *     status: string,
     *     github_repo: string|null,
     *     github_url: string|null,
     *     homepage_url: string|null,
     *     docs_url: string|null,
     *     license: string|null,
     *     primary_language: string|null,
     *     languages: list<string>,
     *     topics: list<string>,
     *     maintainers: list<array{github: string, name: string, role_ar: string|null}>,
     *     stars_count: int,
     *     forks_count: int,
     *     open_issues_count: int,
     *     repo_pushed_at: string|null,
     *     github_synced_at: string|null,
     *     looking_for_contributors: bool,
     *     contribution_guide_ar: string|null,
     *     is_featured: bool,
     *     is_own_repo: bool,
     *     is_hidden: bool,
     *     sort_order: int,
     *     version: int,
     *     updated_at: string|null,
     * }
     */
    public function project(CodexProject $project): array
    {
        $maintainers = [];
        foreach (is_array($project->maintainers) ? $project->maintainers : [] as $item) {
            if (! is_array($item) || empty($item['github'])) {
                continue;
            }
            $maintainers[] = [
                'github' => (string) $item['github'],
                'name' => (string) ($item['name'] ?? $item['github']),
                'role_ar' => isset($item['role_ar']) && $item['role_ar'] !== '' ? (string) $item['role_ar'] : null,
            ];
        }

        return [
            'id' => (int) $project->id,
            'slug' => (string) $project->slug,
            'name' => (string) $project->name,
            'name_ar' => (string) $project->name_ar,
            'tagline_ar' => (string) $project->tagline_ar,
            'description_ar' => (string) $project->description_ar,
            'category' => (string) $project->category,
            'status' => (string) $project->status,
            'github_repo' => $project->github_repo,
            'github_url' => $project->github_url,
            'homepage_url' => $project->homepage_url,
            'docs_url' => $project->docs_url,
            'license' => $project->license,
            'primary_language' => $project->primary_language,
            'languages' => array_values(array_filter(
                is_array($project->languages) ? $project->languages : [],
                static fn (mixed $v): bool => is_string($v) && $v !== '',
            )),
            'topics' => array_values(array_filter(
                is_array($project->topics) ? $project->topics : [],
                static fn (mixed $v): bool => is_string($v) && $v !== '',
            )),
            'maintainers' => $maintainers,
            'stars_count' => (int) $project->stars_count,
            'forks_count' => (int) $project->forks_count,
            'open_issues_count' => (int) $project->open_issues_count,
            'repo_pushed_at' => $project->repo_pushed_at?->toIso8601String(),
            'github_synced_at' => $project->github_synced_at?->toIso8601String(),
            'looking_for_contributors' => (bool) $project->looking_for_contributors,
            'contribution_guide_ar' => $project->contribution_guide_ar,
            'is_featured' => (bool) $project->is_featured,
            'is_own_repo' => (bool) $project->is_own_repo,
            'is_hidden' => (bool) $project->is_hidden,
            'sort_order' => (int) $project->sort_order,
            'version' => (int) $project->version,
            'updated_at' => $project->updated_at?->toIso8601String(),
        ];
    }

    /**
     * @param  Collection<int, CodexProject>  $projects
     * @return list<array{id: int, slug: string, name: string, name_ar: string, tagline_ar: string, description_ar: string, category: string, status: string, github_repo: string|null, github_url: string|null, homepage_url: string|null, docs_url: string|null, license: string|null, primary_language: string|null, languages: list<string>, topics: list<string>, maintainers: list<array{github: string, name: string, role_ar: string|null}>, stars_count: int, forks_count: int, open_issues_count: int, repo_pushed_at: string|null, github_synced_at: string|null, looking_for_contributors: bool, contribution_guide_ar: string|null, is_featured: bool, is_own_repo: bool, is_hidden: bool, sort_order: int, version: int, updated_at: string|null}>
     */
    public function projects(Collection $projects): array
    {
        return $projects->map(fn (CodexProject $p) => $this->project($p))->values()->all();
    }

    /**
     * Exportable seed shape matching resources/data/codex-projects.json.
     *
     * @return array<string, mixed>
     */
    public function seedRecord(CodexProject $project): array
    {
        $presented = $this->project($project);
        unset($presented['id'], $presented['is_hidden'], $presented['version'], $presented['updated_at']);

        return $presented;
    }
}
