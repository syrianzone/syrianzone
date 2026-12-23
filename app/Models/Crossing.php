<?php

namespace App\Models;

use App\Models\Concerns\HasUniqueSlug;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;

class Crossing extends Model
{
    use HasUniqueSlug;

    public const CACHE_KEY = 'crossings:public_v1';

    private const DIRECTIONS = ['north', 'west', 'east', 'south', 'sea'];

    private const CLOCK = '(?:[01]\d|2[0-3]):[0-5]\d';

    protected $fillable = [
        'slug',
        'name_ar',
        'name_en',
        'country',
        'governorate',
        'type',
        'status',
        'hours_ar',
        'notes_ar',
        'phone',
        'lat',
        'lng',
        'sort_order',
        'is_active',
        'meta',
    ];

    protected $casts = [
        'lat' => 'float',
        'lng' => 'float',
        'sort_order' => 'integer',
        'is_active' => 'boolean',
        'meta' => 'array',
    ];

    /**
     * The admin form edits the hours and the traffic as text, while the page
     * works from `meta.windows` and `meta.opType`. A save that changes only the
     * text carries it over, so the page never shows the old hours as new.
     */
    protected static function booted(): void
    {
        static::saving(function (self $crossing): void {
            $meta = is_array($crossing->meta) ? $crossing->meta : [];
            $before = $crossing->getOriginal('meta') ?? [];
            $same = fn (string $key): bool => ($meta[$key] ?? null) == ($before[$key] ?? null);

            if ($crossing->isDirty('hours_ar') && $same('windows')) {
                $windows = self::windowsFromText($crossing->hours_ar);
                $meta = $windows === ($meta['windows'] ?? []) ? $meta : [...$meta, 'windows' => $windows];
            }
            if ($crossing->isDirty('notes_ar') && $same('opType') && isset($meta['opType'])) {
                $meta['opType'] = $crossing->notes_ar;
            }
            if ($meta !== ($crossing->meta ?? [])) {
                $crossing->meta = $meta;
            }
        });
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
    }

    /**
     * Canonical reader shared by Web, JSON API, and MCP tools: the active
     * rows of the table. An empty table is an empty list, so a crossing an
     * admin removed stays removed and a stale snapshot is never shown as
     * live. The first rows come from `datasets:seed-once` at deploy.
     *
     * resources/data/crossings.json still gives the source attribution
     * (`meta`), and the whole answer only while the table cannot be read
     * (not yet migrated, or the database is down).
     *
     * @return array{meta: array<string, mixed>, crossings: list<array<string, mixed>>}
     */
    public static function publicDataset(): array
    {
        $cached = Cache::get(self::CACHE_KEY);
        if (is_array($cached) && isset($cached['crossings'])) {
            return $cached;
        }

        $fallback = self::fromJsonFallback();

        try {
            if (Schema::hasTable('crossings')) {
                $rows = self::active()->ordered()->get();
                $dataset = [
                    'meta' => $fallback['meta'],
                    'crossings' => $rows->map(fn (self $c) => [
                        ...$c->toPublicPayload(),
                        'asOf' => $c->asOf($fallback),
                    ])->values()->all(),
                ];
                Cache::put(self::CACHE_KEY, $dataset, 300);

                return $dataset;
            }
        } catch (\Throwable $e) {
            Log::warning('crossings DB read failed, falling back to JSON', ['error' => $e->getMessage()]);
        }

        return $fallback;
    }

    /**
     * The day this row's facts date from: its last edit, or the snapshot's own
     * date while the row is still as it was seeded. A newer file does not
     * change a seeded row, so its newer date is only for a row that agrees.
     *
     * @param  array{meta: array<string, mixed>, crossings: list<array<string, mixed>>}  $snapshot
     */
    private function asOf(array $snapshot): ?string
    {
        $edited = $this->updated_at?->gt($this->created_at) ?? false;
        $seeded = collect($snapshot['crossings'])->firstWhere('slug', $this->slug);

        if ($seeded === null || $edited) {
            return $this->updated_at?->timezone('Asia/Damascus')->toDateString();
        }

        $facts = ['status', 'hours_ar', 'notes_ar'];

        return $this->only($facts) == Arr::only($seeded, $facts)
            ? $seeded['asOf']
            : ($snapshot['meta']['asOf'] ?? null);
    }

