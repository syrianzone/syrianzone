<?php

namespace App\Services\Ghars;

use App\Models\GharsPlant;
use App\Services\Governorates\GovernorateGeometry;
use App\Support\Facts;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * The published plants of the Ghars guide (the `ghars_plants` table), and the
 * props of `/ghars`, `/ghars/advisor`, `/ghars/{slug}` and governorate pages
 * built from them. Each page receives only the slice of fields it renders.
 */
final class GharsData
{
    /** How many other plants a plant page links to. */
    private const RELATED = 3;

    private const GENERATION_KEY = 'ghars:published:generation';

    private const CACHE_TTL = 86400;

    public function __construct(
        private readonly ?GovernorateGeometry $geometry = null,
    ) {}

    private function generation(): string
    {
        return Cache::rememberForever(self::GENERATION_KEY, fn (): string => (string) Str::uuid());
    }

    /**
     * Every public plant record, in the guide's order.
     *
     * @return list<array<string, mixed>>
     */
    public function all(): array
    {
        return Cache::remember('ghars:published:'.$this->generation(), self::CACHE_TTL, fn (): array => GharsPlant::query()
            ->whereNotNull('record')
            ->where('is_hidden', false)
            ->orderBy('position')
            ->orderBy('id')
            ->get(['record'])
            ->map(fn (GharsPlant $plant): array => $plant->record)
            ->values()
            ->all());
    }

    /** Called after a write commits: later reads use a fresh generation. */
    public function forget(): void
    {
        Cache::forever(self::GENERATION_KEY, (string) Str::uuid());
    }

    /** @return array<string, mixed>|null */
    public function find(string $slug): ?array
    {
        foreach ($this->all() as $plant) {
            if (($plant['slug'] ?? null) === $slug) {
                return $plant;
            }
        }

        return null;
    }

    /**
     * The hub (`/ghars`): a compact card per plant, headline counts, open
     * references and any attributed data partners.
     *
     * @return array<string, mixed>
     */
    public function forHub(): array
    {
        $month = (int) now()->format('n');
        $key = 'ghars:hub:'.$this->generation().':m'.$month;

        return Cache::remember($key, self::CACHE_TTL, function () use ($month): array {
            $all = $this->all();
            $urls = [];
            $families = [];
            foreach ($all as $plant) {
                if (! empty($plant['family'])) {
                    $families[$plant['family']] = true;
                }
                foreach ($plant['sources'] as $source) {
                    $urls[$source['url']] = true;
                }
            }

            $meta = Facts::json('ghars')['meta'] ?? [];
            $campaigns = Facts::json('ghars-campaigns')['campaigns'] ?? [];

            return [
                'plants' => array_map(self::card(...), $all),
                'stats' => [
                    'total' => count($all),
                    'native' => count(array_filter($all, fn (array $p): bool => ($p['originInSyria'] ?? '') === 'native')),
                    'plantNow' => count(array_filter(
                        $all,
                        fn (array $p): bool => in_array($month, $p['care']['plantingMonths'] ?? [], true),
                    )),
                    'families' => count($families),
                    'sources' => count($urls),
                ],
                'campaignsCount' => count($campaigns),
                'sources' => array_values($meta['sources'] ?? []),
                'partners' => array_values($meta['partners'] ?? []),
            ];
        });
    }

    /**
     * National & governorate tree-planting campaigns (`/ghars/campaigns`).
     *
     * @return array<string, mixed>
     */
    public function forCampaigns(): array
    {
        $mtime = (int) @filemtime(resource_path('data/ghars-campaigns.json'));

        return Cache::remember('ghars:campaigns:'.$mtime, self::CACHE_TTL, function (): array {
            $file = Facts::json('ghars-campaigns');
            $campaigns = array_values($file['campaigns'] ?? []);
            $govs = [];
            $totalSeedlings = 0;

            foreach ($campaigns as $campaign) {
                $totalSeedlings += (int) ($campaign['seedlingsCount'] ?? 0);
                $govId = (string) ($campaign['governorateId'] ?? '');
                if ($govId !== '' && $govId !== 'syria') {
                    $govs[$govId] = true;
                }
            }

            return [
                'campaigns' => $campaigns,
                'stats' => [
                    'total' => count($campaigns),
                    'active' => count(array_filter(
                        $campaigns,
                        fn (array $c): bool => in_array($c['status'] ?? '', ['active', 'ongoing'], true),
                    )),
                    'totalSeedlings' => $totalSeedlings,
                    'governorates' => count($govs),
                ],
                'lastReviewed' => (string) ($file['meta']['lastReviewed'] ?? ''),
            ];
        });
    }

    /**
     * Syria vegetation cover & monitoring (`/ghars/vegetation`):
     * FAO Land Cover 2024, FAO GIEWS ASIS current conditions, historical loss,
     * plus projected governorate SVG map and raster overlay bounds.
     *
     * @return array<string, mixed>
     */
    public function forVegetation(): array
    {
        $mtime = (int) @filemtime(resource_path('data/ghars-vegetation.json'));

        return Cache::remember('ghars:vegetation:'.$mtime, self::CACHE_TTL, function (): array {
            $data = Facts::json('ghars-vegetation');
            $geometry = $this->geometry ?? app(GovernorateGeometry::class);
            $svgMap = $geometry->svgMap();

            $bounds = $data['landCover']['bounds'] ?? null;
            $rasterBox = null;
            if (is_array($bounds) && count($bounds) === 4) {
                [$lonMin, $latMin, $lonMax, $latMax] = $bounds;
                $topLeft = $geometry->projectPoint((float) $latMax, (float) $lonMin);
                $bottomRight = $geometry->projectPoint((float) $latMin, (float) $lonMax);
                if ($topLeft !== null && $bottomRight !== null) {
                    $rasterBox = [
                        'x' => $topLeft['x'],
                        'y' => $topLeft['y'],
                        'width' => round($bottomRight['x'] - $topLeft['x'], 2),
                        'height' => round($bottomRight['y'] - $topLeft['y'], 2),
                    ];
                }
            }

            return [
                'vegetation' => $data,
                'svgMap' => $svgMap,
                'rasterBox' => $rasterBox,
            ];
        });
    }

