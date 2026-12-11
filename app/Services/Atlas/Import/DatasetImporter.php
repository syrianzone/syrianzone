<?php

namespace App\Services\Atlas\Import;

use App\Models\Atlas\AtlasDataset;
use App\Models\Atlas\AtlasIndicator;
use App\Models\Atlas\AtlasUnit;
use App\Models\Atlas\AtlasValue;
use App\Services\Atlas\AtlasBreaks;
use App\Services\Atlas\AtlasCache;
use App\Services\Atlas\AtlasIndicators;
use Illuminate\Support\Facades\DB;

/**
 * One source release into the atlas tables: the newest snapshot folder under
 * storage/app/seed_data/atlas/<folder>/ (its `provenance.json` and data file,
 * written by a fetch script in scripts/atlas/) becomes one `atlas_datasets`
 * row and its `atlas_values`.
 *
 * Every step of doc 05 § Import, in order: a release already imported is left
 * alone unless forced; the subclass reads and checks the file and returns the
 * values (derived measures included); the values are checked against the units
 * and the indicators; the change report compares the governorates with the
 * current release, and a move over 15 % in the guarded measure stops the
 * import unless accepted; then one transaction writes the dataset and its
 * values, makes it current and recomputes the breaks; and the cache is cleared.
 * A failed check throws AtlasImportException before anything is written.
 */
abstract class DatasetImporter
{
    /** A governorate whose guarded measure moves more than this (in %) needs `--accept-large-changes`. */
    public const LARGE_CHANGE_PERCENT = 15.0;

    public function __construct(private readonly ?string $directory = null) {}

    /** The `atlas_datasets.source` this importer writes. */
    abstract public function source(): string;

    /** The snapshot folder under the atlas directory (`dtm`, `rainfall`, …). */
    abstract protected function folder(): string;

    /**
     * Reads and checks one snapshot; returns its values.
     *
     * @param  array<string, mixed>  $provenance
     * @return list<array{indicator: string, unit: string, value: float, estimated_from?: string|null}>
     */
    abstract protected function values(string $snapshot, array $provenance): array;

    /**
     * The dataset row's Arabic citation.
     *
     * @param  array<string, mixed>  $provenance
     * @return array{publisher_ar: string, title_ar: string, method_ar: string, caveat_ar: string|null}
     */
    abstract protected function citation(array $provenance): array;

    /** The measure the change report shows per governorate. */
    abstract protected function reportedIndicator(): string;

    /** The measure whose large moves need `--accept-large-changes`, or null when moves are expected (a new rainy season starts from zero). */
    protected function guardedIndicator(): ?string
    {
        return null;
    }

    /** Sorts snapshot folder names; the last is the newest. Dates sort as text. */
    protected function sortKey(string $name): string
    {
        return $name;
    }

    public function directory(): string
    {
        return $this->directory ?? storage_path('app/seed_data/atlas');
    }

    /**
     * @return array{status: 'imported'|'unchanged', source: string, version: string, values: int, indicator: string, changes: list<array{unit: string, name: string, old: float|null, new: float|null, percent: float|null}>}
     */
    public function import(bool $force = false, bool $acceptLargeChanges = false): array
    {
        $snapshot = $this->newestSnapshot();
        $provenance = $this->provenance($snapshot);
        $version = $provenance['version'];

        $base = ['source' => $this->source(), 'version' => $version, 'indicator' => $this->reportedIndicator()];
        $existing = AtlasDataset::query()->where('source', $this->source())->where('version', $version)->first();
        if ($existing !== null && ! $force) {
            return ['status' => 'unchanged', 'values' => $existing->values()->count(), 'changes' => []] + $base;
        }

        if (! AtlasUnit::query()->exists()) {
            throw new AtlasImportException('No atlas units: run atlas:import admin-divisions first');
        }
        AtlasIndicators::sync();
        $values = $this->values($snapshot, $provenance);
        $this->check($values);
        $changes = $this->changes($values);
        $this->guard($changes, $acceptLargeChanges);

        DB::transaction(function () use ($provenance, $version, $values) {
            $this->write($provenance, $version, $values, current: true);
            AtlasBreaks::recompute($this->source());
        });

        AtlasCache::forget();

        return ['status' => 'imported', 'values' => count($values), 'changes' => $changes] + $base;
    }

