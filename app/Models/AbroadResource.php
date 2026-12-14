<?php

namespace App\Models;

use App\Services\Abroad\AbroadRules;
use App\Support\CanonicalHost;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * One resource in the Syrians-abroad directory: who runs it, what it is, the
 * languages it is in, and when and how its page was last checked. It never
 * carries a rule, a fee or a deadline; those stay on the resource's own page.
 * A resource without a country applies to Syrians in every country.
 */
class AbroadResource extends Model
{
    protected $fillable = [
        'slug',
        'abroad_country_id',
        'official_entity_id',
        'kind',
        'name_ar',
        'name_original',
        'name_original_lang',
        'publisher',
        'url',
        'languages',
        'topics',
        'description_ar',
        'channels',
        'internal_path',
        'sensitive',
        'source_url',
        'verified_at',
        'verified_via',
        'link_status',
        'link_http_status',
        'link_checked_at',
        'sort_order',
        'is_active',
    ];

    protected $casts = [
        'languages' => 'array',
        'topics' => 'array',
        'channels' => 'array',
        'sensitive' => 'boolean',
        'verified_at' => 'date',
        'link_http_status' => 'integer',
        'link_checked_at' => 'datetime',
        'sort_order' => 'integer',
        'is_active' => 'boolean',
    ];

    public function country(): BelongsTo
    {
        return $this->belongsTo(AbroadCountry::class, 'abroad_country_id');
    }

    /**
     * @return BelongsTo<OfficialEntity, $this>
     */
    public function officialEntity(): BelongsTo
    {
        return $this->belongsTo(OfficialEntity::class, 'official_entity_id', 'id');
    }

    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    public function scopeOrdered(Builder $query): Builder
    {
        return $query->orderBy('sort_order')->orderBy('id');
    }

    /**
     * Resolve official social channels for this resource.
     *
     * When linked to an active `OfficialEntity`, channels are derived live from
     * `officialEntity->socials` (excluding `website`, since `url` already holds
     * the primary site URL). Falls back to stored `channels` only when unlinked
     * or when the linked entity is missing or inactive.
     *
     * @return list<array{platform: string, url: string}>
     */
    public function resolvedChannels(): array
    {
        if ($this->official_entity_id !== null && $this->official_entity_id !== '') {
            $entity = $this->relationLoaded('officialEntity')
                ? $this->officialEntity
                : $this->officialEntity()->first();

            if ($entity !== null && (bool) $entity->is_active) {
                return self::channelsFromSocials(is_array($entity->socials) ? $entity->socials : []);
            }
        }

        return self::normalizeStoredChannels($this->channels);
    }

    /**
     * @param  array<string, mixed>  $socials
     * @return list<array{platform: string, url: string}>
     */
    private static function channelsFromSocials(array $socials): array
    {
        $allowed = array_values(array_unique([
            ...array_diff(AbroadRules::channels(), ['website']),
            'linkedin',
            'tiktok',
        ]));

        $out = [];
        $seenUrls = [];

        foreach ($socials as $platform => $rawUrl) {
            if (! is_string($platform) || ! is_string($rawUrl)) {
                continue;
            }

            $key = strtolower(trim($platform));
            $key = (string) preg_replace('/_secondary$/', '', $key);
            if ($key === 'x') {
                $key = 'twitter';
            }

            if ($key === '' || $key === 'website' || ! in_array($key, $allowed, true)) {
                continue;
            }

            $url = CanonicalHost::normalizeHttpUrl($rawUrl);
            if ($url === null || isset($seenUrls[$url])) {
                continue;
            }

            $seenUrls[$url] = true;
            $out[] = ['platform' => $key, 'url' => $url];
        }

        return $out;
    }

    /**
     * Normalized stored manual channels (`abroad_resources.channels`), regardless
     * of whether an `OfficialEntity` is currently linked.
     *
     * @return list<array{platform: string, url: string}>
     */
    public function storedChannels(): array
    {
        return self::normalizeStoredChannels($this->channels);
    }

    /**
     * @return list<array{platform: string, url: string}>
     */
    private static function normalizeStoredChannels(mixed $raw): array
    {
        $channels = [];
        foreach (is_array($raw) ? $raw : [] as $channel) {
            if (! is_array($channel) || ! isset($channel['platform'], $channel['url'])) {
                continue;
            }
            $platform = trim((string) $channel['platform']);
            $url = trim((string) $channel['url']);
            if ($platform !== '' && $url !== '') {
                $channels[] = [
                    'platform' => $platform,
                    'url' => $url,
                ];
            }
        }

        return $channels;
    }
}
