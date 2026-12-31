<?php

namespace App\Models;

use App\Services\GovWeb\GovWebRules;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * One monthly or manual audit snapshot for a tracked government website.
 *
 * @property string $id
 * @property string $site_id
 * @property string $run_month
 * @property Carbon $checked_at
 * @property string $vantage
 * @property string $health_status
 * @property int|null $http_status
 * @property string|null $final_url
 * @property int|null $response_time_ms
 * @property bool|null $tls_valid
 * @property Carbon|null $tls_expires_at
 * @property int $overall_score
 * @property int $automated_score
 * @property array<string, int> $axis_scores
 * @property list<array{rule_id: string, status: string, detail?: string|null, value?: string|int|float|bool|null}> $rule_results
 * @property int|null $axe_violations_count
 * @property array{critical: int, serious: int, moderate: int, minor: int, top_rules: list<array{id: string, impact: string, nodes: int, help: string}>}|null $axe_summary
 * @property list<string>|null $soft_404_flags
 * @property string $scanner_version
 * @property string|null $notes_ar
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
class GovWebAudit extends Model
{
    use HasUuids;

    protected $table = 'gov_web_audits';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = [
        'site_id',
        'run_month',
        'checked_at',
        'vantage',
        'health_status',
        'http_status',
        'final_url',
        'response_time_ms',
        'tls_valid',
        'tls_expires_at',
        'overall_score',
        'automated_score',
        'axis_scores',
        'rule_results',
        'axe_violations_count',
        'axe_summary',
        'soft_404_flags',
        'scanner_version',
        'notes_ar',
    ];

    protected function casts(): array
    {
        return [
            'checked_at' => 'datetime',
            'http_status' => 'integer',
            'response_time_ms' => 'integer',
            'tls_valid' => 'boolean',
            'tls_expires_at' => 'date',
            'overall_score' => 'integer',
            'automated_score' => 'integer',
            'axis_scores' => 'array',
            'rule_results' => 'array',
            'axe_violations_count' => 'integer',
            'axe_summary' => 'array',
            'soft_404_flags' => 'array',
        ];
    }

    /** False when there was no page to score, so the stored scores say nothing about the site. */
    public function openedSite(): bool
    {
        return ! in_array($this->health_status, GovWebRules::UNOPENED_STATUSES, true);
    }

    /**
     * @return BelongsTo<GovWebSite, $this>
     */
    public function site(): BelongsTo
    {
        return $this->belongsTo(GovWebSite::class, 'site_id');
    }
}