    /**
     * A snapshot's provenance.json, checked: it is this source's, its version
     * is the folder's name, and its links are https.
     *
     * @return array<string, mixed>
     */
    protected function provenance(string $snapshot): array
    {
        $provenance = $this->readJson("{$snapshot}/provenance.json");
        if (($provenance['source'] ?? null) !== $this->source()) {
            throw new AtlasImportException("{$snapshot}/provenance.json is for ".json_encode($provenance['source'] ?? null).", not {$this->source()}");
        }
        $version = $this->string($provenance, 'version');
        if ($version !== basename($snapshot)) {
            throw new AtlasImportException("{$snapshot}: provenance version {$version} does not match the folder");
        }
        foreach (['landing_url', 'download_url'] as $key) {
            if (! str_starts_with($this->string($provenance, $key), 'https://')) {
                throw new AtlasImportException("provenance {$key} must be an https URL");
            }
        }

        return $provenance;
    }

    /**
     * Writes one release: its dataset row (created or updated) and its values,
     * replacing any it had. A current release becomes the source's only
     * current one; an earlier one (the DTM history) leaves the current alone.
     * The caller holds the transaction.
     *
     * @param  array<string, mixed>  $provenance
     * @param  list<array{indicator: string, unit: string, value: float, estimated_from?: string|null}>  $values
     */
    protected function write(array $provenance, string $version, array $values, bool $current): AtlasDataset
    {
        $citation = $this->citation($provenance);
        $dataset = AtlasDataset::query()->updateOrCreate(
            ['source' => $this->source(), 'version' => $version],
            [
                'publisher_ar' => $citation['publisher_ar'],
                'publisher_en' => $provenance['publisher'] ?? null,
                'title_ar' => $citation['title_ar'],
                'landing_url' => $provenance['landing_url'],
                'download_url' => $provenance['download_url'],
                'licence' => $provenance['licence'] ?? null,
                'reference_period' => $provenance['reference_period'] ?? null,
                'published_at' => $provenance['published_at'] ?? null,
                'retrieved_at' => $provenance['retrieved_at'] ?? null,
                'sha256' => $provenance['sha256'] ?? null,
                'method_ar' => $citation['method_ar'],
                'caveat_ar' => $citation['caveat_ar'],
            ],
        );
        AtlasValue::query()->where('dataset_id', $dataset->getKey())->delete();
        $rows = array_map(fn (array $value) => [
            'dataset_id' => $dataset->getKey(),
            'indicator_key' => $value['indicator'],
            'unit_id' => $value['unit'],
            'value' => round($value['value'], 4),
            'estimated_from' => $value['estimated_from'] ?? null,
        ], $values);
        foreach (array_chunk($rows, 500) as $chunk) {
            AtlasValue::query()->insert($chunk);
        }
        if ($current) {
            AtlasDataset::query()->where('source', $this->source())->whereKeyNot($dataset->getKey())->update(['is_current' => false]);
            $dataset->forceFill(['is_current' => true])->save();
        }

        return $dataset;
    }

    /** The newest snapshot folder that holds a provenance.json. */
    protected function newestSnapshot(): string
    {
        $root = $this->directory().'/'.$this->folder();
        $folders = array_values(array_filter(
            glob("{$root}/*", GLOB_ONLYDIR) ?: [],
            fn (string $path) => is_file("{$path}/provenance.json"),
        ));
        if ($folders === []) {
            throw new AtlasImportException("No snapshot under {$root}: run the fetch script in scripts/atlas/ first");
        }
        usort($folders, fn (string $a, string $b) => strcmp($this->sortKey(basename($a)), $this->sortKey(basename($b))));

        return end($folders);
    }

    /**
     * Every value names a known unit and one of this source's measures, is
     * finite, is not negative unless its kind is signed, and appears once.
     *
     * @param  list<array{indicator: string, unit: string, value: float, estimated_from?: string|null}>  $values
     */
    protected function check(array $values): void
    {
        if ($values === []) {
            throw new AtlasImportException('The snapshot gives no values');
        }
        $units = AtlasUnit::query()->pluck('id')->flip()->all();
        $kinds = AtlasIndicator::query()->where('source', $this->source())->pluck('kind', 'key')->all();
        $seen = [];
        foreach ($values as $value) {
            $where = "{$value['indicator']} for {$value['unit']}";
            if (! isset($kinds[$value['indicator']])) {
                throw new AtlasImportException("{$value['indicator']} is not a measure of {$this->source()}");
            }
            if (! isset($units[$value['unit']])) {
                throw new AtlasImportException("{$where}: unknown unit");
            }
            if (! is_finite($value['value'])) {
                throw new AtlasImportException("{$where} is not a number");
            }
            if ($value['value'] < 0 && ! in_array($kinds[$value['indicator']], AtlasIndicators::SIGNED_KINDS, true)) {
                throw new AtlasImportException("{$where} is negative ({$value['value']})");
            }
            if (isset($seen[$where])) {
                throw new AtlasImportException("{$where} is given twice");
            }
            $seen[$where] = true;
        }
    }

