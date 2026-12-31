<?php

namespace App\Services\Wildlife;

use App\Exceptions\Wildlife\WildlifeActionException;
use App\Models\WildlifeSpecies;
use App\Support\Facts;
use App\Support\Seo\Preview\Resolvers\WildSpeciesPreview;
use Illuminate\Support\Collection;

/**
 * The editors' read side of the wildlife guide: every species, drafts and
 * hidden ones included. The public pages read WildlifeData, which only ever
 * sees published records.
 */
final class WildlifeDirectory
{
    /**
     * @throws WildlifeActionException<404> notFound
     */
    public function speciesOrFail(string $slug): WildlifeSpecies
    {
        return WildlifeSpecies::where('slug', $slug)->first() ?? throw WildlifeActionException::notFound($slug);
    }

    /**
     * Every species in the guide's order, narrowed by the editors' filters: a
     * state (draft, published, hidden), whether an edit is waiting, a group,
     * and a case-insensitive search over the slug and the names. A filter
     * left null is not applied. The group and names are read from the
     * published record, or from the draft of a species never published.
     *
     * @return Collection<int, WildlifeSpecies>
     */
    public function search(?string $state = null, ?bool $hasDraft = null, ?string $group = null, string $query = ''): Collection
    {
        $query = mb_strtolower(trim($query));

        return WildlifeSpecies::query()->orderBy('position')->orderBy('id')->get()
            ->filter(function (WildlifeSpecies $species) use ($state, $hasDraft, $group, $query): bool {
                $shown = $species->record ?? $species->draft ?? [];

                if ($state !== null && $species->state() !== $state) {
                    return false;
                }
                if ($hasDraft !== null && ($species->draft !== null) !== $hasDraft) {
                    return false;
                }
                if ($group !== null && ($shown['group'] ?? null) !== $group) {
                    return false;
                }

                return $query === '' || str_contains(mb_strtolower(implode(' ', [
                    $species->slug,
                    $shown['nameAr'] ?? null,
                    $shown['nameEn'] ?? null,
                    $shown['scientific'] ?? null,
                ])), $query);
            })
            ->values();
    }

    /**
     * Controlled vocabularies and a starter template for editing wildlife species.
     *
     * @return array{
     *     groups: list<string>,
     *     syria_statuses: array<string, string>,
     *     iucn_categories: array<string, string>,
     *     habitats: list<string>,
     *     governorates: list<array{id: string, name_ar: string}>,
     *     photo_license_pattern: string,
     *     template: array{
     *         slug: string,
     *         nameAr: string,
     *         altNamesAr: list<string>,
     *         nameEn: string,
     *         scientific: string,
     *         group: string,
     *         iucn: array{category: string, url: string},
     *         syriaStatus: string,
     *         statusNoteAr: string,
     *         habitats: list<string>,
     *         governorates: list<string>,
     *         summaryAr: string,
     *         summarySources: list<int>,
     *         factsAr: list<array{text: string, sources: list<int>}>,
     *         threatsAr: list<array{text: string, sources: list<int>}>,
     *         image: array{commonsFile: string, author: string, license: string, licenseUrl: string|null, captionAr: string, r2Key: string|null},
     *         sources: list<array{title: string, url: string}>,
     *         lastReviewed: string
     *     }
     * }
     */
    public function options(): array
    {
        return [
            'groups' => WildlifeRules::GROUPS,
            'syria_statuses' => WildSpeciesPreview::statusLabels(),
            'iucn_categories' => WildSpeciesPreview::iucnLabels(),
            'habitats' => WildlifeRules::HABITATS,
            'governorates' => collect(Facts::governorates())
                ->map(static fn (array $g): array => ['id' => (string) $g['id'], 'name_ar' => (string) $g['name_ar']])
                ->values()
                ->all(),
            'photo_license_pattern' => WildlifeRules::LICENSE,
            'template' => [
                'slug' => 'arabian-oryx',
                'nameAr' => 'المها العربي',
                'altNamesAr' => [],
                'nameEn' => 'Arabian oryx',
                'scientific' => 'Oryx leucoryx',
                'group' => 'mammal',
                'iucn' => ['category' => 'VU', 'url' => 'https://www.iucnredlist.org/species/15569/50191626'],
                'syriaStatus' => 'extinct-in-syria',
                'statusNoteAr' => '',
                'habitats' => ['steppe'],
                'governorates' => ['homs'],
                'summaryAr' => '',
                'summarySources' => [0, 1],
                'factsAr' => [['text' => '', 'sources' => [0]]],
                'threatsAr' => [],
                'image' => [
                    'commonsFile' => '',
                    'author' => '',
                    'license' => 'CC BY-SA 4.0',
                    'licenseUrl' => 'https://creativecommons.org/licenses/by-sa/4.0',
                    'captionAr' => '',
                    'r2Key' => null,
                ],
                'sources' => [
                    ['title' => '', 'url' => 'https://'],
                    ['title' => 'IUCN Red List', 'url' => 'https://www.iucnredlist.org/species/0/0'],
                ],
                'lastReviewed' => now()->toDateString(),
            ],
        ];
    }
}
