<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\CompassFigure;
use App\Services\Compass\CompassAdminStats;
use App\Services\Compass\CompassEditor;
use App\Services\Compass\CompassRoster;
use App\Services\Compass\CompassRules;
use App\Support\Auth\Actor;
use App\Support\Compass\CompassStats;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Http\Request;

/**
 * Admin area for the compass: anonymised statistics (read-only) plus the CRUD
 * that manages the character/personality roster.
 *
 * Statistics only count rows explicitly submitted for statistics (`stats_consent`
 * true, `user_id` null), so the numbers cannot be traced back to a person. The
 * roster is disabled by default; only enabled figures are handed to the client.
 */
class CompassAdminController extends Controller
{
    public function __construct(
        private readonly CompassEditor $editor,
        private readonly CompassRoster $roster,
        private readonly CompassAdminStats $adminStats,
        private readonly CompassRules $rules,
    ) {}

    /** Selectable persona icons. Mirrors the map in components/SpectrumIcon.tsx. */
    public const PERSONA_ICONS = [
        'Wrench', 'Landmark', 'MoonStar', 'Flag', 'Globe',
        'Scale', 'HeartHandshake', 'Puzzle', 'ScrollText', 'Shield',
    ];

    public function renderIndex(Request $request)
    {
        $user = $request->user();

        if (! $user?->hasPermission(PermissionCatalogue::COMPASS_STATS)) {
            if ($user?->hasPermission(PermissionCatalogue::COMPASS_FIGURES)) {
                return redirect('/admin/compass/figures');
            }

            if ($user?->hasPermission(PermissionCatalogue::COMPASS_PERSONAS)) {
                return redirect('/admin/compass/personas');
            }

            abort(403);
        }

        return inertia('Admin/Compass/Index', [
            'stats' => $this->adminStats->summary(),
            'personas' => $this->roster->personaNames(),
            'canManageFigures' => $user->hasPermission(PermissionCatalogue::COMPASS_FIGURES),
            'canManagePersonas' => $user->hasPermission(PermissionCatalogue::COMPASS_PERSONAS),
        ]);
    }

    public function renderFigures(Request $request)
    {
        return inertia('Admin/Compass/Figures', [
            'figures' => $this->roster->adminFigures(),
            'categories' => CompassFigure::CATEGORIES,
            'canViewStats' => (bool) $request->user()?->hasPermission(PermissionCatalogue::COMPASS_STATS),
        ]);
    }

    /**
     * The figure roster as JSON, beside the page's Inertia props.
     *
     * @response array{data: list<array{id: int, name: string, category: string, align: string, positions: array<string, float|null>, imagePath: string|null, imageUrl: string|null, enabled: bool, sortOrder: int}>}
     */
    public function figuresList()
    {
        return Envelope::make($this->roster->adminFigures());
    }

    public function storeFigure(Request $request)
    {
        $data = $request->validate($this->rules->figure());

        $figure = $this->editor->createFigure(Actor::fromRequest($request), [
            ...$data,
            'positions' => CompassEditor::positions($data['positions'] ?? []),
        ]);

        return Envelope::make($figure->toAdminPayload(), 201);
    }

    public function updateFigure(Request $request, $id)
    {
        $figure = $this->roster->findFigureOrFail($id);
        $data = $request->validate($this->rules->figure($figure));

        $figure = $this->editor->updateFigure(Actor::fromRequest($request), $figure, [
            'name' => $data['name'],
            'category' => $data['category'],
            'align' => $data['align'] ?? 'neutral',
            'positions' => CompassEditor::positions($data['positions'] ?? []),
            'image_url' => $data['image_url'] ?? null,
            'image_path' => $data['image_path'] ?? null,
            'enabled' => (bool) ($data['enabled'] ?? $figure->enabled),
            'sort_order' => (int) ($data['sort_order'] ?? $figure->sort_order),
        ]);

        return Envelope::make($figure->toAdminPayload());
    }

    public function destroyFigure(Request $request, $id)
    {
        // The portrait goes too, when no other figure still uses it.
        $this->editor->deleteFigure(Actor::fromRequest($request), $this->roster->findFigureOrFail($id));

        return Envelope::make(null);
    }

    public function toggleFigure(Request $request, $id)
    {
        $figure = $this->editor->toggleFigure(Actor::fromRequest($request), $this->roster->findFigureOrFail($id));

        return Envelope::make($figure->toAdminPayload());
    }

