<?php

namespace App\Services\Compass;

use App\Models\CompassFigure;
use App\Support\Compass\CompassStats;
use App\Support\Validation\PartialRules;
use Closure;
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
        return $this->figureFields($figure?->id);
    }

    /**
     * An agent's new figure: the optional fields may be left out, a portrait
     * URL must be a web URL, and a portrait path one the app itself writes.
     *
     * @return array<string, mixed>
     */
    public function agentFigure(): array
    {
        $rules = $this->figureFields(null);

        foreach (['align', 'enabled', 'sort_order', 'image_url', 'image_path'] as $optional) {
            $rules[$optional] = ['sometimes', ...$rules[$optional]];
        }

        return $this->agentImage($rules);
    }

    /**
     * An agent's edit of a figure: its id, and only the fields to change; the
     * name stays unique among the other figures.
     *
     * @return array<string, mixed>
     */
    public function agentFigureChanges(mixed $id = null): array
    {
        $ignore = is_numeric($id) ? (int) $id : null;

        return $this->agentImage([...$this->figureRef(), ...PartialRules::of($this->figureFields($ignore))]);
    }

    /**
     * Naming one figure.
     *
     * @return array<string, mixed>
     */
    public function figureRef(): array
    {
        return ['id' => ['required', 'integer', 'min:1']];
    }

    /**
     * Filtering the figure list.
     *
     * @return array<string, mixed>
     */
    public function figureFilters(): array
    {
        return [
            'category' => ['sometimes', Rule::in(CompassFigure::CATEGORIES)],
            'only_enabled' => 'sometimes|boolean',
        ];
    }

    /**
     * Filtering the persona list.
     *
     * @return array<string, mixed>
     */
    public function personaFilters(): array
    {
        return ['only_enabled' => 'sometimes|boolean'];
    }

    /**
     * Naming one persona.
     *
     * @return array<string, mixed>
     */
    public function personaRef(): array
    {
        return ['id' => ['required', 'integer', 'min:1']];
    }

    /**
     * Showing or hiding one persona.
     *
     * @return array<string, mixed>
     */
    public function personaVisibility(): array
    {
        return [
            ...$this->personaRef(),
            'enabled' => ['required', 'boolean'],
        ];
    }

    /**
     * An agent's new persona.
     *
     * @return array<string, mixed>
     */
    public function agentPersona(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'icon' => ['sometimes', 'nullable', 'string', 'max:64'],
            'short' => ['sometimes', 'nullable', 'string', 'max:600'],
            'factoid' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'stances' => ['sometimes', 'nullable', 'array', 'max:12'],
            'stances.*' => ['nullable', 'string', 'max:120'],
            'enabled' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'nullable', 'integer', 'min:0', 'max:100000'],
            'center' => ['required', 'array'],
            'center.*' => ['nullable', 'numeric', 'min:-1', 'max:1'],
            'ranges' => ['sometimes', 'nullable', 'array', $this->rangesMap()],
        ];
    }

    /**
     * An agent's edit of a persona: its id and only the fields to change.
     *
     * @return array<string, mixed>
     */
    public function agentPersonaChanges(): array
    {
        $fields = $this->agentPersona();
        $fields['name'] = ['sometimes', 'required', 'string', 'max:255'];
        $fields['center'] = ['sometimes', 'array'];

        return [
            ...$this->personaRef(),
            ...$fields,
        ];
    }

    /**
     * Axis range map: `{axisId: {min: -1..1, max: -1..1}}`.
     */
    private function rangesMap(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            if (! is_array($value)) {
                return;
            }

            foreach ($value as $axis => $bounds) {
                if ($bounds === null) {
                    continue;
                }
                if (! is_array($bounds)) {
                    $fail("Range for axis '{$axis}' must be an object with min/max.");

                    return;
                }
                foreach ($bounds as $boundKey => $num) {
                    if (! in_array($boundKey, ['min', 'max'], true)) {
                        $fail("Range for axis '{$axis}' only allows min and max keys.");

                        return;
                    }
                    if ($num !== null && (! is_numeric($num) || (float) $num < -1.0 || (float) $num > 1.0)) {
                        $fail("Range {$boundKey} for axis '{$axis}' must be between -1 and 1.");

                        return;
                    }
                }
            }
        };
    }

    /**
     * @param  array<string, mixed>  $rules
     * @return array<string, mixed>
     */
    private function agentImage(array $rules): array
    {
        $rules['image_url'] = [...$rules['image_url'], 'url:http,https'];
        $rules['image_path'] = [...$rules['image_path'], 'regex:'.CompassEditor::IMAGE_PATH_PATTERN];

        return $rules;
    }

    /**
     * @return array<string, mixed>
     */
    private function figureFields(?int $ignoreId): array
    {
        return [
            'name' => ['required', 'string', 'max:255', Rule::unique('compass_figures', 'name')->ignore($ignoreId)],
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
     * @return array<string, mixed>
     */
    public function savedRun(): array
    {
        return [
            'version' => 'required|'.self::VERSIONS,
            'answers' => ['required', 'array', $this->answerMap()],
            'scores' => ['required', 'array', $this->scoreMap()],
            'align' => ['required', 'array', $this->alignMap()],
            'topFigure' => 'nullable|string|max:255',
            'topScore' => 'nullable|numeric|min:0|max:1',
            'spectrum' => $this->spectrum(),
            'consistency' => 'nullable|numeric|min:0|max:1',
            'answered' => 'nullable|integer|min:0|max:500',
            'statsConsent' => 'nullable|boolean',
        ];
    }

    /**
     * A run submitted anonymously for the statistics.
     *
     * @return array<string, mixed>
     */
    public function anonymousRun(): array
    {
        return [
            'version' => 'required|'.self::VERSIONS,
            'answers' => ['required', 'array', $this->answerMap()],
            'scores' => ['nullable', 'array', $this->scoreMap()],
            'align' => ['nullable', 'array', $this->alignMap()],
            'topFigure' => 'nullable|string|max:255',
            'topScore' => 'nullable|numeric|min:0|max:1',
            'spectrum' => $this->spectrum(),
            'consistency' => 'nullable|numeric|min:0|max:1',
            'answered' => 'nullable|integer|min:0|max:500',
        ];
    }

    /**
     * Sharing a result: its quiz version and its answers.
     *
     * @return array<string, mixed>
     */
    public function share(): array
    {
        return [
            'version' => 'required|'.self::VERSIONS,
            'answers' => ['required', 'array', $this->answerMap()],
        ];
    }

    /**
     * The maps below are checked whole, by key and by value, rather than with
     * `field.*` rules: the keys are the point (a run is stored and, for the
     * statistics and share links, served back to the public), and a wildcard
     * rule says nothing about them. Keeping to real statement keys also bounds
     * the size: a run cannot carry more answers than there are statements.
     */
    private function answerMap(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            foreach ((array) $value as $key => $answer) {
                // A number, as the quiz sends it: a numeric string would be
                // stored as written, so its length would be unbounded.
                if (! CompassStats::isAnswerKey($key) || is_string($answer) || ! CompassStats::isAnswerValue($answer)) {
                    $fail('إجابات الاختبار غير صالحة.');

                    return;
                }
            }
        };
    }

    /** Axis scores: one per axis at most, each null (not answered) or within -1..1. */
    private function scoreMap(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            foreach ((array) $value as $axis => $score) {
                $known = in_array($axis, CompassStats::AXIS_IDS, true);

                if (! $known || is_string($score) || ($score !== null && ! CompassStats::isNumberWithin($score, -1.0, 1.0))) {
                    $fail('نتائج المحاور غير صالحة.');

                    return;
                }
            }
        };
    }

    /** The foreign-alignment tally: one bounded number per bloc. */
    private function alignMap(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            foreach ((array) $value as $bloc => $weight) {
                $known = in_array($bloc, CompassStats::BLOC_IDS, true);

                if (! $known || is_string($weight) || ! CompassStats::isNumberWithin($weight, -CompassStats::ALIGN_LIMIT, CompassStats::ALIGN_LIMIT)) {
                    $fail('نتائج التوجّه الخارجي غير صالحة.');

                    return;
                }
            }
        };
    }

    /**
     * The persona a run landed in, by slug.
     *
     * @return list<string>
     */
    private function spectrum(): array
    {
        return ['nullable', 'string', 'max:64', 'regex:'.CompassStats::SPECTRUM_PATTERN];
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
