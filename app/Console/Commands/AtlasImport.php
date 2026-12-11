<?php

namespace App\Console\Commands;

use App\Services\Atlas\AtlasCache;
use App\Services\Atlas\AtlasIndicators;
use App\Services\Atlas\Import\AdminDivisionsImporter;
use App\Services\Atlas\Import\AtlasImportException;
use App\Services\Atlas\Import\ClimateImporter;
use App\Services\Atlas\Import\DtmHistoryImporter;
use App\Services\Atlas\Import\DtmImporter;
use App\Services\Atlas\Import\RainfallImporter;
use App\Services\Atlas\Import\WorldPopImporter;
use Illuminate\Console\Command;

/**
 * Loads a committed atlas snapshot into the `atlas_*` tables. Reads only files
 * under storage/app/seed_data/atlas/ (the fetch scripts in scripts/atlas/
 * write them), so it runs offline: in tests, in CI, on a fresh database and on
 * production after a deploy. Each source is idempotent: a release already
 * imported is left alone unless --force.
 *
 * Every dataset import prints a change report (each governorate's value
 * against the current release). A DTM governorate moving more than 15 % stops
 * the import until it is re-run with --accept-large-changes.
 *
 * Every run first writes the measures' definitions (AtlasIndicators), so a
 * measure added in code reaches a database whose releases are all imported
 * already: running `atlas:import all` after a deploy is always enough.
 */
class AtlasImport extends Command
{
    /** Sources in import order (the units come first); `all` runs every one. */
    public const SOURCES = ['admin-divisions', 'dtm', 'dtm-history', 'worldpop', 'rainfall', 'climate'];

    protected $signature = 'atlas:import
        {source : admin-divisions, dtm, dtm-history, worldpop, rainfall, climate, or all}
        {--force : Re-import a release that is already in the database}
        {--accept-large-changes : Import even when a governorate moves more than 15 %}';

    protected $description = 'Import a committed atlas snapshot (storage/app/seed_data/atlas) into the database';

    public function handle(): int
    {
        $source = (string) $this->argument('source');
        $sources = $source === 'all' ? self::SOURCES : [$source];
        $force = (bool) $this->option('force');

        if (! in_array($source, [...self::SOURCES, 'all'], true)) {
            $this->error("Unknown source {$source}. Expected one of: ".implode(', ', self::SOURCES).', all');

            return self::FAILURE;
        }
        AtlasIndicators::sync();
        AtlasCache::forget();

        foreach ($sources as $name) {
            try {
                if ($name === 'admin-divisions') {
                    $this->reportAdminDivisions(app(AdminDivisionsImporter::class)->import($force));

                    continue;
                }
                if ($name === 'dtm-history') {
                    $this->reportHistory(app(DtmHistoryImporter::class)->importAll($force));

                    continue;
                }
                $importer = match ($name) {
                    'dtm' => app(DtmImporter::class),
                    'worldpop' => app(WorldPopImporter::class),
                    'rainfall' => app(RainfallImporter::class),
                    'climate' => app(ClimateImporter::class),
                };
                $this->reportDataset($name, $importer->import($force, (bool) $this->option('accept-large-changes')));
            } catch (AtlasImportException $e) {
                $this->error("{$name}: nothing imported. {$e->getMessage()}");

                return self::FAILURE;
            }
        }

        return self::SUCCESS;
    }

    /** @param  array{status: string, version: string, governorates: int, districts: int, admin3: int}  $result */
    private function reportAdminDivisions(array $result): void
    {
        $this->info(sprintf(
            'admin-divisions %s: %s (%d governorates, %d district units, %d OCHA sub-districts).',
            $result['version'],
            $result['status'] === 'imported' ? 'imported' : 'already imported, unchanged (use --force to re-import)',
            $result['governorates'],
            $result['districts'],
            $result['admin3'],
        ));
    }

    /** @param  list<array{status: string, version: string, values: int}>  $results */
    private function reportHistory(array $results): void
    {
        $imported = array_values(array_filter($results, fn (array $result) => $result['status'] === 'imported'));
        $this->info(sprintf(
            'dtm-history: %d earlier rounds, %d imported%s.',
            count($results),
            count($imported),
            $imported === [] ? '' : ' ('.implode(', ', array_column($imported, 'version')).')',
        ));
    }

    /**
     * @param  array{status: string, source: string, version: string, values: int, indicator: string, changes: list<array{unit: string, name: string, old: float|null, new: float|null, percent: float|null}>}  $result
     */
    private function reportDataset(string $name, array $result): void
    {
        if ($result['status'] === 'unchanged') {
            $this->info("{$name} {$result['version']}: already imported, unchanged (use --force to re-import).");

            return;
        }
        $this->info("{$name} {$result['version']}: imported ({$result['values']} values).");
        $this->line("  {$result['indicator']}, per governorate (current release → this one):");
        $this->table(
            ['unit', 'governorate', 'was', 'now', 'change'],
            array_map(fn (array $change) => [
                $change['unit'],
                $change['name'],
                $change['old'] === null ? '—' : number_format($change['old'], $change['old'] == floor($change['old']) ? 0 : 1),
                $change['new'] === null ? '—' : number_format($change['new'], $change['new'] == floor($change['new']) ? 0 : 1),
                $change['percent'] === null ? '—' : sprintf('%+.1f%%', $change['percent']),
            ], $result['changes']),
        );
    }
}