    /**
     * @return array<string, mixed>
     */
    public function toPublicPayload(): array
    {
        $meta = is_array($this->meta) ? $this->meta : [];
        $direction = $meta['direction'] ?? null;

        return [
            'id' => $this->id,
            'slug' => $this->slug,
            'name_ar' => $this->name_ar,
            'name_en' => $this->name_en,
            'country' => $this->country,
            'governorate' => $this->governorate,
            'type' => $this->type,
            'status' => $this->status,
            'hours_ar' => $this->hours_ar,
            'notes_ar' => $this->notes_ar,
            'phone' => $this->phone,
            'lat' => $this->lat,
            'lng' => $this->lng,
            'sort_order' => $this->sort_order,
            'meta' => $meta,
            // Backwards-compatible keys matching resources/data/crossings.json
            // The bundled rows are numbered; a row added later is numbered clear of them.
            'n' => (int) ($meta['n'] ?? 1000 + $this->id),
            'name' => $this->name_ar,
            'intl' => self::internationalPhone($this->phone),
            'category' => $this->type,
            'direction' => in_array($direction, self::DIRECTIONS, true) ? $direction : null,
            'lon' => $this->lng,
            'opType' => is_string($meta['opType'] ?? null) ? $meta['opType'] : $this->notes_ar,
            'windows' => self::usableWindows($meta['windows'] ?? null),
            'mapsUrl' => $meta['mapsUrl'] ?? ($this->lat !== null && $this->lng !== null
                ? sprintf('https://maps.google.com/?q=%s,%s', $this->lat, $this->lng)
                : null),
            // The status column is what the admin form edits, so it decides.
            'openingSoon' => $this->status === 'opening_soon',
            'override' => self::usableOverride($meta['override'] ?? null),
        ];
    }

    /**
     * The windows as saved, or none at all when one of them cannot be read:
     * the rest alone could show a crossing closed, or open to trade only.
     *
     * @return list<array<string, mixed>>
     */
    private static function usableWindows(mixed $windows): array
    {
        $clock = fn (mixed $time): bool => is_string($time) && preg_match('/^'.self::CLOCK.'$/', $time) === 1;
        $usable = fn (mixed $win): bool => is_array($win)
            && (! isset($win['label']) || is_string($win['label']))
            && (! isset($win['h24']) || is_bool($win['h24']))
            && (($win['h24'] ?? false) === true || ($clock($win['start'] ?? null) && $clock($win['end'] ?? null)));

        return is_array($windows) && array_is_list($windows) && collect($windows)->every($usable) ? $windows : [];
    }

    /** @return array{status?: string, message?: string}|null */
    private static function usableOverride(mixed $override): ?array
    {
        if (! is_array($override)) {
            return null;
        }

        return array_filter([
            'status' => in_array($override['status'] ?? null, ['open', 'closed'], true) ? $override['status'] : null,
            'message' => is_string($override['message'] ?? null) ? $override['message'] : null,
        ]) ?: null;
    }

    /** The digits a WhatsApp link needs: `0989 860 267` and `+963 989 860 267` are both 963989860267. */
    private static function internationalPhone(?string $phone): ?string
    {
        $digits = preg_replace(['/\D+/', '/^00/', '/^0/'], ['', '', '963'], (string) $phone);

        return $digits === '' ? null : $digits;
    }

