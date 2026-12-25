<?php

namespace App\Services\Codex;

use App\Models\CodexProject;
use App\Support\Facts;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Moves Codex projects between resources/data/codex-projects.json and the
 * `codex_projects` table. The database table is the source of truth; the JSON
 * file is the reviewable seed a fresh database starts from.
 */
final class CodexImporter
{
    public function __construct(
        private readonly CodexRules $rules,
        private readonly CodexData $data,
        private readonly CodexPresenter $presenter,
    ) {}

    /**
     * Load the seed file when the table is empty.
     *
     * @return int number of imported projects
     */
    public function importIfEmpty(): int
    {
        if (CodexProject::query()->exists()) {
            return 0;
        }

        $projects = Facts::json('codex-projects')['projects'] ?? [];
        foreach ($projects as $record) {
            $errors = $this->rules->seedErrors($record);
            if ($errors !== []) {
                throw new RuntimeException('resources/data/codex-projects.json: '.($record['slug'] ?? '?').': '.implode(', ', $errors));
            }
        }

        DB::transaction(function () use ($projects): void {
            foreach (array_values($projects) as $index => $record) {
                CodexProject::create([
                    'slug' => $record['slug'],
                    'name' => $record['name'],
                    'name_ar' => $record['name_ar'],
                    'tagline_ar' => $record['tagline_ar'],
                    'description_ar' => $record['description_ar'],
                    'category' => $record['category'],
                    'status' => $record['status'] ?? 'active',
                    'github_repo' => $record['github_repo'] ?? null,
                    'github_url' => $record['github_url'] ?? null,
                    'homepage_url' => $record['homepage_url'] ?? null,
                    'docs_url' => $record['docs_url'] ?? null,
                    'license' => $record['license'] ?? null,
                    'primary_language' => $record['primary_language'] ?? null,
                    'languages' => $record['languages'] ?? [],
                    'topics' => $record['topics'] ?? [],
                    'maintainers' => $record['maintainers'] ?? [],
                    'stars_count' => (int) ($record['stars_count'] ?? 0),
                    'forks_count' => (int) ($record['forks_count'] ?? 0),
                    'open_issues_count' => (int) ($record['open_issues_count'] ?? 0),
                    'repo_pushed_at' => $record['repo_pushed_at'] ?? null,
                    'github_synced_at' => $record['github_synced_at'] ?? null,
                    'looking_for_contributors' => (bool) ($record['looking_for_contributors'] ?? false),
                    'contribution_guide_ar' => $record['contribution_guide_ar'] ?? null,
                    'is_featured' => (bool) ($record['is_featured'] ?? false),
                    'is_own_repo' => (bool) ($record['is_own_repo'] ?? true),
                    'is_hidden' => false,
                    'sort_order' => (int) ($record['sort_order'] ?? ($index + 1)),
                    'version' => 1,
                ]);
            }
        });

        $this->data->forget();

        return count($projects);
    }

    /**
     * Rewrite the seed file with currently published projects, preserving meta.
     */
    public function exportJson(): string
    {
        $file = Facts::json('codex-projects');
        $rows = CodexProject::published()->ordered()->get();
        $file['projects'] = $rows->map(fn (CodexProject $p) => $this->presenter->seedRecord($p))->values()->all();

        return json_encode($file, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)."\n";
    }
}
