<?php

namespace App\Models;

use App\Models\Concerns\HasUniqueSlug;
use App\Services\ExternalData\ExternalSheetCache;
use App\Support\CanonicalHost;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Support\Facades\Cache;

class SyrianSite extends Model
{
    use HasUniqueSlug;

    public const CACHE_KEY = 'syrian_sites:public_v1';

    protected $table = 'syrian_sites';

    protected $fillable = [
        'slug',
        'name',
        'description',
        'url',
        'canonical_host',
        'category',
        'tags',
        'icon_url',
        'official_entity_id',
        'track_in_gov_web',
        'is_active',
        'sort_order',
    ];

    protected $casts = [
        'tags' => 'array',
        'track_in_gov_web' => 'boolean',
        'is_active' => 'boolean',
        'sort_order' => 'integer',
    ];

    protected static function booted(): void
    {
        static::saving(function (SyrianSite $site): void {
            $site->canonical_host = CanonicalHost::extract($site->url) ?: null;
        });
    }

    /**
     * @return BelongsTo<OfficialEntity, $this>
     */
    public function officialEntity(): BelongsTo
    {
        return $this->belongsTo(OfficialEntity::class, 'official_entity_id', 'id');
    }

    /**
     * @return HasOne<GovWebSite, $this>
     */
    public function govWebSite(): HasOne
    {
        return $this->hasOne(GovWebSite::class, 'syrian_site_id');
    }

    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    public function scopeOrdered(Builder $query): Builder
    {
        return $query->orderBy('sort_order')->orderBy('id');
    }

    public static function forgetPublicCache(): void
    {
        Cache::forget(self::CACHE_KEY);
        Cache::forget(ExternalSheetCache::SITES);
    }

    /**
     * Shape expected by `resources/js/Pages/Sites/types.ts` (`Website`).
     *
     * @return array{id: string, name: string, url: string, type: string, description: string, tags: list<string>, icon_url: string|null}
     */
    public function toFrontendRow(): array
    {
        return [
            'id' => $this->slug,
            'name' => $this->name,
            'url' => $this->url,
            'type' => (string) ($this->category ?? ''),
            'description' => (string) ($this->description ?? ''),
            'tags' => is_array($this->tags) ? array_values(array_map('strval', $this->tags)) : [],
            'icon_url' => $this->icon_url,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function toPublicPayload(): array
    {
        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'description' => $this->description,
            'url' => $this->url,
            'category' => $this->category,
            'type' => $this->category,
            'tags' => is_array($this->tags) ? array_values($this->tags) : [],
            'icon_url' => $this->icon_url,
            'sort_order' => $this->sort_order,
            'source' => 'site',
            'source_id' => (string) $this->id,
        ];
    }
}
