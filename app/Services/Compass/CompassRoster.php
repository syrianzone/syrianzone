<?php

namespace App\Services\Compass;

use App\Models\CompassFigure;
use App\Models\CompassPersona;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\ModelNotFoundException;

/**
 * The compass roster: the figures runs are matched against and the personas
 * they land in. The public sees only enabled rows; the admin sees all.
 */
class CompassRoster
{
    /**
     * The enabled figures in display order, as the client engine expects them.
     *
     * @return list<array{name: string, category: string, align: string, positions: array<string, float|null>, image: string|null}>
     */
    public function enabledFigures(): array
    {
        return CompassFigure::query()
            ->where('enabled', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get()
            ->map->toFigurePayload()
            ->all();
    }

    /**
     * The enabled personas in display order, as the client engine expects them.
     *
     * @return list<array{id: string, name: string, icon: string, short: string, stances: list<string>, factoid: string, center: array<string, float|null>, ranges: array<string, array{min: float, max: float}>}>
     */
    public function enabledPersonas(): array
    {
        return CompassPersona::query()
            ->where('enabled', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get()
            ->map->toPersonaPayload()
            ->all();
    }

    /**
     * Each persona's slug and name, in display order; only the enabled ones
     * unless `$includeDisabled`.
     *
     * @return list<array{id: string, name: string}>
     */
    public function personaNames(bool $includeDisabled): array
    {
        $names = [];
        foreach (CompassPersona::query()
            ->when(! $includeDisabled, fn ($q) => $q->where('enabled', true))
            ->orderBy('sort_order')
            ->get(['slug', 'name']) as $persona) {
            $names[] = ['id' => (string) $persona->slug, 'name' => (string) $persona->name];
        }

        return $names;
    }

    /**
     * Every figure, as the admin roster shows it.
     *
     * @return list<array{id: int, name: string, category: string, align: string, positions: array<string, float|null>, imagePath: string|null, imageUrl: string|null, enabled: bool, sortOrder: int}>
     */
    public function adminFigures(): array
    {
        $rows = [];
        foreach (CompassFigure::query()->orderBy('sort_order')->orderBy('id')->get() as $row) {
            $rows[] = $row->toAdminPayload();
        }

        return $rows;
    }

    /**
     * Every persona, as the admin roster shows it.
     *
     * @return list<array{id: int, slug: string, name: string, icon: string, short: string, stances: list<string>, factoid: string, center: array<string, float|null>, ranges: array<string, array{min: float, max: float}>, enabled: bool, sortOrder: int}>
     */
    public function adminPersonas(): array
    {
        $rows = [];
        foreach (CompassPersona::query()->orderBy('sort_order')->orderBy('id')->get() as $row) {
            $rows[] = $row->toAdminPayload();
        }

        return $rows;
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findFigureOrFail(int|string $id): CompassFigure
    {
        return CompassFigure::findOrFail($id);
    }

    /**
     * @throws ModelNotFoundException
     */
    public function findPersonaOrFail(int|string $id): CompassPersona
    {
        return CompassPersona::findOrFail($id);
    }

    /** Where a new persona goes when none is given: after the last one. */
    public function nextPersonaSortOrder(): int
    {
        return ((int) CompassPersona::max('sort_order')) + 1;
    }

    /**
     * Figures in display order, optionally of one category or only the
     * enabled ones.
     *
     * @return Collection<int, CompassFigure>
     */
    public function figures(?string $category = null, bool $onlyEnabled = false): Collection
    {
        return CompassFigure::query()
            ->when($category !== null, fn ($q) => $q->where('category', $category))
            ->when($onlyEnabled, fn ($q) => $q->where('enabled', true))
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();
    }

    /**
     * Personas in display order, optionally only the enabled ones.
     *
     * @return Collection<int, CompassPersona>
     */
    public function personas(bool $onlyEnabled = false): Collection
    {
        return CompassPersona::query()
            ->when($onlyEnabled, fn ($q) => $q->where('enabled', true))
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();
    }

    /** A figure by id, or null. */
    public function findFigure(int|string $id): ?CompassFigure
    {
        return CompassFigure::find($id);
    }
}
