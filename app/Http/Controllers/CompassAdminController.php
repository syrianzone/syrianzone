<?php

namespace App\Http\Controllers;

use App\Http\Responses\Envelope;
use App\Models\CompassFigure;
use App\Models\CompassPersona;
use App\Models\CompassResult;
use App\Services\Compass\CompassEditor;
use App\Support\Auth\Actor;
use App\Support\Compass\CompassStats;
use App\Support\Permissions\PermissionCatalogue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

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
    public function __construct(private readonly CompassEditor $editor) {}

    private const BLOCS = ['west', 'gulf', 'turkish', 'east', 'neutral'];

    /** Selectable persona icons. Mirrors the map in components/SpectrumIcon.tsx. */
    public const PERSONA_ICONS = [
        'Wrench', 'Landmark', 'MoonStar', 'Flag', 'Globe',
        'Scale', 'HeartHandshake', 'Puzzle', 'ScrollText', 'Shield',
    ];

    public function renderIndex(Request $request)
    {
        return inertia('Admin/Compass/Index', [
            'stats' => $this->stats(),
            'personas' => CompassPersona::query()
                ->orderBy('sort_order')
                ->get(['slug', 'name'])
                ->map(fn ($p) => ['id' => $p->slug, 'name' => $p->name])
                ->all(),
            'canManageFigures' => (bool) $request->user()?->hasPermission(PermissionCatalogue::COMPASS_FIGURES),
            'canManagePersonas' => (bool) $request->user()?->hasPermission(PermissionCatalogue::COMPASS_PERSONAS),
        ]);
    }

    public function renderFigures(Request $request)
    {
        return inertia('Admin/Compass/Figures', [
            'figures' => $this->allFigures(),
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
        return Envelope::make($this->allFigures());
    }

    public function storeFigure(Request $request)
    {
        $data = $request->validate($this->figureRules());

        $figure = $this->editor->createFigure(Actor::fromRequest($request), [
            ...$data,
            'positions' => CompassEditor::positions($data['positions'] ?? []),
        ]);

        return Envelope::make($figure->toAdminPayload(), 201);
    }

    public function updateFigure(Request $request, $id)
    {
        $figure = CompassFigure::findOrFail($id);
        $data = $request->validate($this->figureRules($figure));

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
        $this->editor->deleteFigure(Actor::fromRequest($request), CompassFigure::findOrFail($id));

        return Envelope::make(null);
    }

    public function toggleFigure(Request $request, $id)
    {
        $figure = $this->editor->toggleFigure(Actor::fromRequest($request), CompassFigure::findOrFail($id));

        return Envelope::make($figure->toAdminPayload());
    }

    /**
     * Upload a portrait. Uses the R2 disk when configured; falls back to the
     * public disk so the manager still works in local development.
     */
    public function uploadFigureImage(Request $request)
    {
        $request->validate([
            'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192', 'dimensions:max_width=4800,max_height=4800'],
        ]);

        $stored = $this->editor->storeFigureImage(Actor::fromRequest($request), $request->file('image'));

        return Envelope::make($stored);
    }

    private function allFigures(): array
    {
        $rows = [];
        foreach (CompassFigure::query()->orderBy('sort_order')->orderBy('id')->get() as $row) {
            $rows[] = $row->toAdminPayload();
        }

        return $rows;
    }

    /**
     * @return array<string, mixed>
     */
    private function figureRules(?CompassFigure $figure = null): array
    {
        return [
            'name' => ['required', 'string', 'max:255', Rule::unique('compass_figures', 'name')->ignore($figure?->id)],
            'category' => ['required', Rule::in(CompassFigure::CATEGORIES)],
            'align' => ['nullable', 'string', 'max:64'],
            'enabled' => ['boolean'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'image_url' => ['nullable', 'string', 'max:2048'],
            'image_path' => ['nullable', 'string', 'max:1024'],
            'positions' => ['required', 'array'],
            'positions.*' => ['nullable', 'numeric', 'min:-1', 'max:1'],
        ];
    }

    public function renderPersonas(Request $request)
    {
        return inertia('Admin/Compass/Personas', [
            'personas' => $this->allPersonas(),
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
        return Envelope::make($this->allPersonas());
    }

    public function storePersona(Request $request)
    {
        $data = $request->validate($this->personaRules());

        $persona = $this->editor->createPersona(Actor::fromRequest($request), [
            'name' => $data['name'],
            'icon' => $data['icon'] ?? 'Shield',
            'short' => $data['short'] ?? '',
            'stances' => $this->cleanStances($data['stances'] ?? []),
            'factoid' => $data['factoid'] ?? '',
            'center' => CompassEditor::positions($data['center'] ?? []),
            'ranges' => $this->rangesFromInput($data['ranges'] ?? []),
            'enabled' => (bool) ($data['enabled'] ?? true),
            'sort_order' => (int) ($data['sort_order'] ?? ((int) CompassPersona::max('sort_order')) + 1),
        ]);

        return Envelope::make($persona->toAdminPayload(), 201);
    }

    public function updatePersona(Request $request, $id)
    {
        $persona = CompassPersona::findOrFail($id);
        $data = $request->validate($this->personaRules());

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
        $this->editor->deletePersona(Actor::fromRequest($request), CompassPersona::findOrFail($id));

        return Envelope::make(null);
    }

    public function togglePersona(Request $request, $id)
    {
        $persona = $this->editor->togglePersona(Actor::fromRequest($request), CompassPersona::findOrFail($id));

        return Envelope::make($persona->toAdminPayload());
    }

    private function allPersonas(): array
    {
        $rows = [];
        foreach (CompassPersona::query()->orderBy('sort_order')->orderBy('id')->get() as $row) {
            $rows[] = $row->toAdminPayload();
        }

        return $rows;
    }

    /**
     * @return array<string, mixed>
     */
    private function personaRules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'icon' => ['nullable', 'string', 'max:64'],
            'short' => ['nullable', 'string', 'max:600'],
            'factoid' => ['nullable', 'string', 'max:4000'],
            'stances' => ['nullable', 'array', 'max:12'],
            'stances.*' => ['nullable', 'string', 'max:120'],
            'enabled' => ['boolean'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:100000'],
            'center' => ['present', 'array'],
            'center.*' => ['nullable', 'numeric', 'min:-1', 'max:1'],
            'ranges' => ['nullable', 'array'],
            'ranges.*' => ['nullable', 'array:min,max'],
            'ranges.*.min' => ['nullable', 'numeric', 'min:-1', 'max:1'],
            'ranges.*.max' => ['nullable', 'numeric', 'min:-1', 'max:1'],
        ];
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

    /**
     * @return array<string, mixed>
     */
    private function stats(): array
    {
        $base = fn () => CompassResult::query()
            ->whereNull('user_id')
            ->where('stats_consent', true);

        // Shared with the public page: totals, per-scope axis averages, persona
        // distribution and per-question answer counts, all read from the one
        // running tally (CompassStats::tally) rather than by walking every run.
        $tally = CompassStats::tally();
        $core = CompassStats::present($tally);

        // One pass for the averages and both trailing windows.
        $summary = $base()
            ->selectRaw(
                'avg(consistency) as consistency, avg(answered) as answered, '
                .'sum(case when created_at >= ? then 1 else 0 end) as last7, '
                .'sum(case when created_at >= ? then 1 else 0 end) as last30',
                [now()->subDays(7), now()->subDays(30)]
            )
            ->toBase()
            ->first();
        $avg = $summary;

        return array_merge($core, [
            'last7' => (int) ($summary->last7 ?? 0),
            'last30' => (int) ($summary->last30 ?? 0),
            'alignTotals' => $this->alignTotals($tally['align']),
            'avgConsistency' => $avg?->consistency !== null ? round((float) $avg->consistency, 3) : null,
            'avgAnswered' => $avg?->answered !== null ? round((float) $avg->answered, 1) : null,
            'daily' => $this->daily($base),
            'recent' => $base()
                ->latest('id')
                ->limit(20)
                ->get(['id', 'created_at', 'version', 'spectrum', 'consistency', 'answered', 'top_score'])
                ->map(fn ($row) => [
                    'id' => $row->id,
                    'createdAt' => $row->created_at?->toIso8601String(),
                    'version' => $row->version,
                    'spectrum' => $row->spectrum,
                    'consistency' => $row->consistency,
                    'answered' => $row->answered,
                    'topScore' => $row->top_score,
                ])
                ->all(),
        ]);
    }

    /**
     * Summed per-bloc alignment weight across every anonymous run.
     *
     * @param  array<string, float>  $summed  Every key seen in a run's `align`, summed.
     * @return array<string, float>
     */
    private function alignTotals(array $summed): array
    {
        $totals = array_fill_keys(self::BLOCS, 0.0);

        foreach (self::BLOCS as $bloc) {
            $totals[$bloc] = (float) ($summed[$bloc] ?? 0.0);
        }

        return $totals;
    }

    /**
     * A zero-filled daily series for the trailing 30 days, so the chart has a
     * point for quiet days too.
     *
     * @param  callable(): Builder  $base
     * @return array<int, array{date: string, count: int}>
     */
    private function daily(callable $base): array
    {
        $column = DB::connection()->getDriverName() === 'sqlite'
            ? "strftime('%Y-%m-%d', created_at)"
            : 'date(created_at)';

        $raw = $base()
            ->where('created_at', '>=', now()->subDays(29)->startOfDay())
            ->selectRaw("{$column} as d, count(*) as c")
            ->groupBy('d')
            ->pluck('c', 'd');

        $series = [];
        for ($i = 29; $i >= 0; $i--) {
            $date = now()->subDays($i)->toDateString();
            $series[] = ['date' => $date, 'count' => (int) ($raw[$date] ?? 0)];
        }

        return $series;
    }
}
