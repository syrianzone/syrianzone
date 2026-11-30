<?php

namespace App\Services\Wildlife;

use App\Exceptions\Wildlife\WildlifeActionException;
use App\Models\WildlifeSpecies;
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
}
