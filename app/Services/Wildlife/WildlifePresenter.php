<?php

namespace App\Services\Wildlife;

use App\Models\WildlifeSpecies;
use App\Support\ApiDocs\FreeFormJson;
use App\Support\JsonMap;
use Illuminate\Support\Collection;

/**
 * The shape the wildlife MCP tools and admin API return for a species: a
 * summary for lists and moves, and the full detail (record, draft and who
 * wrote and published them) for everything else.
 */
final class WildlifePresenter
{
    /**
     * @return array{
     *     slug: string,
     *     name_ar: string|null,
     *     name_en: string|null,
     *     scientific: string|null,
     *     group: string|null,
     *     syria_status: string|null,
     *     iucn_category: string|null,
     *     state: string,
     *     has_draft: bool,
     *     version: int,
     *     position: int,
     *     url: string|null
     * }
     */
    public function summary(WildlifeSpecies $species): array
    {
        $shown = $species->record ?? $species->draft ?? [];

        return [
            'slug' => $species->slug,
            'name_ar' => $shown['nameAr'] ?? null,
            'name_en' => $shown['nameEn'] ?? null,
            'scientific' => $shown['scientific'] ?? null,
            'group' => $shown['group'] ?? null,
            'syria_status' => $shown['syriaStatus'] ?? null,
            'iucn_category' => $shown['iucn']['category'] ?? null,
            'state' => $species->state(),
            'has_draft' => $species->draft !== null,
            'version' => (int) $species->version,
            'position' => (int) $species->position,
            'url' => $species->isPublic() ? url('/wild/'.$species->slug) : null,
        ];
    }

    /**
     * @param  Collection<int, WildlifeSpecies>  $species
     * @return list<array{
     *     slug: string,
     *     name_ar: string|null,
     *     name_en: string|null,
     *     scientific: string|null,
     *     group: string|null,
     *     syria_status: string|null,
     *     iucn_category: string|null,
     *     state: string,
     *     has_draft: bool,
     *     version: int,
     *     position: int,
     *     url: string|null
     * }>
     */
    public function summaries(Collection $species): array
    {
        return $species->map(fn (WildlifeSpecies $item): array => $this->summary($item))->values()->all();
    }

    /**
     * `record` and `draft` are complete wildlife guide records validated by WildlifeRules::errors().
     *
     * @return array{
     *     slug: string,
     *     name_ar: string|null,
     *     name_en: string|null,
     *     scientific: string|null,
     *     group: string|null,
     *     syria_status: string|null,
     *     iucn_category: string|null,
     *     state: string,
     *     has_draft: bool,
     *     version: int,
     *     position: int,
     *     url: string|null,
     *     record: FreeFormJson|null,
     *     draft: FreeFormJson|null,
     *     draft_updated_by: string|null,
     *     draft_updated_at: string|null,
     *     published_by: string|null,
     *     published_at: string|null
     * }
     */
    public function detail(WildlifeSpecies $species): array
    {
        $species->loadMissing('draftAuthor:id,name', 'publisher:id,name');

        return [
            ...$this->summary($species),
            'record' => is_array($species->record) ? JsonMap::of($species->record) : null,
            'draft' => is_array($species->draft) ? JsonMap::of($species->draft) : null,
            'draft_updated_by' => $species->draftAuthor?->name,
            'draft_updated_at' => $species->draft_updated_at?->toIso8601String(),
            'published_by' => $species->publisher?->name,
            'published_at' => $species->published_at?->toIso8601String(),
        ];
    }
}
