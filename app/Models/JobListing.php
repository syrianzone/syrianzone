<?php

namespace App\Models;

use App\Services\Jobs\JobClock;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * One job opening in the jobs section (/jobs). It carries the facts a reader
 * filters by (title, organisation, place, deadline) and a link; the job's
 * description and its application stay on the organisation's own page.
 */
class JobListing extends Model
{
    public const ORIGIN_SYNC = 'sync';

    public const ORIGIN_MANUAL = 'manual';

    public const OPEN = 'open';

    public const CLOSED = 'closed';

    protected $fillable = [
        'slug',
        'origin',
        'source_key',
        'external_id',
        'title',
        'organization',
        'org_type',
        'unit',
        'field',
        'employment_type',
        'governorate',
        'place',
        'country',
        'is_remote',
        'vacancies',
        'url',
        'official_url',
        'posted_at',
        'deadline',
        'status',
        'closed_at',
        'last_seen_at',
        'is_active',
    ];

    protected $casts = [
        'is_remote' => 'boolean',
        'vacancies' => 'integer',
        'posted_at' => 'date:Y-m-d',
        'deadline' => 'date:Y-m-d',
        'closed_at' => 'datetime',
        'last_seen_at' => 'datetime',
        'is_active' => 'boolean',
    ];

    /**
     * Open, and not past its last day to apply. The date is compared here as
     * well as in the daily sync, so a job leaves the page the day after its
     * deadline even if that day's sync did not run.
     *
     * @param  Builder<JobListing>  $query
     */
    public function scopeOpen(Builder $query): Builder
    {
        return $query
            ->where('status', self::OPEN)
            ->where(fn (Builder $q) => $q->whereNull('deadline')->orWhereDate('deadline', '>=', JobClock::today()));
    }

    /** @param  Builder<JobListing>  $query */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    public function isOpen(): bool
    {
        return $this->status === self::OPEN
            && ($this->deadline === null || $this->deadline->toDateString() >= JobClock::today());
    }
}
