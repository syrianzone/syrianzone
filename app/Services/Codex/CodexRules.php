<?php

namespace App\Services\Codex;

use App\Models\CodexProject;
use Illuminate\Validation\Rule;

/**
 * Single validation source for Codex projects and public/admin query filters.
 */
final class CodexRules
{
    /**
     * Strict GitHub `owner/repo` pattern: prevents `.` / `..` path traversal
     * segments when interpolated into `https://api.github.com/repos/{repo}`.
     */
    public const GITHUB_REPO_REGEX = '/^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\/(?!\.{1,2}$)[A-Za-z0-9_.-]+$/';

    /**
     * Public GET /api/v1/codex/projects query parameters.
     *
     * @return array<string, mixed>
     */
    public static function publicProjectsIndex(): array
    {
        return [
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
            'category' => ['sometimes', 'nullable', 'string', Rule::in(CodexProject::CATEGORIES)],
            'language' => ['sometimes', 'nullable', 'string', 'max:64'],
            'status' => ['sometimes', 'nullable', 'string', Rule::in(CodexProject::STATUSES)],
            'looking_for_contributors' => ['sometimes', 'nullable', 'boolean'],
            'featured' => ['sometimes', 'nullable', 'boolean'],
            'sort' => ['sometimes', 'nullable', 'string', Rule::in(['featured', 'stars', 'recent', 'name'])],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ];
    }

    /**
     * Public GET /api/v1/codex/developers query parameters.
     *
     * @return array<string, mixed>
     */
    public static function publicDevelopersIndex(): array
    {
        return [
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
            'metric' => ['sometimes', 'nullable', 'string', Rule::in(['total', 'yearly', 'monthly', 'weekly'])],
            'maintainers_only' => ['sometimes', 'nullable', 'boolean'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ];
    }

    /**
     * Admin GET /api/v1/admin/codex/projects query parameters.
     *
     * @return array<string, mixed>
     */
    public static function adminProjectsIndex(): array
    {
        return [
            'q' => ['sometimes', 'nullable', 'string', 'max:120'],
            'category' => ['sometimes', 'nullable', 'string', Rule::in(CodexProject::CATEGORIES)],
            'status' => ['sometimes', 'nullable', 'string', Rule::in(CodexProject::STATUSES)],
            'include_hidden' => ['sometimes', 'nullable', 'boolean'],
        ];
    }

    /**
     * Admin POST / PUT validation rules for creating or updating a project.
     *
     * @return array<string, mixed>
     */
    public static function project(?int $ignoreId = null, bool $isUpdate = false): array
    {
        $required = $isUpdate ? 'sometimes' : 'required';

        $slugUnique = Rule::unique('codex_projects', 'slug');
        $repoUnique = Rule::unique('codex_projects', 'github_repo');
        if ($ignoreId !== null) {
            $slugUnique = $slugUnique->ignore($ignoreId);
            $repoUnique = $repoUnique->ignore($ignoreId);
        }

        return [
            'slug' => [
                $required,
                'string',
                'min:2',
                'max:120',
                'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/',
                $slugUnique,
            ],
            'name' => [$required, 'string', 'min:2', 'max:160'],
            'name_ar' => [$required, 'string', 'min:2', 'max:200'],
            'tagline_ar' => [$required, 'string', 'min:5', 'max:320'],
            'description_ar' => [$required, 'string', 'min:10', 'max:5000'],
            'category' => [$required, 'string', Rule::in(CodexProject::CATEGORIES)],
            'status' => ['sometimes', 'string', Rule::in(CodexProject::STATUSES)],
            'github_repo' => [
                'nullable',
                'string',
                'max:180',
                'regex:'.self::GITHUB_REPO_REGEX,
                $repoUnique,
            ],
            'github_url' => ['nullable', 'url:http,https', 'max:2048'],
            'homepage_url' => ['nullable', 'url:http,https', 'max:2048'],
            'docs_url' => ['nullable', 'url:http,https', 'max:2048'],
            'license' => ['nullable', 'string', 'max:64'],
            'primary_language' => ['nullable', 'string', 'max:64'],
            'languages' => ['nullable', 'array', 'max:12'],
            'languages.*' => ['string', 'max:40'],
            'topics' => ['nullable', 'array', 'max:16'],
            'topics.*' => ['string', 'max:48'],
            'maintainers' => ['nullable', 'array', 'max:10'],
            'maintainers.*.github' => ['required_with:maintainers', 'string', 'max:80', 'regex:/^[A-Za-z0-9-]+$/'],
            'maintainers.*.name' => ['required_with:maintainers', 'string', 'max:120'],
            'maintainers.*.role_ar' => ['nullable', 'string', 'max:80'],
            'stars_count' => ['sometimes', 'integer', 'min:0'],
            'forks_count' => ['sometimes', 'integer', 'min:0'],
            'open_issues_count' => ['sometimes', 'integer', 'min:0'],
            'repo_pushed_at' => ['nullable', 'date'],
            'looking_for_contributors' => ['sometimes', 'boolean'],
            'contribution_guide_ar' => ['nullable', 'string', 'max:2000'],
            'is_featured' => ['sometimes', 'boolean'],
            'is_own_repo' => ['sometimes', 'boolean'],
            'is_hidden' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:100000'],
        ];
    }

    /**
     * Validate a seed record from resources/data/codex-projects.json.
     *
     * @param  array<string, mixed>  $record
     * @return list<string>
     */
    public function seedErrors(array $record): array
    {
        $errors = [];

        $slug = (string) ($record['slug'] ?? '');
        if ($slug === '' || ! preg_match('/^[a-z0-9]+(?:-[a-z0-9]+)*$/', $slug)) {
            $errors[] = 'invalid slug';
        }

        foreach (['name', 'name_ar', 'tagline_ar', 'description_ar'] as $field) {
            if (! is_string($record[$field] ?? null) || trim($record[$field]) === '') {
                $errors[] = "missing {$field}";
            }
        }

        if (! in_array($record['category'] ?? null, CodexProject::CATEGORIES, true)) {
            $errors[] = 'invalid category';
        }

        if (! in_array($record['status'] ?? 'active', CodexProject::STATUSES, true)) {
            $errors[] = 'invalid status';
        }

        if (isset($record['github_repo']) && $record['github_repo'] !== null) {
            if (! is_string($record['github_repo']) || ! preg_match(self::GITHUB_REPO_REGEX, $record['github_repo'])) {
                $errors[] = 'invalid github_repo';
            }
        }

        foreach (['github_url', 'homepage_url', 'docs_url'] as $urlField) {
            $url = $record[$urlField] ?? null;
            if ($url !== null) {
                if (
                    ! is_string($url)
                    || ! preg_match('#^https?://#i', $url)
                    || filter_var($url, FILTER_VALIDATE_URL) === false
                ) {
                    $errors[] = "invalid {$urlField}";
                }
            }
        }

        if (isset($record['maintainers']) && is_array($record['maintainers'])) {
            foreach ($record['maintainers'] as $idx => $maintainer) {
                $handle = is_array($maintainer) ? ($maintainer['github'] ?? null) : null;
                if (! is_string($handle) || ! preg_match('/^[A-Za-z0-9-]+$/', $handle)) {
                    $errors[] = "invalid maintainers[{$idx}].github";
                }
            }
        }

        return $errors;
    }
}