    /**
     * Upload a portrait. Uses the R2 disk when configured; falls back to the
     * public disk so the manager still works in local development.
     */
    public function uploadFigureImage(Request $request)
    {
        $request->validate($this->rules->figureImage());

        $stored = $this->editor->storeFigureImage(Actor::fromRequest($request), $request->file('image'));

        return Envelope::make($stored);
    }

    public function renderPersonas(Request $request)
    {
        return inertia('Admin/Compass/Personas', [
            'personas' => $this->roster->adminPersonas(),
            'icons' => self::PERSONA_ICONS,
            'canViewStats' => (bool) $request->user()?->hasPermission(PermissionCatalogue::COMPASS_STATS),
        ]);
    }

    /**
     * The persona roster as JSON, beside the page's Inertia props.
     *
     * @response array{data: list<array{id: int, slug: string, name: string, icon: string, short: string, stances: list<string>, factoid: string, center: array<string, float|null>, ranges: array<string, array{min: float, max: float}>, enabled: bool, sortOrder: int}>}
     */
    public function personasList()
    {
        return Envelope::make($this->roster->adminPersonas());
    }

    public function storePersona(Request $request)
    {
        $data = $request->validate($this->rules->persona());

        $persona = $this->editor->createPersona(Actor::fromRequest($request), [
            'name' => $data['name'],
            'icon' => $data['icon'] ?? 'Shield',
            'short' => $data['short'] ?? '',
            'stances' => $this->cleanStances($data['stances'] ?? []),
            'factoid' => $data['factoid'] ?? '',
            'center' => CompassEditor::positions($data['center'] ?? []),
            'ranges' => $this->rangesFromInput($data['ranges'] ?? []),
            'enabled' => (bool) ($data['enabled'] ?? true),
            'sort_order' => (int) ($data['sort_order'] ?? $this->roster->nextPersonaSortOrder()),
        ]);

        return Envelope::make($persona->toAdminPayload(), 201);
    }

    public function updatePersona(Request $request, $id)
    {
        $persona = $this->roster->findPersonaOrFail($id);
        $data = $request->validate($this->rules->persona());

        // `slug` is deliberately immutable: it is written onto stored results.
        $persona = $this->editor->updatePersona(Actor::fromRequest($request), $persona, [
            'name' => $data['name'],
            'icon' => $data['icon'] ?? 'Shield',
            'short' => $data['short'] ?? '',
            'stances' => $this->cleanStances($data['stances'] ?? []),
            'factoid' => $data['factoid'] ?? '',
            'center' => CompassEditor::positions($data['center'] ?? []),
            'ranges' => $this->rangesFromInput($data['ranges'] ?? []),
            'enabled' => (bool) ($data['enabled'] ?? $persona->enabled),
            'sort_order' => (int) ($data['sort_order'] ?? $persona->sort_order),
        ]);

        return Envelope::make($persona->toAdminPayload());
    }

    public function destroyPersona(Request $request, $id)
    {
        $this->editor->deletePersona(Actor::fromRequest($request), $this->roster->findPersonaOrFail($id));

        return Envelope::make(null);
    }

    public function togglePersona(Request $request, $id)
    {
        $persona = $this->editor->togglePersona(Actor::fromRequest($request), $this->roster->findPersonaOrFail($id));

        return Envelope::make($persona->toAdminPayload());
    }

    /**
     * Persona axis windows. A blank row (both bounds empty) is dropped so the
     * persona is unrestricted on that axis.
     *
     * @param  array<string, mixed>  $input
     * @return array<string, array{min: float, max: float}>
     */
    private function rangesFromInput(array $input): array
    {
        $ranges = [];
        foreach (CompassStats::AXIS_IDS as $axis) {
            $row = $input[$axis] ?? null;
            if (! is_array($row)) {
                continue;
            }
            $min = ($row['min'] ?? '') === '' ? null : $row['min'] ?? null;
            $max = ($row['max'] ?? '') === '' ? null : $row['max'] ?? null;
            if ($min === null && $max === null) {
                continue;
            }
            $ranges[$axis] = [
                'min' => round((float) ($min ?? -1), 4),
                'max' => round((float) ($max ?? 1), 4),
            ];
        }

        return $ranges;
    }

    /** @param  array<int, mixed>  $stances */
    private function cleanStances(array $stances): array
    {
        return array_values(array_filter(
            array_map(fn ($s) => is_string($s) ? trim($s) : '', $stances),
            fn (string $s) => $s !== '',
        ));
    }
}