    /**
     * The home planting advisor (`/ghars/advisor`): only the scoring fields
     * needed to rank all plants from best to worst in the browser.
     *
     * @return array<string, mixed>
     */
    public function forAdvisor(): array
    {
        $all = $this->all();

        return [
            'plants' => array_map(self::advisorItem(...), $all),
            'month' => (int) now()->format('n'),
        ];
    }

    /**
     * One plant page (`/ghars/{slug}`): the full record and three related cards.
     *
     * @return array{plant: array<string, mixed>, related: list<array<string, mixed>>}|null
     */
    public function forPlant(string $slug): ?array
    {
        $plant = $this->find($slug);
        if ($plant === null) {
            return null;
        }

        return [
            'plant' => $plant,
            'related' => array_map(self::card(...), $this->related($plant)),
        ];
    }

    /**
     * Highlights of plants suited to a governorate, for `/governorates/{id}`.
     *
     * @return list<array{slug: string, nameAr: string, category: string, originInSyria: string, careLevel: string, url: string}>
     */
    public function forGovernorate(string $governorateId, int $limit = 9): array
    {
        $matched = [];
        foreach ($this->all() as $plant) {
            if (! in_array($governorateId, $plant['governorates'] ?? [], true)) {
                continue;
            }
            $matched[] = [
                'slug' => (string) $plant['slug'],
                'nameAr' => (string) $plant['nameAr'],
                'category' => (string) $plant['category'],
                'originInSyria' => (string) $plant['originInSyria'],
                'careLevel' => (string) ($plant['care']['careLevel'] ?? 'beginner'),
                'url' => '/ghars/'.$plant['slug'],
            ];
        }

        // Prioritise native & traditional Syrian plants on governorate pages.
        usort($matched, function (array $a, array $b): int {
            $rank = ['native' => 0, 'traditional' => 1, 'introduced' => 2];

            return ($rank[$a['originInSyria']] ?? 3) <=> ($rank[$b['originInSyria']] ?? 3);
        });

        return array_slice($matched, 0, $limit);
    }

    /**
     * Compact card payload for grid views (excludes full tips, mistakes and sources).
     *
     * @param  array<string, mixed>  $plant
     * @return array<string, mixed>
     */
    public static function card(array $plant): array
    {
        return [
            'slug' => $plant['slug'],
            'nameAr' => $plant['nameAr'],
            'altNamesAr' => $plant['altNamesAr'] ?? [],
            'nameEn' => $plant['nameEn'],
            'scientific' => $plant['scientific'],
            'category' => $plant['category'],
            'originInSyria' => $plant['originInSyria'],
            'care' => [
                'spaces' => $plant['care']['spaces'],
                'sunlight' => $plant['care']['sunlight'],
                'waterNeed' => $plant['care']['waterNeed'],
                'careLevel' => $plant['care']['careLevel'],
                'potFriendly' => $plant['care']['potFriendly'],
                'petAndChildSafe' => $plant['care']['petAndChildSafe'],
            ],
            'image' => [
                'commonsFile' => $plant['image']['commonsFile'],
                'r2Key' => $plant['image']['r2Key'] ?? null,
                // Every photo shown carries its credit (docs/modules/ghars.md).
                'author' => $plant['image']['author'],
                'license' => $plant['image']['license'],
            ],
        ];
    }

    /**
     * Compact payload for the home planting recommendation engine.
     *
     * @param  array<string, mixed>  $plant
     * @return array<string, mixed>
     */
    public static function advisorItem(array $plant): array
    {
        return array_filter([
            ...self::card($plant),
            'climateZones' => $plant['climateZones'],
            'governorates' => $plant['governorates'],
            'climate' => $plant['climate'],
            'care' => $plant['care'],
            'summaryAr' => $plant['summaryAr'],
            'syriaNoteAr' => $plant['syriaNoteAr'] ?? null,
        ], fn (mixed $v): bool => $v !== null);
    }

    /**
     * The plants that follow this one in its category, wrapping round, so every
     * plant is linked from others instead of all linking to the first few.
     *
     * @param  array<string, mixed>  $plant
     * @return list<array<string, mixed>>
     */
    private function related(array $plant): array
    {
        $all = $this->all();
        $index = array_search($plant['slug'], array_column($all, 'slug'), true);
        $rotated = array_merge(array_slice($all, $index + 1), array_slice($all, 0, $index));

        $same = array_values(array_filter($rotated, fn (array $o): bool => $o['category'] === $plant['category']));
        $other = array_values(array_filter($rotated, fn (array $o): bool => $o['category'] !== $plant['category']));

        return array_slice([...$same, ...$other], 0, self::RELATED);
    }
}