    /**
     * The bundled snapshot in the shape of the table's rows: what the
     * seeder loads, and the answer while the table cannot be read.
     *
     * @return array{meta: array<string, mixed>, crossings: list<array<string, mixed>>}
     */
    public static function fromJsonFallback(): array
    {
        $path = resource_path('data/crossings.json');
        if (! is_file($path)) {
            return ['meta' => [], 'crossings' => []];
        }

        $decoded = json_decode((string) file_get_contents($path), true);
        if (! is_array($decoded)) {
            return ['meta' => [], 'crossings' => []];
        }

        $rows = [];
        foreach ($decoded['crossings'] ?? [] as $index => $item) {
            if (! is_array($item) || empty($item['slug'])) {
                continue;
            }

            $windows = is_array($item['windows'] ?? null) ? $item['windows'] : [];
            $openingSoon = (bool) ($item['openingSoon'] ?? false);
            $override = is_array($item['override'] ?? null) ? $item['override'] : null;

            $status = $openingSoon
                ? 'opening_soon'
                : (string) ($override['status'] ?? 'open');

            $rows[] = [
                'id' => null,
                'slug' => (string) $item['slug'],
                'name_ar' => (string) ($item['name'] ?? ''),
                'name_en' => null,
                'country' => $item['country'] ?? null,
                'governorate' => null,
                'type' => (string) ($item['category'] ?? 'crossing'),
                'status' => $status,
                'hours_ar' => self::formatWindowsAr($windows),
                'notes_ar' => $item['opType'] ?? null,
                'phone' => isset($item['intl']) ? (string) $item['intl'] : null,
                'lat' => isset($item['lat']) ? (float) $item['lat'] : null,
                'lng' => isset($item['lon']) ? (float) $item['lon'] : null,
                'sort_order' => (int) ($item['n'] ?? ($index + 1)),
                'meta' => [
                    'n' => $item['n'] ?? ($index + 1),
                    'direction' => $item['direction'] ?? null,
                    'opType' => $item['opType'] ?? null,
                    'windows' => $windows,
                    'mapsUrl' => $item['mapsUrl'] ?? null,
                    'openingSoon' => $openingSoon,
                    'override' => $override,
                ],
                'n' => $item['n'] ?? ($index + 1),
                'name' => (string) ($item['name'] ?? ''),
                'intl' => isset($item['intl']) ? (string) $item['intl'] : null,
                'category' => (string) ($item['category'] ?? 'crossing'),
                'direction' => $item['direction'] ?? null,
                'lon' => isset($item['lon']) ? (float) $item['lon'] : null,
                'opType' => $item['opType'] ?? null,
                'windows' => $windows,
                'mapsUrl' => $item['mapsUrl'] ?? null,
                'openingSoon' => $openingSoon,
                'override' => $override,
                'asOf' => $item['asOf'] ?? $decoded['meta']['asOf'] ?? null,
            ];
        }

        return [
            'meta' => is_array($decoded['meta'] ?? null) ? $decoded['meta'] : [],
            'crossings' => $rows,
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $windows
     */
    public static function formatWindowsAr(array $windows): ?string
    {
        if ($windows === []) {
            return null;
        }

        $parts = [];
        foreach ($windows as $win) {
            if (! is_array($win)) {
                continue;
            }
            $label = ! empty($win['label']) ? trim((string) $win['label']).': ' : '';
            if (! empty($win['h24'])) {
                $parts[] = $label.'على مدار الساعة';
            } elseif (! empty($win['start']) && ! empty($win['end'])) {
                $parts[] = $label.$win['start'].' - '.$win['end'];
            }
        }

        return $parts === [] ? null : implode(' | ', $parts);
    }

    /**
     * The windows `formatWindowsAr()` would write as this text, with «يومياً»
     * allowed before the hours. Text that says anything else gives none.
     *
     * @return list<array<string, mixed>>
     */
    private static function windowsFromText(?string $text): array
    {
        $pattern = '/^(?:(?<label>[^:\d]+):\s*)?(?:يومي[اً]{1,2}\s+)?(?:(?<h24>على مدار الساعة)|(?<start>'.self::CLOCK.')\s*[-–]\s*(?<end>'.self::CLOCK.'))$/u';
        $windows = [];
        foreach (explode('|', (string) $text) as $part) {
            if (preg_match($pattern, trim($part), $m, PREG_UNMATCHED_AS_NULL) !== 1) {
                return [];
            }
            $windows[] = [
                ...($m['label'] !== null ? ['label' => trim($m['label'])] : []),
                ...($m['h24'] !== null ? ['h24' => true] : ['start' => $m['start'], 'end' => $m['end']]),
            ];
        }

        return $windows;
    }
}
