<?php

namespace App\Models;

use App\Services\GovWeb\GovWebRules;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

/**
 * A tracked Syrian government website or digital platform in the `/gov-web` observatory.
 *
 * @property string $id
 * @property string $slug
 * @property string $name_ar
 * @property string|null $name_en
 * @property string $url
 * @property string $canonical_host
 * @property string $category
 * @property string|null $official_entity_id
 * @property string|null $gov_app_id
 * @property int|null $syrian_site_id
 * @property string|null $ministry_slug
 * @property bool $is_gov_sy
 * @property bool $is_active
 * @property array<string, array{status: string, note_ar: ?string, verified_at: ?string, verified_url?: ?string}>|null $manual_checks
 * @property string|null $latest_audit_id
 * @property int|null $latest_score
 * @property int|null $latest_automated_score
 * @property string $latest_health_status
 * @property int|null $latest_http_status
 * @property int|null $latest_response_time_ms
 * @property Carbon|null $latest_checked_at
 * @property string|null $notes_ar
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class GovWebSite extends Model
{
    use HasUuids;

    protected $table = 'gov_web_sites';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'slug',
        'name_ar',
        'name_en',
        'url',
        'canonical_host',
        'category',
        'official_entity_id',
        'gov_app_id',
        'syrian_site_id',
        'ministry_slug',
        'is_gov_sy',
        'is_active',
        'manual_checks',
        'latest_audit_id',
        'latest_score',
        'latest_automated_score',
        'latest_health_status',
        'latest_http_status',
        'latest_response_time_ms',
        'latest_checked_at',
        'notes_ar',
    ];

    protected function casts(): array
    {
        return [
            'syrian_site_id' => 'integer',
            'is_gov_sy' => 'boolean',
            'is_active' => 'boolean',
            'manual_checks' => 'array',
            'latest_score' => 'integer',
            'latest_automated_score' => 'integer',
            'latest_http_status' => 'integer',
            'latest_response_time_ms' => 'integer',
            'latest_checked_at' => 'datetime',
        ];
    }

    /** @return Attribute<int|null, int|null> */
    protected function latestScore(): Attribute
    {
        return Attribute::get($this->scoreIfOpened(...));
    }

    /** @return Attribute<int|null, int|null> */
    protected function latestAutomatedScore(): Attribute
    {
        return Attribute::get($this->scoreIfOpened(...));
    }

    /**
     * A site the scanner could not open has no score, whatever the column holds.
     *
     * @param  array<string, mixed>  $attributes
     */
    private function scoreIfOpened(int|string|null $score, array $attributes): ?int
    {
        $unopened = in_array($attributes['latest_health_status'] ?? null, GovWebRules::UNOPENED_STATUSES, true);

        return $score === null || $unopened ? null : (int) $score;
    }

    /**
     * Sites without a score come last, also when the column still holds an old one.
     *
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopeBestScoreFirst(Builder $query): Builder
    {
        $unopened = implode(', ', array_fill(0, count(GovWebRules::UNOPENED_STATUSES), '?'));

        return $query->orderByRaw(
            "CASE WHEN latest_health_status IN ({$unopened}) THEN NULL ELSE latest_score END DESC",
            GovWebRules::UNOPENED_STATUSES,
        );
    }

    /**
     * @return HasMany<GovWebAudit, $this>
     */
    public function audits(): HasMany
    {
        return $this->hasMany(GovWebAudit::class, 'site_id')->orderByDesc('checked_at');
    }

    /**
     * @return BelongsTo<GovWebAudit, $this>
     */
    public function latestAudit(): BelongsTo
    {
        return $this->belongsTo(GovWebAudit::class, 'latest_audit_id');
    }

    /**
     * @return BelongsTo<OfficialEntity, $this>
     */
    public function officialEntity(): BelongsTo
    {
        return $this->belongsTo(OfficialEntity::class, 'official_entity_id');
    }

    /**
     * @return BelongsTo<GovApp, $this>
     */
    public function govApp(): BelongsTo
    {
        return $this->belongsTo(GovApp::class, 'gov_app_id');
    }

    /**
     * @return BelongsTo<SyrianSite, $this>
     */
    public function syrianSite(): BelongsTo
    {
        return $this->belongsTo(SyrianSite::class, 'syrian_site_id');
    }
}
