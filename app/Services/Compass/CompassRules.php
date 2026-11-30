<?php

namespace App\Services\Compass;

use App\Models\CompassFigure;
use Illuminate\Validation\Rule;

/**
 * Validation rules for the compass: the roster editor's, and the runs
 * visitors save, share and submit for the statistics.
 */
final class CompassRules
{
    /** The quiz lengths a run can have. */
    private const VERSIONS = 'in:short,standard,full';

    /**
     * A figure, new or edited; its name stays unique among the others.
     *
     * @return array<string, mixed>
     */
    public function figure(?CompassFigure $figure = null): array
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

    /**
     * A figure's portrait upload.
     *
     * @return array<string, mixed>
     */
    public function figureImage(): array
    {
        return [
            'image' => ['required', 'image', 'mimes:jpg,jpeg,png,webp', 'max:8192', 'dimensions:max_width=4800,max_height=4800'],
        ];
    }

    /**
     * A persona, new or edited.
     *
     * @return array<string, mixed>
     */
    public function persona(): array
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
     * A run a signed-in user saves to their history.
     *
     * @return array<string, string>
     */
    public function savedRun(): array
    {
        return [
            'version' => 'required|'.self::VERSIONS,
            'answers' => 'required|array',
            'scores' => 'required|array',
            'align' => 'required|array',
            'topFigure' => 'nullable|string|max:255',
            'topScore' => 'nullable|numeric|min:0|max:1',
            'spectrum' => 'nullable|string|max:64',
            'consistency' => 'nullable|numeric|min:0|max:1',
            'answered' => 'nullable|integer|min:0|max:500',
            'statsConsent' => 'nullable|boolean',
        ];
    }

    /**
     * A run submitted anonymously for the statistics.
     *
     * @return array<string, string>
     */
    public function anonymousRun(): array
    {
        return [
            'version' => 'required|'.self::VERSIONS,
            'answers' => 'required|array',
            'scores' => 'nullable|array',
            'align' => 'nullable|array',
            'topFigure' => 'nullable|string|max:255',
            'topScore' => 'nullable|numeric|min:0|max:1',
            'spectrum' => 'nullable|string|max:64',
            'consistency' => 'nullable|numeric|min:0|max:1',
            'answered' => 'nullable|integer|min:0|max:500',
        ];
    }

    /**
     * Sharing a result: its quiz version and its answers.
     *
     * @return array<string, string>
     */
    public function share(): array
    {
        return [
            'version' => 'required|'.self::VERSIONS,
            'answers' => 'required|array',
        ];
    }

    /**
     * Withdrawing an anonymous run with the token its submission returned.
     *
     * @return array<string, string>
     */
    public function statsToken(): array
    {
        return ['token' => 'required|string|max:128'];
    }
}
