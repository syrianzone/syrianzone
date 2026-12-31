<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A Syrian open-source project listed in the Codex developer community directory.
 *
 * Schema columns such as `owner_user_id` and `is_own_repo` align directly with
 * the Codex roadmap (Issue #271) so developer accounts and GitHub OAuth can
 * attach cleanly without altering existing project rows.
 */
class CodexProject extends Model
{
    public const CATEGORIES = [
        'civic',
        'web-apps',
        'mobile-apps',
        'desktop-apps',
        'dev-tools',
        'libraries',
        'ai-data',
        'bots-extensions',
        'security-infra',
        'islamic',
        'education',
        'design-fonts',
        'games',
        'other',
    ];

    public const STATUSES = [
        'active',
        'maintaining',
        'seeking_maintainers',
        'archived',
    ];

    protected $table = 'codex_projects';

    protected $fillable = [
        'slug',
        'name',
        'name_ar',
        'tagline_ar',
        'description_ar',
        'category',
        'status',
        'github_repo',
        'github_url',
        'homepage_url',
        'docs_url',
        'license',
        'primary_language',
        'languages',
        'topics',
        'maintainers',
        'stars_count',
        'forks_count',
        'open_issues_count',
        'repo_pushed_at',
        'github_synced_at',
        'looking_for_contributors',
        'contribution_guide_ar',
        'is_featured',
        'is_own_repo',
        'is_hidden',
        'sort_order',
        'version',
    ];

    protected $casts = [
        'languages' => 'array',
        'topics' => 'array',
        'maintainers' => 'array',
        'stars_count' => 'integer',
        'forks_count' => 'integer',
        'open_issues_count' => 'integer',
        'repo_pushed_at' => 'datetime',
        'github_synced_at' => 'datetime',
        'looking_for_contributors' => 'boolean',
        'is_featured' => 'boolean',
        'is_own_repo' => 'boolean',
        'is_hidden' => 'boolean',
        'sort_order' => 'integer',
        'version' => 'integer',
    ];

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_user_id');
    }

    public function hasCustomGithubUrl(): bool
    {
        $url = trim((string) $this->github_url);
        $canonical = 'https://github.com/'.trim((string) $this->github_repo);

        return $url !== '' && strcasecmp(rtrim($url, '/'), $canonical) !== 0;
    }

    public function scopePublished(Builder $query): Builder
    {
        return $query->where('is_hidden', false);
    }

    public function scopeOrdered(Builder $query): Builder
    {
        return $query
            ->orderByDesc('is_featured')
            ->orderBy('sort_order')
            ->orderByDesc('stars_count')
            ->orderBy('id');
    }
}
