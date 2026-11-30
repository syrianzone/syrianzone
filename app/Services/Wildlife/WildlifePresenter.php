<?php

namespace App\Services\Wildlife;

use App\Models\WildlifeSpecies;

/**
 * The shape the wildlife MCP tools return for a species: a summary for lists
 * and moves, and the full detail (record, draft and who wrote and published
 * them) for everything else.
 */
final class WildlifePresenter
{
    /**
     * @return array<string, mixed>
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
            'version' => $species->version,
            'position' => $species->position,
            'url' => $species->isPublic() ? url('/wild/'.$species->slug) : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function detail(WildlifeSpecies $species): array
    {
        $species->loadMissing('draftAuthor:id,name', 'publisher:id,name');

        return [
            ...$this->summary($species),
            'record' => $species->record,
            'draft' => $species->draft,
            'draft_updated_by' => $species->draftAuthor?->name,
            'draft_updated_at' => $species->draft_updated_at?->toIso8601String(),
            'published_by' => $species->publisher?->name,
            'published_at' => $species->published_at?->toIso8601String(),
        ];
    }
}
