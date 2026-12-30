<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

class EmergencyAlertSource extends Model
{
    public const HEALTH_HEALTHY = 'healthy';

    public const HEALTH_DEGRADED = 'degraded';

    public const HEALTH_OUTAGE = 'outage';

    public const HEALTH_UNINITIALIZED = 'uninitialized';

    protected $fillable = [
        'source_key',
        'name',
        'portal_url',
        'feed_url',
        'last_attempted_at',
        'last_succeeded_at',
        'last_failed_at',
        'consecutive_failures',
        'last_http_status',
        'last_etag',
        'last_modified_header',
        'last_error',
        'last_items_seen',
        'last_items_ingested',
        'last_items_skipped',
    ];

    protected function casts(): array
    {
        return [
            'last_attempted_at' => 'datetime',
            'last_succeeded_at' => 'datetime',
            'last_failed_at' => 'datetime',
            'consecutive_failures' => 'integer',
            'last_http_status' => 'integer',
            'last_items_seen' => 'integer',
            'last_items_ingested' => 'integer',
            'last_items_skipped' => 'integer',
        ];
    }

    /**
     * Evaluate honest feed health so upstream failures are surfaced clearly
     * instead of silently looking like "no active hazards".
     */
    public function healthStatus(?Carbon $now = null): string
    {
        $now ??= now();
        $staleMinutes = (int) config('alerts.stale_after_minutes', 45);
        $outageThreshold = (int) config('alerts.outage_failure_threshold', 3);

        if ($this->last_attempted_at === null && $this->last_succeeded_at === null) {
            return self::HEALTH_UNINITIALIZED;
        }

        if ($this->consecutive_failures >= $outageThreshold) {
            return self::HEALTH_OUTAGE;
        }

        if ($this->last_succeeded_at === null && $this->consecutive_failures > 0) {
            return self::HEALTH_OUTAGE;
        }

        if ($this->consecutive_failures > 0) {
            return self::HEALTH_DEGRADED;
        }

        if ($this->last_succeeded_at !== null && $this->last_succeeded_at->diffInMinutes($now) > $staleMinutes) {
            return self::HEALTH_DEGRADED;
        }

        return self::HEALTH_HEALTHY;
    }

    /**
     * @return array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}
     */
    public function toPublicStatus(?Carbon $now = null): array
    {
        $status = $this->healthStatus($now);

        return [
            'source_key' => $this->source_key,
            'source_name' => $this->name,
            'portal_url' => $this->portal_url,
            'feed_url' => $this->feed_url,
            'status' => $status,
            'last_attempted_at' => $this->last_attempted_at?->toIso8601String(),
            'last_succeeded_at' => $this->last_succeeded_at?->toIso8601String(),
            'last_failed_at' => $this->last_failed_at?->toIso8601String(),
            'consecutive_failures' => (int) $this->consecutive_failures,
            'is_stale' => $status !== self::HEALTH_HEALTHY,
        ];
    }

    /**
     * @return array{source_key: string, source_name: string, portal_url: string, feed_url: string, status: string, last_attempted_at: string|null, last_succeeded_at: string|null, last_failed_at: string|null, consecutive_failures: int, is_stale: bool}
     */
    public static function defaultPublicStatus(): array
    {
        return [
            'source_key' => (string) config('alerts.source_key', 'climweb_syria'),
            'source_name' => (string) config('alerts.source_name', 'وزارة الطوارئ وإدارة الكوارث'),
            'portal_url' => (string) config('alerts.portal_url', 'https://climweb.med.gov.sy/'),
            'feed_url' => (string) config('alerts.feed_url', 'https://climweb.med.gov.sy/api/cap/rss.xml'),
            'status' => self::HEALTH_UNINITIALIZED,
            'last_attempted_at' => null,
            'last_succeeded_at' => null,
            'last_failed_at' => null,
            'consecutive_failures' => 0,
            'is_stale' => true,
        ];
    }
}
