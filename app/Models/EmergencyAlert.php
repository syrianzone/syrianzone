<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

class EmergencyAlert extends Model
{
    public const STATUS_ACTUAL = 'Actual';

    public const SCOPE_PUBLIC = 'Public';

    public const MSG_ALERT = 'Alert';

    public const MSG_UPDATE = 'Update';

    public const MSG_CANCEL = 'Cancel';

    public const SEVERITY_EXTREME = 'Extreme';

    public const SEVERITY_SEVERE = 'Severe';

    public const SEVERITY_MODERATE = 'Moderate';

    public const SEVERITY_MINOR = 'Minor';

    public const SEVERITY_UNKNOWN = 'Unknown';

    public const LIFECYCLE_ACTIVE = 'active';

    public const LIFECYCLE_UPCOMING = 'upcoming';

    public const LIFECYCLE_EXPIRED = 'expired';

    public const LIFECYCLE_CANCELLED = 'cancelled';

    public const LIFECYCLE_SUPERSEDED = 'superseded';

    public const ACTIVE_REGION_PRIORITY = 10;

    public const SEVERITY_ORDER = [
        self::SEVERITY_EXTREME => 4,
        self::SEVERITY_SEVERE => 3,
        self::SEVERITY_MODERATE => 2,
        self::SEVERITY_MINOR => 1,
        self::SEVERITY_UNKNOWN => 0,
    ];

    protected $fillable = [
        'slug',
        'identifier',
        'source_key',
        'source_guid',
        'source_xml_url',
        'source_web_url',
        'content_hash',
        'chain_key',
        'superseded_by_id',
        'cancelled_by_id',
        'is_latest_in_chain',
        'sender',
        'sender_name',
        'sent_at',
        'status',
        'msg_type',
        'scope',
        'references_raw',
        'referenced_identifiers',
        'language',
        'info_blocks',
        'category',
        'categories',
        'event',
        'event_code',
        'response_types',
        'urgency',
        'severity',
        'certainty',
        'audience',
        'headline',
        'description',
        'instruction',
        'contact',
        'effective_at',
        'onset_at',
        'expires_at',
        'areas',
        'geojson',
        'governorates',
        'is_nationwide',
        'area_summary',
        'centroid_lat',
        'centroid_lng',
        'bbox',
        'raw_xml',
        'search_fold',
        'ingested_at',
    ];

    protected function casts(): array
    {
        return [
            'is_latest_in_chain' => 'boolean',
            'is_nationwide' => 'boolean',
            'sent_at' => 'datetime',
            'effective_at' => 'datetime',
            'onset_at' => 'datetime',
            'expires_at' => 'datetime',
            'ingested_at' => 'datetime',
            'referenced_identifiers' => 'array',
            'categories' => 'array',
            'response_types' => 'array',
            'areas' => 'array',
            'info_blocks' => 'array',
            'geojson' => 'array',
            'governorates' => 'array',
            'bbox' => 'array',
            'centroid_lat' => 'float',
            'centroid_lng' => 'float',
        ];
    }

    public function supersededBy(): BelongsTo
    {
        return $this->belongsTo(self::class, 'superseded_by_id');
    }

    public function cancelledBy(): BelongsTo
    {
        return $this->belongsTo(self::class, 'cancelled_by_id');
    }

    /**
     * Only genuine public CAP messages (excludes Test/Exercise/System/Draft and Restricted/Private).
     *
     * @param  Builder<self>  $query
     * @return Builder<self>
     */
    public function scopePublicActual(Builder $query): Builder
    {
        return $query
            ->where('status', self::STATUS_ACTUAL)
            ->where('scope', self::SCOPE_PUBLIC)
            ->whereIn('msg_type', [self::MSG_ALERT, self::MSG_UPDATE, self::MSG_CANCEL]);
    }