    /**
     * Each governorate's reported measure: the current release's value against this one's.
     * A forced re-import of the current version is compared with the stored
     * copy of that same version, so a correction still meets the guard.
     *
     * @param  list<array{indicator: string, unit: string, value: float, estimated_from?: string|null}>  $values
     * @return list<array{unit: string, name: string, old: float|null, new: float|null, percent: float|null}>
     */
    private function changes(array $values): array
    {
        $indicator = $this->reportedIndicator();
        $current = AtlasDataset::query()->where('source', $this->source())->where('is_current', true)->first();
        $old = $current === null ? [] : AtlasValue::query()->where('dataset_id', $current->getKey())->where('indicator_key', $indicator)
            ->pluck('value', 'unit_id')->map(fn ($value) => (float) $value)->all();
        $new = [];
        foreach ($values as $value) {
            if ($value['indicator'] === $indicator) {
                $new[$value['unit']] = $value['value'];
            }
        }

        return AtlasUnit::query()->where('level', AtlasUnit::LEVEL_GOVERNORATE)->orderBy('sort_order')->get()
            ->map(function (AtlasUnit $unit) use ($old, $new) {
                $was = $old[$unit->id] ?? null;
                $now = $new[$unit->id] ?? null;

                return [
                    'unit' => $unit->id,
                    'name' => $unit->name_ar,
                    'old' => $was,
                    'new' => $now,
                    'percent' => $was !== null && $now !== null && $was != 0.0 ? round(($now - $was) / abs($was) * 100, 1) : null,
                ];
            })->all();
    }

    /** @param  list<array{unit: string, name: string, old: float|null, new: float|null, percent: float|null}>  $changes */
    private function guard(array $changes, bool $accept): void
    {
        if ($this->guardedIndicator() === null || $accept) {
            return;
        }
        $large = array_filter($changes, fn (array $change) => $change['percent'] !== null && abs($change['percent']) > self::LARGE_CHANGE_PERCENT);
        if ($large !== []) {
            $lines = array_map(fn (array $change) => sprintf('%s %+.1f%%', $change['unit'], $change['percent']), $large);
            throw new AtlasImportException(sprintf(
                '%s moved more than %d%% in %s. Check the source\'s own round summary, then re-run with --accept-large-changes.',
                $this->guardedIndicator(),
                self::LARGE_CHANGE_PERCENT,
                implode(', ', $lines),
            ));
        }
    }

    /**
     * A CSV file as rows keyed by its header, which must be exactly `$columns`.
     *
     * @param  list<string>  $columns
     * @return list<array<string, string>>
     */
    protected function readCsv(string $path, array $columns): array
    {
        if (! is_file($path)) {
            throw new AtlasImportException("Missing {$path}");
        }
        $handle = fopen($path, 'r');
        $header = $handle === false ? false : fgetcsv($handle, escape: '');
        if ($handle === false || $header === false) {
            throw new AtlasImportException("Could not read {$path}");
        }
        if ($header !== $columns) {
            fclose($handle);
            throw new AtlasImportException(basename($path).' header is '.implode(',', array_map('strval', $header)).', expected '.implode(',', $columns));
        }
        $rows = [];
        while (($cells = fgetcsv($handle, escape: '')) !== false) {
            if ($cells === [null]) {
                continue;
            }
            if (count($cells) !== count($columns)) {
                fclose($handle);
                throw new AtlasImportException(basename($path).' line '.(count($rows) + 2).' has '.count($cells).' cells, expected '.count($columns));
            }
            $rows[] = array_combine($columns, array_map('strval', $cells));
        }
        fclose($handle);

        return $rows;
    }

    /** @return array<string, mixed> */
    protected function readJson(string $path): array
    {
        if (! is_file($path)) {
            throw new AtlasImportException("Missing {$path}");
        }
        $decoded = json_decode((string) file_get_contents($path), true);
        if (! is_array($decoded)) {
            throw new AtlasImportException("Not valid JSON: {$path}");
        }

        return $decoded;
    }

    /** @param  array<string, mixed>  $data */
    protected function string(array $data, string $key): string
    {
        $value = $data[$key] ?? null;
        if (! is_string($value) || $value === '') {
            throw new AtlasImportException("Missing {$key}");
        }

        return $value;
    }

    /** A whole, non-negative count from a CSV cell. */
    protected function count(string $cell, string $where): int
    {
        if (! ctype_digit($cell)) {
            throw new AtlasImportException("{$where} is ".json_encode($cell).', not a count');
        }

        return (int) $cell;
    }

    /** A number from a CSV cell. */
    protected function number(string $cell, string $where): float
    {
        if (! is_numeric($cell)) {
            throw new AtlasImportException("{$where} is ".json_encode($cell).', not a number');
        }

        return (float) $cell;
    }
}
