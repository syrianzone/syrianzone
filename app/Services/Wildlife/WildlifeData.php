<?php

namespace App\Services\Wildlife;

use App\Models\WildlifeSpecies;
use App\Support\ArabicSearch;
use App\Support\Facts;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

/**
 * The published species of the wildlife guide (the `wildlife_species` table),
 * and the props of `/wild` and `/wild/{slug}` built from them, so each page
 * receives only what it renders instead of the whole guide shipping in the
 * JavaScript bundle. Drafts and hidden species never reach this class's
 * callers: the pages, share cards, sitemaps and governorate pages.
 */
final class WildlifeData
{
    /** How many other species a species page links to. */
    private const RELATED = 3;

    private const THREATENED = WildlifeRules::THREATENED;

    private const GONE = WildlifeRules::GONE;

    /**
     * The cached list lives under a key that names a generation, and every
     * write starts a new generation after it commits (forget()). A reader that
     * queried the old rows just before a write cannot overwrite the new list:
     * it fills the old generation's key, which no one reads any more. The
     * lifetime only bounds how long such a dead entry lingers.
     */
    private const GENERATION_KEY = 'wildlife:published:generation';

    private const CACHE_TTL = 86400;

    /**
     * Every public species record, in the guide's order.
     *
     * @return list<array<string, mixed>>
     */
    public function all(): array
    {
        $generation = Cache::rememberForever(self::GENERATION_KEY, fn (): string => (string) Str::uuid());

        return Cache::remember('wildlife:published:'.$generation, self::CACHE_TTL, fn (): array => WildlifeSpecies::query()
            ->whereNotNull('record')
            ->where('is_hidden', false)
            ->orderBy('position')
            ->orderBy('id')
            ->get(['record'])
            ->map(fn (WildlifeSpecies $species): array => $species->record)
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
        foreach ($this->all() as $species) {
            if (($species['slug'] ?? null) === $slug) {
                return $species;
            }
        }

        return null;
    }

    /**
     * The hub: a card per species, the headline counts and the main references.
     *
     * The shape is the documented contract of the public API too (see
     * DocumentedArrayShapeExtension); WildlifeRules holds every record to it.
     *
     * @return array{species: list<array{slug: string, nameAr: string, altNamesAr: list<string>, nameEn: string, scientific: string, subspecies?: string, group: string, iucn: array{category: string}, syriaStatus: string, image: array{commonsFile: string, r2Key: string|null}}>, stats: array{total: int, threatened: int, sources: int}, sources: list<array{title: string, url: string}>}
     */
    public function forHub(): array
    {
        $all = $this->all();
        $urls = [];
        foreach ($all as $species) {
            foreach ($species['sources'] as $source) {
                $urls[$source['url']] = true;
            }
        }

        return [
            'species' => array_map(self::card(...), $all),
            'stats' => [
                'total' => count($all),
                'threatened' => count(array_filter($all, fn (array $s): bool => in_array($s['iucn']['category'], self::THREATENED, true))),
                'sources' => count($urls),
            ],
            'sources' => array_values(Facts::json('wildlife')['meta']['sources'] ?? []),
        ];
    }

    /**
     * The hub with its species cards narrowed for the public API: by group,
     * by status (the Red List category or the status in Syria), and by an
     * Arabic-folded search over the names. The counts and sources stay whole.
     *
     * @return array{species: list<array{slug: string, nameAr: string, altNamesAr: list<string>, nameEn: string, scientific: string, subspecies?: string, group: string, iucn: array{category: string}, syriaStatus: string, image: array{commonsFile: string, r2Key: string|null}}>, stats: array{total: int, threatened: int, sources: int}, sources: list<array{title: string, url: string}>}
     */
    public function filteredHub(string $query = '', string $group = '', string $status = ''): array
    {
        $hub = $this->forHub();
        $folded = ArabicSearch::fold($query);

        $hub['species'] = array_values(array_filter($hub['species'], function (array $card) use ($folded, $group, $status): bool {
            if ($group !== '' && $card['group'] !== $group) {
                return false;
            }
            if ($status !== '' && $card['iucn']['category'] !== $status && $card['syriaStatus'] !== $status) {
                return false;
            }
            if ($folded === '') {
                return true;
            }

            return str_contains(ArabicSearch::fold(implode(' ', [
                $card['slug'],
                $card['nameAr'],
                implode(' ', $card['altNamesAr']),
                $card['nameEn'],
                $card['scientific'],
                $card['subspecies'] ?? '',
            ])), $folded);
        }));

        return $hub;
    }

    /**
     * One species page: the full record and the cards of the species it links to.
     *
     * @return array{species: array{slug: string, nameAr: string, altNamesAr: list<string>, nameEn: string, scientific: string, subspecies?: string, group: string, iucn: array{category: string, url: string}, iucnNoteAr?: string, syriaStatus: string, statusNoteAr?: string, habitats: list<string>, governorates: list<string>, summaryAr: string, summarySources: list<int>, factsAr: list<array{text: string, sources: list<int>}>, threatsAr: list<array{text: string, sources: list<int>}>, image: array{commonsFile: string, author: string, license: string, licenseUrl?: string|null, captionAr: string, r2Key: string|null}, sources: list<array{title: string, url: string}>, lastReviewed: string}, related: list<array{slug: string, nameAr: string, altNamesAr: list<string>, nameEn: string, scientific: string, subspecies?: string, group: string, iucn: array{category: string}, syriaStatus: string, image: array{commonsFile: string, r2Key: string|null}}>}|null
     */
    public function forSpecies(string $slug): ?array
    {
        $species = $this->find($slug);
        if ($species === null) {
            return null;
        }

        return [
            'species' => $species,
            'related' => array_map(self::card(...), $this->related($species)),
        ];
    }

    /**
     * The species with a documented record in a governorate, for its page.
     *
     * @return list<array{slug: string, nameAr: string, group: string, syriaStatus: string, historical: bool, url: string}>
     */
    public function forGovernorate(string $governorateId): array
    {
        $matched = [];
        foreach ($this->all() as $species) {
            if (! in_array($governorateId, $species['governorates'] ?? [], true)) {
                continue;
            }
            $matched[] = [
                'slug' => (string) $species['slug'],
                'nameAr' => (string) $species['nameAr'],
                'group' => (string) $species['group'],
                'syriaStatus' => (string) $species['syriaStatus'],
                'historical' => in_array($species['syriaStatus'], self::GONE, true),
                'url' => '/wild/'.$species['slug'],
            ];
        }

        return $matched;
    }

    /**
     * What a card in a grid needs, and nothing more.
     *
     * @param  array<string, mixed>  $species
     * @return array{slug: string, nameAr: string, altNamesAr: list<string>, nameEn: string, scientific: string, subspecies?: string, group: string, iucn: array{category: string}, syriaStatus: string, image: array{commonsFile: string, r2Key: string|null}}
     */
    public static function card(array $species): array
    {
        return array_filter([
            'slug' => $species['slug'],
            'nameAr' => $species['nameAr'],
            'altNamesAr' => $species['altNamesAr'] ?? [],
            'nameEn' => $species['nameEn'],
            'scientific' => $species['scientific'],
            'subspecies' => $species['subspecies'] ?? null,
            'group' => $species['group'],
            'iucn' => ['category' => $species['iucn']['category']],
            'syriaStatus' => $species['syriaStatus'],
            'image' => [
                'commonsFile' => $species['image']['commonsFile'],
                'r2Key' => $species['image']['r2Key'] ?? null,
            ],
        ], fn (mixed $v): bool => $v !== null);
    }

    /**
     * The species that follow this one in its group, wrapping round, so every
     * page in a group is linked from others instead of all linking to its
     * first few; topped up from the other groups when the group is small.
     *
     * @param  array<string, mixed>  $species
     * @return list<array<string, mixed>>
     */
    private function related(array $species): array
    {
        $all = $this->all();
        $index = array_search($species['slug'], array_column($all, 'slug'), true);
        $rotated = array_merge(array_slice($all, $index + 1), array_slice($all, 0, $index));

        $same = array_values(array_filter($rotated, fn (array $o): bool => $o['group'] === $species['group']));
        $other = array_values(array_filter($rotated, fn (array $o): bool => $o['group'] !== $species['group']));

        return array_slice([...$same, ...$other], 0, self::RELATED);
    }
}