    /**
     * Compute the effective lifecycle status of this alert at `$now`.
     *
     * - `cancelled`: either this message itself is a CAP `Cancel` or a later `Cancel` cancelled it.
     * - `superseded`: a newer `Update` replaced this version in the chain.
     * - `expired`: `expires_at` is in the past (or `sent_at` is older than 72h with no expiry).
     * - `upcoming`: `onset_at` (or `effective_at` if later than now) has not yet started, while not expired.
     * - `active`: currently in effect.
     */
    public function lifecycleStatus(?Carbon $now = null): string
    {
        $now ??= now();

        if ($this->msg_type === self::MSG_CANCEL || $this->cancelled_by_id !== null) {
            return self::LIFECYCLE_CANCELLED;
        }

        if ($this->superseded_by_id !== null) {
            return self::LIFECYCLE_SUPERSEDED;
        }

        if ($this->info_blocks) {
            $priority = $this->regionalPriorityAt($now);

            return match (true) {
                $priority === null => self::LIFECYCLE_EXPIRED,
                $priority >= self::ACTIVE_REGION_PRIORITY => self::LIFECYCLE_ACTIVE,
                default => self::LIFECYCLE_UPCOMING,
            };
        }

        if ($this->expires_at !== null) {
            if ($this->expires_at->lte($now)) {
                return self::LIFECYCLE_EXPIRED;
            }
        } elseif ($this->sent_at !== null && $this->sent_at->copy()->addHours(72)->lte($now)) {
            return self::LIFECYCLE_EXPIRED;
        }

        // CAP alerts often publish `effective` = issue time and `onset` = start of the hazard.
        // If onset is in the future (or effective is in the future), mark it as upcoming.
        if ($this->onset_at?->gt($now) || $this->effective_at?->gt($now) || $this->sent_at?->gt($now)) {
            return self::LIFECYCLE_UPCOMING;
        }

        return self::LIFECYCLE_ACTIVE;
    }

    /**
     * Active regions take precedence over future ones. The ones that have ended
     * no longer contribute to the displayed severity.
     */
    private function regionalPriorityAt(Carbon $now): ?int
    {
        $issued = $this->sent_at;
        $fallbackExpiry = $issued?->copy()->addHours(72);
        $priority = null;
        foreach ($this->info_blocks ?? [] as $block) {
            $expires = $block['expires_at'] === null ? $fallbackExpiry : Carbon::parse($block['expires_at']);
            if (! $expires?->gt($now)) {
                continue;
            }

            $future = $issued?->gt($now)
                || ($block['effective_at'] !== null && Carbon::parse($block['effective_at'])->gt($now))
                || ($block['onset_at'] !== null && Carbon::parse($block['onset_at'])->gt($now));
            $rank = self::SEVERITY_ORDER[$block['severity']] ?? 0;
            $priority = max($priority ?? 0, $rank + ($future ? 0 : self::ACTIVE_REGION_PRIORITY));
        }

        return $priority;
    }

    public function severityAt(Carbon $now, ?string $lifecycle = null): string
    {
        if (! in_array($lifecycle ?? $this->lifecycleStatus($now), [self::LIFECYCLE_ACTIVE, self::LIFECYCLE_UPCOMING], true)) {
            return $this->severity;
        }

        $priority = $this->regionalPriorityAt($now);

        return $priority === null ? $this->severity : (array_search($priority % self::ACTIVE_REGION_PRIORITY, self::SEVERITY_ORDER, true) ?: $this->severity);
    }

    /** @return list<array{effective_at: string|null, onset_at: string|null, expires_at: string|null, severity: string}> */
    public function validityWindows(): array
    {
        return array_map(static fn (array $block): array => [
            'effective_at' => $block['effective_at'],
            'onset_at' => $block['onset_at'],
            'expires_at' => $block['expires_at'],
            'severity' => $block['severity'],
        ], $this->info_blocks ?? []);
    }

    public function isCurrent(?Carbon $now = null): bool
    {
        $status = $this->lifecycleStatus($now);

        return in_array($status, [self::LIFECYCLE_ACTIVE, self::LIFECYCLE_UPCOMING], true);
    }

    public function severityRank(): int
    {
        return self::SEVERITY_ORDER[$this->severity] ?? 0;
    }
}
