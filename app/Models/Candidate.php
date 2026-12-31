<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Collection;

class Candidate extends Model
{
    use HasFactory, HasUuids;

    /**
     * Relations inspected by `resolvedImageUrl()` and `resolvedXHandle()` via
     * `GovtOfficial::resolvedPortrait()` and `GovtOfficial::resolvedSocials()`.
     *
     * @var list<string>
     */
    public const GOVT_OFFICIAL_MEDIA_RELATIONS = [
        'govtOfficial.officialEntity',
        'govtOfficial.houseMember',
        'govtOfficial.candidate',
        'govtOfficial.promiseSpeaker.candidate',
        'govtOfficial.promiseSpeaker.officialEntity',
        'govtOfficial.promiseSpeaker.houseMember',
    ];

    protected $fillable = [
        'poll_id', 'candidate_group_id', 'govt_official_id', 'name', 'title', 'x_handle', 'image_url', 'category', 'sort',
        'status', 'term_started_at', 'term_ended_at', 'archive_reason', 'successor_id',
    ];

    protected function xHandle(): Attribute
    {
        return Attribute::make(
            set: fn (?string $value) => ($value === null) ? null : (ltrim(trim($value), '@') ?: null),
        );
    }

    protected $casts = [
        'term_started_at' => 'date',
        'term_ended_at' => 'date',
    ];

    public function poll()
    {
        return $this->belongsTo(Poll::class);
    }

    /**
     * Drop candidates whose category is unpublished.
     *
     * Shared by the public pages and the leaderboard so they cannot disagree
     * about which candidates exist. Null-group candidates predate the grouping
     * model; a plain whereNotIn would drop them too, because NULL NOT IN (…) is
     * NULL rather than true.
     *
     * @param  Builder<Candidate>  $query
     * @param  Collection<int, string>  $disabledGroupIds
     */
    public function scopeOutsideDisabledGroups($query, $disabledGroupIds)
    {
        if ($disabledGroupIds->isEmpty()) {
            return $query;
        }

        return $query->where(function ($nested) use ($disabledGroupIds) {
            $nested->whereNull('candidate_group_id')
                ->orWhereNotIn('candidate_group_id', $disabledGroupIds);
        });
    }

    public function group()
    {
        return $this->belongsTo(CandidateGroup::class, 'candidate_group_id');
    }

    public function govtOfficial(): BelongsTo
    {
        return $this->belongsTo(GovtOfficial::class, 'govt_official_id');
    }

    public function resolvedImageUrl(): ?string
    {
        return $this->image_url
            ?: $this->govtOfficial?->resolvedPortrait()
            ?: null;
    }

    public function resolvedXHandle(): ?string
    {
        return $this->x_handle
            ?: ($this->govtOfficial?->resolvedSocials()['x_handle'] ?? null);
    }

    public function successor()
    {
        return $this->belongsTo(Candidate::class, 'successor_id');
    }
}
